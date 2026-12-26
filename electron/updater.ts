import type { BaseUpdater, UpdateDownloadedEvent, UpdateInfo } from 'electron-updater';
import { releaseUrl, type UpdateMethod, type UpdateMethods, type UpdateSettings, type UpdateState } from '../shared/updates';
import { JsonStore } from './json-store';

export const checkIntervalMs = 4 * 60 * 60 * 1000;

// Restart to update looks for a newer version first; without an answer by then it installs the one it has.
export const restartCheckMs = 10_000;

// The part of electron-updater's BaseUpdater this service drives, so tests can supply a fake.
export type Updater = Pick<BaseUpdater, 'on' | 'install' | 'autoDownload' | 'downloadUpdate' | 'quitAndInstall' | 'checkForUpdates' | 'autoInstallOnAppQuit'>;

export interface UpdateServiceOptions {
  readonly file: string;
  readonly updater: Updater;
  readonly canInstall: boolean;
  readonly isPasswordAsked: boolean;
  readonly isInstalledAtExit: boolean;
  // The version a previous restart could not install, null on every other start.
  readonly failedVersion: string | null;
  // Installs the downloaded file without electron-updater, null when electron-updater can do it.
  readonly installOutside: ((file: string) => boolean) | null;
  readonly quit: () => void;
  readonly send: (state: UpdateState) => void;
  readonly journal: (message: string) => void;
  readonly openExternal: (url: string) => Promise<void>;
  readonly relaunch: (execPath: string | null, failedVersion: string | null) => void;
  readonly confirmRestart: (version: string) => Promise<boolean>;
}

function parseSettings(value: unknown): UpdateSettings {
  const isAutomatic = (value as Partial<UpdateSettings> | null)?.isAutomatic;
  return { isAutomatic: typeof isAutomatic === 'boolean' ? isAutomatic : true };
}

// Never quits on its own: the copier, signal API and equity guards run in this process, so an
// update installs only when the user restarts for it or quits normally.
export class UpdateService {
  private timer: ReturnType<typeof setInterval> | undefined;
  private readyFile: string | null = null;
  private movedAppImage: string | null = null;
  private isInstalling = false;
  private isManualCheck = false;
  private isRestartPending = false;
  private journaledQuarter = 0;
  private readyVersion: string | null = null;
  private activeDownload: Promise<void> | null = null;
  private state: UpdateState;
  private readonly store: JsonStore<UpdateSettings>;

  constructor(private readonly options: UpdateServiceOptions) {
    this.store = new JsonStore(options.file, parseSettings, () => parseSettings(null));
    this.state = { phase: 'idle', error: null, version: null, percent: 0, releaseUrl: releaseUrl(null), canInstall: options.canInstall, isAutomatic: true };
  }

  async init(): Promise<void> {
    let settings: UpdateSettings;
    try { settings = await this.store.load(); }
    catch (error) {
      this.options.journal(`${(error as Error).message}. Automatic updates stay on.`);
      settings = parseSettings(null);
    }
    const { updater } = this.options;
    updater.autoInstallOnAppQuit = this.options.canInstall;
    updater.on('checking-for-update', () => this.onChecking());
    updater.on('update-available', (info) => this.onAvailable(info));
    updater.on('update-not-available', () => this.onCurrent());
    updater.on('download-progress', (progress) => this.onProgress(progress.percent));
    updater.on('update-downloaded', (info) => this.onDownloaded(info));
    updater.on('error', (error) => this.onError(error));
    updater.on('appimage-filename-updated', (file) => { this.movedAppImage = file; });
    const { failedVersion } = this.options;
    if (failedVersion) this.options.journal(`OpenTerm ${failedVersion} was not installed, so this is still the previous version. Choose Restart to update to try again, or install it from ${releaseUrl(failedVersion)}.`);
    this.applyAutomatic(settings.isAutomatic);
    if (settings.isAutomatic) void this.check(false);
  }

  shutdown(): void {
    clearInterval(this.timer);
    this.timer = undefined;
  }

  current(): UpdateState {
    return this.state;
  }

