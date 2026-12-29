import { useState } from 'react';
import { pushStatusOf, type PushStatus } from '../../../src/lib/push-status';
import { useStore } from '../../../src/lib/store';
import { alertsState, sendTestPush, setPush, type AlertsState } from '../alerts';
import { isNativeApp } from '../native';
import { MenuRow } from './MenuRow';

const selectPush = (state: AlertsState) => state.push;

const nativeHints: Partial<Record<PushStatus, string>> = {
  on: 'Alerts reach you here, also when the app is closed.',
  off: 'Turn on to get alerts when the app is closed.',
  page: 'Notifications are off in this build. Alerts show while the app is open.',
  failed: 'Push could not be set up, so alerts show only while the app is open. Check your connection, then turn this off and on.',
  blocked: 'Notifications are off for OpenTerm. Allow them in the phone\'s settings, then turn this on.',
};

// Whether alerts reach this device as notifications, for price alerts and calendar reminders alike.
export function NotificationSettings() {
  const status = useStore(alertsState, selectPush);
  const [result, setResult] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const { isOn, hint } = pushStatusOf(status);

  const run = (work: Promise<void>, done: string) => {
    setIsBusy(true);
    setResult('');
    work.then(() => setResult(done), (error: Error) => setResult(error.message)).finally(() => setIsBusy(false));
  };

  return (
    <section className="settings-group">
      <h2>Notifications</h2>
      <div className="group-card">
        <MenuRow icon="bell" title="Push notifications" detail={(isNativeApp && nativeHints[status]) || hint} isOn={isOn} isDisabled={isBusy} onPress={() => run(setPush(!isOn), '')} />
        {status === 'on' && <MenuRow icon="check" title="Send a test notification" detail={result || 'Arrives in a few seconds'} isDisabled={isBusy} onPress={() => run(sendTestPush(), 'Sent. If nothing shows, check that this device lets the browser or app notify you.')} />}
      </div>
    </section>
  );
}
