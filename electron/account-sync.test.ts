import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { PasswordCipher } from './account-registry';
import { AccountRemote, accountRootKey, AccountSyncChangedError } from './account-remote';
import { FAKE_ACCOUNT_ENDPOINT, FakeAppwrite } from './appwrite-fixtures';
import { AccountAuthError, OpenTermAccount } from './openterm-account';
import type { LeftSources, SyncSource } from './sync-engine';
import { FakeTimers, MemorySource } from './sync-engine-fixtures';
import { SyncService } from './sync-service';
import type { SyncView } from '../shared/sync';

const cipher: PasswordCipher = {
  canEncrypt: () => true,
  encrypt: (value) => Buffer.from(value).reverse().toString('base64'),
  decrypt: (value) => Buffer.from(value, 'base64').reverse().toString(),
};

const turn = () => new Promise((resolve) => setImmediate(resolve));

async function until(check: () => boolean): Promise<void> {
  const deadline = Date.now() + 10_000;
  while (!check()) {
    if (Date.now() > deadline) throw new Error('Timed out waiting for the sync service');
    await turn();
  }
  for (let index = 0; index < 50; index++) await turn();
}

async function signedIn(server: FakeAppwrite, email = 'ada@example.com') {
  let session: string | null = null;
  const account = new OpenTermAccount({ endpoint: FAKE_ACCOUNT_ENDPOINT, fetch: server.fetch, load: () => session, save: async (value) => { session = value; } });
  if (![...server.users.values()].some((user) => user.email === email)) server.addUser(email, 'correct horse');
  const user = await account.signIn(email, 'correct horse');
  return { account, user };
}

const bytes = (text: string) => Buffer.from(text);

test('the first sign-in on two computers at once ends with one sync key', async () => {
  const server = new FakeAppwrite();
  const { account, user } = await signedIn(server);
  const [first, second] = await Promise.all([accountRootKey(account, user.id), accountRootKey(account, user.id)]);
  assert.deepEqual(first, second);
  assert.equal(first.length, 32);
  assert.deepEqual(await accountRootKey(account, user.id), first);
});

test('another account cannot plant or squat a sync key', async () => {
  const server = new FakeAppwrite();
  const victim = await signedIn(server);
  const intruder = await signedIn(server, 'mallory@example.com');
  server.rowTime = new Date(1_800_000_000_000 - 3_600_000).toISOString();
  const planted = await intruder.account.request('POST', '/tablesdb/sync/tables/keys/rows', { rowId: victim.user.id, data: { rootKey: Buffer.alloc(32, 7).toString('base64') }, permissions: [`read("user:${intruder.user.id}")`] });
  assert.equal(planted.status, 201, 'the old key id was the victim\'s user id, free for anyone to take');
  const everyone = await intruder.account.request('POST', '/tablesdb/sync/tables/keys/rows', { rowId: 'unique()', data: { owner: victim.user.id, rootKey: Buffer.alloc(32, 5).toString('base64') }, permissions: ['read("any")', `read("user:${intruder.user.id}")`] });
  assert.equal(everyone.status, 201, 'anyone can publish a key every account reads, older than the victim\'s first');
  const users = await intruder.account.request('POST', '/tablesdb/sync/tables/keys/rows', { rowId: 'unique()', data: { owner: victim.user.id, rootKey: Buffer.alloc(32, 6).toString('base64') }, permissions: ['read("users")'] });
  assert.equal(users.status, 201);
  server.rowTime = new Date(1_800_000_000_000).toISOString();
  const shared = intruder.account.request('POST', '/tablesdb/sync/tables/keys/rows', { rowId: 'unique()', data: { rootKey: Buffer.alloc(32, 9).toString('base64') }, permissions: [`read("user:${victim.user.id}")`] });
  await assert.rejects(shared, AccountAuthError, 'nobody can make a row the victim reads');
  const key = await accountRootKey(victim.account, victim.user.id);
  for (const planted of [5, 6, 7]) assert.notDeepEqual(key, Buffer.alloc(32, planted), 'a row anyone else can read is never the key');
  assert.deepEqual(await accountRootKey(victim.account, victim.user.id), key);
});

