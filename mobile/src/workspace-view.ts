import type { ChartSettings, SerializedDrawing } from '@meridian/charts';
import { restoreSettings } from '@meridian/charts/settings';
import { feedSymbol } from '../../shared/feeds';
import { instrumentKey } from '../../shared/symbol-match';
import type { Json, SyncSourceChange } from '../../shared/sync';
import { workspaceColors } from '../../src/lib/chart-tabs';
import { isObject, orderedItems, orderedMap, restoreDrawingMap, restoreIdList, restoreLayoutDrawings, restoreLayoutRecord, type Records } from '../../src/lib/sync-model';
import type { Watchlist } from '../../src/lib/watchlist-model';
import { marketFor } from './sync-records';

// The desktop's workspaces as the phone shows them. The records stay exactly as they came, but for
// the drawings changed here.

export const workspaceKinds = ['chart', 'chartDrawings', 'layout', 'layoutCharts', 'layoutDrawings', 'layoutOrder'] as const;

export type PhoneWorkspaceKind = (typeof workspaceKinds)[number];

export const editedKinds = ['chartDrawings', 'layoutDrawings'] as const satisfies readonly PhoneWorkspaceKind[];

export type WorkspaceRecords = Readonly<Record<PhoneWorkspaceKind, Records>>;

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
  const raw = isObject(value as Json) ? value as Partial<Record<PhoneWorkspaceKind, Json>> : {};
  return Object.fromEntries(workspaceKinds.map((kind) => [kind, isObject(raw[kind]) ? raw[kind] : {}])) as Record<PhoneWorkspaceKind, Records>;
}

