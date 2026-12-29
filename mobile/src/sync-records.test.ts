import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Json } from '../../shared/sync';
import type { PineScript } from '../../src/lib/pine/pine-record';
import { migrateDrawing, type Drawing } from '../../src/lib/chart-model';
import { checkPreferences, drawingMap, watchlistsFromMap, workspacePreferences, type Records } from '../../src/lib/sync-model';
import { workspace as desktop } from '../../src/lib/workspace';
import { pineRecords, syncedPineScript } from '../../src/lib/sync-source-kit';
import {
  adoptDrawings, applyDrawings, desktopThemeId, desktopSymbol, drawingMarket, drawingRecords, marketFor, phoneLookOf, phoneSymbol, preferenceRecords, shownWatchlist, signedOutDrawings, signedOutSymbol, signedOutWatchlists, starterWatchlists, watchlistsBefore, watchlistsRecord,
} from './sync-records';

const line = (id: string, price: number): Drawing => migrateDrawing({
  id, type: 'horizontal-line', paneId: 'price', anchors: [{ time: 1_700_000_000_000, price }], style: { lineColor: '#2962ff', lineWidth: 1, lineStyle: 'solid' }, locked: false, visible: true, zIndex: 0, createdAt: 1,
})!;

const symbol = (name: string): Json => ({ kind: 'symbol', name });
const section = (id: string, name: string): Json => ({ kind: 'section', id, name, isCollapsed: false });

// The forex market's record as the desktop writes it: two lists, sections, a broker symbol, another
// feed's symbol and one market listed twice.
const desktopWatchlists: Json = {
  main: {
    name: 'Majors',
    entries: [
      section('s-fx', 'Forex'), symbol('OPENTERM:EURUSD'), symbol('EURUSD.m'), symbol('OPENTERM:GBPUSD'),
      section('s-metals', 'Metals'), symbol('OPENTERM:XAUUSD'), symbol('HYPERLIQUID:BTC'), symbol('OPENTERM:EURUSD'),
    ],
  },
  second: { name: 'Indices', entries: [symbol('OPENTERM:US500')] },
  '#order': ['main', 'second'],
};

test('phone names are the OpenTerm Feed names; other feeds keep their prefix and broker symbols have none', () => {
  assert.equal(desktopSymbol('EURUSD'), 'OPENTERM:EURUSD');
  assert.equal(desktopSymbol('HYPERLIQUID:BTC'), 'HYPERLIQUID:BTC');
  assert.equal(phoneSymbol('OPENTERM:EURUSD'), 'EURUSD');
  assert.equal(phoneSymbol('HYPERLIQUID:BTC'), 'HYPERLIQUID:BTC');
  assert.equal(phoneSymbol('EURUSD.m'), null);
  assert.equal(phoneSymbol('SYNTHETIC:DXY'), null, 'a list kept by a build before 2.5.1 had no synthetics, so one missing from it was not removed there');
});

const available = ['EURUSD', 'GBPUSD', 'USDJPY', 'XAUUSD', 'US500', 'USTEC', 'XTIUSD'];

const watchlistsOf = (record: Json) => watchlistsFromMap('fx', record, '');

test('a broker symbol shows as the feed market of its instrument, whatever the broker calls it', () => {
  assert.equal(marketFor('EURUSD.m', available), 'EURUSD');
  assert.equal(marketFor('GOLD', available), 'XAUUSD');
  assert.equal(marketFor('NAS100', available), 'USTEC');
  assert.equal(marketFor('USOIL', available), 'XTIUSD');
  assert.equal(marketFor('OPENTERM:EURUSD', []), 'EURUSD', 'the feed\'s own names need no list');
  assert.equal(marketFor('EURUSD', []), null);
  for (const name of ['HYPERLIQUID:BTC', 'BTCUSDT']) assert.equal(marketFor(name, available), null, name);
});

test('DXY is the computed index under every name for it, unless the feed lists its own', () => {
  for (const name of ['DXY', 'USDX', 'DXY.c', 'SYNTHETIC:DXY']) assert.equal(marketFor(name, available), 'SYNTHETIC:DXY', name);
  assert.equal(marketFor('DXY', [...available, 'DXY']), 'DXY');
  assert.equal(marketFor('SYNTHETIC:MINE', []), 'SYNTHETIC:MINE', 'a synthetic\'s own name needs no list');
  assert.equal(marketFor('DXY', []), null, 'the feed may still list its own');
});

