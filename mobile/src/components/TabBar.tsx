import { Icon, type IconName } from './Icon';

export const appTabs = [
  { key: 'today', label: 'Today', icon: 'home' },
  { key: 'markets', label: 'Markets', icon: 'list' },
  { key: 'chart', label: 'Chart', icon: 'chart' },
  { key: 'alerts', label: 'Alerts', icon: 'bell' },
  { key: 'menu', label: 'Menu', icon: 'menu' },
] as const satisfies readonly { key: string; label: string; icon: IconName }[];

export type AppTab = (typeof appTabs)[number]['key'];

interface TabBarProps {
  readonly value: AppTab;
  readonly onPick: (tab: AppTab) => void;
}

export function TabBar({ value, onPick }: TabBarProps) {
  return (
    <nav className="tab-bar" aria-label="Main">
      {appTabs.map((tab) => (
        <button key={tab.key} data-tour={`tab-${tab.key}`} className={tab.key === value ? 'tab tap is-on' : 'tab tap'} aria-current={tab.key === value ? 'page' : undefined} onClick={() => onPick(tab.key)}>
          <Icon name={tab.icon} size={21} />
          <span>{tab.label}</span>
        </button>
      ))}
    </nav>
  );
}
