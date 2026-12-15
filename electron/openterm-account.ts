import { randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Fetch } from './github-auth';
import type { AccountEndpoint } from './shipped-endpoints';

const GOOGLE_SIGN_IN_MS = 10 * 60_000;

export interface AccountUser {
  readonly id: string;
  readonly name: string;
  readonly email: string;
}

export class AccountAuthError extends Error {}

export class AccountNetworkError extends Error {}

export class AccountRateLimitError extends Error {
  constructor(readonly until: number, message = `The OpenTerm server asked to wait until ${new Date(until).toLocaleTimeString()}.`) { super(message); }
}

export class AccountRequestError extends Error {
  constructor(readonly status: number, readonly type: string, message: string) { super(message); }
}

export interface AccountReply {
  readonly status: number;
  readonly body: Record<string, unknown>;
}

export interface OpenTermAccountDeps {
  readonly endpoint: AccountEndpoint;
  readonly fetch: Fetch;
  readonly now?: () => number;
  // The Appwrite session, as the fallback-cookie JSON the server hands out; kept by the caller in the keychain.
  readonly load: () => string | null;
  readonly save: (session: string | null) => Promise<void>;
}

const userOf = (body: Record<string, unknown>): AccountUser => ({ id: String(body.$id ?? ''), name: String(body.name ?? ''), email: String(body.email ?? '') });

// Messages Appwrite writes for developers; these are the ones a person signing in can act on.
const friendlyMessages: Record<string, string> = {
  user_invalid_credentials: 'That email and password do not match an account.',
  user_already_exists: 'An account already uses that email, perhaps from Tradescribe. Sign in instead.',
  user_password_personal_data: 'Choose a password that does not contain your name or email.',
  password_recently_used: 'Choose a password you have not used recently.',
  user_blocked: 'This OpenTerm account is blocked.',
  general_argument_invalid: 'Check the email and password. Passwords need at least 8 characters.',
  user_oauth2_provider_error: 'Google did not complete the sign-in.',
  project_provider_disabled: 'Signing in with Google is not available yet.',
};

// OpenTerm accounts live on the OpenTerm Appwrite server. Requests carry the session in Appwrite's
// `X-Fallback-Cookies` header rather than a cookie, so no cookie jar holds it and nothing else
// can send it. Passwords pass through only on the way to the server and are never stored.
export class OpenTermAccount {
  serverOffsetMs = 0;
  private readonly now: () => number;

  constructor(private readonly deps: OpenTermAccountDeps) {
    this.now = deps.now ?? Date.now;
  }

  get isSignedIn(): boolean {
    return !!this.deps.load();
  }

  get serverNow(): number {
    return this.now() + this.serverOffsetMs;
  }

  get projectId(): string {
    return this.deps.endpoint.projectId;
  }

  async request(method: string, path: string, body?: unknown, isSigned = true): Promise<AccountReply> {
    const session = isSigned ? this.deps.load() : null;
    if (isSigned && !session) throw new AccountAuthError('Sign in to your OpenTerm account.');
    const { status, body: parsed, headers } = await this.send(method, path, body, session);
    if (status === 429) {
      const reset = Number(headers.get('x-ratelimit-reset'));
      throw new AccountRateLimitError(reset ? reset * 1000 - this.serverOffsetMs : this.now() + 60_000);
    }
    if (status === 401 && isSigned) {
      await this.deps.save(null);
      throw new AccountAuthError('Your OpenTerm sign-in ended. Sign in again to keep syncing.');
    }
    if (status >= 500) throw new AccountRequestError(status, String(parsed.type ?? ''), `The OpenTerm server answered ${status}. It will be tried again.`);
    return { status, body: parsed };
  }

  // A reply other than success becomes an error carrying a message a person can act on.
  async expect(method: string, path: string, body?: unknown, isSigned = true): Promise<Record<string, unknown>> {
    const reply = await this.request(method, path, body, isSigned);
    if (reply.status >= 200 && reply.status < 300) return reply.body;
    const type = String(reply.body.type ?? '');
    throw new AccountRequestError(reply.status, type, friendlyMessages[type] ?? `The OpenTerm server refused that (${reply.status}).`);
  }

  async user(): Promise<AccountUser> {
    return userOf(await this.expect('GET', '/account'));
  }

  async signIn(email: string, password: string): Promise<AccountUser> {
    await this.startSession('/account/sessions/email', { email, password });
    return this.user();
  }

  get canResetPassword(): boolean {
    return !!this.deps.endpoint.resetUrl;
  }

  // An email with a link to the reset page. An address with no account is answered the same way, so
  // the form cannot be used to find out who has one.
  async sendPasswordReset(email: string): Promise<void> {
    const { resetUrl } = this.deps.endpoint;
    if (!resetUrl) throw new Error('This copy of OpenTerm cannot reset passwords.');
    const reply = await this.request('POST', '/account/recovery', { email, url: resetUrl }, false).catch((error: Error) => {
      if (error instanceof AccountRateLimitError) throw new AccountRateLimitError(error.until, `Too many reset emails were asked for. Try again after ${new Date(error.until).toLocaleTimeString()}.`);
      throw error;
    });
    if (reply.status === 404 && reply.body.type === 'user_not_found') return;
    if (reply.status < 200 || reply.status >= 300) throw new AccountRequestError(reply.status, String(reply.body.type ?? ''), friendlyMessages[String(reply.body.type ?? '')] ?? `The OpenTerm server refused that (${reply.status}).`);
  }