  async handle<M extends UpdateMethod>(method: M, params: UpdateMethods[M][0]): Promise<UpdateMethods[M][1]> {
    const run = async (): Promise<UpdateMethods[UpdateMethod][1]> => {
      if (method === 'updates.state') return this.state;
      if (method === 'updates.check') return this.check(true);
      if (method === 'updates.download') return this.download();
      if (method === 'updates.install') return this.install();
      if (method === 'updates.openRelease') { await this.options.openExternal(this.state.releaseUrl); return true; }
      if (method === 'updates.setAutomatic') return this.setAutomatic((params as UpdateMethods['updates.setAutomatic'][0]).isAutomatic);
      throw new Error(`Unknown update method ${method}`);
    };
    return run() as Promise<UpdateMethods[M][1]>;
  }

  // Goes on after a download too: a release that came out since replaces the one waiting to install.
  async check(isManual: boolean): Promise<UpdateState> {
    if (this.isInstalling || ['checking', 'downloading', 'restarting'].includes(this.state.phase)) return this.state;
    this.isManualCheck = isManual;
    if (isManual) this.options.journal('Checking for updates.');
    await this.lookForUpdate();
    return this.state;
  }

  async download(): Promise<UpdateState> {
    if (this.state.phase !== 'available' || !this.options.canInstall) return this.state;
    this.set({ phase: 'downloading', percent: 0 });
    this.follow(this.options.updater.downloadUpdate());
    return this.state;
  }

  async install(): Promise<UpdateState> {
    if (this.isInstalling || this.state.phase !== 'downloaded' || !this.options.canInstall) return this.state;
    this.isInstalling = true;
    try {
      await this.fetchNewest();
      const version = this.readyVersion;
      if (this.state.phase !== 'downloaded' || !version || !(await this.options.confirmRestart(version))) return this.state;
      // A check that answered late may have replaced this one with a download that then failed.
      if (!this.readyVersion) return this.state;
      this.set({ phase: 'restarting' });
    } finally {
      this.isInstalling = false;
    }
    if (!this.options.isInstalledAtExit) {
      this.options.updater.quitAndInstall();
      return this.state;
    }
    this.isRestartPending = true;
    this.options.quit();
    return this.state;
  }

  // Linux installers run synchronously on the main thread, and the .deb one waits on the password
  // prompt, so they run once the windows are gone (quitAndInstall left a frozen window up). The app
  // comes back even when the install fails, on the old version, rather than staying closed.
  installAtExit(): void {
    const { updater, relaunch, installOutside } = this.options;
    const isRestart = this.isRestartPending;
    this.isRestartPending = false;
    if (!isRestart && !(installOutside && this.readyFile)) return;
    const isInstalled = installOutside && this.readyFile ? installOutside(this.readyFile) : updater.install(true, false);
    // electron-updater's own quit handler runs next and would try the same file again.
    this.readyFile = null;
    updater.autoInstallOnAppQuit = false;
    if (isRestart) relaunch(this.movedAppImage, isInstalled ? null : this.readyVersion);
  }

  async setAutomatic(isAutomatic: boolean): Promise<UpdateState> {
    await this.store.save({ isAutomatic });
    this.applyAutomatic(isAutomatic);
    this.options.journal(isAutomatic ? 'Automatic update checks are on.' : 'Automatic update checks are off. Use Help > Check for Updates.');
    if (isAutomatic) void this.check(false);
    return this.state;
  }

  private applyAutomatic(isAutomatic: boolean): void {
    this.options.updater.autoDownload = isAutomatic && this.options.canInstall;
    this.shutdown();
    if (isAutomatic) this.timer = setInterval(() => void this.check(false), checkIntervalMs);
    this.set({ isAutomatic });
  }

  private async lookForUpdate(): Promise<void> {
    try {
      const result = await this.options.updater.checkForUpdates();
      if (result?.downloadPromise) this.follow(result.downloadPromise);
      if (result) return;
      this.set({ phase: 'unsupported', error: null });
      if (this.isManualCheck) this.options.journal(`This build cannot update itself. Download new versions from ${releaseUrl(null)}.`);
    } catch { /* reported through the updater's error event */ }
  }