test('every list keeps its rows, and says which the feed does not have', () => {
  const swing = watchlistsOf({ s: { name: 'Swing', entries: ['DXY', 'EURUSD', 'OPENTERM:EURUSD', 'XAUUSD', 'USTEC', 'XTIUSD', 'BTCUSDT', 'SYNTHETIC:GONE'].map(symbol) }, '#order': ['s'] }).lists[0];
  assert.deepEqual(shownWatchlist(swing, [...available, 'SYNTHETIC:DXY']), { names: ['SYNTHETIC:DXY', 'EURUSD', 'XAUUSD', 'USTEC', 'XTIUSD', 'SYNTHETIC:GONE'], missing: ['BTCUSDT', 'GONE'] });
  assert.deepEqual(shownWatchlist(swing, []), { names: ['EURUSD', 'SYNTHETIC:GONE'], missing: [] }, 'nothing is called missing before the markets are known');
});

test('the desktop\'s lists come back unchanged, broker rows and sections included', () => {
  assert.deepEqual(watchlistsRecord(watchlistsOf(desktopWatchlists)), desktopWatchlists);
});

test('signing out leaves only the open list\'s markets for the next account', () => {
  const state = { ...watchlistsOf({ main: { name: 'Mine', entries: [symbol('OPENTERM:GBPUSD')] }, s: { name: 'Swing', entries: [section('x', 'Private'), ...['DXY', 'EURUSD.m', 'NAS100', 'HYPERLIQUID:BTC', 'SYNTHETIC:MINE'].map(symbol)] }, '#order': ['main', 's'] }), activeId: 's' };
  assert.deepEqual(watchlistsRecord(signedOutWatchlists(state, [...available, 'SYNTHETIC:DXY', 'SYNTHETIC:MINE'])), { s: { name: 'Watchlist', entries: [symbol('SYNTHETIC:DXY'), symbol('OPENTERM:EURUSD'), symbol('OPENTERM:USTEC')] }, '#order': ['s'] });
  assert.deepEqual(signedOutWatchlists(state, []), starterWatchlists('s'), 'before the markets are known');
});

test('an update takes over the one list an older build kept, with edits it had not synced', () => {
  const names = ['EURUSD', 'GBPUSD', 'XAUUSD', 'HYPERLIQUID:BTC'];
  const synced = { listId: 'phone-list', watchlists: { fx: desktopWatchlists } };
  const same = watchlistsBefore(names, synced, 'new');
  assert.equal(same.activeId, 'main');
  assert.deepEqual(watchlistsRecord(same), desktopWatchlists);

  const edited = watchlistsRecord(watchlistsBefore(['EURUSD', 'XAUUSD', 'HYPERLIQUID:BTC', 'USDJPY'], synced, 'new')) as Record<string, Json>;
  assert.deepEqual((edited.main as { entries: Json[] }).entries, [
    section('s-fx', 'Forex'), symbol('OPENTERM:EURUSD'), symbol('EURUSD.m'),
    section('s-metals', 'Metals'), symbol('OPENTERM:XAUUSD'), symbol('HYPERLIQUID:BTC'), symbol('OPENTERM:EURUSD'), symbol('OPENTERM:USDJPY'),
  ]);
  assert.deepEqual(edited.second, (desktopWatchlists as Record<string, Json>).second);
});

test('an older build that never synced keeps its list, under the id it had', () => {
  const kept = watchlistsRecord(watchlistsBefore(['EURUSD', 'XAUUSD'], { listId: 'phone-list', watchlists: {} }, 'new'));
  assert.deepEqual(kept, { 'phone-list': { name: 'Watchlist', entries: [symbol('OPENTERM:EURUSD'), symbol('OPENTERM:XAUUSD')] }, '#order': ['phone-list'] });
  assert.equal(watchlistsBefore(['EURUSD'], null, 'new').activeId, 'new');
  assert.doesNotThrow(() => watchlistsOf(watchlistsRecord(starterWatchlists('s'))));
});

const desktopDrawings: Records = {
  'OPENTERM:EURUSD': drawingMap([line('d1', 1.1), line('d2', 1.2)]),
  'HYPERLIQUID:BTC': drawingMap([line('d3', 60_000)]),
  EURUSD: drawingMap([line('d4', 1.15)]),
};

