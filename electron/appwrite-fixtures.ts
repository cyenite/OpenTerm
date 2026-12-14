import { randomBytes } from 'node:crypto';
import type { Fetch } from './github-auth';
import type { AccountEndpoint } from './shipped-endpoints';

export const FAKE_ACCOUNT_ENDPOINT: AccountEndpoint = { url: 'https://accounts.test/v1', projectId: 'openterm', resetUrl: 'https://accounts.test/reset' };

interface FakeUser {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly password: string;
}

interface FakeRow {
  readonly id: string;
  readonly readers: readonly string[];
  readonly createdAt: string;
  readonly data: Record<string, unknown>;
}

interface Query {
  readonly method: string;
  readonly attribute?: string;
  readonly values?: readonly unknown[];
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', date: new Date(1_800_000_000_000).toUTCString(), ...headers } });

const failure = (status: number, type: string) => json(status, { message: type, code: status, type });

// The parts of an Appwrite 1.9 server that OpenTerm accounts and account sync use: email sign-up
// and sign-in, Google tokens, fallback-cookie sessions, and table rows readable only by the user
// named in their permissions. Ids are unique per table, so creating one twice answers 409.
export class FakeAppwrite {
  readonly requests: string[] = [];
  readonly users = new Map<string, FakeUser>();
  readonly sessions = new Map<string, string>();
  readonly recoveryMails: { readonly email: string; readonly url: string }[] = [];
  readonly tables = new Map<string, Map<string, FakeRow>>();
  isOffline = false;
  // Row writes allowed before the server answers 429, like Appwrite's abuse limit.
  writeLimit = Infinity;
  // The $createdAt given to rows created from now on.
  rowTime = new Date(1_800_000_000_000).toISOString();

  readonly fetch: Fetch = async (url, init) => {
    const method = init?.method ?? 'GET';
    const address = new URL(url);
    this.requests.push(`${method} ${address.pathname}`);
    if (this.isOffline) throw new TypeError('fetch failed');
    const headers = new Headers(init?.headers);
    if (headers.get('x-appwrite-project') !== FAKE_ACCOUNT_ENDPOINT.projectId) return failure(404, 'project_not_found');
    const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {};
    const cookies = headers.get('x-fallback-cookies');
    const userId = cookies ? this.sessions.get(String((JSON.parse(cookies) as Record<string, string>).a_session_openterm)) ?? null : null;
    const path = address.pathname.replace(/^\/v1/, '');
    return this.answer(method, path, address.searchParams, body, userId);
  };

  addUser(email: string, password: string, name = ''): FakeUser {
    const user = { id: randomBytes(10).toString('hex'), name, email, password };
    this.users.set(user.id, user);
    return user;
  }

  // What Google sign-in hands back after the browser round trip.
  googleToken(email: string): { userId: string; secret: string } {
    const user = [...this.users.values()].find((item) => item.email === email) ?? this.addUser(email, randomBytes(8).toString('hex'));
    const secret = `token-${randomBytes(6).toString('hex')}`;
    this.sessions.set(secret, `token:${user.id}`);
    return { userId: user.id, secret };
  }

  endSessions(): void {
    for (const [secret, owner] of this.sessions) if (!owner.startsWith('token:')) this.sessions.delete(secret);
  }

  rows(table: string): Map<string, FakeRow> {
    let rows = this.tables.get(table);
    if (!rows) this.tables.set(table, rows = new Map());
    return rows;
  }

  private session(userId: string): Response {
    const secret = randomBytes(12).toString('hex');
    this.sessions.set(secret, userId);
    return json(201, { $id: secret, userId, secret: '' }, { 'x-fallback-cookies': JSON.stringify({ a_session_openterm: secret }) });
  }

