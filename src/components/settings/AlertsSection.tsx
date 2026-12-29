import { deliverTest } from '../../lib/alert-delivery';
import { alertOptions } from '../../lib/alert-options';
import { alertPush, setAlertPush } from '../../lib/alert-push';
import { canPush } from '../../lib/alert-push-model';
import { automationStore } from '../../lib/automation';
import { journalingStore } from '../../lib/journaling';
import { isWeb } from '../../lib/platform';
import { priceAlerts } from '../../lib/price-alerts';
import { isArmed } from '../../lib/price-alerts-model';
import { pushStatusOf } from '../../lib/push-status';
import { useStore } from '../../lib/store';
import { NotificationsEditor, type ChannelStart } from '../ui/NotificationsEditor';
import { SwitchRow } from '../ui/SwitchRow';

const alertChannel: ChannelStart = { kind: 'telegram', name: 'Telegram', events: ['alert'] };

// The browser's switch is the permission, the subscription and this page's own notices in one.
function BrowserNotificationRow() {
  const status = useStore(alertPush, (state) => state.status);
  const pageOnly = useStore(priceAlerts, ({ alerts }) => alerts.filter((alert) => isArmed(alert) && !canPush(alert)).length);
  const { isOn, hint } = pushStatusOf(status);
  const exception = status === 'on' && pageOnly > 0 ? ` ${pageOnly === 1 ? 'One of your alerts is' : `${pageOnly} of your alerts are`} checked only while it is open: Hyperliquid and formula markets, and zones price is inside of.` : '';
  return <SwitchRow label="Push notifications" hint={`${hint}${exception}`} isOn={isOn} onChange={(next) => void setAlertPush(next)} />;
}

// Email shows only with a journaling connection whose platform says it can send alert emails.
export function AlertsSection() {
  const { isSoundOn, isEmailOn, isNotificationOn } = useStore(alertOptions, (state) => state);
  const journal = useStore(journalingStore, (state) => state.view);
  const channels = useStore(automationStore, (state) => state.webhooks);
  return (
    <>
      <h2 className="settings-title">Alerts</h2>
      <p className="settings-lead">{isWeb ? 'How this browser tells you that a price alert was reached.' : 'How this computer tells you that a price alert was reached. OpenTerm has to be open: alerts are checked here, against live quotes.'}</p>
      <div className="settings-columns">
        <div className="card st-switches">
          {isWeb ? <BrowserNotificationRow /> : <SwitchRow label="Desktop notification" hint="Shown by the system, also when OpenTerm is minimised or behind other windows." isOn={isNotificationOn} onChange={(isOn) => alertOptions.set({ isNotificationOn: isOn })} />}
          <SwitchRow label="Sound" hint="A short chime." isOn={isSoundOn} onChange={(isOn) => alertOptions.set({ isSoundOn: isOn })} />
          {journal?.canEmailAlerts && <SwitchRow label="Email" hint={`Sent by Tradescribe to ${journal.user?.email || 'the address of your account'}.`} isOn={isEmailOn} onChange={(isOn) => alertOptions.set({ isEmailOn: isOn })} />}
        </div>
        <div className="settings-column">
          <div className="card st-pad">
            <p className="st-sub">Send yourself a test through everything that is on.</p>
            <div className="st-row"><button type="button" className="pill st-btn tap" onClick={deliverTest}>Send a test alert</button></div>
          </div>
        </div>
      </div>
      {!isWeb && channels && (
        <section className="alert-channels" aria-label="Telegram and other channels">
          <h3 className="cap">Telegram and other channels</h3>
          <NotificationsEditor targets={channels.notifications} newChannel={alertChannel} lead="Every channel with Price alerts on gets a message when an alert fires. For Telegram, make a bot with @BotFather, send it a message, then enter its token and your chat id." />
        </section>
      )}
    </>
  );
}