test('a password reset emails a link to the reset page, and says the same for an unknown email', async () => {
  const server = new FakeAppwrite();
  server.addUser('ada@example.com', 'correct horse');
  const office = await computer(server, 'Office PC', []);
  assert.equal(office.view().canResetPassword, true);
  await office.service.handle('sync.sendPasswordReset', { email: 'ada@example.com' });
  await office.service.handle('sync.sendPasswordReset', { email: 'nobody@example.com' });
  assert.deepEqual(server.recoveryMails, [{ email: 'ada@example.com', url: FAKE_ACCOUNT_ENDPOINT.resetUrl }]);
  assert.equal(office.view().error, null);
});

test('a flood of planted key rows cannot hide the account\'s own key', async () => {
  const server = new FakeAppwrite();
  const victim = await signedIn(server);
  const key = await accountRootKey(victim.account, victim.user.id);
  const intruder = await signedIn(server, 'mallory@example.com');
  server.rowTime = new Date(1_800_000_000_000 - 3_600_000).toISOString();
  for (let index = 0; index < 150; index++) {
    const reply = await intruder.account.request('POST', '/tablesdb/sync/tables/keys/rows', { rowId: 'unique()', data: { owner: victim.user.id, rootKey: Buffer.alloc(32, index % 250).toString('base64') }, permissions: ['read("any")'] });
    assert.equal(reply.status, 201);
  }
  const keys = server.rows('keys');
  const own = [...keys.entries()].find(([, row]) => row.readers.includes(`read("user:${victim.user.id}")`))!;
  keys.delete(own[0]);
  keys.set(own[0], own[1]);
  assert.deepEqual(await accountRootKey(victim.account, victim.user.id), key, 'the own key sits behind 150 older public rows and is still found');
});

test('rows planted after the account\'s key cost its lookup nothing', async () => {
  const server = new FakeAppwrite();
  const victim = await signedIn(server);
  server.rowTime = new Date(1_800_000_000_000 - 3_600_000).toISOString();
  const key = await accountRootKey(victim.account, victim.user.id);
  server.rowTime = new Date(1_800_000_000_000).toISOString();
  const intruder = await signedIn(server, 'mallory@example.com');
  for (let index = 0; index < 250; index++) await intruder.account.request('POST', '/tablesdb/sync/tables/keys/rows', { rowId: 'unique()', data: { owner: victim.user.id, rootKey: Buffer.alloc(32, 1).toString('base64') }, permissions: ['read("any")'] });
  const before = server.requests.length;
  assert.deepEqual(await accountRootKey(victim.account, victim.user.id), key);
  assert.equal(server.requests.length - before, 1, 'one page, the first row');
});

test('a commit lands only on the head it was based on, and reads give back what was written', async () => {
  const server = new FakeAppwrite();
  const { account, user } = await signedIn(server);
  const key = await accountRootKey(account, user.id);
  const office = new AccountRemote(account, user.id, key);
  const laptop = new AccountRemote(account, user.id, key);
  assert.equal(await office.head(), null);
  const first = await office.commit(null, new Map([['manifest', bytes('m1')], ['objects/ab/cdef', bytes('object one')]]));
  assert.ok(first);
  assert.equal(await laptop.head(), first);
  assert.deepEqual(await laptop.read(first, ['manifest', 'objects/ab/cdef', 'objects/00/none']), new Map([
    ['manifest', bytes('m1')], ['objects/ab/cdef', bytes('object one')], ['objects/00/none', null],
  ]));
  assert.equal(await laptop.commit(null, new Map([['manifest', bytes('stale')]])), null, 'a stale parent is refused');
  const [left, right] = await Promise.all([
    office.commit(first, new Map([['manifest', bytes('office')]])),
    laptop.commit(first, new Map([['manifest', bytes('laptop')]])),
  ]);
  assert.equal([left, right].filter(Boolean).length, 1, 'of two commits on one parent, one lands');
  const head = (await office.head())!;
  assert.equal((await office.read(head, ['objects/ab/cdef'])).get('objects/ab/cdef')?.toString(), 'object one', 'unchanged files carry over');
});

test('a commit retried after the write limit uploads only the objects still missing', async () => {
  const server = new FakeAppwrite();
  const { account, user } = await signedIn(server);
  const remote = new AccountRemote(account, user.id, await accountRootKey(account, user.id));
  const writes = new Map([['manifest', bytes('m1')], ...Array.from({ length: 150 }, (_, index) => [`objects/bb/${index}`, bytes(`v${index}`)] as [string, Buffer])]);
  server.writeLimit = 100;
  await assert.rejects(remote.commit(null, writes), /wait until/);
  assert.equal(server.rows('objects').size, 100);
  server.writeLimit = Infinity;
  const before = server.requests.length;
  assert.ok(await remote.commit(null, writes));
  const posts = server.requests.slice(before).filter((request) => request.startsWith('POST'));
  assert.equal(posts.length, 51, 'the 50 missing objects and the commit');
  assert.equal(server.rows('objects').size, 150);
});

