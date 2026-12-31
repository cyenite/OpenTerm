import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changedMeanwhile, type Json, type SyncApi, type SyncSourceChange, type SyncSourceRequest, type SyncView } from '../../shared/sync';
import { deriveKeys, newRootKey } from '../../electron/sync-crypto';
import { SyncEngine, type SyncSource } from '../../electron/sync-engine';
import { FakeRemote, MemorySource, MemoryStore, REPO_ID } from '../../electron/sync-engine-fixtures';
import { RendererSources } from '../../electron/sync-renderer';
import type { ChartConfig } from './chart-model';
import { makeTab, type ChartTab } from './chart-tabs';
import { createSyncClient } from './sync-client';
import { applyWorkspaceChange, checkWorkspaceRecord, workspaceKinds, workspaceRecords } from './sync-model';
import type { WorkspaceState } from './workspace';

function served(data: { records: Record<string, Json> }) {
  let handler: ((request: SyncSourceRequest) => Promise<unknown>) | undefined;
  const api = { on: () => () => undefined, request: async () => ({}), serve: (serve: typeof handler) => { handler = serve; }, changed: () => undefined } as unknown as SyncApi;
  createSyncClient(api, {
    symbolDrawings: {
      snapshot: () => data.records,
      validate: () => undefined,
      apply: ({ upserts }) => { data.records = { ...data.records, ...upserts }; },
    },
  }, []).start();
  return (request: SyncSourceRequest) => handler!(request);
}

const apply = (upserts: Record<string, Json>): SyncSourceRequest => ({ method: 'apply', changes: [{ kind: 'symbolDrawings', change: { upserts, deletes: [] } }] });

test('a record edited since the last snapshot is not applied over, and the others are', async () => {
  const data = { records: { gold: 1, euro: 1 } as Record<string, Json> };
  const ask = served(data);
  await ask({ method: 'snapshot', kind: 'symbolDrawings' });
  data.records = { ...data.records, gold: 'edited' };
  assert.equal(await ask(apply({ gold: 2 })), changedMeanwhile);
  assert.deepEqual(data.records, { gold: 'edited', euro: 1 });
  await ask({ method: 'snapshot', kind: 'symbolDrawings' });
  data.records = { ...data.records, gold: 'edited again' };
  assert.equal(await ask(apply({ euro: 2 })), null, 'an edit to another record is in nobody\'s way');
  assert.deepEqual(data.records, { gold: 'edited again', euro: 2 });
});

test('an apply can be undone: what it wrote itself is not an edit', async () => {
  const data = { records: { gold: 1 } as Record<string, Json> };
  const ask = served(data);
  await ask({ method: 'snapshot', kind: 'symbolDrawings' });
  assert.equal(await ask(apply({ gold: 2 })), null);
  assert.equal(await ask(apply({ gold: 1 })), null);
  assert.deepEqual(data.records, { gold: 1 });
});

type Desk = Pick<WorkspaceState, 'charts' | 'tabs' | 'profiles' | 'templates' | 'activeProfile'>;

const line = (id: string, price = 1.1) => ({ id, type: 'horizontal-line', paneId: 'price', anchors: [{ time: 1_700_000_000_000, price }], style: { lineColor: '#2962ff', lineWidth: 1, lineStyle: 'solid' }, locked: false, visible: true, zIndex: 0, createdAt: 1 });

const chart = (id: string, drawings: readonly unknown[] = []) => ({ id, symbol: 'EURUSD', timeframe: 'H1', type: 'candles', isGridShown: true, isVolumeShown: false, indicators: [], drawings }) as unknown as ChartConfig;

const desk = (charts: ChartConfig[], tabs: ChartTab[]): Desk => ({ charts, tabs, profiles: [], templates: [], activeProfile: 'Default' });

const shape = ({ charts, tabs }: Desk) => ({
  charts: Object.fromEntries(charts.map(({ id, drawings }) => [id, Object.fromEntries((drawings as unknown as ReturnType<typeof line>[]).map((drawing) => [drawing.id, drawing.anchors[0].price]))])),
  tabs: Object.fromEntries(tabs.map(({ id, chartIds }) => [id, [...chartIds].sort()])),
});

