import type { RendererSyncKind, SyncApi, SyncMethod, SyncMethods, SyncSnapshot, SyncSourceRequest, SyncStatus, SyncView } from '../../shared/sync';
import { Store } from './store';
import type { RendererSource } from './sync-source-kit';
import { toJson } from './sync-model';

const CHANGE_NOTICE_MS = 250;

export interface SyncClientState {
  readonly view: SyncView | null;
  // How the last run ended: a run starts every 15 s, and the status shows that rather than
  // flickering to "syncing" on each one.
  readonly settled: SyncStatus;
}

export interface SyncClient {
  readonly store: Store<SyncClientState>;
  readonly start: () => void;
  // Errors are returned for the form to show next to what was tried.
  readonly request: <M extends SyncMethod>(method: M, params: SyncMethods[M][0]) => Promise<string | null>;
}

// The renderer's half of sync, over whichever stores an app has: it answers the engine's requests
// from `sources` and tells it when one of `stores` changed. The desktop, the web build and the
// phone app each pass their own.
export function createSyncClient(api: SyncApi, sources: Partial<Record<RendererSyncKind, RendererSource>>, stores: readonly Pick<Store<object>, 'subscribe'>[]): SyncClient {
  const store = new Store<SyncClientState>({ view: null, settled: 'idle' });
  const served = new Map<RendererSyncKind, { records: unknown; snapshot: SyncSnapshot }>();
  // Store changes made by applying synced records are not news to the engine.
  let isApplying = false;

  const showView = (view: SyncView) => store.set((state) => ({ view, settled: view.status === 'syncing' ? state.settled : view.status }));

  async function serve(request: SyncSourceRequest): Promise<unknown> {
    const source = sources[request.kind];
    if (!source) throw new Error(`${request.kind} does not sync in this app.`);
    if (request.method === 'validate') return source.validate(request.value, request.id) ?? null;
    if (request.method === 'snapshot') {
      const records = await source.snapshot();
      const last = served.get(request.kind);
      if (last?.records === records) return last.snapshot;
      const values = toJson(records) as SyncSnapshot['values'];
      const invalid = Object.entries(values).flatMap(([id, value]) => {
        try { source.validate(value, id); return []; } catch { return [id]; }
      });
      const snapshot: SyncSnapshot = { values, invalid };
      served.set(request.kind, { records, snapshot });
      return snapshot;
    }
    isApplying = true;
    try { await source.apply(request.change); }
    finally { isApplying = false; }
    return null;
  }

  function start(): void {
    api.on('view', showView);
    void api.request('sync.view', {}).then(showView).catch(() => undefined);
    let noticeTimer: ReturnType<typeof setTimeout> | undefined;
    const notice = () => {
      if (isApplying || noticeTimer || store.get().view?.phase !== 'on') return;
      noticeTimer = setTimeout(() => {
        noticeTimer = undefined;
        api.changed();
      }, CHANGE_NOTICE_MS);
    };
    stores.forEach((each) => each.subscribe(notice));
    api.serve(serve);
  }

  async function request<M extends SyncMethod>(method: M, params: SyncMethods[M][0]): Promise<string | null> {
    try {
      const result = await api.request(method, params);
      if (result && typeof result === 'object' && 'phase' in result) showView(result as SyncView);
      return null;
    } catch (error) {
      return (error as Error).message;
    }
  }

  return { store, start, request };
}
