import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultSettings } from '@meridian/charts/settings';
import { migrateDrawing, type Drawing } from '../../src/lib/chart-model';
import { makeTab, type ChartTab } from '../../src/lib/chart-tabs';
import { drawingMap, workspaceKinds, workspaceRecords } from '../../src/lib/sync-model';
import { makeChart, workspace as desktop, type ChartConfig } from '../../src/lib/workspace';
import { changedRecords, chartStyleOf, noWorkspaces, restoreWorkspaceRecords, rowDrawings, shownRow, viewedKinds, workspaceDrawings, workspaceMarkets, workspaceRows, workspacesOf, type WorkspaceRecords } from './workspace-view';

const available = ['EURUSD', 'XAUUSD', 'USTEC'];

const line = (id: string): Drawing => migrateDrawing({
  id, type: 'horizontal-line', paneId: 'price', anchors: [{ time: 1_700_000_000_000, price: 1.1 }], style: { lineColor: '#2962ff', lineWidth: 1, lineStyle: 'solid' }, locked: false, visible: true, zIndex: 0, createdAt: 1,
})!;

const chart = (id: string, symbol: string, drawings: Drawing[] = []): ChartConfig => ({ ...makeChart(symbol), id, drawings, timeframe: 'H1' });

// The records a desktop with these tabs and charts would sync.
function recordsOf(tabs: ChartTab[], charts: ChartConfig[]): WorkspaceRecords {
  const state = { ...desktop.get(), tabs, charts };
  return Object.fromEntries(viewedKinds.map((kind) => [kind, workspaceRecords(state, kind)])) as unknown as WorkspaceRecords;
}

const swing: ChartTab = { ...makeTab('t-swing', ['c1']), name: 'Swing', color: 'teal', drawings: { XAUUSD: [line('gold')], NAS100: [line('nasdaq')], USDX: [line('dollar')] } };
const pair: ChartTab = { ...makeTab('t-pair', ['c2', 'c3', 'c4'], '2h'), drawings: {} };
const records = recordsOf([swing, pair], [chart('c1', 'XAUUSD', [line('own')]), chart('c2', 'EURUSD.m'), chart('c3', 'OPENTERM:XAUUSD'), chart('c4', 'GBPUSD')]);

test('the phone lists the desktop\'s workspaces in its order, with the charts each one shows', () => {
  const [first, second] = workspacesOf(records);
  assert.deepEqual({ ...first, color: '', symbols: [] }, { id: 't-swing', name: 'Swing', color: '', charts: [{ id: 'c1', symbol: 'XAUUSD', timeframe: 'H1' }], symbols: [], drawingCount: 4 });
  assert.equal(first.color, 'var(--teal)');
  assert.equal(second.name, 'EURUSD.m H1');
  assert.deepEqual(second.charts.map((item) => item.id), ['c2', 'c3', 'c4'], 'a chart past the layout\'s slots still belongs to the workspace');
});

test('a workspace lists every chart it has, then what else it was drawn on or watches, each once', () => {
  const lists = [{ id: 'w1', name: ' swing ', entries: [{ kind: 'section', id: 's', name: 'Metals', isCollapsed: false }, { kind: 'symbol', name: 'GOLD.r' }, { kind: 'symbol', name: 'EURUSD' }] }, { id: 'w2', name: 'Other', entries: [{ kind: 'symbol', name: 'GBPUSD' }] }] as const;
  const [first, second] = workspacesOf(records, lists);
  assert.deepEqual(workspaceRows(first, available).map(({ market, timeframe, drawingCount }) => [market, timeframe, drawingCount]), [
    ['XAUUSD', 'H1', 2],
    ['USTEC', null, 1],
    ['SYNTHETIC:DXY', null, 1],
    ['EURUSD', null, 0],
  ]);
  assert.deepEqual(workspaceRows(second, available).map(({ market, symbol }) => [market, symbol]), [['EURUSD', 'EURUSD.m'], ['XAUUSD', 'OPENTERM:XAUUSD'], [null, 'GBPUSD']], 'a symbol the feed lacks is listed, not dropped');
});