test('prune deletes only old objects the head does not name, a batch at a time', async () => {
  const server = new FakeAppwrite();
  const { account, user } = await signedIn(server);
  const remote = new AccountRemote(account, user.id, await accountRootKey(account, user.id));
  server.rowTime = new Date(1_800_000_000_000 - 7 * 3_600_000).toISOString();
  const orphans = new Map(Array.from({ length: 130 }, (_, index) => [`objects/cc/${index}`, bytes(`old${index}`)] as [string, Buffer]));
  server.writeLimit = 130;
  await assert.rejects(remote.commit(null, orphans), /wait until/);
  server.writeLimit = Infinity;
  const live = new Map([['manifest', bytes('m1')], ['objects/aa/kept-old', bytes('k')]]);
  const head = await remote.commit(null, live);
  assert.ok(head);
  server.rowTime = new Date(1_800_000_000_000).toISOString();
  const inFlight = await account.request('POST', '/tablesdb/sync/tables/objects/rows', { rowId: 'oinflight', data: { owner: user.id, data: 'Zg==' }, permissions: [`read("user:${user.id}")`, `delete("user:${user.id}")`] });
  assert.equal(inFlight.status, 201, 'another computer\'s upload, not committed yet');
  assert.equal(server.rows('objects').size, 132);
  const keep = new Set(['objects/aa/kept-old']);
  assert.deepEqual(await remote.prune(head!, keep, 100), { deleted: 100, hasMore: true });
  assert.deepEqual(await remote.prune(head!, keep, 100), { deleted: 30, hasMore: false });
  assert.equal(server.rows('objects').size, 2, 'the named object and the recent upload stay');
  assert.deepEqual(await remote.prune('elsewhere-9', keep, 100), { deleted: 0, hasMore: true }, 'a stale head prunes nothing');
});

test('replaced objects and old commits are swept, and a read that loses an object to a newer commit is read again', async () => {
  const server = new FakeAppwrite();
  const { account, user } = await signedIn(server);
  const remote = new AccountRemote(account, user.id, await accountRootKey(account, user.id));
  let head = await remote.commit(null, new Map([['manifest', bytes('m0')], ['objects/aa/0', bytes('v0')]]));
  for (let index = 1; index <= 8; index++) {
    head = await remote.commit(head, new Map([['manifest', bytes(`m${index}`)], [`objects/aa/${index}`, bytes(`v${index}`)], [`objects/aa/${index - 1}`, null]]));
  }
  assert.equal(server.rows('objects').size, 1, 'only the live object is left');
  assert.equal(server.rows('commits').size, 5, 'the newest five commits are kept');
  const newer = await remote.commit(head, new Map([['manifest', bytes('m9')], ['objects/aa/9', bytes('v9')], ['objects/aa/8', null]]));
  assert.ok(newer);
  await assert.rejects(remote.read(head!, ['objects/aa/8']), AccountSyncChangedError, 'a reader still on the old head reads again');
  assert.equal((await remote.read(newer, ['objects/aa/8'])).get('objects/aa/8'), null, 'on the current head a missing object is just missing');
});

test('one account cannot read or overwrite another account\'s sync data', async () => {
  const server = new FakeAppwrite();
  const ada = await signedIn(server, 'ada@example.com');
  const bob = await signedIn(server, 'bob@example.com');
  const adaKey = await accountRootKey(ada.account, ada.user.id);
  const adaRemote = new AccountRemote(ada.account, ada.user.id, adaKey);
  const commit = await adaRemote.commit(null, new Map([['manifest', bytes('private')]]));
  const thief = new AccountRemote(bob.account, bob.user.id, adaKey);
  assert.equal(await thief.head(), null);
  await assert.rejects(thief.read(commit!, ['manifest']), AccountSyncChangedError);
  assert.notDeepEqual(await accountRootKey(bob.account, bob.user.id), adaKey);
  assert.equal((await ada.account.request('GET', `/tablesdb/sync/tables/keys/rows/${bob.user.id}`)).status, 404);
});

