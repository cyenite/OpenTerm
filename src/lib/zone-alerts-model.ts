import type { AlertSpan } from '../../shared/feed-alerts';
import type { Drawing } from './chart-model';
import { conditionFor, isArmed, type AlertQuote, type AlertZone, type PriceAlert } from './price-alerts-model';

// Alerts that watch a drawing: the prices a rectangle spans, or the one a horizontal line marks.

export interface PriceRange {
  readonly low: number;
  readonly high: number;
}

// A drawing where it is kept now. `instrument` is what its chart shows, which is not always what the
// alert was set on: a chart keeps its drawings when it changes symbol.
export interface PlacedDrawing {
  readonly drawing: Drawing;
  readonly instrument: string;
}

const zoneTools: ReadonlySet<string> = new Set(['rectangle', 'horizontal-line', 'horizontal-ray']);

export const canAlertOn = (drawing: Drawing): boolean => zoneTools.has(drawing.type) && rangeOf(drawing, 8) !== null;

export function rangeOf({ type, anchors }: Drawing, digits: number): PriceRange | null {
  const prices = (type === 'rectangle' ? anchors.slice(0, 2) : anchors.slice(0, 1)).map((anchor) => Number(anchor.price.toFixed(digits)));
  const low = Math.min(...prices);
  return Number.isFinite(low) && low > 0 ? { low, high: Math.max(...prices) } : null;
}

// Undefined for a line, whose edges are the same.
export const spanOf = (zone: AlertSpan | undefined): AlertSpan | undefined => zone && zone.high > zone.low ? { low: zone.low, high: zone.high } : undefined;

// Waits at the edge price would reach first. With price already between the edges, or no price yet,
// it waits for price to leave, so it never fires the moment it is set or moved.
export function armedOnZone(alert: PriceAlert, zone: Omit<AlertZone, 'isInside'>, quote: AlertQuote | undefined): PriceAlert {
  const bid = quote && quote.bid > 0 ? quote.bid : null;
  const isBelow = bid !== null && bid < zone.low;
  const isInside = bid === null || (!isBelow && bid <= zone.high);
  const price = isBelow ? zone.low : zone.high;
  return { ...alert, price, condition: conditionFor('bid', price, bid === null || isInside ? undefined : quote), zone: { ...zone, isInside } };
}

// Price has left the zone it was in: from here on, coming back fires the alert.
export function leftZone(alert: PriceAlert, quote: AlertQuote): PriceAlert {
  const { zone } = alert;
  if (!zone?.isInside || !(quote.bid > 0) || (quote.bid >= zone.low && quote.bid <= zone.high)) return alert;
  return armedOnZone(alert, zone, quote);
}

export interface FollowedAlerts {
  readonly alerts: readonly PriceAlert[];
  // Alerts whose drawing went away, kept so that undoing the deletion brings them back.
  readonly parked: readonly PriceAlert[];
}

interface FollowOptions {
  readonly placed: ReadonlyMap<string, PlacedDrawing>;
  // Drawings that have been here since the app started. Only one of these can be deleted: with sync,
  // an alert may arrive before the drawing it watches.
  readonly seen: ReadonlySet<string>;
  readonly digitsOf: (symbol: string) => number;
  readonly quoteOf: (symbol: string) => AlertQuote | undefined;
  readonly instrumentOf: (symbol: string) => string;
}

// Keeps armed alerts on their drawings: moved, renamed, deleted or brought back. Returns `current`
// itself when nothing changed.
export function followDrawings(current: FollowedAlerts, { placed, seen, digitsOf, quoteOf, instrumentOf }: FollowOptions): FollowedAlerts {
  const parked: PriceAlert[] = [];
  let isChanged = false;
  const kept = current.alerts.flatMap((alert) => {
    if (!alert.zone || !isArmed(alert)) return [alert];
    const found = placed.get(alert.zone.drawingId);
    if (!found) {
      if (!seen.has(alert.zone.drawingId)) return [alert];
      parked.push(alert);
      isChanged = true;
      return [];
    }
    const range = found.instrument === instrumentOf(alert.symbol) ? rangeOf(found.drawing, digitsOf(alert.symbol)) : null;
    if (!range) return [alert];
    const label = found.drawing.text?.trim() ?? '';
    const isMoved = range.low !== alert.zone.low || range.high !== alert.zone.high;
    if (!isMoved && label === alert.zone.label) return [alert];
    isChanged = true;
    const zone = { ...alert.zone, ...range, label };
    return [isMoved ? armedOnZone(alert, zone, quoteOf(alert.symbol)) : { ...alert, zone }];
  });
  const ids = new Set(kept.map((alert) => alert.id));
  const [back, away] = [true, false].map((isBack) => current.parked.filter((alert) => placed.has(alert.zone!.drawingId) === isBack));
  if (!isChanged && !back.length) return current;
  const returned = back.filter((alert) => !ids.has(alert.id)).map((alert) => armedOnZone(alert, alert.zone!, quoteOf(alert.symbol)));
  return { alerts: [...kept, ...returned], parked: [...away, ...parked] };
}
