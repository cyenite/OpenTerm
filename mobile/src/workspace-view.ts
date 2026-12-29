import type { ChartSettings, SerializedDrawing } from '@meridian/charts';
import { restoreSettings } from '@meridian/charts/settings';
import { feedSymbol } from '../../shared/feeds';
import { instrumentKey } from '../../shared/symbol-match';
import type { Json, SyncSourceChange } from '../../shared/sync';
import { workspaceColors } from '../../src/lib/chart-tabs';
import { isObject, restoreDrawingMap, restoreIdList, restoreLayoutDrawings, restoreLayoutRecord, type Records } from '../../src/lib/sync-model';
import type { Watchlist } from '../../src/lib/watchlist-model';
import { marketFor } from './sync-records';

// The desktop's workspaces as the phone shows them. The records stay exactly as they came; the
// phone reads them and never changes them.

export const viewedKinds = ['chart', 'chartDrawings', 'layout', 'layoutCharts', 'layoutDrawings', 'layoutOrder'] as const;

export type ViewedKind = (typeof viewedKinds)[number];

export type WorkspaceRecords = Readonly<Record<ViewedKind, Records>>;

export const noWorkspaces: WorkspaceRecords = { chart: {}, chartDrawings: {}, layout: {}, layoutCharts: {}, layoutDrawings: {}, layoutOrder: {} };

export interface WorkspaceChart {
  readonly id: string;
  readonly symbol: string;
  readonly timeframe: string;
}

// A chart of a workspace, an instrument it holds shared drawings for, or one it lists.
export interface WorkspaceSymbol {
  readonly symbol: string;
  readonly drawingCount: number;
  readonly chartId: string | null;
  readonly timeframe: string | null;
}

export interface PhoneWorkspace {
  readonly id: string;
  readonly name: string;
  readonly color: string;
  readonly charts: readonly WorkspaceChart[];
  readonly symbols: readonly WorkspaceSymbol[];
  readonly drawingCount: number;
}

// One row of a workspace on the phone: a chart, or a market none of its charts shows. `market` is
// null when the feed has no prices for it.
export interface WorkspaceRow extends WorkspaceSymbol {
  readonly id: string;
  readonly market: string | null;
  // The instruments whose shared drawings it shows, as the desktop files them.
  readonly instruments: readonly string[];
}

// How the desktop paints one chart; a chart without a theme of its own follows the window's.
export interface ChartStyle {
  readonly themeId: string | null;
  readonly settings: ChartSettings;
}

export function restoreWorkspaceRecords(value: unknown): WorkspaceRecords {
  const raw = isObject(value as Json) ? value as Partial<Record<ViewedKind, Json>> : {};
  return Object.fromEntries(viewedKinds.map((kind) => [kind, isObject(raw[kind]) ? raw[kind] : {}])) as Record<ViewedKind, Records>;
}

export function changedRecords(records: WorkspaceRecords, kind: ViewedKind, change: SyncSourceChange): WorkspaceRecords {
  const kept = Object.entries(records[kind]).filter(([id]) => !change.deletes.includes(id));
  return { ...records, [kind]: { ...Object.fromEntries(kept), ...change.upserts } };
}

// Records of one workspace arrive one kind at a time, and a newer desktop may write some this
// build cannot read, so each part that does not read is left out alone.
function read<T>(value: Json | undefined, restore: (value: Json) => T, fallback: T): T {
  if (value === undefined) return fallback;
  try {
    return restore(value);
  } catch {
    return fallback;
  }
}

function chartOf(records: WorkspaceRecords, id: string): WorkspaceChart[] {
  const chart = records.chart[id];
  return isObject(chart) && typeof chart.symbol === 'string' && typeof chart.timeframe === 'string' ? [{ id, symbol: chart.symbol, timeframe: chart.timeframe }] : [];
}

// The desktop opens a workspace with the list that carries its name. A list it was paired with by
// hand is not synced, so the name is all the phone can go by.
function listedSymbols(name: string | undefined, lists: readonly Watchlist[]): string[] {
  const wanted = name?.trim().toLowerCase();
  const list = wanted ? lists.find((candidate) => candidate.name.trim().toLowerCase() === wanted) : undefined;
  return list?.entries.flatMap((entry) => entry.kind === 'symbol' ? [entry.name] : []) ?? [];
}

// The forex market's workspaces in the desktop's order; an exchange's contracts have no market here.
// Each has every chart it holds, those past its layout's slots too, and every symbol it was drawn on
// or lists: a chart moved to another symbol leaves its drawings behind under the first.
export function workspacesOf(records: WorkspaceRecords, lists: readonly Watchlist[] = []): PhoneWorkspace[] {
  const order = read(records.layoutOrder.fx, restoreIdList, []);
  const listed = order.filter((id) => id in records.layout);
  const rest = Object.keys(records.layout).filter((id) => !listed.includes(id)).sort();
  return [...listed, ...rest].flatMap((id, index): PhoneWorkspace[] => {
    const layout = read(records.layout[id], restoreLayoutRecord, null);
    if (layout?.market !== 'fx') return [];
    const charts = read(records.layoutCharts[id], restoreIdList, []).flatMap((chartId) => chartOf(records, chartId));
    const drawn = Object.entries(read(records.layoutDrawings[id], restoreLayoutDrawings, {})).filter(([, drawings]) => drawings.length);
    if (!charts.length && !drawn.length) return [];
    const symbols = [
      ...charts.map(({ id: chartId, symbol, timeframe }) => ({ symbol, chartId, timeframe, drawingCount: read(records.chartDrawings[chartId], restoreDrawingMap, []).length })),
      ...drawn.map(([symbol, drawings]) => ({ symbol, chartId: null, timeframe: null, drawingCount: drawings.length })),
      ...listedSymbols(layout.name, lists).map((symbol) => ({ symbol, chartId: null, timeframe: null, drawingCount: 0 })),
    ];
    return [{
      id,
      charts,
      symbols,
      name: layout.name ?? (charts.length ? `${feedSymbol(charts[0].symbol)} ${charts[0].timeframe}` : feedSymbol(symbols[0].symbol)),
      color: (workspaceColors.find((color) => color.key === layout.color) ?? workspaceColors[index % workspaceColors.length]).value,
      drawingCount: symbols.reduce((total, item) => total + item.drawingCount, 0),
    }];
  });
}

