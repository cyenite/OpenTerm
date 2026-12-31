import type { PasswordCipher } from '../../electron/account-registry';
import { accountEndpointOf } from '../../electron/shipped-endpoints';
import { RendererSources } from '../../electron/sync-renderer';
import type { LeftSources } from '../../electron/sync-engine';
import { SyncService } from '../../electron/sync-service';
import type { Json, RendererSyncKind, SyncApi, SyncEvent, SyncEvents, SyncKind, SyncMethod, SyncMethods, SyncSourceRequest, SyncView } from '../../shared/sync';

const LOCK = 'openterm-sync';
const ASK_AGAIN_MS = 2000;
const GOOGLE_STATE = 'openterm-google-state';
const elsewhereMessage = 'Sync is busy in another OpenTerm tab. It moves here once that tab is done.';

// The browser's storage is all there is to keep the session and the sync key in, as with any web
// app's sign-in; there is no keychain to seal them with.
const browserStorage: PasswordCipher = { canEncrypt: () => true, encrypt: (value) => value, decrypt: (value) => value };

export interface GoogleReturn {
  readonly state: string;
  readonly userId: string | null;
  readonly secret: string | null;
}

// How Google's sign-in leaves the app and how its answer comes back. `states` keeps the state the
// app is waiting for while it is away.
export interface GoogleRoute {
  readonly states: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  readonly backUrl: (state: string) => string;
  readonly open: (url: string) => void;
  readonly listen: (take: (found: GoogleReturn) => void) => void;
}

export interface WebSyncOptions {
  readonly accountUrl: string | undefined;
  readonly appVersion: string;
  readonly deviceName?: string;
  readonly google?: GoogleRoute;
  // The page's own fetch unless an app has a better way to reach the account server.
  readonly fetch?: (url: string, init?: RequestInit) => Promise<Response>;
  // The kinds this app keeps; the engine carries the others along untouched.
  readonly kinds?: readonly RendererSyncKind[];
  // Those of `kinds` this app only shows, so it never sends a change to them.
  readonly viewedKinds?: readonly RendererSyncKind[];
  // Those of `kinds` whose records this app edits, and never adds to or removes.
  readonly fixedKinds?: readonly RendererSyncKind[];
  // Signing in merges with the synced data without asking, unless the app may hold another account's.
  readonly isJoinMerged?: boolean;
  // The app holds records from an earlier sign-in.
  readonly hasOlderRecords?: boolean;
  readonly reload?: () => void;
  // Keeps this app's sync records and tab lock apart from another app on the same site: the phone
  // layout at /m/ is a different device from the full web app beside it.
  readonly space?: string;
}

// Google's answer as query parameters: the state named `google`, then Appwrite's user and token.
export function googleReturnOf(params: URLSearchParams): GoogleReturn | null {
  const state = params.get('google');
  return state ? { state, userId: params.get('userId'), secret: params.get('secret') } : null;
}

// The token leaves the address bar before anything else runs, so it is never shared or bookmarked.
function takeGoogleReturn(): GoogleReturn | null {
  const url = new URL(window.location.href);
  const found = googleReturnOf(url.searchParams);
  if (!found) return null;
  for (const name of ['google', 'userId', 'secret', 'project', 'error']) url.searchParams.delete(name);
  window.history.replaceState(window.history.state, '', url);
  return found;
}

// The page leaves for Google and Appwrite sends it back to the same address.
export function pageGoogleRoute(): GoogleRoute {
  const found = takeGoogleReturn();
  return {
    states: sessionStorage,
    backUrl: (state) => {
      const back = new URL(window.location.pathname, window.location.origin);
      back.searchParams.set('google', state);
      return back.toString();
    },
    open: (url) => window.location.assign(url),
    listen: (take) => { if (found) take(found); },
  };
}

function browserName(): string {
  const agent = navigator.userAgent;
  const browser = /Edg\//.test(agent) ? 'Edge' : /Firefox\//.test(agent) ? 'Firefox' : /Chrome\//.test(agent) ? 'Chrome' : /Safari\//.test(agent) ? 'Safari' : 'A browser';
  const system = /Android/.test(agent) ? 'Android' : /iPhone|iPad/.test(agent) ? 'iOS' : /Mac OS X/.test(agent) ? 'macOS' : /Windows/.test(agent) ? 'Windows' : /Linux/.test(agent) ? 'Linux' : '';
  return system ? `${browser} on ${system}` : browser;
}

const randomState = () => [...crypto.getRandomValues(new Uint8Array(16))].map((byte) => byte.toString(16).padStart(2, '0')).join('');

// What tabs tell each other: one has the user's attention and wants to sync, or no longer needs to.
type TabMessage = 'want' | 'offer';

