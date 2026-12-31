import { changedMeanwhile, isSameJson, rendererSyncKinds, type RendererSyncKind, type SyncApi, type SyncKindChange, type SyncMethod, type SyncSourceChange, type SyncMethods, type SyncSnapshot, type SyncSourceRequest, type SyncStatus, type SyncView } from '../../shared/sync';
import { Store } from './store';
import type { RendererSource } from './sync-source-kit';
import { toJson, type Records } from './sync-model';

const CHANGE_NOTICE_MS = 250;
const REWRITE_MS = 200;

const changedIds = ({ deletes, upserts }: SyncSourceChange): string[] => [...Object.keys(upserts), ...deletes];

// `saveAgain` is for a store that saves itself to the browser's storage whenever it changes.
export type SyncedStore = Pick<Store<object>, 'subscribe'> & Partial<Pick<Store<object>, 'saveAgain'>>;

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
export function createSyncClient(api: SyncApi, sources: Partial<Record<RendererSyncKind, RendererSource>>, stores: readonly SyncedStore[]): SyncClient {
  const store = new Store<SyncClientState>({ view: null, settled: 'idle' });
  const served = new Map<RendererSyncKind, { records: unknown; snapshot: SyncSnapshot }>();
  // Store changes made by applying synced records are not news to the engine.
  let isApplying = false;

  const showView = (view: SyncView) => store.set((state) => ({ view, settled: view.status === 'syncing' ? state.settled : view.status }));

  async function serve(request: SyncSourceRequest): Promise<unknown> {
    if (request.method === 'apply') return applyAll(request.changes);
    if (request.method === 'validate') return sourceOf(request.kind).validate(request.value, request.id) ?? null;
    return readSnapshot(request.kind);
  }

  function sourceOf(kind: RendererSyncKind): RendererSource {
    const source = sources[kind];
    if (!source) throw new Error(`${kind} does not sync in this app.`);
    return source;
  }

  async function readSnapshot(kind: RendererSyncKind): Promise<SyncSnapshot> {
    const source = sourceOf(kind);
    const records = await source.snapshot();
    const last = served.get(kind);
    if (last?.records === records) return last.snapshot;
    const values = toJson(records) as SyncSnapshot['values'];
    const invalid = Object.entries(values).flatMap(([id, value]) => {
      try { source.validate(value, id); return []; } catch { return [id]; }
    });
    const snapshot: SyncSnapshot = { values, invalid };
    served.set(kind, { records, snapshot });
    return snapshot;
  }

  function isEdited({ change, kind }: SyncKindChange<RendererSyncKind>, records: Records): boolean {
    const last = served.get(kind);
    if (!last || last.records === records) return false;
    return changedIds(change).some((id) => !isSameJson(id in records ? toJson(records[id]) : undefined, last.snapshot.values[id]));
  }

  // All of the changes or none. From the last look at the stores to the last write nothing is waited
  // for, so no edit can come in between and be overwritten.
  async function applyAll(changes: readonly SyncKindChange<RendererSyncKind>[]): Promise<typeof changedMeanwhile | null> {
    for (const each of changes) {
      const records = sourceOf(each.kind).snapshot();
      if (records instanceof Promise && isEdited(each, await records)) return changedMeanwhile;
    }
    const before = new Map<RendererSyncKind, Records>();
    for (const kind of rendererSyncKinds) {
      const records = sources[kind]?.snapshot();
      if (records instanceof Promise) records.catch(() => undefined);
      else if (records) before.set(kind, records);
    }
    if (changes.some((each) => before.has(each.kind) && isEdited(each, before.get(each.kind)!))) return changedMeanwhile;
    isApplying = true;
    try {
      const writes = changes.map(async ({ change, kind }) => sourceOf(kind).apply(change));
      const failure = (await Promise.allSettled(writes)).find((write) => write.status === 'rejected');
      if (failure) {
        await putBack(changes, before);
        throw failure.reason;
      }
    } finally { isApplying = false; }
    // The engine undoes these when another part fails, and that must not read as an edit.
    for (const { kind } of changes) await readSnapshot(kind);
    return null;
  }

  // A write can reach further than its own kind: a chart that is removed takes its drawings along, and
  // its place in its workspace. So every kind goes back to what it was, in the order they are applied.
  async function putBack(changes: readonly SyncKindChange<RendererSyncKind>[], before: ReadonlyMap<RendererSyncKind, Records>): Promise<void> {
    for (const kind of rendererSyncKinds) {
      const source = sources[kind];
      const changed = changes.find((each) => each.kind === kind);
      const old = before.get(kind) ?? (changed && served.get(kind)?.snapshot.values);
      if (!source || !old) continue;
      const now = await source.snapshot();
      const ids = before.has(kind) ? [...new Set([...Object.keys(old), ...Object.keys(now)])] : changedIds(changed!.change);
      const isKept = (id: string) => isSameJson(id in now ? toJson(now[id]) : undefined, id in old ? toJson(old[id]) : undefined);
      const moved = ids.filter((id) => !isKept(id));
      if (!moved.length) continue;
      try {
        await source.apply({ upserts: Object.fromEntries(moved.filter((id) => id in old).map((id) => [id, toJson(old[id])])), deletes: moved.filter((id) => !(id in old)) });
      } catch {
        // What cannot be put back is brought up to date by the next sync.
      }
    }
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
    // Another tab that does not sync saved its older copy over this one's in the storage they share.
    // Left there, it would read as this browser's own edits once every tab is closed and one opens.
    let rewriteTimer: ReturnType<typeof setTimeout> | undefined;
    globalThis.window?.addEventListener?.('storage', () => {
      if (rewriteTimer || store.get().view?.phase !== 'on') return;
      rewriteTimer = setTimeout(() => {
        rewriteTimer = undefined;
        if (store.get().view?.phase === 'on') stores.forEach((each) => each.saveAgain?.());
      }, REWRITE_MS);
    });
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