export function changedRecords(records: WorkspaceRecords, kind: PhoneWorkspaceKind, change: SyncSourceChange): WorkspaceRecords {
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

// A record that holds drawings: a chart's own, a workspace's shared ones for some instruments, or
// those a symbol has on every chart.
export type DrawingHome =
  | { readonly kind: 'chartDrawings'; readonly id: string }
  | { readonly kind: 'symbolDrawings'; readonly id: string }
  | { readonly kind: 'layoutDrawings'; readonly id: string; readonly instruments: readonly string[] };

export interface HeldDrawings {
  readonly records: WorkspaceRecords;
  // Drawings on broker charts, by instrument.
  readonly bySymbol: Records;
}

// Exactly what the desktop draws on one chart: its own drawings, then its workspace's and the
// symbol's for that instrument.
export const rowHomes = (workspaceId: string, { chartId, instruments }: WorkspaceRow): DrawingHome[] => [
  ...(chartId === null ? [] : [{ kind: 'chartDrawings' as const, id: chartId }]),
  { kind: 'layoutDrawings', id: workspaceId, instruments },
  ...instruments.map((id) => ({ kind: 'symbolDrawings' as const, id })),
];

// Every drawing on `market` in these workspaces together: those of their charts on that market, each
// one's shared drawings, and the symbol's own from broker charts.
export function marketHomes({ records, bySymbol }: HeldDrawings, shown: readonly PhoneWorkspace[], market: string, available: readonly string[]): DrawingHome[] {
  const isShown = (name: string) => marketFor(name, available) === market;
  return [
    ...shown.flatMap((workspace) => workspace.charts).filter((chart) => isShown(chart.symbol)).map(({ id }) => ({ kind: 'chartDrawings' as const, id })),
    ...shown.map(({ id }) => ({ kind: 'layoutDrawings' as const, id, instruments: Object.keys(read(records.layoutDrawings[id], restoreLayoutDrawings, {})).filter(isShown) })),
    ...Object.keys(bySymbol).filter(isShown).map((id) => ({ kind: 'symbolDrawings' as const, id })),
  ];
}

function drawingsIn({ records, bySymbol }: HeldDrawings, home: DrawingHome): readonly SerializedDrawing[] {
  if (home.kind === 'chartDrawings') return read(records.chartDrawings[home.id], restoreDrawingMap, []);
  if (home.kind === 'symbolDrawings') return read(bySymbol[home.id], restoreDrawingMap, []);
  const shared = read(records.layoutDrawings[home.id], restoreLayoutDrawings, {});
  return home.instruments.flatMap((instrument) => shared[instrument] ?? []);
}

// The drawings of these homes, each once.
export const drawingsOf = (held: HeldDrawings, homes: readonly DrawingHome[]): SerializedDrawing[] =>
  [...new Map(homes.flatMap((home) => drawingsIn(held, home)).map((drawing) => [drawing.id, drawing])).values()];

export interface DrawingEdits {
  readonly changed: readonly SerializedDrawing[];
  readonly removedIds: readonly string[];
}

// Where a removed drawing was, so undoing puts it back there. `instrument` is a shared drawing's.
interface DrawingPlace {
  readonly id: string;
  readonly kind: DrawingHome['kind'];
  readonly instrument: string | null;
}

export type RemovedDrawings = ReadonlyMap<string, readonly DrawingPlace[]>;

export interface EditedDrawings extends HeldDrawings {
  readonly removed: RemovedDrawings;
}

// Writes the edits into the records the drawings came from. One kept in several of them is changed
// in each, or the copy left behind would show in its place.
export function editDrawings({ records, bySymbol, removed }: EditedDrawings, homes: readonly DrawingHome[], { changed, removedIds }: DrawingEdits): EditedDrawings {
  const places = new Map(removed);
  const next = { chartDrawings: { ...records.chartDrawings }, layoutDrawings: { ...records.layoutDrawings }, symbolDrawings: { ...bySymbol } };
  for (const id of removedIds) places.delete(id);
  // A symbol whose last drawing was removed has no record, so it is not among the homes on screen.
  const emptied = changed.flatMap(({ id }) => removed.get(id) ?? [])
    .filter((place, index, all) => ![...homes, ...all.slice(0, index)].some(({ id, kind }) => id === place.id && kind === place.kind))
    .map(({ id, kind, instrument }): DrawingHome => kind === 'layoutDrawings' ? { id, kind, instruments: [instrument!] } : { id, kind });
  for (const home of [...homes, ...emptied]) {
    const { id: homeId, kind } = home;
    const record = next[kind][homeId];
    if (record === undefined ? kind !== 'symbolDrawings' : !isObject(record)) continue;
    const items = new Map(orderedItems(isObject(record) ? record : {}));
    const isHere = (id: string) => items.has(id) && (home.kind !== 'layoutDrawings' || home.instruments.includes(String((items.get(id) as { symbol?: Json }).symbol)));
    let isEdited = false;
    for (const id of removedIds) {
      if (!isHere(id)) continue;
      const instrument = kind === 'layoutDrawings' ? String((items.get(id) as { symbol: Json }).symbol) : null;
      places.set(id, [...places.get(id) ?? [], { id: homeId, kind, instrument }]);
      items.delete(id);
      isEdited = true;
    }
    for (const drawing of changed) {
      const place = removed.get(drawing.id)?.find((candidate) => candidate.kind === kind && candidate.id === homeId);
      if (!isHere(drawing.id) && !place) continue;
      const item = items.get(drawing.id) as { symbol: Json } | undefined;
      items.set(drawing.id, (kind === 'layoutDrawings' ? { symbol: item?.symbol ?? place!.instrument, drawing } : drawing) as unknown as Json);
      isEdited = true;
    }
    if (!isEdited) continue;
    // As on the desktop, a symbol without drawings has no record.
    if (kind === 'symbolDrawings' && !items.size) delete next[kind][homeId];
    else next[kind][homeId] = orderedMap([...items].map(([id, value]) => ({ id, value })), ({ value }) => value);
  }
  for (const { id } of changed) places.delete(id);
  return { records: { ...records, chartDrawings: next.chartDrawings, layoutDrawings: next.layoutDrawings }, bySymbol: next.symbolDrawings, removed: places };
}

export function chartStyleOf(records: WorkspaceRecords, chartId: string): ChartStyle | null {
  const chart = records.chart[chartId];
  return isObject(chart) ? { themeId: typeof chart.theme === 'string' ? chart.theme : null, settings: restoreSettings(chart.settings) } : null;
}
