import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { mock, test } from 'node:test';
import { releasesUrl, type UpdateState } from '../shared/updates';
import { checkIntervalMs, restartCheckMs, UpdateService, type Updater } from './updater';

class FakeUpdater extends EventEmitter {
  autoDownload = true;
  autoInstallOnAppQuit = false;
  checks = 0;
  installs = 0;
  downloads = 0;
  exitInstalls: { isSilent: boolean; isForceRunAfter: boolean }[] = [];
  movedTo: string | null = null;
  held: string | null = null;
  // What the next check finds: a newer version, nothing, or null when the build cannot update itself.
  next: string | null | undefined = undefined;
  isOffline = false;
  isSilent = false;
  isDownloadFailing = false;
  isInstallFailing = false;

  async checkForUpdates() {
    this.checks += 1;
    if (this.next === null) return null;
    this.emit('checking-for-update');
    if (this.isSilent) return new Promise<never>(() => undefined);
    if (this.isOffline) {
      const error = new Error('net::ERR_INTERNET_DISCONNECTED');
      this.emit('error', error);
      throw error;
    }
    if (!this.next) {
      this.emit('update-not-available', { version: '0.5.0' });
      return { isUpdateAvailable: false } as never;
    }
    this.emit('update-available', { version: this.next });
    return { isUpdateAvailable: true, downloadPromise: this.autoDownload ? this.finishDownload() : null } as never;
  }

  async downloadUpdate() {
    this.downloads += 1;
    return this.finishDownload();
  }

  quitAndInstall() {
    this.installs += 1;
  }

  install(isSilent: boolean, isForceRunAfter: boolean) {
    this.exitInstalls.push({ isSilent, isForceRunAfter });
    if (this.movedTo) this.emit('appimage-filename-updated', this.movedTo);
    return !this.isInstallFailing;
  }

  // Like electron-updater, a version it already holds is reported again without another download.
  private async finishDownload(): Promise<string[]> {
    if (this.held !== this.next) {
      this.held = null;
      this.emit('download-progress', { percent: 10 });
      if (this.isDownloadFailing) {
        const error = new Error('net::ERR_CONNECTION_RESET');
        this.emit('error', error);
        throw error;
      }
      for (const percent of [30, 60, 100]) this.emit('download-progress', { percent });
      this.held = this.next ?? null;
    }
    this.emit('update-downloaded', { version: this.next, downloadedFile: `/cache/${this.next}.deb` });
    return [];
  }
}

async function harness(options: { canInstall?: boolean; file?: string; next?: string | null; isConfirmed?: boolean; isInstalledAtExit?: boolean; failedVersion?: string; installOutside?: (file: string) => boolean } = {}) {
  const file = options.file ?? path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'openterm-updates-')), 'updates.json');
  const updater = new FakeUpdater();
  updater.next = options.next;
  const journal: string[] = [];
  const opened: string[] = [];
  const states: UpdateState[] = [];
  const confirmations: string[] = [];
  const relaunches: (string | null)[] = [];
  const failures: (string | null)[] = [];
  let quits = 0;
  const service = new UpdateService({
    file,
    updater: updater as unknown as Updater,
    canInstall: options.canInstall ?? true,
    isPasswordAsked: false,
    isInstalledAtExit: options.isInstalledAtExit ?? false,
    failedVersion: options.failedVersion ?? null,
    installOutside: options.installOutside ?? null,
    quit: () => { quits += 1; },
    relaunch: (execPath, failedVersion) => { relaunches.push(execPath); failures.push(failedVersion); },
    send: (state) => states.push(state),
    journal: (message) => journal.push(message),
    openExternal: async (url) => { opened.push(url); },
    confirmRestart: async (version) => { confirmations.push(version); return options.isConfirmed ?? false; },
  });
  return { file, service, updater, journal, opened, states, confirmations, relaunches, failures, quits: () => quits };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

test('downloads an update in the background but never restarts on its own', async () => {
  const { service, updater, journal } = await harness({ next: '0.6.0' });
  await service.init();
  await settle();
  assert.equal(updater.checks, 1);
  assert.equal(service.current().phase, 'downloaded');
  assert.equal(service.current().version, '0.6.0');
  assert.equal(updater.installs, 0);
  assert.equal(updater.autoInstallOnAppQuit, true);
  assert.ok(journal.some((line) => line.includes('Restart to update')));
  assert.deepEqual(journal.filter((line) => line.startsWith('Downloading')), ['Downloading OpenTerm 0.6.0: 25%.', 'Downloading OpenTerm 0.6.0: 50%.']);
  service.shutdown();
});

