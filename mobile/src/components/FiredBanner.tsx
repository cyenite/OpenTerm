import { useEffect } from 'react';
import { useStore } from '../../../src/lib/store';
import { alertsState, dismissFired } from '../alerts';
import { Icon } from './Icon';

interface FiredBannerProps {
  readonly onOpen: () => void;
}

const SHOWN_MS = 8000;

// An alert that fired while the app is open drops in from the top, then leaves on its own.
export function FiredBanner({ onOpen }: FiredBannerProps) {
  const fired = useStore(alertsState, (state) => state.fired);
  const latest = fired.at(-1);

  useEffect(() => {
    if (!latest) return;
    const timer = window.setTimeout(() => dismissFired(latest.id), SHOWN_MS);
    navigator.vibrate?.(60);
    return () => window.clearTimeout(timer);
  }, [latest]);

  if (!latest) return null;
  return (
    <div className="fired-banner" role="alert">
      <button className="fired-open tap" onClick={() => { dismissFired(latest.id); onOpen(); }}>
        <span className="fired-icon"><Icon name="bell" size={18} /></span>
        <span className="fired-copy">
          <b>{latest.title}</b>
          <small>{fired.length > 1 ? `${fired.length - 1} more fired` : latest.body.split('\n').join(', ')}</small>
        </span>
      </button>
      <button className="icon-button tap" aria-label="Dismiss" onClick={() => dismissFired(latest.id)}><Icon name="close" size={16} /></button>
    </div>
  );
}