test('drawings round-trip: the phone keeps broker charts\' drawings aside and sends them back', () => {
  const applied = applyDrawings({ bySymbol: {}, others: {} }, { upserts: desktopDrawings, deletes: [] });
  assert.deepEqual(Object.keys(applied.bySymbol).sort(), ['EURUSD', 'HYPERLIQUID:BTC']);
  assert.deepEqual(applied.bySymbol.EURUSD.map((drawing) => drawing.id), ['d1', 'd2']);
  assert.deepEqual(Object.keys(applied.others), ['EURUSD']);
  assert.deepEqual(drawingRecords(applied), desktopDrawings);
});

test('drawings on a synthetic go by the desktop\'s key: the instrument for DXY, the name for the user\'s own', () => {
  for (const [key, market] of [['USDX', 'SYNTHETIC:DXY'], ['XAUXAG', 'SYNTHETIC:XAUXAG'], ['SYNTHETIC:MINE', 'SYNTHETIC:MINE'], ['OPENTERM:EURUSD', 'EURUSD'], ['EURUSD', null], ['XAUUSD', null]] as const) assert.equal(drawingMarket(key), market, key);
  const records: Records = { USDX: drawingMap([line('d5', 104)]), 'SYNTHETIC:MINE': drawingMap([line('d6', 2)]), EURUSD: drawingMap([line('d4', 1.15)]) };
  const applied = applyDrawings({ bySymbol: {}, others: {} }, { upserts: records, deletes: [] });
  assert.deepEqual(Object.keys(applied.bySymbol).sort(), ['SYNTHETIC:DXY', 'SYNTHETIC:MINE']);
  assert.deepEqual(drawingRecords(applied), records);
  assert.deepEqual(Object.keys(applyDrawings(applied, { upserts: {}, deletes: ['USDX'] }).bySymbol), ['SYNTHETIC:MINE']);
});

test('an update takes over a synthetic\'s drawings an older build kept aside, so a new one joins them', () => {
  const older = { bySymbol: { EURUSD: [line('d1', 1.1)] }, others: { USDX: drawingMap([line('d5', 104)]), EURUSD: drawingMap([line('d4', 1.15)]) } };
  const adopted = adoptDrawings(older)!;
  assert.deepEqual(adopted.bySymbol['SYNTHETIC:DXY'].map((drawing) => drawing.id), ['d5']);
  assert.deepEqual(Object.keys(adopted.others), ['EURUSD']);
  assert.deepEqual(drawingRecords(adopted), drawingRecords(older));
  assert.equal(adoptDrawings(adopted), null);
  const damaged = { USDX: { x: 'unreadable' } as Json, XAUXAG: drawingMap([line('d7', 80)]) };
  assert.deepEqual(Object.keys(adoptDrawings({ bySymbol: {}, others: damaged })!.others), ['USDX'], 'a record that does not read stops nothing else');
});

test('signing out forgets the user\'s own synthetics and keeps the built-in ones', () => {
  const drawings = { EURUSD: [line('d1', 1.1)], 'SYNTHETIC:DXY': [line('d5', 104)], 'SYNTHETIC:MINE': [line('d6', 2)] };
  assert.deepEqual(Object.keys(signedOutDrawings(drawings)), ['EURUSD', 'SYNTHETIC:DXY']);
  assert.deepEqual(['SYNTHETIC:MINE', 'SYNTHETIC:DXY', 'EURUSD'].map((name) => signedOutSymbol(name, 'XAUUSD')), ['XAUUSD', 'SYNTHETIC:DXY', 'EURUSD']);
});

test('a deletion removes the phone\'s drawings or the kept ones by id', () => {
  const applied = applyDrawings({ bySymbol: {}, others: {} }, { upserts: desktopDrawings, deletes: [] });
  const removed = applyDrawings(applied, { upserts: {}, deletes: ['OPENTERM:EURUSD', 'EURUSD'] });
  assert.deepEqual(Object.keys(removed.bySymbol), ['HYPERLIQUID:BTC']);
  assert.deepEqual(removed.others, {});
  const emptied = applyDrawings(applied, { upserts: { 'HYPERLIQUID:BTC': { '#order': [] } }, deletes: [] });
  assert.equal(emptied.bySymbol['HYPERLIQUID:BTC'], undefined);
});

// The desktop's own workspace preferences record, with a theme and colours the phone has.
const desktopWorkspace = workspacePreferences(desktop.get()) as { look: object };
const workspace: Json = { ...desktopWorkspace, theme: 'tokyo-night', look: { ...desktopWorkspace.look, up: 'blue', hue: 210 } };