test('installs only after the user confirms the restart', async () => {
  const declined = await harness({ next: '0.6.0', isConfirmed: false });
  await declined.service.init();
  await settle();
  await declined.service.handle('updates.install', {});
  assert.deepEqual(declined.confirmations, ['0.6.0']);
  assert.equal(declined.updater.installs, 0);
  declined.service.shutdown();

  const accepted = await harness({ next: '0.6.0', isConfirmed: true });
  await accepted.service.init();
  await settle();
  await accepted.service.handle('updates.install', {});
  assert.equal(accepted.updater.installs, 1);
  assert.equal(accepted.service.current().phase, 'restarting');
  assert.equal(accepted.quits(), 0);
  accepted.service.shutdown();
});

test('where installing blocks (Linux) it quits first, then installs at exit and relaunches', async () => {
  const { service, updater, relaunches, quits } = await harness({ next: '0.6.0', isConfirmed: true, isInstalledAtExit: true });
  await service.init();
  await settle();
  await service.handle('updates.install', {});
  assert.equal(service.current().phase, 'restarting');
  assert.equal(quits(), 1);
  assert.equal(updater.installs, 0);
  assert.deepEqual(updater.exitInstalls, []);
  service.installAtExit();
  assert.deepEqual(updater.exitInstalls, [{ isSilent: true, isForceRunAfter: false }]);
  assert.deepEqual(relaunches, [null]);
  service.installAtExit();
  assert.equal(updater.exitInstalls.length, 1);
  service.shutdown();
});

test('relaunches the renamed AppImage when the update lands under a new file name', async () => {
  const { service, updater, relaunches } = await harness({ next: '0.6.0', isConfirmed: true, isInstalledAtExit: true });
  updater.movedTo = '/home/trader/Apps/OpenTerm-0.6.0.AppImage';
  await service.init();
  await settle();
  await service.handle('updates.install', {});
  service.installAtExit();
  assert.deepEqual(relaunches, ['/home/trader/Apps/OpenTerm-0.6.0.AppImage']);
  service.shutdown();
});

test('a normal quit leaves the install to electron-updater and does not relaunch', async () => {
  const { service, updater, relaunches } = await harness({ next: '0.6.0', isInstalledAtExit: true });
  await service.init();
  await settle();
  service.installAtExit();
  assert.deepEqual(updater.exitInstalls, []);
  assert.deepEqual(relaunches, []);
  service.shutdown();
});

test('a copy that cannot ask for the password installs outside, on a restart and on a normal quit', async () => {
  for (const isRestart of [true, false]) {
    const files: string[] = [];
    const installOutside = (file: string) => { files.push(file); return true; };
    const { service, updater, relaunches, failures } = await harness({ next: '0.6.0', isConfirmed: true, isInstalledAtExit: true, installOutside });
    await service.init();
    await settle();
    if (isRestart) await service.handle('updates.install', {});
    service.installAtExit();
    assert.deepEqual(files, ['/cache/0.6.0.deb']);
    assert.deepEqual(updater.exitInstalls, []);
    assert.equal(updater.autoInstallOnAppQuit, false);
    assert.deepEqual(relaunches, isRestart ? [null] : []);
    assert.deepEqual(failures, isRestart ? [null] : []);
    service.shutdown();
  }
});

test('a restart whose install failed comes back and says so', async () => {
  const { service, updater, failures } = await harness({ next: '0.6.0', isConfirmed: true, isInstalledAtExit: true });
  updater.isInstallFailing = true;
  await service.init();
  await settle();
  await service.handle('updates.install', {});
  service.installAtExit();
  assert.deepEqual(failures, ['0.6.0']);
  service.shutdown();

  const next = await harness({ failedVersion: '0.6.0' });
  await next.service.init();
  assert.ok(next.journal.some((line) => line.startsWith('OpenTerm 0.6.0 was not installed')));
  next.service.shutdown();
});

test('refuses to install before an update is downloaded', async () => {
  const { service, updater, confirmations } = await harness({ next: undefined, isConfirmed: true });
  await service.init();
  await settle();
  assert.equal(service.current().phase, 'current');
  await service.handle('updates.install', {});
  assert.equal(updater.installs, 0);
  assert.deepEqual(confirmations, []);
  service.shutdown();
});

