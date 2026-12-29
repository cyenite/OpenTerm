import { Component } from 'react';
import { feedSymbol, isBrokerSymbol } from '../../../shared/feeds';
import { addAlert, removeAlert } from '../../lib/alert-commands';
import { alertConditions, isWatchedOn, needsAccount, type AlertCondition, type PriceAlert } from '../../lib/price-alerts-model';
import { priceAlerts } from '../../lib/price-alerts';
import { isWeb } from '../../lib/platform';
import { requireSymbols, session } from '../../lib/session';
import { definitionOf } from '../../lib/synthetics/definitions';
import { currentWatchedSpecs } from '../../lib/watchlists';
import { closeDialog, openSettings } from '../../lib/workspace';
import { Dialog } from './Dialog';

// The active watchlist: the broker's symbols, then the synthetics and the data feeds' markets.
const alertSymbols = () => [...currentWatchedSpecs().map((spec) => spec.name), ...session.get().watchedSymbols.filter((name) => !isBrokerSymbol(name))];

interface AlertsState {
  error: string;
  price: string;
  symbol: string;
  condition: AlertCondition;
  alerts: PriceAlert[];
}

export class PriceAlertsDialog extends Component<Record<string, never>, AlertsState> {
  state: AlertsState = { error: '', price: '', symbol: alertSymbols()[0] ?? '', condition: 'bidAbove', alerts: priceAlerts.get().alerts };
  private unsubscribe?: () => void;

  componentDidMount(): void { this.unsubscribe = priceAlerts.subscribe(() => this.setState({ alerts: priceAlerts.get().alerts })); }
  componentWillUnmount(): void { this.unsubscribe?.(); }

  private save = async (): Promise<void> => {
    try {
      const { symbol, condition } = this.state;
      const profileId = session.get().profileId;
      const price = Number(this.state.price);
      if (!symbol) throw new Error('Choose a symbol.');
      if (!Number.isFinite(price) || price <= 0) throw new Error('Enter a positive price.');
      if (needsAccount(symbol)) {
        if (!profileId || !session.get().status?.isConnected) throw new Error('Connect to a saved trading account first.');
        if (!session.get().symbols[symbol] && !definitionOf(symbol)) throw new Error('Select a symbol from this broker.');
        await requireSymbols([symbol]);
        if (profileId !== session.get().profileId) throw new Error('The active account changed. Add the alert again.');
      }
      addAlert(symbol, price, condition);
      this.setState({ error: '', price: '' });
    } catch (error) { this.setState({ error: (error as Error).message }); }
  };

  render() {
    const { symbol, price, condition, error, alerts } = this.state;
    const watched = alertSymbols();
    const visible = symbol && !watched.includes(symbol) ? [symbol, ...watched] : watched;
    return <Dialog title="Price Alerts" width={650}>
      <p className="is-muted">{isWeb ? 'An alert fires once. To get it with this page closed, turn on push notifications in Settings, Alerts.' : 'An alert fires once, while OpenTerm is running. A broker\'s symbol needs its account connected.'} Drag an alert's line on the chart to move it. To be told when price reaches a zone, select a rectangle on the chart and press its bell.</p>
      <form className="order-form" onSubmit={(event) => { event.preventDefault(); void this.save(); }}>
        <label className="form-line"><span>Symbol</span><select value={symbol} onChange={(event) => this.setState({ symbol: event.target.value })}>{visible.map((name) => <option key={name} value={name}>{feedSymbol(name)}</option>)}</select></label>
        <label className="form-line"><span>Condition</span><select value={condition} onChange={(event) => this.setState({ condition: event.target.value as AlertCondition })}>{alertConditions.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}</select></label>
        <label className="form-line"><span>Price</span><input value={price} type="number" step="any" min="0" required onChange={(event) => this.setState({ price: event.target.value })} /></label>
        <button type="submit">Add alert</button>
      </form>
      {error && <p role="alert" className="is-loss">{error}</p>}
      <div className="scroll" style={{ maxHeight: 260 }}><table className="grid"><thead><tr><th>Symbol</th><th>Condition</th><th>Price</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{alerts.map((alert) => <tr key={alert.id}><td>{feedSymbol(alert.symbol)}</td><td>{alert.zone ? alert.zone.label || (alert.zone.low === alert.zone.high ? 'Reaches a line' : 'Reaches a zone') : alertConditions.find((item) => item.key === alert.condition)?.label}</td><td>{alert.zone && alert.zone.low !== alert.zone.high ? `${alert.zone.low} - ${alert.zone.high}` : alert.price}</td><td>{alert.triggeredAt ? 'Triggered' : isWatchedOn(alert, session.get().profileId) ? 'Armed' : 'Inactive account'}</td><td><button onClick={() => removeAlert(alert.id)}>Remove</button></td></tr>)}</tbody></table>{!alerts.length && <p>No price alerts.</p>}</div>
      <div className="dialog-actions"><button onClick={() => { closeDialog(); openSettings('alerts'); }}>Alert settings</button><button onClick={closeDialog}>Close</button></div>
    </Dialog>;
  }
}