  async signUp(name: string, email: string, password: string): Promise<AccountUser> {
    await this.expect('POST', '/account', { userId: 'unique()', name, email, password }, false);
    return this.signIn(email, password);
  }

  // Google's page opens in the browser, so OpenTerm never sees the Google password. Appwrite sends
  // the browser back to a page this computer serves on 127.0.0.1, carrying a one-time token.
  async signInWithGoogle(openExternal: (url: string) => Promise<void>, signal: AbortSignal): Promise<AccountUser> {
    const { server, port } = await listenLoopback();
    try {
      // A path no other page can guess, so a site cannot sign this computer in to an account of its own.
      const back = `http://127.0.0.1:${port}/${randomBytes(16).toString('hex')}`;
      const token = waitForToken(server, new URL(back).pathname, signal);
      await openExternal(this.googleSignInUrl(`${back}/done`, `${back}/failed`));
      const { userId, secret } = await token;
      return await this.signInWithToken(userId, secret);
    } finally {
      server.close();
    }
  }

  // Google's sign-in page, which sends the browser back to `success` with a one-time token.
  googleSignInUrl(success: string, failure: string): string {
    return `${this.deps.endpoint.url}/account/tokens/oauth2/google?${new URLSearchParams({ project: this.projectId, success, failure })}`;
  }

  async signInWithToken(userId: string, secret: string): Promise<AccountUser> {
    await this.startSession('/account/sessions/token', { userId, secret });
    return this.user();
  }

  async signOut(): Promise<void> {
    if (this.isSignedIn) await this.request('DELETE', '/account/sessions/current').catch(() => undefined);
    await this.deps.save(null);
  }

  private async startSession(path: string, body: unknown): Promise<void> {
    const { status, body: parsed, headers } = await this.send('POST', path, body, null);
    if (status === 429) throw new AccountRequestError(status, 'rate', 'Too many sign-in attempts. Wait a minute and try again.');
    if (status < 200 || status >= 300) {
      const type = String(parsed.type ?? '');
      throw new AccountRequestError(status, type, friendlyMessages[type] ?? `The OpenTerm server refused the sign-in (${status}).`);
    }
    const session = headers.get('x-fallback-cookies');
    if (!session) throw new AccountRequestError(status, 'session', 'The OpenTerm server did not return a session.');
    await this.deps.save(session);
  }

  private async send(method: string, path: string, body: unknown, session: string | null): Promise<{ status: number; body: Record<string, unknown>; headers: Headers }> {
    let response: Response;
    try {
      response = await this.deps.fetch(`${this.deps.endpoint.url}${path}`, {
        method, redirect: 'error', cache: 'no-store',
        headers: {
          'X-Appwrite-Project': this.projectId,
          'X-Appwrite-Response-Format': '1.9.0',
          ...(session ? { 'X-Fallback-Cookies': session } : {}),
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    } catch {
      throw new AccountNetworkError('The OpenTerm server could not be reached.');
    }
    const date = Date.parse(response.headers.get('date') ?? '');
    if (Number.isFinite(date)) this.serverOffsetMs = date - this.now();
    const text = await response.text().catch(() => '');
    let parsed: Record<string, unknown> = {};
    try { parsed = text ? JSON.parse(text) as Record<string, unknown> : {}; } catch { parsed = {}; }
    return { status: response.status, body: parsed, headers: response.headers };
  }
}

function listenLoopback(): Promise<{ server: Server; port: number }> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve({ server, port: (server.address() as AddressInfo).port }));
  });
}

const page = (title: string, text: string) => `<!doctype html><meta charset="utf-8"><title>${title}</title>`
  + '<body style="font:15px system-ui,sans-serif;display:grid;place-items:center;height:90vh;margin:0;background:#0f1115;color:#e6e8ee">'
  + `<div style="text-align:center"><h1 style="font-size:20px;margin:0 0 8px">${title}</h1><p style="margin:0;color:#a2a8b6">${text}</p></div></body>`;

function waitForToken(server: Server, base: string, signal: AbortSignal): Promise<{ userId: string; secret: string }> {
  return new Promise((resolve, reject) => {
    const finish = (error: Error | null, value?: { userId: string; secret: string }) => {
      clearTimeout(timer);
      signal.removeEventListener('abort', aborted);
      if (error) reject(error);
      else resolve(value!);
    };
    const aborted = () => finish(new AccountRequestError(0, 'cancelled', 'Signing in with Google was cancelled.'));
    const timer = setTimeout(() => finish(new AccountRequestError(0, 'timeout', 'Signing in with Google took too long. Try again.')), GOOGLE_SIGN_IN_MS);
    signal.addEventListener('abort', aborted);
    server.on('request', (request, response) => {
      const url = new URL(request.url ?? '/', 'http://127.0.0.1');
      const userId = url.searchParams.get('userId');
      const secret = url.searchParams.get('secret');
      const isDone = url.pathname === `${base}/done` && !!userId && !!secret;
      if (url.pathname !== `${base}/done` && url.pathname !== `${base}/failed`) {
        response.writeHead(404).end();
        return;
      }
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      response.end(isDone ? page('Signed in to OpenTerm', 'You can close this tab and go back to OpenTerm.') : page('Sign-in did not finish', 'Go back to OpenTerm and try again.'));
      if (isDone) finish(null, { userId: userId!, secret: secret! });
      else finish(new AccountRequestError(0, 'user_oauth2_provider_error', friendlyMessages.user_oauth2_provider_error));
    });
  });
}