// A workspace's charts, each a row of its own as each has its own drawings and colours, then every
// other market it was drawn on or lists, once.
export function workspaceRows(workspace: PhoneWorkspace, available: readonly string[]): WorkspaceRow[] {
  const shared = workspace.symbols.filter((item) => item.chartId === null);
  const charts = workspace.symbols.flatMap((item): WorkspaceRow[] => {
    const market = marketFor(item.symbol, available);
    if (item.chartId === null || market === null) return [];
    const instrument = instrumentKey(item.symbol);
    const sharedCount = shared.reduce((total, { symbol, drawingCount }) => symbol === instrument ? total + drawingCount : total, 0);
    return [{ ...item, market, id: item.chartId, instruments: [instrument], drawingCount: item.drawingCount + sharedCount }];
  });
  const chartIds = new Set(charts.map((row) => row.id));
  const chartMarkets = new Set(charts.map((row) => row.market));
  const chartInstruments = new Set(charts.flatMap((row) => row.instruments));
  const others = new Map<string, WorkspaceRow>();
  for (const item of workspace.symbols) {
    const instrument = instrumentKey(item.symbol);
    if (item.chartId === null ? chartInstruments.has(instrument) : chartIds.has(item.chartId)) continue;
    const market = marketFor(item.symbol, available);
    if (!item.drawingCount && chartMarkets.has(market)) continue;
    const id = market ?? feedSymbol(item.symbol);
    const known = others.get(id);
    others.set(id, known
      ? { ...known, timeframe: known.timeframe ?? item.timeframe, drawingCount: known.drawingCount + item.drawingCount, instruments: [...new Set([...known.instruments, instrument])] }
      : { ...item, id, market, chartId: null, instruments: [instrument] });
  }
  return [...charts, ...others.values()];
}

// The row on screen: the one opened, or the first on a market reached some other way.
export const shownRow = (rows: readonly WorkspaceRow[], id: string | null, market: string): WorkspaceRow | null =>
  rows.find((row) => row.id === id && row.market === market) ?? rows.find((row) => row.market === market) ?? null;

// The markets of a workspace the feed has prices for, each once.
export const workspaceMarkets = (workspace: PhoneWorkspace, available: readonly string[]): string[] => [...new Set(workspaceRows(workspace, available).flatMap((row) => row.market ?? []))];

// They are locked, since a change made on the phone has nowhere to go.
const viewedOnce = (drawings: readonly SerializedDrawing[]): SerializedDrawing[] => [...new Map(drawings.map((drawing) => [drawing.id, { ...drawing, locked: true }])).values()];

// Exactly what the desktop draws on one chart: its own drawings, then its workspace's and the
// symbol's for that instrument.
export function rowDrawings(records: WorkspaceRecords, symbolDrawings: Records, workspaceId: string, row: WorkspaceRow): SerializedDrawing[] {
  const own = row.chartId === null ? [] : read(records.chartDrawings[row.chartId], restoreDrawingMap, []);
  const shared = read(records.layoutDrawings[workspaceId], restoreLayoutDrawings, {});
  return viewedOnce([
    ...own,
    ...row.instruments.flatMap((instrument) => shared[instrument] ?? []),
    ...row.instruments.flatMap((instrument) => read(symbolDrawings[instrument], restoreDrawingMap, [])),
  ]);
}

export function chartStyleOf(records: WorkspaceRecords, chartId: string): ChartStyle | null {
  const chart = records.chart[chartId];
  return isObject(chart) ? { themeId: typeof chart.theme === 'string' ? chart.theme : null, settings: restoreSettings(chart.settings) } : null;
}

// Every drawing on `market` in these workspaces together: each one's shared drawings, those of its
// charts on that market, and the symbol's own from broker charts.
export function workspaceDrawings(records: WorkspaceRecords, brokerDrawings: Records, shown: readonly PhoneWorkspace[], market: string, available: readonly string[]): SerializedDrawing[] {
  const isShown = (name: string) => marketFor(name, available) === market;
  const shared = shown.flatMap((workspace) => Object.entries(read(records.layoutDrawings[workspace.id], restoreLayoutDrawings, {})).flatMap(([symbol, drawings]) => isShown(symbol) ? drawings : []));
  const own = shown.flatMap((workspace) => workspace.charts).flatMap((chart) => isShown(chart.symbol) ? read(records.chartDrawings[chart.id], restoreDrawingMap, []) : []);
  const bySymbol = Object.entries(brokerDrawings).flatMap(([symbol, drawings]) => isShown(symbol) ? read(drawings, restoreDrawingMap, []) : []);
  return viewedOnce([...own, ...shared, ...bySymbol]);
}