// The desktop's sync service, run in the page. Only one tab syncs at a time, since two engines on
// one stored state would each merge against a stale base. It is the tab in use: when another one
// gets the focus, the syncing tab records its edits, stops, and leaves the lock to it. A tab that
// starts to sync again tells the engine what its stores held when it stopped, so only what was
// edited in it since counts as an edit, and the rest is brought up to date.
export class WebSync implements SyncApi {
  private isElsewhere = false;
  // Requests under way, which a handover would cut off.
  private busy = 0;
  private isGoogleOpen = false;
  // Why the last return from Google signed nobody in; it stays until the next action.
  private googleError: string | null = null;
  private handler: ((request: SyncSourceRequest) => Promise<unknown>) | null = null;
  // What this tab's stores were last filled from: the account or repository, empty for none, null
  // when not known.
  private group: string | null;
  private readonly lock: string;
  private readonly reload: () => void;
  private readonly ready: Promise<void>;
  private readonly google: GoogleRoute;
  private readonly left: LeftSources = { snapshots: null };
  private readonly channel: BroadcastChannel | null;
  private readonly createService: () => SyncService;
  private service: SyncService;
  private release: (() => void) | null = null;
  private leaving: Promise<void> = Promise.resolve();
  private readonly sources: RendererSources;
  private readonly listeners = new Set<(view: SyncView) => void>();

