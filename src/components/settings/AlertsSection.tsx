import { alertOptions, deliverTest } from '../../lib/alert-delivery';
import { automationStore } from '../../lib/automation';
import { journalingStore } from '../../lib/journaling';
import { isWeb } from '../../lib/platform';
import { useStore } from '../../lib/store';
import { NotificationsEditor, type ChannelStart } from '../ui/NotificationsEditor';
import { SwitchRow } from '../ui/SwitchRow';

const alertChannel: ChannelStart = { kind: 'telegram', name: 'Telegram', events: ['alert'] };

// Email shows only with a journaling connection whose platform says it can send alert emails.
export function AlertsSection() {
  const { isSoundOn, isEmailOn, isNotificationOn } = useStore(alertOptions, (state) => state);
  const journal = useStore(journalingStore, (state) => state.view);
  const channels = useStore(automationStore, (state) => state.webhooks);
  return (
    <>
      <h2 className="settings-title">Alerts</h2>
      <p className="settings-lead">How this computer tells you that a price alert was reached. OpenTerm has to be open: alerts are checked here, against live quotes.</p>
      <div className="settings-columns">
        <div className="card st-switches">
          <SwitchRow label={isWeb ? 'Browser notification' : 'Desktop notification'} hint={isWeb ? 'Shown by the browser, once you allow notifications for this site.' : 'Shown by the system, also when OpenTerm is minimised or behind other windows.'} isOn={isNotificationOn} onChange={(isOn) => alertOptions.set({ isNotificationOn: isOn })} />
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