test('a wrong password says so, and an ended session asks to sign in again', async () => {
  const server = new FakeAppwrite();
  server.addUser('ada@example.com', 'correct horse');
  let session: string | null = null;
  const account = new OpenTermAccount({ endpoint: FAKE_ACCOUNT_ENDPOINT, fetch: server.fetch, load: () => session, save: async (value) => { session = value; } });
  await assert.rejects(account.signIn('ada@example.com', 'wrong'), /do not match/);
  await assert.rejects(account.signUp('Ada', 'ada@example.com', 'another one'), /already uses that email/);
  await account.signIn('ada@example.com', 'correct horse');
  server.endSessions();
  await assert.rejects(account.user(), /sign-in ended/);
  assert.equal(account.isSignedIn, false);
});

test('signing in with Google goes through the browser and back to this computer', async () => {
  const server = new FakeAppwrite();
  let session: string | null = null;
  const account = new OpenTermAccount({ endpoint: FAKE_ACCOUNT_ENDPOINT, fetch: server.fetch, load: () => session, save: async (value) => { session = value; } });
  const user = await account.signInWithGoogle(async (url) => {
    const start = new URL(url);
    assert.equal(start.pathname, '/v1/account/tokens/oauth2/google');
    assert.equal(start.searchParams.get('project'), 'openterm');
    const success = new URL(start.searchParams.get('success')!);
    assert.equal(success.hostname, '127.0.0.1');
    const forged = server.googleToken('mallory@example.com');
    const guessed = await fetch(`http://127.0.0.1:${success.port}/done?${new URLSearchParams(forged)}`);
    assert.equal(guessed.status, 404, 'a page that does not know the sign-in path cannot finish it');
    const { userId, secret } = server.googleToken('ada@gmail.com');
    const page = await fetch(`${success.href}?${new URLSearchParams({ userId, secret })}`);
    assert.match(await page.text(), /Signed in to OpenTerm/);
  }, new AbortController().signal);
  assert.equal(user.email, 'ada@gmail.com');
  assert.equal(account.isSignedIn, true);
});

async function computer(server: FakeAppwrite, name: string, sources: readonly SyncSource[], { folder, hasOlderRecords, isJoinMerged, left }: { readonly folder?: string; readonly left?: LeftSources; readonly isJoinMerged?: boolean; readonly hasOlderRecords?: boolean } = {}) {
  const dir = folder ?? await fs.mkdtemp(path.join(os.tmpdir(), 'openterm-account-sync-'));
  const timers = new FakeTimers();
  const views: SyncView[] = [];
  const service = new SyncService({
    dir, fetch: server.fetch, cipher, platform: 'linux', appVersion: '0.12.0', deviceName: name, send: (view) => views.push(view), journal: () => undefined,
    openExternal: async () => undefined, now: () => 1_800_000_000_000 + timers.time, timers, pause: async () => undefined, sources: () => sources, left, isJoinMerged, hasOlderRecords, account: FAKE_ACCOUNT_ENDPOINT,
  });
  await service.init();
  const tick = async (ms = 0) => {
    await timers.advance(ms);
    for (let round = 0; round < 20; round++) {
      await until(() => service.view().status !== 'syncing');
      if (!timers.hasDue()) break;
      await timers.advance(0);
    }
  };
  return { dir, service, tick, views, timers, view: () => service.view() };
}