  constructor({ accountUrl, appVersion, deviceName, google, fetch: send, kinds, viewedKinds = [], fixedKinds = [], isJoinMerged, hasOlderRecords, reload = () => window.location.reload(), space }: WebSyncOptions) {
    this.lock = space ? `${LOCK}-${space}` : LOCK;
    this.google = google ?? pageGoogleRoute();
    this.reload = reload;
    this.group = this.savedGroup();
    this.sources = new RendererSources({ send: (id, request) => this.ask(id, request) });
    this.createService = () => new SyncService({
      dir: space ? `/openterm-${space}` : '/openterm', fetch: send ?? ((url, init) => fetch(url, init)), cipher: browserStorage, platform: 'web', appVersion, deviceName: deviceName ?? browserName(),
      send: (view) => {
        this.noteGroup();
        this.publish(view);
      },
      journal: (message) => console.info(`Sync: ${message}`),
      openExternal: async (url) => { window.open(url, '_blank', 'noopener'); },
      sources: () => this.sources.sources()
        .filter((source) => !kinds || kinds.includes(source.kind as RendererSyncKind))
        .map((source) => ({ ...source, isReadOnly: viewedKinds.includes(source.kind as RendererSyncKind), hasFixedRecords: fixedKinds.includes(source.kind as RendererSyncKind) })),
      left: this.left, isJoinMerged, hasOlderRecords,
      ...(accountUrl ? { account: accountEndpointOf(accountUrl) } : {}),
    });
    this.service = this.createService();
    this.channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(this.lock);
    this.channel?.addEventListener('message', ({ data }: MessageEvent<TabMessage>) => {
      if (data === 'want') void this.handOver();
      else this.askForTurn();
    });
    this.ready = this.start();
    // The other tab may have been busy, or still starting, when this one asked.
    setInterval(() => this.askForTurn(), ASK_AGAIN_MS);
    window.addEventListener('focus', () => {
      this.service.setFocused(true);
      this.askForTurn();
    });
    window.addEventListener('blur', () => {
      this.service.setFocused(false);
      if (!this.isElsewhere) this.tell('offer');
    });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && !this.isElsewhere) void this.service.flush().catch(() => undefined); });
    document.addEventListener('visibilitychange', () => this.askForTurn());
    // At once rather than at this tab's turn, so it saves nothing of the old account's until then.
    window.addEventListener('storage', ({ key }) => { if (key === this.groupKey && this.isElsewhere && this.isGroupChanged()) this.reload(); });
  }

  async request<M extends SyncMethod>(method: M, params: SyncMethods[M][0]): Promise<SyncMethods[M][1]> {
    await this.ready;
    if (this.isElsewhere) {
      if (method === 'sync.view') return this.waitingView() as SyncMethods[M][1];
      throw new Error(elsewhereMessage);
    }
    if (method !== 'sync.view') this.googleError = null;
    if (method === 'sync.signInWithGoogle') return this.leaveForGoogle() as SyncMethods[M][1];
    if (method === 'sync.cancel' && this.isGoogleOpen) return this.stopWaitingForGoogle() as SyncMethods[M][1];
    return this.withGoogle(await this.whileBusy(() => this.service.handle(method, params))) as SyncMethods[M][1];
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
    if (this.isElsewhere) void this.leaveSources();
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

  // The tabs share one sign-in. This says whose, so a tab that waited while it changed knows that its
  // stores hold someone else's records.
  private get groupKey(): string {
    return `${this.lock}-group`;
  }

  private savedGroup(): string | null {
    return globalThis.localStorage?.getItem(this.groupKey) ?? null;
  }

  private isGroupChanged(): boolean {
    return this.group !== null && this.group !== this.savedGroup();
  }

  private noteGroup(): void {
    if (this.isElsewhere || this.group === this.service.group) return;
    this.group = this.service.group;
    try { globalThis.localStorage?.setItem(this.groupKey, this.group); }
    catch (error) { console.warn(`Sync could not note its account: ${(error as Error).message}`); }
  }

  private publish(view: SyncView): void {
    const shown = this.withGoogle(view);
    for (const listener of this.listeners) listener(shown);
  }

  // The service knows nothing of a sign-in waiting in the browser, or of a return without a token,
  // so the view says so here.
  private withGoogle<T>(result: T): T {
    const isView = !!result && typeof result === 'object' && 'phase' in result;
    if (!isView || (!this.isGoogleOpen && !this.googleError)) return result;
    return { ...result, ...(this.isGoogleOpen ? { isAccountSigningIn: true } : {}), ...(this.googleError ? { error: this.googleError } : {}) };
  }

  private async whileBusy<T>(run: () => Promise<T>): Promise<T> {
    this.busy += 1;
    try { return await run(); }
    finally {
      this.busy -= 1;
      if (!this.busy && !this.isElsewhere && !document.hasFocus()) this.tell('offer');
    }
  }

  // Resolves once this tab syncs, or once it knows another tab does; then it queues for the lock.
  private start(): Promise<void> {
    const locks = navigator.locks;
    if (!locks) return this.begin();
    return new Promise((resolve, reject) => {
      void locks.request(this.lock, { ifAvailable: true }, (lock) => {
        if (lock) return this.holdWhile(this.begin().then(resolve, (error: Error) => { reject(error); throw error; }));
        this.isElsewhere = true;
        resolve();
        void this.leaveSources();
        this.waitForTurn();
        return undefined;
      });
    });
  }

  private waitForTurn(): void {
    void navigator.locks.request(this.lock, async () => {
      await this.leaving;
      // The stores are loaded again from the storage the tabs share, which the other tab kept clean.
      if (this.isGroupChanged()) {
        this.reload();
        return new Promise<void>(() => undefined);
      }
      this.service = this.createService();
      this.isElsewhere = false;
      try { await this.begin(); }
      catch (error) {
        console.warn(`Sync could not move to this tab: ${(error as Error).message}`);
        this.service.shutdown();
        this.isElsewhere = true;
        this.publish(this.waitingView());
        setTimeout(() => this.waitForTurn(), ASK_AGAIN_MS);
        return undefined;
      }
      this.service.setFocused(document.hasFocus());
      this.publish(this.service.view());
      return this.holdWhile(Promise.resolve());
    });
    this.askForTurn();
  }

  // Keeps the lock until this tab hands sync over, or for the page's lifetime.
  private holdWhile(started: Promise<void>): Promise<void> {
    return started.then(() => new Promise<void>((resolve) => {
      this.release = resolve;
      if (!document.hasFocus()) this.tell('offer');
    }));
  }

  private tell(message: TabMessage): void {
    this.channel?.postMessage(message);
  }

  private askForTurn(): void {
    if (this.isElsewhere && document.hasFocus()) this.tell('want');
  }

  private async handOver(): Promise<void> {
    const { release } = this;
    if (!release || this.busy || this.isGoogleOpen || document.hasFocus()) return;
    this.release = null;
    this.noteGroup();
    if (!await this.service.handOver()) {
      this.release = release;
      return;
    }
    this.isElsewhere = true;
    this.publish(this.waitingView());
    release();
    this.waitForTurn();
  }

  // Notes what this tab's stores hold while another tab syncs, once the app serves them.
  private leaveSources(): Promise<void> {
    if (!this.handler) return this.leaving;
    this.leaving = (async () => {
      const snapshots = new Map<SyncKind, Readonly<Record<string, Json>>>();
      for (const source of this.sources.sources()) {
        const snapshot = await source.snapshot().catch(() => null);
        if (snapshot) snapshots.set(source.kind, snapshot);
      }
      this.left.snapshots = snapshots;
    })();
    return this.leaving;
  }

  private async begin(): Promise<void> {
    await this.service.init();
    this.noteGroup();
    this.google.listen((found) => void this.whileBusy(() => this.finishGoogle(found)).catch((error: Error) => {
      this.googleError = error.message;
      this.publish(this.service.view());
    }));
  }

  private leaveForGoogle(): SyncView {
    const state = randomState();
    const back = this.google.backUrl(state);
    const url = this.service.googleSignInUrl(back, back);
    this.google.states.setItem(GOOGLE_STATE, state);
    this.isGoogleOpen = true;
    this.google.open(url);
    return this.withGoogle(this.service.view());
  }

  private stopWaitingForGoogle(): SyncView {
    this.google.states.removeItem(GOOGLE_STATE);
    this.isGoogleOpen = false;
    const view = this.service.view();
    this.publish(view);
    return view;
  }

  // Only a return to the sign-in this app started is taken, so a link carrying someone else's
  // token cannot sign this app in to their account. Any other return is ignored and leaves the
  // sign-in that is under way waiting.
  private async finishGoogle(found: GoogleReturn): Promise<void> {
    const expected = this.google.states.getItem(GOOGLE_STATE);
    if (!expected || expected !== found.state) return;
    this.google.states.removeItem(GOOGLE_STATE);
    this.isGoogleOpen = false;
    if (!found.userId || !found.secret) {
      this.googleError = 'Google did not complete the sign-in.';
      this.publish(this.service.view());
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