// The desktop's whole path: engine, IPC proxy, client and the workspace's own way to apply records.
function desktop(id: string, { clock, key, remote }: { readonly clock: { now: number }; readonly key: Buffer; readonly remote: FakeRemote }, start: Desk, extra: readonly SyncSource[] = []) {
  const box = { state: start };
  let handler: ((request: SyncSourceRequest) => Promise<unknown>) | undefined;
  const proxy: RendererSources = new RendererSources({
    send: (request, asked) => {
      handler!(asked).then((result) => proxy.receive(request, { result }), (error: Error) => proxy.receive(request, { error: error.message }));
      return true;
    },
  });
  const api = { on: () => () => undefined, request: async () => ({}), serve: (serve: typeof handler) => { handler = serve; }, changed: () => undefined } as unknown as SyncApi;
  createSyncClient(api, Object.fromEntries(workspaceKinds.map((kind) => [kind, {
    snapshot: () => workspaceRecords(box.state as WorkspaceState, kind),
    validate: (value: Json, record: string) => checkWorkspaceRecord(kind, record, value),
    apply: (change: Parameters<typeof applyWorkspaceChange>[2]) => { box.state = { ...box.state, ...applyWorkspaceChange(box.state as WorkspaceState, kind, change) }; },
  }])), []).start();
  proxy.setReady(true);
  const engine = new SyncEngine({
    epoch: 1, repoId: REPO_ID, keys: deriveKeys(key), remote, store: new MemoryStore(),
    sources: [...proxy.sources().filter(({ kind }) => (workspaceKinds as readonly string[]).includes(kind)), ...extra],
    device: { id, name: id, platform: 'linux', publicKey: 'x', appVersion: '1' }, now: () => clock.now, pause: async () => undefined,
  });
  return { box, engine };
}

const world = () => ({ clock: { now: 1_800_000_000_000 }, key: newRootKey(), remote: new FakeRemote() });
const small = () => desk([chart('c1')], [makeTab('t1', ['c1'])]);
const large = () => desk([chart('c1'), chart('c2', [line('d1'), line('d2')]), chart('c3', [line('d3')])], [makeTab('t1', ['c1', 'c3'], '2h'), makeTab('t2', ['c2'])]);

for (const [name, before, after] of [['added', small, large], ['removed', large, small]] as const) {
  test(`charts and workspaces ${name} on one desktop reach another`, async () => {
    const shared = world();
    const [first, second] = [desktop('a', shared, before()), desktop('b', shared, before())];
    await first.engine.sync();
    await second.engine.sync();
    shared.clock.now += 1000;
    first.box.state = after();
    assert.equal((await first.engine.sync({ isMassChangeAllowed: true })).status, 'synced');
    assert.equal((await second.engine.sync({ isMassChangeAllowed: true })).status, 'synced');
    assert.deepEqual(shape(second.box.state), shape(after()));
    assert.deepEqual(shape(first.box.state), shape(after()), 'and nothing comes back');
  });
}

test('when a later part cannot be applied, removed charts come back with their drawings and places', async () => {
  const shared = world();
  const [good, bad] = [new MemorySource('identity'), new MemorySource('identity')];
  const [first, second] = [desktop('a', shared, large(), [good]), desktop('b', shared, large(), [bad])];
  await first.engine.sync();
  await second.engine.sync();
  shared.clock.now += 1000;
  first.box.state = small();
  good.data = { main: { name: 'new' } };
  await first.engine.sync({ isMassChangeAllowed: true });
  bad.onApply = () => { throw new Error('disk full'); };
  await assert.rejects(second.engine.sync({ isMassChangeAllowed: true }), /disk full/);
  assert.deepEqual(shape(second.box.state), shape(large()));
  bad.onApply = undefined;
  await second.engine.sync({ isMassChangeAllowed: true });
  assert.deepEqual(shape(second.box.state), shape(small()));
});