test('two computers signed in to one OpenTerm account sync, and passwords never leave either', async () => {
  const server = new FakeAppwrite();
  const officeCharts = new MemorySource('chart');
  officeCharts.data = { c1: { symbol: 'OPENTERM:XAUUSD' } };
  const officeSecrets = new MemorySource('accountSecret');
  officeSecrets.data = { 'wss://broker.example/terminal|1': { secret: 'Broker-Passw0rd-9381', savedAt: 1 } };
  const office = await computer(server, 'Office PC', [officeCharts, officeSecrets]);
  assert.equal(office.view().canUseAccount, true);
  await office.service.handle('sync.signUp', { name: 'Ada', email: 'ada@example.com', password: 'correct horse' });
  assert.deepEqual([office.view().phase, office.view().backend, office.view().repository], ['on', 'account', 'ada@example.com']);
  await office.tick();
  assert.equal(office.view().status, 'idle');
  await assert.rejects(office.service.handle('sync.setSharing', { isSecretsSynced: true, isIdentitySynced: false }), /never go to the OpenTerm server/);
  await assert.rejects(office.service.handle('sync.newRecoveryCode', {}), /no recovery code/);

  const laptopCharts = new MemorySource('chart');
  const laptopSecrets = new MemorySource('accountSecret');
  const laptop = await computer(server, 'Laptop', [laptopCharts, laptopSecrets]);
  await laptop.service.handle('sync.signIn', { email: 'ada@example.com', password: 'correct horse' });
  await laptop.tick();
  assert.equal(laptop.view().attention?.reason, 'join', 'joining synced layouts asks first, as with GitHub');
  await laptop.service.handle('sync.resolve', { choice: 'useSynced' });
  await laptop.tick();
  assert.deepEqual(laptopCharts.data, officeCharts.data);
  assert.deepEqual(laptopSecrets.data, {});
  const stored = JSON.stringify([...server.tables.values()].flatMap((rows) => [...rows.values()].map((row) => row.data)));
  assert.equal(stored.includes('Broker-Passw0rd-9381'), false);
  assert.equal(stored.includes('OPENTERM:XAUUSD'), false, 'the server holds only encrypted data');

  server.endSessions();
  await laptop.service.handle('sync.syncNow', {});
  await laptop.tick();
  assert.equal(laptop.view().attention?.reason, 'reconnect');
  await assert.rejects(laptop.service.handle('sync.signIn', { email: 'bob@example.com', password: 'whatever!' }), /do not match/);
  await laptop.service.handle('sync.signIn', { email: 'ada@example.com', password: 'correct horse' });
  await laptop.tick();
  assert.equal(laptop.view().attention, null);
  assert.equal(laptop.view().status, 'idle');

  const sessions = () => [...server.sessions.values()].filter((owner) => !owner.startsWith('token:')).length;
  assert.equal(sessions(), 1);
  await laptop.service.handle('sync.disconnect', {});
  assert.deepEqual([laptop.view().phase, laptop.view().backend], ['off', null]);
  assert.equal(sessions(), 0, 'stopping sync signs this computer out');
});

test('without an account server, sync offers no account sign-in', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'openterm-account-sync-'));
  const service = new SyncService({
    dir, fetch: async () => { throw new Error('no network in this test'); }, cipher, platform: 'linux', appVersion: '0.12.0', deviceName: 'PC',
    send: () => undefined, journal: () => undefined, openExternal: async () => undefined,
  });
  await service.init();
  assert.equal(service.view().canUseAccount, false);
  await assert.rejects(service.handle('sync.signIn', { email: 'ada@example.com', password: 'correct horse' }), /no account server/);
});

test('a first upload past the server\'s write limit shows its progress, waits, and ignores Sync now meanwhile', async () => {
  const server = new FakeAppwrite();
  const charts = new MemorySource('chart');
  charts.data = Object.fromEntries(Array.from({ length: 60 }, (_, index) => [`c${index}`, { symbol: `OPENTERM:S${index}` }]));
  const office = await computer(server, 'Office PC', [charts]);
  server.writeLimit = 40;
  await office.service.handle('sync.signUp', { name: 'Ada', email: 'ada@example.com', password: 'correct horse' });
  await office.tick();
  assert.equal(office.view().status, 'waiting');
  assert.deepEqual(office.view().progress, { direction: 'upload', done: 39, total: 60 }, 'the key row took one write');
  assert.ok(office.views.some((view) => view.progress && view.progress.done < 39), 'progress was shown along the way');
  const before = server.requests.length;
  await office.service.handle('sync.syncNow', {});
  await office.tick();
  assert.equal(server.requests.length, before, 'Sync now during the wait sends nothing');
  assert.equal(office.view().status, 'waiting');
  server.writeLimit = Infinity;
  const owner = [...server.users.values()][0].id;
  server.rows('objects').set('oorphan', { id: 'oorphan', readers: [`read("user:${owner}")`], createdAt: new Date(1_800_000_000_000 - 7 * 3_600_000).toISOString(), data: { owner, data: 'Zg==' } });
  await office.tick(61_000);
  assert.equal(office.view().status, 'idle');
  assert.equal(office.view().progress, null);
  await office.tick();
  assert.equal(server.rows('objects').size, 60, 'the finished sync pruned the orphan and kept every named object');
  assert.ok(!server.rows('objects').has('oorphan'));
});