test('drawings show from a hidden chart, and from a symbol no chart is on', () => {
  const hidden: ChartTab = { ...makeTab('t-hidden', ['c1', 'c9']), drawings: { NAS100: [line('left-behind')] } };
  const on = recordsOf([hidden], [chart('c1', 'XAUUSD'), chart('c9', 'EURUSD', [line('behind')])]);
  const idsOn = (market: string) => workspaceDrawings(on, {}, workspacesOf(on), market, available).map((drawing) => drawing.id);
  assert.deepEqual(idsOn('EURUSD'), ['behind']);
  assert.deepEqual(idsOn('USTEC'), ['left-behind']);
  const chartless = { ...on, layoutCharts: {} };
  assert.deepEqual(workspacesOf(chartless).map((item) => [item.name, item.drawingCount]), [['NAS100', 1]]);
});

test('a market shows the workspace\'s drawings for its instrument, locked', () => {
  const [workspace] = workspacesOf(records);
  const idsOn = (market: string) => workspaceDrawings(records, { XAUUSD: drawingMap([line('everywhere')]) }, [workspace], market, available).map((drawing) => drawing.id);
  assert.deepEqual(idsOn('XAUUSD'), ['own', 'gold', 'everywhere']);
  assert.deepEqual(idsOn('USTEC'), ['nasdaq'], 'the desktop files USTEC under NAS100');
  assert.deepEqual(idsOn('EURUSD'), []);
  assert.ok(workspaceDrawings(records, {}, [workspace], 'XAUUSD', available).every((drawing) => drawing.locked));
});

test('DXY shows the drawings the desktop made on it, whichever name its chart has', () => {
  const dollar: ChartTab = { ...makeTab('t-dollar', ['c6', 'c7', 'c8'], '3h'), drawings: { USDX: [line('shared')], 'SYNTHETIC:MINE': [line('mine')] } };
  const on = recordsOf([dollar], [chart('c6', 'SYNTHETIC:DXY', [line('computed')]), chart('c7', 'DXY', [line('broker')]), chart('c8', 'SYNTHETIC:MINE', [line('formula')])]);
  const idsOn = (market: string) => workspaceDrawings(on, {}, workspacesOf(on), market, available).map((drawing) => drawing.id);
  assert.deepEqual(idsOn('SYNTHETIC:DXY'), ['computed', 'broker', 'shared']);
  assert.deepEqual(idsOn('SYNTHETIC:MINE'), ['formula', 'mine']);
  assert.deepEqual(idsOn('EURUSD'), []);
});

test('with every workspace shown, a market has the drawings of each, once', () => {
  const second: ChartTab = { ...makeTab('t-two', ['c5']), drawings: { XAUUSD: [line('gold'), line('retest')] } };
  const both = recordsOf([swing, second], [chart('c1', 'XAUUSD', [line('own')]), chart('c5', 'GOLD.r', [line('other')])]);
  assert.deepEqual(workspaceDrawings(both, {}, workspacesOf(both), 'XAUUSD', available).map((drawing) => drawing.id), ['own', 'other', 'gold', 'retest']);
  assert.deepEqual(workspaceDrawings(noWorkspaces, { XAUUSD: drawingMap([line('everywhere')]) }, [], 'XAUUSD', available).map((drawing) => drawing.id), ['everywhere']);
});

test('records still arriving, or that do not read, leave out only themselves', () => {
  assert.deepEqual(workspacesOf(noWorkspaces), []);
  assert.deepEqual(workspacesOf({ ...noWorkspaces, layout: records.layout }), []);
  const broken = { ...records, layoutDrawings: { ...records.layoutDrawings, 't-swing': 'unreadable' }, layout: { ...records.layout, 't-new': { layout: 'from-a-newer-build' } } };
  assert.deepEqual(workspacesOf(broken).map((item) => [item.name, item.drawingCount]), [['Swing', 1], ['EURUSD.m H1', 0]]);
});

test('an exchange\'s workspaces are left out', () => {
  const crypto = recordsOf([makeTab('t', ['c'], 's', [], 'crypto')], [chart('c', 'BTCUSDT')]);
  assert.deepEqual(workspacesOf(crypto), []);
});