test('desktops that add, draw on and remove charts at random end up alike', async () => {
  const shared = world();
  const desks = ['a', 'b', 'c'].map((id) => desktop(id, shared, large()));
  let seed = 7;
  const pick = (count: number) => { seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648; return Math.floor(seed / 65_536) % count; };
  for (let step = 0; step < 250; step++) {
    shared.clock.now += 1000;
    const { box, engine } = desks[pick(3)];
    const { charts, tabs } = box.state;
    const [target, action] = [charts[pick(charts.length)], pick(5)];
    if (action === 0) box.state = { ...box.state, charts: [...charts, chart(`n${step}`)], tabs: [...tabs, makeTab(`w${step}`, [`n${step}`])] };
    else if (action === 1 && charts.length > 2) {
      const left = tabs.map((tab) => ({ ...tab, chartIds: tab.chartIds.filter((id) => id !== target.id) })).filter((tab) => tab.chartIds.length);
      box.state = { ...box.state, charts: charts.filter(({ id }) => id !== target.id), tabs: left };
    } else if (action <= 3) box.state = { ...box.state, charts: charts.map((each) => each === target ? chart(each.id, [...each.drawings, line(`x${step}`, step + 1)]) : each) };
    else assert.equal((await engine.sync({ isMassChangeAllowed: true })).status, 'synced');
  }
  for (let round = 0; round < 3; round++) for (const { engine } of desks) await engine.sync({ isMassChangeAllowed: true });
  for (const { box } of desks.slice(1)) assert.deepEqual(shape(box.state), shape(desks[0].box.state));
  assert.equal((await desks[0].engine.sync()).status, 'synced');
});

test('a tab that syncs writes its own copy back over a waiting tab\'s, and leaves other keys alone', async (t) => {
  const listeners: ((event: { readonly key: string }) => void)[] = [];
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { value: { addEventListener: (_: string, listener: typeof listeners[0]) => listeners.push(listener) }, configurable: true });
  t.after(() => { if (saved) Object.defineProperty(globalThis, 'window', saved); else Reflect.deleteProperty(globalThis, 'window'); });
  let saves = 0;
  let show: ((view: SyncView) => void) | undefined;
  const api = { on: (_: string, listener: typeof show) => { show = listener; return () => undefined; }, request: async () => ({ phase: 'off' }), serve: () => undefined, changed: () => assert.fail('writing a copy back is no edit') } as unknown as SyncApi;
  createSyncClient(api, {}, [], [{ key: 'workspace', save: () => { saves += 1; } }]).start();
  await new Promise((resolve) => setTimeout(resolve, 10));
  for (const [phase, key, expected] of [['off', 'workspace', 0], ['on', 'favourites', 0], ['on', 'workspace', 1]] as const) {
    show!({ phase, status: 'idle' } as SyncView);
    for (let write = 0; write < 3; write++) listeners.forEach((listener) => listener({ key }));
    await new Promise((resolve) => setTimeout(resolve, 260));
    assert.equal(saves, expected);
  }
});

// Scripts are saved before they are known, as in the app; charts at once.
function scriptsAndCharts() {
  const state = { scripts: {} as Record<string, Json>, charts: { c1: 'plain' } as Record<string, Json>, order: [] as string[], isFull: false, onSave: () => undefined as void };
  let handler: ((request: SyncSourceRequest) => Promise<unknown>) | undefined;
  const api = { on: () => () => undefined, request: async () => ({}), serve: (serve: typeof handler) => { handler = serve; }, changed: () => undefined } as unknown as SyncApi;
  const changed = (records: Record<string, Json>, { deletes, upserts }: SyncSourceChange) => ({ ...Object.fromEntries(Object.entries(records).filter(([id]) => !deletes.includes(id))), ...upserts });
  createSyncClient(api, {
    pineScript: {
      isAppliedFirst: true,
      snapshot: async () => state.scripts,
      validate: () => undefined,
      apply: async (change) => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        state.onSave();
        if (state.isFull) throw new Error('storage full');
        state.scripts = changed(state.scripts, change);
        state.order.push('script');
      },
    },
    chart: { snapshot: () => state.charts, validate: () => undefined, apply: (change) => { state.charts = changed(state.charts, change); state.order.push('chart'); } },
  }, []).start();
  const applyBoth = async () => {
    for (const kind of ['pineScript', 'chart'] as const) await handler!({ method: 'snapshot', kind });
    return handler!({ method: 'apply', changes: [
      { kind: 'pineScript', change: { upserts: { mine: 'source' }, deletes: [] } },
      { kind: 'chart', change: { upserts: { c1: 'uses mine' }, deletes: [] } },
    ] });
  };
  return { state, applyBoth };
}

