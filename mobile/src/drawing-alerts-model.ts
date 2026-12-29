import type { SerializedDrawing } from '@meridian/charts';
import type { PriceAlert } from '../../shared/feed-alerts';
import { canAlertOn, rangeOf } from '../../src/lib/zone-alerts-model';

// Which drawing an alert was set on. The feed server knows an alert only by its price, so this stays
// on the phone, which moves the price when the drawing moves.

export type DrawingEdge = 'low' | 'high';

export interface DrawingPrice {
  readonly edge: DrawingEdge;
  readonly price: number;
}

export interface DrawingLink {
  readonly edge: DrawingEdge;
  readonly symbol: string;
  readonly alertId: string;
  readonly drawingId: string;
}

export interface FollowedAlerts {
  readonly links: readonly DrawingLink[];
  readonly prices: readonly PriceAlert[];
  // Alerts whose drawing was deleted, kept so that undoing the deletion brings them back.
  readonly parked: readonly PriceAlert[];
}

// Where an alert on this drawing starts: the line's price, or the edge of a zone nearest the bid.
// Null for a drawing that marks no price to wait for.
export function drawingPrice(drawing: SerializedDrawing, digits: number, bid: number | undefined): DrawingPrice | null {
  const range = canAlertOn(drawing) ? rangeOf(drawing, digits) : null;
  if (!range) return null;
  const isLowNearer = bid !== undefined && Math.abs(range.low - bid) < Math.abs(range.high - bid);
  return isLowNearer ? { edge: 'low', price: range.low } : { edge: 'high', price: range.high };
}

// Keeps alerts on their drawings: moved, deleted or brought back. Returns `current` itself when
// nothing changed. An alert that fired stays where it fired.
export function followDrawings(current: FollowedAlerts, drawnOn: (symbol: string) => readonly SerializedDrawing[], digitsOf: (symbol: string) => number): FollowedAlerts {
  const prices = new Map(current.prices.map((alert) => [alert.id, alert]));
  const parked = new Map(current.parked.map((alert) => [alert.id, alert]));
  const links = current.links.filter(({ alertId }) => prices.has(alertId) || parked.has(alertId));
  let isChanged = links.length !== current.links.length;
  for (const { edge, symbol, alertId, drawingId } of links) {
    const alert = prices.get(alertId) ?? parked.get(alertId)!;
    if (alert.triggeredAt !== null) continue;
    const drawing = drawnOn(symbol).find((candidate) => candidate.id === drawingId);
    if (!drawing) {
      if (!prices.delete(alertId)) continue;
      parked.set(alertId, alert);
      isChanged = true;
      continue;
    }
    const range = rangeOf(drawing, digitsOf(symbol));
    const price = range?.[edge] ?? alert.price;
    if (!parked.delete(alertId) && price === alert.price) continue;
    prices.set(alertId, { ...alert, price });
    isChanged = true;
  }
  return isChanged ? { links, prices: [...prices.values()], parked: [...parked.values()] } : current;
}
