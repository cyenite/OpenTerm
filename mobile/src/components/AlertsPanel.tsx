import { useEffect, useState } from 'react';
import { feedSymbol, isSyntheticSymbol } from '../../../shared/feeds';
import { useStore } from '../../../src/lib/store';
import type { PriceAlert } from '../../../shared/feed-alerts';
import { alertsState, changePriceAlert, clearFired, removePriceAlert, type AlertSync } from '../alerts';
import { hasPush as hasPushBuild } from '../config';
import { drawingAlerts } from '../drawing-alerts';
import type { DrawingLink } from '../drawing-alerts-model';
import { feed } from '../feed';
import { isNativeApp } from '../native';
import { formatPrice } from '../use-market';
import { AlertComposer, type AlertStart } from './AlertComposer';
import { Icon } from './Icon';

interface AlertsPanelProps {
  readonly symbol: string;
  // Where a new alert starts; the market's price without one.
  readonly start?: AlertStart;
  readonly onCreated?: () => void;
}

const syncText: Record<AlertSync, string> = {
  local: 'Saved on this phone.',
  syncing: 'Saving to the feed server...',
  synced: 'Checked by the feed server, even with the app closed.',
  offline: 'Saved on this phone. The feed server can\'t be reached, so alerts fire only while the app is open.',
  unsupported: 'Saved on this phone. This feed server doesn\'t keep alerts yet, so they fire only while the app is open.',
};

const firedFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const selectLinks = (state: { links: readonly DrawingLink[] }) => state.links;
const selectQuotes = (state: { quotes: Readonly<Record<string, { bid: number }>> }) => state.quotes;

// New alerts start from the market on the chart; every alert, on every market, is listed under.
// Without a token the alerts still fire, but only show while the app is open.
const pushHint = !isNativeApp ? 'In a browser they show while this page is open.'
  : hasPushBuild ? 'Allow notifications to get them with the app closed.'
  : 'Notifications are off in this build.';

export function AlertsPanel({ symbol, start, onCreated }: AlertsPanelProps) {
  const quotes = useStore(feed.quotes, selectQuotes);
  const { alerts, sync, hasPush, fired: firedNow } = useStore(alertsState, (state) => state);
  const links = useStore(drawingAlerts, selectLinks);
  const [editedId, setEditedId] = useState<string | null>(null);
  const active = alerts.prices.filter((alert) => alert.triggeredAt === null);
  const edited = active.find((alert) => alert.id === editedId);
  const fired = alerts.prices.filter((alert) => alert.triggeredAt !== null).sort((left, right) => right.triggeredAt! - left.triggeredAt!);

  useEffect(clearFired, [firedNow]);

  return (
    <>
      {edited ? <AlertComposer key={edited.id} symbol={edited.symbol} alert={edited} onDone={() => setEditedId(null)} /> : isSyntheticSymbol(symbol) ? <p className="sheet-hint">Alerts on {feedSymbol(symbol)} are not available on the phone: it is worked out here, and the feed server that checks alerts does not know it. Set them in OpenTerm on your computer.</p> : <AlertComposer symbol={symbol} start={start} onDone={onCreated} />}
      <p className="sheet-hint sync-line">{syncText[sync]}{sync === 'synced' && !hasPush ? ` ${pushHint}` : ''}</p>
      <section className="sheet-section">
        <h3>Active</h3>
        {active.length ? active.map((alert) => <AlertRow key={alert.id} alert={alert} bid={quotes[alert.symbol]?.bid} hasDrawing={links.some((link) => link.alertId === alert.id)} onEdit={() => setEditedId(alert.id)} />) : <p className="sheet-hint">Alerts you create show here until they fire.</p>}
      </section>
      {fired.length > 0 && (
        <section className="sheet-section">
          <h3>Fired</h3>
          {fired.map((alert) => (
            <div key={alert.id} className="alert-row is-fired">
              <span className="alert-icon"><Icon name="check" size={16} /></span>
              <span className="alert-copy">
                <span className="alert-title">{alert.symbol} {alert.condition} <b className="num">{formatPrice(alert.price, feed.market(alert.symbol)?.digits ?? 5)}</b></span>
                <span className="alert-meta">{firedFormat.format(alert.triggeredAt!)}{alert.note ? `, ${alert.note}` : ''}</span>
              </span>
              <button className="text-button tap" onClick={() => changePriceAlert(alert.id, { isEnabled: true })}>Re-arm</button>
              <button className="icon-button tap" aria-label="Delete alert" onClick={() => removePriceAlert(alert.id)}><Icon name="trash" size={17} /></button>
            </div>
          ))}
        </section>
      )}
    </>
  );
}

interface AlertRowProps {
  readonly bid: number | undefined;
  readonly alert: PriceAlert;
  readonly hasDrawing: boolean;
  readonly onEdit: () => void;
}

// How far price is from the alert, as a bar that fills as price closes in, up to 2% away.
function AlertRow({ bid, alert, hasDrawing, onEdit }: AlertRowProps) {
  const digits = feed.market(alert.symbol)?.digits ?? 5;
  const distance = bid ? (alert.price - bid) / bid * 100 : null;
  const closeness = distance === null ? 0 : Math.max(0.04, 1 - Math.min(1, Math.abs(distance) / 2));
  return (
    <div className={alert.isEnabled ? 'alert-row' : 'alert-row is-paused'}>
      <span className="alert-icon"><Icon name="bell" size={16} /></span>
      <button className="alert-copy tap" onClick={onEdit}>
        <span className="alert-title">{alert.symbol} {alert.condition} <b className="num">{formatPrice(alert.price, digits)}</b></span>
        <span className="alert-gauge" aria-hidden="true"><i style={{ transform: `scaleX(${closeness})` }} /></span>
        <span className="alert-meta num">
          {distance === null ? 'No price yet' : `${Math.abs(distance).toFixed(2)}% ${distance > 0 ? 'above' : 'below'} the bid`}
          {alert.isOnce ? '' : ', every time'}{hasDrawing ? ', on a drawing' : ''}{alert.note ? `, ${alert.note}` : ''}
        </span>
        <span className="sr-only">Change this alert</span>
      </button>
      <button className="sw-button tap" role="switch" aria-checked={alert.isEnabled} aria-label={alert.isEnabled ? 'Pause alert' : 'Resume alert'} onClick={() => changePriceAlert(alert.id, { isEnabled: !alert.isEnabled })}><span className="sw"><i /></span></button>
      <button className="icon-button tap" aria-label="Delete alert" onClick={() => removePriceAlert(alert.id)}><Icon name="trash" size={17} /></button>
    </div>
  );
}
