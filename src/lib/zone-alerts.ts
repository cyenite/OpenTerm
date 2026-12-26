import { feedSymbol } from '../../shared/feeds';
import { instrumentKey } from '../../shared/symbol-match';
import { quoteOf, removeAlert } from './alert-commands';
import type { Drawing } from './chart-model';
import { symbolDigits } from './feed-symbols';
import { alertText, priceAlerts, updateAlerts } from './price-alerts';
import { alertOwner, isArmed, type PriceAlert } from './price-alerts-model';
import { log, session } from './session';
import { symbolDrawings } from './symbol-drawings';
import { workspace } from './workspace';
import { armedOnZone, canAlertOn, followDrawings, rangeOf, type PlacedDrawing } from './zone-alerts-model';

export const alertOnDrawing = (drawingId: string): PriceAlert | undefined => priceAlerts.get().alerts.find((alert) => alert.zone?.drawingId === drawingId && isArmed(alert));

function addZoneAlert(symbol: string, profileId: string, drawing: Drawing): void {
  const range = rangeOf(drawing, symbolDigits(symbol));
  if (!range) return;
  const now = Date.now();
  const blank: PriceAlert = { id: crypto.randomUUID(), symbol, profileId, price: range.high, condition: 'bidBelow', createdAt: now, triggeredAt: null, isEnabled: true };
  const alert = armedOnZone(blank, { ...range, drawingId: drawing.id, label: drawing.text?.trim() ?? '' }, quoteOf(symbol));
  try {
    updateAlerts([...priceAlerts.get().alerts, alert]);
    log(`Alert added on ${alertText(alert)}.${alert.zone?.isInside ? ' It fires when price leaves and comes back.' : ''}`, 'Alerts');
  } catch {
    log('The alert could not be saved.', 'Alerts');
  }
}

export interface DrawingAlertAction {
  readonly icon: string;
  readonly isOn: boolean;
  readonly label: string;
  readonly action: () => void;
}

// What a chart offers for the drawing picked on it: an alert at its prices, or that alert's end.
export function drawingAlertActions(symbol: string, drawing: Drawing): DrawingAlertAction[] {
  const profileId = alertOwner(symbol, session.get().profileId);
  if (profileId === null || !canAlertOn(drawing)) return [];
  const alert = alertOnDrawing(drawing.id);
  if (alert) return [{ icon: 'alert', isOn: true, label: `Remove alert on ${feedSymbol(alert.symbol)}`, action: () => removeAlert(alert.id) }];
  return [{ icon: 'alert', isOn: false, label: drawing.type === 'rectangle' ? 'Alert when price reaches this zone' : 'Alert when price reaches this line', action: () => addZoneAlert(symbol, profileId, drawing) }];
}

function placedDrawings(): Map<string, PlacedDrawing> {
  const placed = new Map<string, PlacedDrawing>();
  const place = (instrument: string, drawings: readonly Drawing[]) => { for (const drawing of drawings) placed.set(drawing.id, { drawing, instrument }); };
  const { charts, tabs } = workspace.get();
  for (const chart of charts) place(instrumentKey(chart.symbol), chart.drawings);
  for (const tab of tabs) for (const [instrument, drawings] of Object.entries(tab.drawings)) place(instrument, drawings);
  for (const [instrument, drawings] of Object.entries(symbolDrawings.get().bySymbol)) place(instrument, drawings);
  return placed;
}

// Drawings change for many reasons (a drag, an undo, sync, the agent), so the alerts follow what is
// stored rather than any one of them.
export function startZoneAlerts(): void {
  const seen = new Set<string>();
  let parked: readonly PriceAlert[] = [];
  let checked: readonly unknown[] = [];
  let isFollowing = false;
  const follow = () => {
    if (isFollowing) return;
    const { charts, tabs } = workspace.get();
    const sources = [charts, tabs, symbolDrawings.get().bySymbol, priceAlerts.get().alerts];
    if (sources.every((source, index) => source === checked[index])) return;
    checked = sources;
    const { alerts } = priceAlerts.get();
    if (!parked.length && !alerts.some((alert) => alert.zone)) return;
    const placed = placedDrawings();
    for (const { zone } of alerts) if (zone && placed.has(zone.drawingId)) seen.add(zone.drawingId);
    const current = { alerts, parked };
    const next = followDrawings(current, { seen, placed, quoteOf, digitsOf: symbolDigits, instrumentOf: instrumentKey });
    if (next === current) return;
    parked = next.parked;
    isFollowing = true;
    try { updateAlerts([...next.alerts]); }
    catch { log('The alerts on your drawings could not be saved.', 'Alerts'); }
    finally { isFollowing = false; }
  };
  workspace.subscribe(follow);
  priceAlerts.subscribe(follow);
  symbolDrawings.subscribe(follow);
  follow();
}
