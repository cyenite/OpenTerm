import type { PasswordCipher } from '../../electron/account-registry';
import { accountEndpointOf } from '../../electron/shipped-endpoints';
import { RendererSources } from '../../electron/sync-renderer';
import { SyncService } from '../../electron/sync-service';
import type { SyncApi, SyncEvent, SyncEvents, SyncMethod, SyncMethods, SyncSourceRequest, SyncView } from '../../shared/sync';

const LOCK = 'openterm-sync';
const GOOGLE_STATE = 'openterm-google-state';
const elsewhereMessage = 'Sync is running in another OpenTerm Charts tab. Close that tab to sync in this one.';

// The browser's storage is all there is to keep the session and the sync key in, as with any web
// app's sign-in; there is no keychain to seal them with.
const browserStorage: PasswordCipher = { canEncrypt: () => true, encrypt: (value) => value, decrypt: (value) => value };

interface GoogleReturn {
  readonly state: string;
  readonly userId: string | null;
  readonly secret: string | null;
}

// The token leaves the address bar before anything else runs, so it is never shared or bookmarked.
function takeGoogleReturn(): GoogleReturn | null {
  const url = new URL(window.location.href);
  const state = url.searchParams.get('google');
  if (!state) return null;
  const found = { state, userId: url.searchParams.get('userId'), secret: url.searchParams.get('secret') };
  for (const name of ['google', 'userId', 'secret', 'project', 'error']) url.searchParams.delete(name);
  window.history.replaceState(window.history.state, '', url);
  return found;
}

function browserName(): string {
  const agent = navigator.userAgent;
  const browser = /Edg\//.test(agent) ? 'Edge' : /Firefox\//.test(agent) ? 'Firefox' : /Chrome\//.test(agent) ? 'Chrome' : /Safari\//.test(agent) ? 'Safari' : 'A browser';
  const system = /Android/.test(agent) ? 'Android' : /iPhone|iPad/.test(agent) ? 'iOS' : /Mac OS X/.test(agent) ? 'macOS' : /Windows/.test(agent) ? 'Windows' : /Linux/.test(agent) ? 'Linux' : '';
  return system ? `${browser} on ${system}` : browser;
}

const randomState = () => [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, '0')).join('');

// The desktop's sync service, run in the page. Only one tab syncs at a time: the others wait for
// its lock, since two engines on one stored state would each merge against a stale base.
export class WebSync implements SyncApi {
  private isElsewhere = false;
  private handler: ((request: SyncSourceRequest) => Promise<unknown>) | null = null;
  private readonly ready: Promise<void>;
  private readonly service: SyncService;
  private readonly sources: RendererSources;
  private readonly listeners = new Set<(view: SyncView) => void>();
  private readonly googleReturn = takeGoogleReturn();

