import { createHmac, randomBytes } from 'node:crypto';
import type { SyncProgress } from '../shared/sync';
import { AccountRequestError, type OpenTermAccount } from './openterm-account';
import type { SyncPruneResult, SyncRemote } from './sync-engine';

const KEEP_COMMITS = 5;
const PAGE = 100;
const ROOT_KEY_BYTES = 32;
// Smaller transfers finish in a few seconds, too fast for a progress bar to help.
const MIN_REPORTED = 20;
// An object younger than this may belong to a push another computer is still making.
const PRUNE_AGE_MS = 6 * 3_600_000;
const rows = (table: string) => `/tablesdb/sync/tables/${table}/rows`;

export class AccountSyncChangedError extends Error {
  constructor() { super('The synced data changed while it was being read. It will be read again.'); }
}

const query = (method: string, attribute?: string, values?: readonly unknown[]) => JSON.stringify({ method, ...(attribute ? { attribute } : {}), ...(values ? { values } : {}) });

const withQueries = (path: string, queries: readonly string[]) => `${path}?${queries.map((item) => `queries[]=${encodeURIComponent(item)}`).join('&')}`;

const ownRow = (userId: string) => [`read("user:${userId}")`, `delete("user:${userId}")`];

const isObjectPath = (path: string) => path.startsWith('objects/');

const isOnlyFor = (row: Record<string, unknown>, userId: string) => {
  const permissions = row.$permissions;
  const roleOf = (permission: unknown) => typeof permission === 'string' ? /^[a-z]+\("([^"]*)"\)$/.exec(permission)?.[1] : undefined;
  return Array.isArray(permissions) && permissions.includes(`read("user:${userId}")`) && permissions.every((permission) => roleOf(permission) === `user:${userId}`);
};

// The sync key of an OpenTerm account is the oldest key row whose permissions name this user and
// nobody else. Anyone can make a row everyone reads (read("any"), read("users")), so a row is only
// trusted when no other role is on it: nobody can grant a role of someone else's. Row ids are the
// server's own, so nothing can be squatted. Two computers signing in for the first time at once each
// create a row, then both settle on the older one.
export async function accountRootKey(account: OpenTermAccount, userId: string): Promise<Buffer> {
  // Oldest first, stopping at the first trusted row: rows planted with this owner cost a page only
  // when they are older than the account's key, which needs its id before its first sign-in.
  const oldest = async () => {
    let cursor: string | null = null;
    for (;;) {
      const page = [query('equal', 'owner', [userId]), query('orderAsc', '$createdAt'), query('orderAsc', '$id'), query('limit', undefined, [PAGE]), ...(cursor ? [query('cursorAfter', undefined, [cursor])] : [])];
      const reply = await account.request('GET', withQueries(rows('keys'), page));
      if (reply.status !== 200) throw new AccountRequestError(reply.status, String(reply.body.type ?? ''), `The OpenTerm server answered ${reply.status} for the sync key.`);
      const found = (reply.body.rows as Record<string, unknown>[] | undefined) ?? [];
      const trusted = found.find((row) => typeof row.rootKey === 'string' && isOnlyFor(row, userId));
      if (trusted) return Buffer.from(String(trusted.rootKey), 'base64');
      const last = found.length === PAGE ? String(found[found.length - 1].$id) : null;
      if (!last || last === cursor) return null;
      cursor = last;
    }
  };
  const found = await oldest();
  if (found) return found;
  const created = await account.request('POST', rows('keys'), { rowId: 'unique()', data: { owner: userId, rootKey: randomBytes(ROOT_KEY_BYTES).toString('base64') }, permissions: [`read("user:${userId}")`] });
  if (created.status !== 201) throw new AccountRequestError(created.status, String(created.body.type ?? ''), `The OpenTerm server answered ${created.status} when making the sync key.`);
  const settled = await oldest();
  if (!settled) throw new AccountRequestError(404, 'key', 'The sync key of this account could not be read.');
  return settled;
}

// A stable group id for the manifest's context, from the account rather than a repository.
export const accountGroupId = (userId: string) => createHmac('sha256', 'openterm-account-group').update(userId).digest().readUIntBE(0, 6);