  private answer(method: string, path: string, search: URLSearchParams, body: Record<string, unknown>, userId: string | null): Response {
    if (method === 'POST' && path === '/account') {
      if ([...this.users.values()].some((user) => user.email === body.email)) return failure(409, 'user_already_exists');
      if (String(body.password ?? '').length < 8) return failure(400, 'general_argument_invalid');
      const user = this.addUser(String(body.email), String(body.password), String(body.name ?? ''));
      return json(201, { $id: user.id, email: user.email, name: user.name });
    }
    if (method === 'POST' && path === '/account/sessions/email') {
      const user = [...this.users.values()].find((item) => item.email === body.email && item.password === body.password);
      return user ? this.session(user.id) : failure(401, 'user_invalid_credentials');
    }
    if (method === 'POST' && path === '/account/sessions/token') {
      const owner = this.sessions.get(String(body.secret));
      if (owner !== `token:${String(body.userId)}`) return failure(401, 'user_invalid_token');
      this.sessions.delete(String(body.secret));
      return this.session(String(body.userId));
    }
    if (method === 'POST' && path === '/account/recovery') {
      if (String(body.url) !== FAKE_ACCOUNT_ENDPOINT.resetUrl) return failure(400, 'general_argument_invalid');
      if (![...this.users.values()].some((user) => user.email === body.email)) return failure(404, 'user_not_found');
      this.recoveryMails.push({ email: String(body.email), url: String(body.url) });
      return json(201, { $id: randomBytes(6).toString('hex') });
    }
    if (!userId || userId.startsWith('token:')) return failure(401, 'user_unauthorized');
    if (method === 'GET' && path === '/account') {
      const user = this.users.get(userId)!;
      return json(200, { $id: user.id, email: user.email, name: user.name });
    }
    if (method === 'DELETE' && path === '/account/sessions/current') {
      for (const [secret, owner] of this.sessions) if (owner === userId) this.sessions.delete(secret);
      return new Response(null, { status: 204 });
    }
    const match = /^\/tablesdb\/sync\/tables\/(\w+)\/rows(?:\/([^/]+))?$/.exec(path);
    if (!match) return failure(404, 'general_route_not_found');
    const [, table, rawId] = match;
    const rows = this.rows(table);
    const rowId = rawId ? decodeURIComponent(rawId) : null;
    const canRead = (row: FakeRow) => [`read("user:${userId}")`, 'read("any")', 'read("users")'].some((permission) => row.readers.includes(permission));
    if (method === 'POST') {
      if (this.writeLimit <= 0) return json(429, { message: 'rate', code: 429, type: 'general_rate_limit_exceeded' }, { 'x-ratelimit-reset': String(1_800_000_060) });
      this.writeLimit -= 1;
      const id = body.rowId === 'unique()' ? randomBytes(10).toString('hex') : String(body.rowId);
      if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,35}$/.test(id)) return failure(400, 'general_argument_invalid');
      if (rows.has(id)) return failure(409, 'row_already_exists');
      const permissions = (body.permissions as string[] | undefined) ?? [];
      // Like Appwrite, a user may grant only roles they hold, and every signed-in user holds any and users.
      if (permissions.some((permission) => !['"any"', '"users"', `"user:${userId}"`].some((role) => permission.includes(`(${role})`)))) return failure(401, 'user_unauthorized');
      rows.set(id, { id, readers: permissions, createdAt: this.rowTime, data: body.data as Record<string, unknown> });
      return json(201, { $id: id, $createdAt: this.rowTime, ...body.data as Record<string, unknown> });
    }
    if (method === 'DELETE' && rowId) {
      const row = rows.get(rowId);
      if (!row || !canRead(row)) return failure(404, 'row_not_found');
      rows.delete(rowId);
      return new Response(null, { status: 204 });
    }
    if (method === 'GET' && rowId) {
      const row = rows.get(rowId);
      return row && canRead(row) ? json(200, { $id: row.id, ...row.data }) : failure(404, 'row_not_found');
    }
    if (method === 'GET') {
      const queries = search.getAll('queries[]').map((item) => JSON.parse(item) as Query);
      let found = [...rows.values()].filter(canRead);
      let limit = 25;
      let select: readonly unknown[] | null = null;
      let cursor: unknown = null;
      const orders: ((left: FakeRow, right: FakeRow) => number)[] = [];
      for (const { method: kind, attribute, values = [] } of queries) {
        const value = (row: FakeRow) => attribute === '$id' ? row.id : attribute === '$createdAt' ? row.createdAt : row.data[attribute!];
        const compare = (left: FakeRow, right: FakeRow) => attribute === '$id' ? String(value(left)).localeCompare(String(value(right))) : attribute === '$createdAt' ? Date.parse(String(value(left))) - Date.parse(String(value(right))) : Number(value(left)) - Number(value(right));
        if (kind === 'equal') found = found.filter((row) => values.includes(value(row)));
        else if (kind === 'lessThan' && attribute === '$createdAt') found = found.filter((row) => Date.parse(String(value(row))) < Date.parse(String(values[0])));
        else if (kind === 'lessThan') found = found.filter((row) => Number(value(row)) < Number(values[0]));
        else if (kind === 'cursorAfter') cursor = values[0];
        else if (kind === 'orderAsc') orders.push(compare);
        else if (kind === 'orderDesc') orders.push((left, right) => compare(right, left));
        else if (kind === 'limit') limit = Number(values[0]);
        else if (kind === 'select') select = values;
        else return failure(400, 'general_query_invalid');
      }
      if (orders.length) found = [...found].sort((left, right) => orders.reduce((order, next) => order || next(left, right), 0));
      if (cursor !== null) found = found.slice(found.findIndex((row) => row.id === cursor) + 1);
      const shown = found.slice(0, limit).map((row) => {
        const full: Record<string, unknown> = { $id: row.id, $createdAt: row.createdAt, $permissions: row.readers, ...row.data };
        return select ? Object.fromEntries(Object.entries(full).filter(([key]) => select!.includes(key))) : full;
      });
      return json(200, { total: found.length, rows: shown });
    }
    return failure(405, 'general_not_implemented');
  }
}
