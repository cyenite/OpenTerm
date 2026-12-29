import { alertsState, removePriceAlert, replacePriceAlerts } from './alerts';
import { followDrawings, type DrawingEdge, type DrawingLink, type FollowedAlerts } from './drawing-alerts-model';
import { drawings } from './drawings';
import { feed } from './feed';
import { Store } from '../../src/lib/store';

const KEY = 'openterm-charts.drawing-alerts';

const isLink = (value: unknown): value is DrawingLink => {
  const link = (value ?? {}) as Partial<Record<keyof DrawingLink, unknown>>;
  return (link.edge === 'low' || link.edge === 'high') && [link.symbol, link.alertId, link.drawingId].every((part) => typeof part === 'string');
};

function load(): readonly DrawingLink[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    return Array.isArray(raw) ? raw.filter(isLink) : [];
  } catch {
    return [];
  }
}

export const drawingAlerts = new Store<Pick<FollowedAlerts, 'links' | 'parked'>>({ links: load(), parked: [] });

drawingAlerts.subscribe(() => localStorage.setItem(KEY, JSON.stringify(drawingAlerts.get().links)));

export function linkAlert(alertId: string, symbol: string, drawingId: string, edge: DrawingEdge): void {
  drawingAlerts.set(({ links }) => ({ links: [...links, { edge, symbol, alertId, drawingId }] }));
}

// An alert given a price of its own no longer follows its drawing.
export function unlinkAlert(alertId: string): void {
  drawingAlerts.set(({ links }) => links.some((link) => link.alertId === alertId) ? { links: links.filter((link) => link.alertId !== alertId) } : {});
}

// The alerts still waiting on this drawing.
export function alertsOnDrawing(links: readonly DrawingLink[], drawingId: string): string[] {
  const waiting = new Set(alertsState.get().alerts.prices.filter((alert) => alert.triggeredAt === null).map((alert) => alert.id));
  return links.flatMap((link) => link.drawingId === drawingId && waiting.has(link.alertId) ? [link.alertId] : []);
}

export const removeDrawingAlerts = (drawingId: string): void => alertsOnDrawing(drawingAlerts.get().links, drawingId).forEach(removePriceAlert);

// Drawings change for many reasons (a drag, an undo, sync), so the alerts follow what is stored
// rather than any one of them.
export function startDrawingAlerts(): void {
  drawings.subscribe(() => {
    const { links, parked } = drawingAlerts.get();
    if (!links.length) return;
    const { prices } = alertsState.get().alerts;
    const current: FollowedAlerts = { links, prices, parked };
    const next = followDrawings(current, (symbol) => drawings.get().bySymbol[symbol] ?? [], (symbol) => feed.market(symbol)?.digits ?? 5);
    if (next === current) return;
    drawingAlerts.set({ links: next.links, parked: next.parked });
    replacePriceAlerts(next.prices);
  });
}