test('records are kept exactly as they came', () => {
  let kept = noWorkspaces;
  for (const kind of viewedKinds) kept = changedRecords(kept, kind, { upserts: records[kind], deletes: [] });
  assert.deepEqual(kept, records);
  assert.deepEqual(restoreWorkspaceRecords(JSON.parse(JSON.stringify(kept))), JSON.parse(JSON.stringify(records)));
  assert.deepEqual(Object.keys(changedRecords(kept, 'layout', { upserts: {}, deletes: ['t-pair'] }).layout), ['t-swing']);
  assert.deepEqual(restoreWorkspaceRecords('damaged'), noWorkspaces);
  assert.ok(viewedKinds.every((kind) => (workspaceKinds as readonly string[]).includes(kind)));
});

test('two charts on one market are two rows, each with only its own drawings and the shared ones', () => {
  const dollar: ChartTab = { ...makeTab('t-cfds', ['fast', 'slow', 'aussie']), drawings: { USDX: [line('shared')], AUDUSD: [line('elsewhere')] } };
  const on = recordsOf([dollar], [chart('fast', 'SYNTHETIC:DXY', [line('fast-only')]), { ...chart('slow', 'SYNTHETIC:DXY'), timeframe: 'H4' }, chart('aussie', 'AUDUSD')]);
  const [workspace] = workspacesOf(on);
  const rows = workspaceRows(workspace, [...available, 'AUDUSD']);
  assert.deepEqual(rows.map(({ id, market, timeframe, drawingCount }) => [id, market, timeframe, drawingCount]), [['fast', 'SYNTHETIC:DXY', 'H1', 2], ['slow', 'SYNTHETIC:DXY', 'H4', 1], ['aussie', 'AUDUSD', 'H1', 1]]);
  const idsOf = (id: string) => rowDrawings(on, { USDX: drawingMap([line('everywhere')]) }, workspace.id, rows.find((row) => row.id === id)!).map((drawing) => drawing.id);
  assert.deepEqual(idsOf('fast'), ['fast-only', 'shared', 'everywhere']);
  assert.deepEqual(idsOf('slow'), ['shared', 'everywhere']);
  assert.deepEqual(workspaceMarkets(workspace, [...available, 'AUDUSD']), ['SYNTHETIC:DXY', 'AUDUSD']);
  assert.ok(rowDrawings(on, {}, workspace.id, rows[0]).every((drawing) => drawing.locked));
});

test('a chart shows what is filed under its own instrument, and the rest of the market stays in reach', () => {
  const gold: ChartTab = { ...makeTab('t-gold', ['feed']), drawings: { 'OPENTERM:XAUUSD': [line('on-feed')], XAUUSD: [line('on-broker')] } };
  const on = recordsOf([gold], [chart('feed', 'OPENTERM:XAUUSD')]);
  const [workspace] = workspacesOf(on);
  const rows = workspaceRows(workspace, available);
  assert.deepEqual(rows.map((row) => [row.id, rowDrawings(on, {}, workspace.id, row).map((drawing) => drawing.id)]), [['feed', ['on-feed']], ['XAUUSD', ['on-broker']]]);
});

test('the row on screen is the one opened, else the first on the market', () => {
  const [workspace] = workspacesOf(recordsOf([makeTab('t', ['a', 'b', 'c'])], [chart('a', 'EURUSD'), chart('b', 'EURUSD'), chart('c', 'XAUUSD')]));
  const rows = workspaceRows(workspace, available);
  assert.equal(shownRow(rows, 'b', 'EURUSD')?.id, 'b');
  assert.equal(shownRow(rows, 'b', 'XAUUSD')?.id, 'c', 'the market was changed since');
  assert.equal(shownRow(rows, null, 'EURUSD')?.id, 'a');
  assert.equal(shownRow(rows, 'b', 'USTEC'), null);
});

test('a chart keeps the theme and colours it has on the desktop', () => {
  const settings = { ...defaultSettings, background: '#02111f' };
  const on = recordsOf([makeTab('t', ['navy', 'themed', 'plain'])], [{ ...chart('navy', 'XAUUSD'), settings }, { ...chart('themed', 'EURUSD'), theme: 'kanagawa' }, chart('plain', 'EURUSD')]);
  assert.deepEqual(chartStyleOf(on, 'navy'), { themeId: null, settings });
  assert.deepEqual(chartStyleOf(on, 'themed'), { themeId: 'kanagawa', settings: defaultSettings });
  assert.deepEqual(chartStyleOf(on, 'plain'), { themeId: null, settings: defaultSettings });
  assert.equal(chartStyleOf(on, 'gone'), null);
});