test('a script is in place before the chart that uses it', async () => {
  const { applyBoth, state } = scriptsAndCharts();
  assert.equal(await applyBoth(), null);
  assert.deepEqual(state.order, ['script', 'chart']);
});

test('a chart edited while its script is saved is not written over, and the script goes back out', async () => {
  const { applyBoth, state } = scriptsAndCharts();
  state.onSave = () => { state.charts = { c1: 'edited' }; };
  assert.equal(await applyBoth(), changedMeanwhile);
  assert.deepEqual([state.charts, state.scripts], [{ c1: 'edited' }, {}]);
});

test('a script that cannot be saved leaves everything else, edits included, as it is', async () => {
  const { applyBoth, state } = scriptsAndCharts();
  state.isFull = true;
  state.onSave = () => { state.charts = { ...state.charts, c2: 'drawn meanwhile' }; };
  await assert.rejects(applyBoth(), /storage full/);
  assert.deepEqual([state.charts, state.scripts], [{ c1: 'plain', c2: 'drawn meanwhile' }, {}]);
});

test('putting records back after a slow write failed keeps what was edited since', async () => {
  const state = { charts: { c1: 'old', c2: 'old' } as Record<string, Json> };
  let handler: ((request: SyncSourceRequest) => Promise<unknown>) | undefined;
  const api = { on: () => () => undefined, request: async () => ({}), serve: (serve: typeof handler) => { handler = serve; }, changed: () => undefined } as unknown as SyncApi;
  createSyncClient(api, {
    chart: { snapshot: () => state.charts, validate: () => undefined, apply: ({ upserts }) => { state.charts = { ...state.charts, ...upserts }; } },
    preferences: {
      snapshot: async () => ({}),
      validate: () => undefined,
      apply: async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
        state.charts = { ...state.charts, c2: 'edited since' };
        throw new Error('refused');
      },
    },
  }, []).start();
  for (const kind of ['chart', 'preferences'] as const) await handler!({ method: 'snapshot', kind });
  await assert.rejects(handler!({ method: 'apply', changes: [
    { kind: 'chart', change: { upserts: { c1: 'new', c2: 'new' }, deletes: [] } },
    { kind: 'preferences', change: { upserts: { risk: 1 }, deletes: [] } },
  ] }), /refused/);
  assert.deepEqual(state.charts, { c1: 'old', c2: 'edited since' });
});

test('records whose save fails go back to what they were, so memory and storage stay alike', async () => {
  const state = { drawings: { c1: 'old' } as Record<string, Json> };
  let handler: ((request: SyncSourceRequest) => Promise<unknown>) | undefined;
  const api = { on: () => () => undefined, request: async () => ({}), serve: (serve: typeof handler) => { handler = serve; }, changed: () => undefined } as unknown as SyncApi;
  createSyncClient(api, {
    chartDrawings: {
      snapshot: () => state.drawings,
      validate: () => undefined,
      apply: async ({ upserts }) => {
        state.drawings = { ...state.drawings, ...upserts };
        await new Promise((resolve) => setTimeout(resolve, 5));
        throw new Error('storage full');
      },
    },
  }, []).start();
  await handler!({ method: 'snapshot', kind: 'chartDrawings' });
  await assert.rejects(handler!({ method: 'apply', changes: [{ kind: 'chartDrawings', change: { upserts: { c1: 'moved' }, deletes: [] } }] }), /storage full/);
  assert.deepEqual(state.drawings, { c1: 'old' });
});