test('a release that comes out after a download replaces the one waiting to install', async () => {
  mock.timers.enable({ apis: ['setInterval'] });
  try {
    const { service, updater, journal, states } = await harness({ next: '0.6.0' });
    await service.init();
    await settle();
    updater.next = '0.7.0';
    mock.timers.tick(checkIntervalMs);
    await settle();
    assert.equal(updater.checks, 2);
    assert.equal(updater.held, '0.7.0');
    assert.equal(service.current().phase, 'downloaded');
    assert.equal(service.current().version, '0.7.0');
    assert.ok(states.some((state) => state.phase === 'downloading' && state.version === '0.7.0'));
    assert.ok(journal.some((line) => line.startsWith('OpenTerm 0.7.0 is downloaded')));
    service.shutdown();
  } finally { mock.timers.reset(); }
});

test('a timed check that finds nothing newer, or no network, leaves the update ready and says nothing twice', async () => {
  mock.timers.enable({ apis: ['setInterval'] });
  try {
    const { service, updater, journal, states } = await harness({ next: '0.6.0' });
    await service.init();
    await settle();
    states.length = 0;
    mock.timers.tick(checkIntervalMs);
    await settle();
    updater.isOffline = true;
    mock.timers.tick(checkIntervalMs);
    await settle();
    assert.equal(updater.checks, 3);
    assert.ok(states.every((state) => state.phase === 'downloaded' && state.version === '0.6.0' && state.error === null));
    assert.equal(journal.filter((line) => line.includes('0.6.0 is downloaded')).length, 1);
    service.shutdown();
  } finally { mock.timers.reset(); }
});

test('checking by hand with an update ready says it is still the newest, or why the check failed', async () => {
  const { service, updater, journal } = await harness({ next: '0.6.0' });
  await service.init();
  await settle();
  await service.handle('updates.check', {});
  assert.equal(service.current().phase, 'downloaded');
  assert.equal(journal.at(-1), 'OpenTerm 0.6.0 is the newest version and is ready to install.');
  updater.isOffline = true;
  await service.handle('updates.check', {});
  assert.equal(service.current().phase, 'downloaded');
  assert.equal(service.current().error, 'net::ERR_INTERNET_DISCONNECTED');
  service.shutdown();
});

test('Restart to update fetches a newer release first, so one restart is enough', async () => {
  const { service, updater, confirmations } = await harness({ next: '0.6.0', isConfirmed: true });
  await service.init();
  await settle();
  updater.next = '0.8.0';
  await service.handle('updates.install', {});
  assert.deepEqual(confirmations, ['0.8.0']);
  assert.equal(updater.held, '0.8.0');
  assert.equal(updater.installs, 1);
  service.shutdown();
});

test('Restart to update also fetches the newer release when downloads are not automatic', async () => {
  const { service, updater, confirmations } = await harness({ next: '0.6.0', isConfirmed: true });
  await service.init();
  await service.handle('updates.setAutomatic', { isAutomatic: false });
  await settle();
  updater.next = '0.7.0';
  await service.handle('updates.install', {});
  assert.equal(updater.downloads, 1);
  assert.deepEqual(confirmations, ['0.7.0']);
  assert.equal(updater.installs, 1);
  service.shutdown();
});

test('Restart to update installs what it has when the check fails or never answers', async () => {
  const offline = await harness({ next: '0.6.0', isConfirmed: true });
  await offline.service.init();
  await settle();
  offline.updater.isOffline = true;
  await offline.service.handle('updates.install', {});
  assert.deepEqual(offline.confirmations, ['0.6.0']);
  assert.equal(offline.updater.installs, 1);
  offline.service.shutdown();

  const silent = await harness({ next: '0.6.0', isConfirmed: true });
  await silent.service.init();
  await settle();
  silent.updater.isSilent = true;
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const installed = silent.service.handle('updates.install', {});
    await settle();
    assert.equal(silent.service.current().phase, 'checking');
    mock.timers.tick(restartCheckMs);
    await installed;
    assert.deepEqual(silent.confirmations, ['0.6.0']);
    assert.equal(silent.updater.installs, 1);
  } finally { mock.timers.reset(); }
  silent.service.shutdown();
});