  // One restart should end on the newest version, so a newer one is downloaded before asking to restart.
  private async fetchNewest(): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    this.isManualCheck = false;
    this.set({ phase: 'checking', error: null });
    await Promise.race([this.lookForUpdate(), new Promise<void>((resolve) => { timer = setTimeout(resolve, restartCheckMs); })]);
    clearTimeout(timer);
    if (this.state.phase === 'checking') this.showReady();
    if (this.state.phase === 'available') await this.download();
    await this.activeDownload;
  }

  // electron-updater deletes the version it held when the next one fails to download.
  private follow(download: Promise<unknown>): void {
    const active = download.then(() => undefined, () => {
      this.readyFile = null;
      this.readyVersion = null;
      if (this.state.phase === 'downloaded') this.set({ phase: 'available' });
    }).finally(() => { if (this.activeDownload === active) this.activeDownload = null; });
    this.activeDownload = active;
  }

  private showReady(error: string | null = null): void {
    this.set({ phase: 'downloaded', version: this.readyVersion, percent: 100, releaseUrl: releaseUrl(this.readyVersion), error });
  }

  private onChecking(): void {
    if (!this.readyVersion || this.isManualCheck) this.set({ phase: 'checking', error: null });
  }

  private onAvailable(info: UpdateInfo): void {
    if (this.state.phase === 'restarting') return;
    if (info.version === this.readyVersion) {
      this.showReady();
      if (this.isManualCheck) this.options.journal(`OpenTerm ${info.version} is the newest version and is ready to install.`);
      return;
    }
    const isDownloading = this.options.updater.autoDownload;
    this.journaledQuarter = 0;
    this.set({ phase: isDownloading ? 'downloading' : 'available', version: info.version, percent: 0, releaseUrl: releaseUrl(info.version), error: null });
    const next = `OpenTerm ${info.version} is available`;
    if (!this.options.canInstall) this.options.journal(`${next}. Download it from ${releaseUrl(info.version)}.`);
    else this.options.journal(isDownloading ? `${next}. Downloading it in the background.` : `${next}. Download it from the status bar.`);
  }

  private onCurrent(): void {
    if (this.state.phase === 'restarting') return;
    if (this.readyVersion) return this.showReady();
    this.set({ phase: 'current', error: null });
    if (this.isManualCheck) this.options.journal('OpenTerm is up to date.');
  }

  private onProgress(percent: number): void {
    if (this.state.phase === 'restarting') return;
    this.set({ phase: 'downloading', percent });
    const quarter = Math.floor(percent / 25);
    if (quarter <= this.journaledQuarter || quarter >= 4) return;
    this.journaledQuarter = quarter;
    this.options.journal(`Downloading OpenTerm ${this.state.version}: ${quarter * 25}%.`);
  }

  private onDownloaded(info: UpdateDownloadedEvent): void {
    const isKnown = info.version === this.readyVersion;
    this.readyFile = info.downloadedFile;
    this.readyVersion = info.version;
    if (this.state.phase === 'restarting') return;
    this.showReady();
    if (isKnown) return;
    const password = this.options.isPasswordAsked ? ' Installing asks for your administrator password.' : '';
    this.options.journal(`OpenTerm ${info.version} is downloaded. Choose Restart to update, or it installs when you quit.${password}`);
  }

  private onError(error: Error): void {
    const wasDownloading = this.state.phase === 'downloading';
    const message = error.message.split('\n')[0];
    const isCheckOnly = !wasDownloading && this.state.phase !== 'restarting';
    if (this.readyVersion && isCheckOnly) this.showReady(this.isManualCheck ? message : null);
    else this.set({ phase: wasDownloading && this.state.version ? 'available' : 'error', error: message, percent: 0 });
    this.options.journal(`${wasDownloading ? 'Update download' : 'Update check'} failed: ${message}`);
  }

  private set(patch: Partial<UpdateState>): void {
    this.state = { ...this.state, ...patch };
    this.options.send(this.state);
  }
}
