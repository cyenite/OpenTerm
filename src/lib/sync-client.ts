import { changedMeanwhile, isSameJson, rendererSyncKinds, type RendererSyncKind, type SyncApi, type SyncKindChange, type SyncMethod, type SyncSourceChange, type SyncMethods, type SyncSnapshot, type SyncSourceRequest, type SyncStatus, type SyncView } from '../../shared/sync';
import { Store } from './store';
import type { RendererSource } from './sync-source-kit';
import { toJson, type Records } from './sync-model';

const CHANGE_NOTICE_MS = 250;
const REWRITE_MS = 200;

const isSameRecord = (left: Records, right: Records, id: string): boolean =>
  isSameJson(id in left ? toJson(left[id]) : undefined, id in right ? toJson(right[id]) : undefined);

const changedIds = ({ deletes, upserts }: SyncSourceChange): string[] => [...Object.keys(upserts), ...deletes];

// What a store keeps in the browser's storage and also writes when nobody edits it, so that a tab in
// the background can overwrite it.
export interface StoredCopy {
  readonly key: string;
  readonly save: () => void;
}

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
export function createSyncClient(api: SyncApi, sources: Partial<Record<RendererSyncKind, RendererSource>>, stores: readonly Pick<Store<object>, 'subscribe'>[], copies: readonly StoredCopy[] = []): SyncClient {
  const store = new Store<SyncClientState>({ view: null, settled: 'idle' });
  const served = new Map<RendererSyncKind, { records: unknown; snapshot: SyncSnapshot }>();
  // Store changes made by applying synced records are not news to the engine. A user's edit during a
  // write that takes a while is, so this holds only while the stores are written to.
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
  // for, so no edit can come in between and be overwritten. Only what other records need goes ahead
  // of that: a chart leaves out an indicator whose script it does not have yet, and then saves itself.
  async function applyAll(changes: readonly SyncKindChange<RendererSyncKind>[]): Promise<typeof changedMeanwhile | null> {
    const first = changes.filter(({ kind }) => sourceOf(kind).isAppliedFirst);
    const rest = changes.filter(({ kind }) => !sourceOf(kind).isAppliedFirst);
    for (const each of changes) if (isEdited(each, await sourceOf(each.kind).snapshot())) return changedMeanwhile;
    for (const [index, { change, kind }] of first.entries()) {
      try { await sourceOf(kind).apply(change); }
      catch (error) {
        await putBackOwn(first.slice(0, index + 1));
        throw error;
      }
    }
    const before = quickRecords();
    if (rest.some((each) => before.has(each.kind) && isEdited(each, before.get(each.kind)!))) {
      await putBackOwn(first);
      return changedMeanwhile;
    }
    isApplying = true;
    const writes = rest.map(async ({ change, kind }) => sourceOf(kind).apply(change));
    isApplying = false;
    const written = quickRecords();
    const failure = (await Promise.allSettled(writes)).find((write) => write.status === 'rejected');
    if (failure) {
      await putBack(before, written);
      await putBackOwn(changes.filter(({ kind }) => !before.has(kind)));
      throw failure.reason;
    }
    // The engine undoes these when another part fails, and that must not read as an edit.
    for (const { kind } of changes) await readSnapshot(kind);
    return null;
  }

  // The kinds that can be read with no wait.
  function quickRecords(): Map<RendererSyncKind, Records> {
    const quick = new Map<RendererSyncKind, Records>();
    for (const kind of rendererSyncKinds) {
      const records = sources[kind]?.snapshot();
      if (records instanceof Promise) records.catch(() => undefined);
      else if (records) quick.set(kind, records);
    }
    return quick;
  }

  // A write can reach further than its own kind: a chart that is removed takes its drawings along, and
  // its place in its workspace. So every kind goes back to what it was, in the order they are applied,
  // but for what was edited since.
  async function putBack(before: ReadonlyMap<RendererSyncKind, Records>, written: ReadonlyMap<RendererSyncKind, Records>): Promise<void> {
    const now = quickRecords();
    for (const [kind, old] of before) {
      const [ours, current] = [written.get(kind) ?? {}, now.get(kind) ?? {}];
      if (old !== ours) await restore(kind, old, Object.keys({ ...old, ...ours }).filter((id) => isSameRecord(current, ours, id) && !isSameRecord(old, ours, id)));
    }
  }

  // For kinds whose writes take a while and reach no other kind.
  async function putBackOwn(changes: readonly SyncKindChange<RendererSyncKind>[]): Promise<void> {
    for (const { change, kind } of changes) {
      const current = await sourceOf(kind).snapshot();
      await restore(kind, served.get(kind)?.snapshot.values ?? {}, changedIds(change).filter((id) => isSameRecord(current, change.upserts, id)));
    }
  }

  // What cannot be put back is brought up to date by the next sync.
  async function restore(kind: RendererSyncKind, old: Records, ids: readonly string[]): Promise<void> {
    if (!ids.length) return;
    const upserts = Object.fromEntries(ids.filter((id) => id in old).map((id) => [id, toJson(old[id])]));
    try { await sourceOf(kind).apply({ upserts, deletes: ids.filter((id) => !(id in old)) }); } catch { return; }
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
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    globalThis.window?.addEventListener?.('storage', ({ key }) => {
      const copy = copies.find((each) => each.key === key);
      if (!copy || timers.has(copy.key) || store.get().view?.phase !== 'on') return;
      timers.set(copy.key, setTimeout(() => {
        timers.delete(copy.key);
        if (store.get().view?.phase === 'on') copy.save();
      }, REWRITE_MS));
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