test('when the newer release fails to download nothing is installed and it can be tried again', async () => {
  const { service, updater, confirmations } = await harness({ next: '0.6.0', isConfirmed: true });
  await service.init();
  await settle();
  updater.next = '0.7.0';
  updater.isDownloadFailing = true;
  await service.handle('updates.install', {});
  assert.deepEqual(confirmations, []);
  assert.equal(updater.installs, 0);
  assert.equal(service.current().phase, 'available');
  assert.equal(service.current().version, '0.7.0');
  assert.equal(service.current().error, 'net::ERR_CONNECTION_RESET');
  updater.isDownloadFailing = false;
  await service.handle('updates.download', {});
  await settle();
  await service.handle('updates.install', {});
  assert.deepEqual(confirmations, ['0.7.0']);
  assert.equal(updater.installs, 1);
  service.shutdown();
});

test('checks again every few hours while automatic updates are on', async () => {
  mock.timers.enable({ apis: ['setInterval'] });
  try {
    const { service, updater } = await harness();
    await service.init();
    await settle();
    assert.equal(updater.checks, 1);
    mock.timers.tick(checkIntervalMs);
    await settle();
    assert.equal(updater.checks, 2);
    service.shutdown();
  } finally { mock.timers.reset(); }
});

test('the setting turns off automatic checks and downloads and is remembered', async () => {
  mock.timers.enable({ apis: ['setInterval'] });
  try {
    const first = await harness();
    await first.service.init();
    await settle();
    const state = await first.service.handle('updates.setAutomatic', { isAutomatic: false });
    assert.equal(state.isAutomatic, false);
    assert.equal(first.updater.autoDownload, false);
    mock.timers.tick(checkIntervalMs * 3);
    await settle();
    assert.equal(first.updater.checks, 1);
    first.service.shutdown();
    assert.deepEqual(JSON.parse(await fs.readFile(first.file, 'utf8')), { isAutomatic: false });

    const second = await harness({ file: first.file, next: '0.6.0' });
    await second.service.init();
    await settle();
    assert.equal(second.updater.checks, 0);
    assert.equal(second.service.current().isAutomatic, false);
    await second.service.handle('updates.check', {});
    assert.equal(second.service.current().phase, 'available');
    assert.equal(second.updater.downloads, 0);
    await second.service.handle('updates.download', {});
    assert.equal(second.service.current().phase, 'downloaded');
    assert.equal(second.updater.installs, 0);
    second.service.shutdown();
  } finally { mock.timers.reset(); }
});

test('automatic updates default to on', async () => {
  const { service, updater } = await harness();
  await service.init();
  assert.equal(service.current().isAutomatic, true);
  assert.equal(updater.autoDownload, true);
  service.shutdown();
});

test('without installation support it links to the release page instead', async () => {
  const { service, updater, journal, opened } = await harness({ canInstall: false, next: '0.6.0' });
  await service.init();
  await settle();
  assert.equal(updater.autoDownload, false);
  assert.equal(updater.autoInstallOnAppQuit, false);
  assert.equal(service.current().phase, 'available');
  await service.handle('updates.download', {});
  assert.equal(updater.downloads, 0);
  await service.handle('updates.openRelease', {});
  assert.deepEqual(opened, ['https://github.com/cyenite/OpenTerm/releases/tag/v0.6.0']);
  assert.ok(journal.some((line) => line.includes('releases/tag/v0.6.0')));
  service.shutdown();
});

test('reports builds that cannot update themselves', async () => {
  const { service } = await harness({ next: null });
  await service.init();
  await service.handle('updates.check', {});
  assert.equal(service.current().phase, 'unsupported');
  service.shutdown();
});

test('a failed download returns to available so the user can retry', async () => {
  const { service, updater, journal } = await harness({ next: undefined });
  await service.init();
  await settle();
  updater.emit('update-available', { version: '0.6.0' });
  updater.emit('error', new Error('net::ERR_INTERNET_DISCONNECTED\nstack'));
  assert.equal(service.current().phase, 'available');
  assert.equal(service.current().error, 'net::ERR_INTERNET_DISCONNECTED');
  assert.equal(journal.at(-1), 'Update download failed: net::ERR_INTERNET_DISCONNECTED');
  assert.equal(updater.installs, 0);
  service.shutdown();
});

test('the packaged update feed names the repository the releases are published in', async () => {
  const config = await fs.readFile(path.join(__dirname, '..', 'electron-builder.yml'), 'utf8');
  const owner = /^publish:\n(?:  .*\n)*?  owner: (.+)$/m.exec(config)?.[1];
  const repo = /^publish:\n(?:  .*\n)*?  repo: (.+)$/m.exec(config)?.[1];
  assert.equal(`https://github.com/${owner}/${repo}/releases`, releasesUrl);
});