const desktopPreferences: Records = { workspace, tradeAssistant: { isOn: true }, risk: { maxRisk: 1 }, 'riskTicket:fx': { lots: 0.1 } };

test('the phone reads the theme and candle colours from the desktop\'s workspace preferences', () => {
  assert.deepEqual(phoneLookOf(workspace), { skin: 'tokyo', up: 'blue' });
  assert.deepEqual(phoneLookOf({ theme: 'system' }), { skin: 'system' });
  assert.deepEqual(phoneLookOf({ theme: 'imported-theme', look: { up: 'nope' } }), {});
});

test('preferences round-trip, and a phone edit changes only the theme or the candle colours', () => {
  const seen = { skin: 'tokyo', up: 'blue' } as const;
  assert.equal(preferenceRecords(desktopPreferences, seen, seen), desktopPreferences);
  const themed = preferenceRecords(desktopPreferences, { skin: 'paper', up: 'blue' }, seen);
  assert.deepEqual(themed, { ...desktopPreferences, workspace: { ...(workspace as object), theme: 'paper' } });
  const coloured = preferenceRecords(desktopPreferences, { skin: 'tokyo', up: 'safe' }, seen);
  assert.deepEqual((coloured.workspace as { look: Json }).look, { ...((workspace as { look: object }).look), up: 'safe' });
  assert.equal((coloured.workspace as { theme: string }).theme, 'tokyo-night');
  for (const [id, value] of Object.entries(coloured)) assert.doesNotThrow(() => checkPreferences(value, id));
});

test('a theme the phone does not have stays until the phone picks another', () => {
  const imported = { ...desktopPreferences, workspace: { ...(workspace as object), theme: 'imported-theme' } };
  const seen = { skin: 'dark', up: 'blue' } as const;
  assert.equal(preferenceRecords(imported, seen, seen), imported);
  assert.equal((preferenceRecords(imported, { skin: 'dark', up: 'green' }, seen).workspace as { theme: string }).theme, 'imported-theme');
  assert.equal((preferenceRecords(imported, { skin: 'nord', up: 'blue' }, seen).workspace as { theme: string }).theme, 'nord');
});

test('a desktop theme the phone does not offer paints its charts until the phone picks another', () => {
  const themed = (theme: string): Records => ({ ...desktopPreferences, workspace: { ...(workspace as object), theme } });
  const seen = { skin: 'dark', up: 'blue' } as const;
  assert.equal(desktopThemeId(themed('dracula'), seen, seen), 'dracula');
  assert.equal(desktopThemeId(themed('dracula'), { skin: 'nord', up: 'blue' }, seen), null);
  assert.equal(desktopThemeId(themed('nord'), { skin: 'nord', up: 'blue' }, { skin: 'nord', up: 'blue' }), null);
  assert.equal(desktopThemeId(themed('system'), seen, seen), null);
  assert.equal(desktopThemeId({}, seen, null), null);
});

test('with no workspace record yet the phone sends only its theme', () => {
  assert.deepEqual(preferenceRecords({}, { skin: 'system', up: 'green' }, null), { workspace: { theme: 'system' } });
});

test('Pine scripts round-trip: TradingView ones without their source, pasted ones with it', async () => {
  const tradingView: Json = {
    name: 'Squeeze', shortName: 'SQZ', author: 'someone', license: 'MPL-2.0', importedAt: 5, overlay: false,
    origin: { kind: 'tradingview', likes: 3, version: 4, url: 'https://www.tradingview.com/script/abc/', author: 'someone', scriptId: 'PUB;abc' }, inputs: [],
  };
  const pasted: Json = { name: 'Mine', shortName: '', author: null, license: null, importedAt: 6, overlay: true, origin: { kind: 'pasted' }, inputs: [], source: '//@version=5\nindicator("Mine")\nplot(close)' };
  const records: Records = { tv: tradingView, own: pasted };
  const scripts: PineScript[] = [];
  const sources = new Map<string, string>();
  for (const [id, value] of Object.entries(records)) {
    const { script, source } = syncedPineScript(value, id);
    scripts.push(script);
    if (source !== undefined) sources.set(id, source);
  }
  assert.equal(sources.has('tv'), false);
  assert.deepEqual(await pineRecords(scripts, async (id) => sources.get(id)), records);
});