test('a tab hands sync to another one with its last edit recorded, and stops for good', async () => {
  const server = new FakeAppwrite();
  server.addUser('ada@example.com', 'correct horse');
  const [first, second] = [new MemorySource('chartDrawings'), new MemorySource('chartDrawings')];
  first.data = { c1: { d1: 'line' } };
  const opened = structuredClone(first.data);
  const front = await computer(server, 'A browser', [first]);
  await front.service.handle('sync.signIn', { email: 'ada@example.com', password: 'correct horse' });
  await front.tick();
  first.data = { c1: { d1: 'moved', d2: 'new' } };
  assert.equal(await front.service.handOver(), true);
  const sent = server.requests.length;
  await front.service.flush();
  await front.tick(60_000);
  assert.equal(server.requests.length, sent, 'nothing more leaves the tab that handed over');

  second.data = { c1: { d1: 'line', d3: 'made while waiting' } };
  const left: LeftSources = { snapshots: new Map([['chartDrawings', opened]]) };
  const back = await computer(server, 'A browser', [second], { folder: front.dir, left });
  assert.equal(back.view().phase, 'on', 'the other tab is signed in already');
  await back.tick();
  assert.deepEqual(second.data, { c1: { d1: 'moved', d2: 'new', d3: 'made while waiting' } });
  assert.equal(back.view().attention, null);
});

test('a phone that signs in merges at once: the synced drawing stays, and its own are added', async () => {
  const server = new FakeAppwrite();
  server.addUser('ada@example.com', 'correct horse');
  const [desktop, phone] = [new MemorySource('symbolDrawings'), new MemorySource('symbolDrawings')];
  desktop.data = { XAUUSD: { d1: 'desktop' } };
  phone.data = { XAUUSD: { d1: 'phone', d2: 'phone only' } };
  const office = await computer(server, 'Office PC', [desktop]);
  await office.service.handle('sync.signIn', { email: 'ada@example.com', password: 'correct horse' });
  await office.tick();
  const pocket = await computer(server, 'A phone', [phone], { isJoinMerged: true });
  await pocket.service.handle('sync.signIn', { email: 'ada@example.com', password: 'correct horse' });
  await pocket.tick();
  assert.equal(pocket.view().attention, null);
  assert.deepEqual(phone.data, { XAUUSD: { d1: 'desktop', d2: 'phone only' } });
});

test('a phone that held another account asks before it adds what is left of it to this one', async () => {
  const server = new FakeAppwrite();
  for (const name of ['ada', 'grace']) server.addUser(`${name}@example.com`, 'correct horse');
  const signIn = (name: string) => ['sync.signIn', { email: `${name}@example.com`, password: 'correct horse' }] as const;
  for (const name of ['ada', 'grace']) {
    const source = new MemorySource('symbolDrawings');
    source.data = { XAUUSD: { [name]: 'drawn' } };
    const office = await computer(server, `Office of ${name}`, [source]);
    await office.service.handle(...signIn(name));
    await office.tick();
  }
  const pocket = await computer(server, 'A phone', [new MemorySource('symbolDrawings')], { isJoinMerged: true });
  await pocket.service.handle(...signIn('ada'));
  await pocket.tick();
  const adas = pocket.service.group;
  await pocket.service.handle('sync.disconnect', {});
  assert.equal(pocket.service.group, '');
  await pocket.service.handle(...signIn('ada'));
  await pocket.tick();
  assert.equal(pocket.view().attention, null, 'the same account again is no question');
  assert.equal(pocket.service.group, adas);
  await pocket.service.handle('sync.disconnect', {});
  await pocket.service.handle(...signIn('grace'));
  assert.equal(pocket.view().attention?.reason, 'join');
  assert.notEqual(pocket.service.group, adas);
  await pocket.service.handle('sync.disconnect', {});
  await pocket.service.handle(...signIn('grace'));
  assert.equal(pocket.view().attention?.reason, 'join', 'signing out without an answer is not one');
  server.isOffline = true;
  await pocket.service.handle('sync.resolve', { choice: 'useSynced' });
  await pocket.tick();
  server.isOffline = false;
  await pocket.service.handle('sync.disconnect', {});
  await pocket.service.handle(...signIn('grace'));
  assert.equal(pocket.view().attention?.reason, 'join', 'nor is an answer that never took effect');

  const older = await computer(server, 'A phone from before', [new MemorySource('symbolDrawings')], { isJoinMerged: true, hasOlderRecords: true });
  await older.service.handle(...signIn('grace'));
  assert.equal(older.view().attention?.reason, 'join', 'whose records it holds is not known');
});
