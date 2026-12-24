import assert from 'node:assert/strict';
import test from 'node:test';
import type { AccountProfile, TerminalApi } from '../../shared/protocol';

const stored = new Map<string, string>();
const storage = {
  getItem: (key: string) => stored.get(key) ?? null,
  setItem: (key: string, value: string) => { stored.set(key, value); },
  removeItem: (key: string) => { stored.delete(key); },
};
const fake = { platform: 'linux', on: () => () => undefined, request: () => Promise.resolve([]), link: async () => ({ url: '', state: 'idle' }) } as unknown as TerminalApi;
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
Object.defineProperty(globalThis, 'window', { configurable: true, value: { terminal: fake, automation: fake, journaling: fake, localStorage: storage } });

const chart = (id: string, symbol = 'EURUSD') => ({ id, symbol, timeframe: 'H1', type: 'candles', isGridShown: true, isVolumeShown: false, drawings: [], indicators: [] });
const tab = (id: string, extra: Record<string, unknown> = {}) => ({ id, layout: 's', market: 'fx', activeChartId: `c-${id}`, chartIds: [`c-${id}`], syncs: [], sizes: {}, drawings: {}, ...extra });
const list = (id: string, name: string) => ({ id, name, entries: [{ kind: 'symbol', name: 'EURUSD' }] });

const fxTabs = [tab('majors', { name: 'Majors' }), tab('indices', { name: 'indices' }), tab('gold', { name: 'Gold', watchlistId: 'metals' }), tab('plain')];
stored.set('openterm.watchlists.v2', JSON.stringify({ activeId: 'main', lists: [list('main', 'Watchlist'), list('ix', 'Indices'), list('metals', 'Metals'), list('spare', 'Spare')] }));
stored.set('openterm.workspace.v1', JSON.stringify({
  market: 'fx', activeTabId: 'majors', profiles: [], templates: [],
  charts: [...fxTabs.map((item) => chart(item.chartIds[0])), chart('c-coins', 'BTCUSDT')],
  tabs: [...fxTabs, tab('coins', { market: 'crypto', chartIds: ['c-coins'] })],
}));

// The modules read window and localStorage when they load, so they are imported after the fakes.
const loaded = Promise.all([import('./session'), import('./watchlists'), import('./workspace'), import('./workspace-watchlists')]);

const profile = (id: string, platform: AccountProfile['platform']): AccountProfile => ({
  id, platform, name: id, label: id, server: '', company: '', webEndpoint: '', tradeMode: 'demo', login: 1, lastUsed: 0, hasPassword: false, isPasswordSaved: false,
});

test('each workspace shows its own watchlist', async (t) => {
  const [{ session }, { deleteActiveWatchlist, newWatchlist, selectWatchlist, startWatchlists, watchlists }, { focusTab, loadProfile, openTabCopy, saveProfile, setMarket, workspace }, { startWorkspaceWatchlists }] = await loaded;
  const open = () => watchlists.get().activeId;
  const remembered = (id: string) => workspace.get().tabs.find((item) => item.id === id)?.watchlistId;
  startWatchlists();
  startWorkspaceWatchlists();

  await t.test('a workspace without a list keeps the one on screen', () => {
    assert.equal(open(), 'main');
    assert.equal(remembered('majors'), 'main');
  });

  await t.test('the first visit opens the list with the same name, whatever the case', () => {
    focusTab('indices');
    assert.equal(open(), 'ix');
    assert.equal(remembered('indices'), 'ix');
  });

  await t.test('a saved list survives a restart', () => {
    focusTab('gold');
    assert.equal(open(), 'metals');
  });

  await t.test('a pick changes only the workspace in front', () => {
    focusTab('indices');
    selectWatchlist('spare');
    focusTab('majors');
    assert.equal(open(), 'main');
    focusTab('indices');
    assert.equal(open(), 'spare', 'the pick wins over the list with the same name');
  });

  await t.test('a new list belongs to the workspace it was made in', () => {
    focusTab('plain');
    newWatchlist('Fresh');
    const fresh = open();
    focusTab('gold');
    assert.equal(open(), 'metals');
    focusTab('plain');
    assert.equal(open(), fresh);
  });

  await t.test('a copied workspace keeps the list', () => {
    openTabCopy('gold');
    assert.equal(open(), 'metals');
  });

  await t.test('loading a profile brings back its list on the same workspace', () => {
    focusTab('gold');
    saveProfile('Evening');
    selectWatchlist('spare');
    loadProfile('Default');
    assert.equal(open(), 'metals');
    loadProfile('Evening');
    assert.equal(open(), 'spare');
  });

  await t.test('a deleted list falls back to the name, then to the list on screen', () => {
    focusTab('indices');
    selectWatchlist('spare');
    focusTab('gold');
    selectWatchlist('spare');
    deleteActiveWatchlist();
    assert.equal(open(), 'main');
    focusTab('indices');
    assert.equal(open(), 'ix');
  });

  await t.test('changing market never gives a workspace a list of the other market', () => {
    const before = workspace.get().tabs.filter((item) => item.market === 'fx').map((item) => item.watchlistId);
    session.set({ accounts: [profile('mt5|1', 'mt5'), profile('bybit:demo|1', 'bybit')], profileId: 'bybit:demo|1' });
    setMarket('crypto');
    const coins = open();
    assert.equal(remembered('coins'), coins);
    setMarket('fx');
    session.set({ profileId: 'mt5|1' });
    assert.equal(open(), 'ix');
    assert.deepEqual(workspace.get().tabs.filter((item) => item.market === 'fx').map((item) => item.watchlistId), before);
    assert.equal(remembered('coins'), coins);
  });
});