// Sync data of one OpenTerm account. Content-addressed objects are rows of their own; every other
// path (the manifest) travels in the commit row. A commit is the row for the next generation:
// creating an id that exists fails, so of two computers committing on one parent only one lands.
// Row ids come from the sync key, so nobody can create them ahead of the account that owns them.
export class AccountRemote implements SyncRemote {
  private readonly prefix: string;
  private readonly idKey: Buffer;

  constructor(private readonly account: OpenTermAccount, private readonly userId: string, rootKey: Buffer, private readonly onProgress: (progress: SyncProgress) => void = () => undefined) {
    this.idKey = createHmac('sha256', rootKey).update('openterm-account-row-ids').digest();
    this.prefix = createHmac('sha256', this.idKey).update('commits').digest('hex').slice(0, 20);
  }

  serverNow(): number {
    return this.account.serverNow;
  }

  async head(): Promise<string | null> {
    return (await this.commits([query('orderDesc', 'generation'), query('limit', undefined, [1])]))[0]?.id ?? null;
  }

  async read(commit: string, paths: readonly string[]): Promise<ReadonlyMap<string, Buffer | null>> {
    const result = new Map<string, Buffer | null>();
    const others = paths.filter((path) => !isObjectPath(path));
    if (others.length) {
      const files = await this.files(commit);
      if (!files) throw new AccountSyncChangedError();
      for (const path of others) result.set(path, path in files ? Buffer.from(files[path], 'base64') : null);
    }
    const objects = paths.filter(isObjectPath);
    const byId = new Map(objects.map((path) => [this.objectId(path), path]));
    for (let start = 0; start < objects.length; start += PAGE) {
      const ids = [...byId.keys()].slice(start, start + PAGE);
      const reply = await this.account.request('GET', withQueries(rows('objects'), [query('equal', '$id', ids), query('select', undefined, ['$id', 'data']), query('limit', undefined, [PAGE])]));
      this.check(reply.status, reply.body, 'objects');
      for (const row of (reply.body.rows as Record<string, unknown>[] | undefined) ?? []) {
        const path = byId.get(String(row.$id));
        if (path && typeof row.data === 'string') result.set(path, Buffer.from(row.data, 'base64'));
      }
      this.report('download', Math.min(start + PAGE, objects.length), objects.length);
    }
    // An object gone missing was deleted by a newer commit while this one was being read.
    const missing = objects.filter((path) => !result.has(path));
    if (missing.length && await this.head() !== commit) throw new AccountSyncChangedError();
    for (const path of missing) result.set(path, null);
    return result;
  }

  async commit(parent: string | null, writes: ReadonlyMap<string, Buffer | null>): Promise<string | null> {
    if (await this.head() !== parent) return null;
    const parentFiles = parent ? await this.files(parent) : {};
    if (!parentFiles) return null;
    const files: Record<string, string> = { ...parentFiles };
    const generation = (parent ? Number(parent.slice(this.prefix.length + 1)) : 0) + 1;
    const removed: string[] = [];
    const added = new Map<string, Buffer>();
    for (const [path, content] of writes) {
      if (!isObjectPath(path)) {
        if (content) files[path] = content.toString('base64');
        else delete files[path];
      } else if (!content) removed.push(path);
      else added.set(this.objectId(path), content);
    }
    const stored = await this.existing([...added.keys()]);
    let done = stored.size;
    this.report('upload', done, added.size);
    for (const [rowId, content] of added) {
      if (stored.has(rowId)) continue;
      await this.create('objects', rowId, { owner: this.userId, data: content.toString('base64') });
      this.report('upload', ++done, added.size);
    }
    const id = `${this.prefix}-${generation}`;
    if (!await this.create('commits', id, { owner: this.userId, generation, files: JSON.stringify(files) })) return null;
    await this.sweep(removed, generation);
    return id;
  }

