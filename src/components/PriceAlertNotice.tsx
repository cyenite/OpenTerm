import { Component } from 'react';
import type { AlertMessage } from '../../shared/alert-message';
import { firedMessage } from '../lib/alert-messages';
import { priceAlerts } from '../lib/price-alerts';
import { openDialog } from '../lib/workspace';
import { Glyph } from './ui/Glyph';

export class PriceAlertNotice extends Component<Record<string, never>, { message: AlertMessage | null }> {
  state: { message: AlertMessage | null } = { message: null };
  private lastTime = Date.now();
  private unsubscribe?: () => void;

  componentDidMount(): void {
    this.unsubscribe = priceAlerts.subscribe(() => {
      const alerts = priceAlerts.get().alerts.filter((alert) => alert.triggeredAt !== null && alert.triggeredAt >= this.lastTime);
      if (!alerts.length) return;
      this.lastTime = Math.max(...alerts.map((alert) => alert.triggeredAt!)) + 1;
      const messages = alerts.map(firedMessage);
      this.setState({ message: messages.length > 1 ? { body: '', title: messages.map(({ title }) => title).join(' · ') } : messages[0] });
    });
  }

  componentWillUnmount(): void { this.unsubscribe?.(); }

  render() {
    const { message } = this.state;
    if (!message) return null;
    return (
      <aside className="glass-s notice-chip pop toast-chip is-alert" role="status" aria-live="polite">
        <Glyph name="alert" size={13} />
        <span><b>{message.title}</b> {message.body.split('\n').join(', ')}</span>
        <button type="button" className="pill tap" onClick={() => openDialog({ kind: 'alerts' })}>View alerts</button>
        <button type="button" className="tbtn tap icon-button" aria-label="Dismiss price alert" title="Dismiss" onClick={() => this.setState({ message: null })}><Glyph name="close" size={12} /></button>
      </aside>
    );
  }
}
