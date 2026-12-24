import type { SerializedDrawing } from '@meridian/charts';
import { feedSymbol } from '../../shared/feeds';
import type { Json, SyncSourceChange } from '../../shared/sync';
import { layoutCount } from '../../src/lib/chart-layouts';
import { workspaceColors } from '../../src/lib/chart-tabs';
import { isObject, restoreDrawingMap, restoreIdList, restoreLayoutDrawings, restoreLayoutRecord, type Records } from '../../src/lib/sync-model';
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

export interface PhoneWorkspace {
  readonly id: string;
  readonly name: string;
  readonly color: string;
  readonly charts: readonly WorkspaceChart[];
  readonly drawingCount: number;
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

// The forex market's workspaces in the desktop's order; an exchange's contracts have no market here.
export function workspacesOf(records: WorkspaceRecords): PhoneWorkspace[] {
  const order = read(records.layoutOrder.fx, restoreIdList, []);
  const listed = order.filter((id) => id in records.layout);
  const rest = Object.keys(records.layout).filter((id) => !listed.includes(id)).sort();
  return [...listed, ...rest].flatMap((id, index): PhoneWorkspace[] => {
    const layout = read(records.layout[id], restoreLayoutRecord, null);
    if (layout?.market !== 'fx') return [];
    const charts = read(records.layoutCharts[id], restoreIdList, []).slice(0, layoutCount(layout.layout)).flatMap((chartId) => chartOf(records, chartId));
    if (!charts.length) return [];
    const shared = Object.values(read(records.layoutDrawings[id], restoreLayoutDrawings, {})).flat().length;
    const own = charts.flatMap((chart) => read(records.chartDrawings[chart.id], restoreDrawingMap, [])).length;
    return [{
      id,
      charts,
      name: layout.name ?? `${feedSymbol(charts[0].symbol)} ${charts[0].timeframe}`,
      color: (workspaceColors.find((color) => color.key === layout.color) ?? workspaceColors[index % workspaceColors.length]).value,
      drawingCount: shared + own,
    }];
  });
}

// What the desktop would draw on charts of `market` in these workspaces: each one's shared drawings,
// those of its charts on that market, and the symbol's own from broker charts. They are locked,
// since a change made on the phone has nowhere to go.
export function workspaceDrawings(records: WorkspaceRecords, brokerDrawings: Records, shown: readonly PhoneWorkspace[], market: string, available: readonly string[]): SerializedDrawing[] {
  const isShown = (name: string) => marketFor(name, available) === market;
  const shared = shown.flatMap((workspace) => Object.entries(read(records.layoutDrawings[workspace.id], restoreLayoutDrawings, {})).flatMap(([symbol, drawings]) => isShown(symbol) ? drawings : []));
  const own = shown.flatMap((workspace) => workspace.charts).flatMap((chart) => isShown(chart.symbol) ? read(records.chartDrawings[chart.id], restoreDrawingMap, []) : []);
  const bySymbol = Object.entries(brokerDrawings).flatMap(([symbol, drawings]) => isShown(symbol) ? read(drawings, restoreDrawingMap, []) : []);
  const byId = new Map([...own, ...shared, ...bySymbol].map((drawing) => [drawing.id, { ...drawing, locked: true }]));
  return [...byId.values()];
}