  // Objects no commit will name: left by pushes that never landed (a computer that quit part-way,
  // or an upload that sealed its records afresh after a pause, before 2026-12-14).
  async prune(head: string, keep: ReadonlySet<string>, limit: number): Promise<SyncPruneResult> {
    if (await this.head() !== head) return { deleted: 0, hasMore: true };
    const kept = new Set([...keep].map((path) => this.objectId(path)));
    const before = new Date(this.serverNow() - PRUNE_AGE_MS).toISOString();
    const unused: string[] = [];
    let cursor: string | null = null;
    while (unused.length <= limit) {
      const page = [query('equal', 'owner', [this.userId]), query('lessThan', '$createdAt', [before]), query('select', undefined, ['$id']), query('limit', undefined, [PAGE])];
      const reply = await this.account.request('GET', withQueries(rows('objects'), cursor ? [...page, query('cursorAfter', undefined, [cursor])] : page));
      this.check(reply.status, reply.body, 'objects');
      const ids = ((reply.body.rows as Record<string, unknown>[] | undefined) ?? []).map((row) => String(row.$id));
      unused.push(...ids.filter((id) => !kept.has(id)));
      if (ids.length < PAGE) break;
      cursor = ids[ids.length - 1];
    }
    const doomed = unused.slice(0, limit);
    for (const id of doomed) {
      const reply = await this.account.request('DELETE', `${rows('objects')}/${id}`);
      if (reply.status !== 404) this.check(reply.status, reply.body, 'an unused object');
    }
    return { deleted: doomed.length, hasMore: unused.length > limit };
  }

  // Objects a commit that waited out the server's write limit already uploaded. Asking costs one read
  // per hundred, where sending them again would spend the next minute's writes on them.
  private async existing(ids: readonly string[]): Promise<Set<string>> {
    const found = new Set<string>();
    for (let start = 0; start < ids.length; start += PAGE) {
      const reply = await this.account.request('GET', withQueries(rows('objects'), [query('equal', '$id', ids.slice(start, start + PAGE)), query('select', undefined, ['$id']), query('limit', undefined, [PAGE])]));
      this.check(reply.status, reply.body, 'objects');
      for (const row of (reply.body.rows as Record<string, unknown>[] | undefined) ?? []) found.add(String(row.$id));
    }
    return found;
  }

  private report(direction: SyncProgress['direction'], done: number, total: number): void {
    if (total >= MIN_REPORTED) this.onProgress({ direction, done, total });
  }

  private objectId(path: string): string {
    return `o${createHmac('sha256', this.idKey).update(path).digest('hex').slice(0, 35)}`;
  }

  private async commits(queries: readonly string[]): Promise<{ id: string; generation: number }[]> {
    const reply = await this.account.request('GET', withQueries(rows('commits'), [query('equal', 'owner', [this.userId]), query('select', undefined, ['$id', 'generation']), ...queries]));
    this.check(reply.status, reply.body, 'commits');
    return ((reply.body.rows as Record<string, unknown>[] | undefined) ?? [])
      .filter((row) => String(row.$id).startsWith(`${this.prefix}-`))
      .map((row) => ({ id: String(row.$id), generation: Number(row.generation) }));
  }

  private async files(commit: string): Promise<Record<string, string> | null> {
    const reply = await this.account.request('GET', `${rows('commits')}/${encodeURIComponent(commit)}`);
    if (reply.status === 404) return null;
    this.check(reply.status, reply.body, 'a commit');
    try { return JSON.parse(String(reply.body.files)) as Record<string, string>; }
    catch { throw new AccountRequestError(reply.status, 'damaged', 'The synced data on the OpenTerm server is damaged.'); }
  }

  // False when the row exists. Objects are content-addressed, so an existing one is the same object.
  private async create(table: string, rowId: string, data: Record<string, unknown>): Promise<boolean> {
    const reply = await this.account.request('POST', rows(table), { rowId, data, permissions: ownRow(this.userId) });
    if (reply.status === 409) return false;
    this.check(reply.status, reply.body, table);
    return true;
  }

  // Replaced objects and old commits go once the new commit stands. Best effort: a row left behind
  // costs space, never correctness, and the next commit tries the old commits again.
  private async sweep(removed: readonly string[], generation: number): Promise<void> {
    const stale = await this.commits([query('lessThan', 'generation', [generation - KEEP_COMMITS + 1]), query('limit', undefined, [PAGE])]).catch(() => []);
    const deletions = [...removed.map((path) => `${rows('objects')}/${this.objectId(path)}`), ...stale.map((commit) => `${rows('commits')}/${commit.id}`)];
    for (const path of deletions) await this.account.request('DELETE', path).catch(() => undefined);
  }

  private check(status: number, body: Record<string, unknown>, what: string): void {
    if (status < 200 || status >= 300) throw new AccountRequestError(status, String(body.type ?? ''), `The OpenTerm server answered ${status} for ${what}.`);
  }
}