  constructor(accountUrl: string | undefined, appVersion: string) {
    this.sources = new RendererSources({ send: (id, request) => this.ask(id, request) });
    this.service = new SyncService({
      dir: '/openterm', fetch: (url, init) => fetch(url, init), cipher: browserStorage, platform: 'web', appVersion, deviceName: browserName(),
      send: (view) => this.publish(view),
      journal: (message) => console.info(`Sync: ${message}`),
      openExternal: async (url) => { window.open(url, '_blank', 'noopener'); },
      sources: () => this.sources.sources(),
      ...(accountUrl ? { account: accountEndpointOf(accountUrl) } : {}),
    });
    this.ready = this.start();
    window.addEventListener('focus', () => this.service.setFocused(true));
    window.addEventListener('blur', () => this.service.setFocused(false));
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && !this.isElsewhere) void this.service.flush().catch(() => undefined); });
  }

  async request<M extends SyncMethod>(method: M, params: SyncMethods[M][0]): Promise<SyncMethods[M][1]> {
    await this.ready;
    if (this.isElsewhere) {
      if (method === 'sync.view') return this.waitingView() as SyncMethods[M][1];
      throw new Error(elsewhereMessage);
    }
    if (method === 'sync.signInWithGoogle') return this.leaveForGoogle() as SyncMethods[M][1];
    return this.service.handle(method, params);
  }

  on<E extends SyncEvent>(event: E, listener: (data: SyncEvents[E]) => void): () => void {
    if (event !== 'view') return () => undefined;
    const viewListener = listener as (view: SyncView) => void;
    this.listeners.add(viewListener);
    return () => { this.listeners.delete(viewListener); };
  }

  serve(handler: (request: SyncSourceRequest) => Promise<unknown>): void {
    this.handler = handler;
    this.sources.setReady(true);
    this.service.windowLoaded();
  }

  changed(): void {
    if (!this.isElsewhere) this.service.noteLocalChange();
  }

  private ask(id: number, request: SyncSourceRequest): boolean {
    const handler = this.handler;
    if (!handler) return false;
    handler(request).then(
      (result) => this.sources.receive(id, { result }),
      (error: unknown) => this.sources.receive(id, { error: error instanceof Error ? error.message : String(error) }),
    );
    return true;
  }

  private publish(view: SyncView): void {
    for (const listener of this.listeners) listener(view);
  }

  // Resolves once this tab syncs, or once it knows another tab does; then it queues for the lock.
  private start(): Promise<void> {
    const locks = navigator.locks;
    if (!locks) return this.begin();
    return new Promise((resolve, reject) => {
      void locks.request(LOCK, { ifAvailable: true }, (lock) => {
        if (lock) return this.holdWhile(this.begin().then(resolve, (error: Error) => { reject(error); throw error; }));
        this.isElsewhere = true;
        resolve();
        void locks.request(LOCK, () => {
          this.isElsewhere = false;
          return this.holdWhile(this.begin().then(() => this.publish(this.service.view())));
        });
        return undefined;
      });
    });
  }

  // Keeps the lock for the page's lifetime: the promise a lock callback returns never settles.
  private holdWhile(started: Promise<void>): Promise<never> {
    return started.then(() => new Promise<never>(() => undefined));
  }

  private async begin(): Promise<void> {
    await this.service.init();
    await this.finishGoogle();
  }

  private leaveForGoogle(): SyncView {
    const state = randomState();
    sessionStorage.setItem(GOOGLE_STATE, state);
    const back = new URL(window.location.pathname, window.location.origin);
    back.searchParams.set('google', state);
    window.location.assign(this.service.googleSignInUrl(back.toString(), back.toString()));
    return this.service.view();
  }

  // Only a return to the sign-in this tab started is taken, so a link carrying someone else's token
  // cannot sign this browser in to their account.
  private async finishGoogle(): Promise<void> {
    const found = this.googleReturn;
    if (!found) return;
    const expected = sessionStorage.getItem(GOOGLE_STATE);
    sessionStorage.removeItem(GOOGLE_STATE);
    if (!expected || expected !== found.state) return;
    if (!found.userId || !found.secret) {
      this.publish({ ...this.service.view(), error: 'Google did not complete the sign-in.' });
      return;
    }
    await this.service.signInWithGoogleToken(found.userId, found.secret);
  }

  private waitingView(): SyncView {
    return {
      phase: 'off', backend: null, status: 'idle', error: elsewhereMessage, login: null, userCode: null, repository: null, attention: null, recoveryCode: null,
      recoveryCheck: [], conflicts: 0, nextRunAt: null, lastSyncedAt: null, devices: [], repositories: [], pairingWords: [], pairingRequests: [],
      isPairingApproved: false, pairingConfirmation: [], canKeepSecrets: false, isRecoveryConfirmed: true, isSecretsSynced: false, isIdentitySynced: false,
      isIdentityChoiceNeeded: false, canUseAccount: true, isAccountSigningIn: false, canResetPassword: false, progress: null,
    };
  }
}
