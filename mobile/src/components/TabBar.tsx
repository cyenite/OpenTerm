import { Icon, type IconName } from './Icon';

// The app's screens, in the order the tab bar shows them.
export const tabs = [
  { key: 'watchlist', label: 'Watchlist', icon: 'list' },
  { key: 'chart', label: 'Chart', icon: 'candles' },
  { key: 'settings', label: 'Settings', icon: 'gear' },
] as const satisfies readonly { key: string; label: string; icon: IconName }[];

export type Tab = (typeof tabs)[number]['key'];

interface TabBarProps {
  readonly value: Tab;
  readonly onPick: (tab: Tab) => void;
}

export function TabBar({ value, onPick }: TabBarProps) {
  return (
    <nav className="tab-bar glass" aria-label="Screens">
      {tabs.map((tab) => (
        <button key={tab.key} className={tab.key === value ? 'tab tap is-on' : 'tab tap'} aria-current={tab.key === value ? 'page' : undefined} onClick={() => onPick(tab.key)}>
          <span className="tab-icon"><Icon name={tab.icon} size={20} /></span>
          {tab.label}
        </button>
      ))}
    </nav>
  );
}
