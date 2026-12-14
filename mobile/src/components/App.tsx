import type { MeridianTheme } from '@meridian/charts';
import { useCallback, useEffect, useState } from 'react';
import { useStore } from '../../../src/lib/store';
import { feed } from '../feed';
import { prefs, type Prefs } from '../prefs';
import { themeStore } from '../theme';
import { ChartScreen } from './ChartScreen';
import { SearchSheet } from './SearchSheet';
import { SettingsScreen } from './SettingsScreen';
import { TabBar, type Tab } from './TabBar';
import { WatchlistScreen } from './WatchlistScreen';
import { WelcomeScreen } from './WelcomeScreen';

const selectPrefs = (state: Prefs) => state;
const selectTheme = (state: { theme: MeridianTheme }) => state.theme;

export function App() {
  const [tab, setTab] = useState<Tab>('watchlist');
  const [isSearching, setIsSearching] = useState(false);
  const [hasOpenedChart, setHasOpenedChart] = useState(false);
  const { symbol, watchlist, hasSeenWelcome } = useStore(prefs, selectPrefs);
  const theme = useStore(themeStore, selectTheme);
  const watchKey = [...new Set([...watchlist, symbol])].sort().join(' ');

  // One tick subscription covers the watchlist and the market on the chart.
  useEffect(() => feed.watch(watchKey.split(' ').filter(Boolean)), [watchKey]);

  const pick = useCallback((next: Tab) => {
    setTab(next);
    if (next === 'chart') setHasOpenedChart(true);
  }, []);
  const openMarket = useCallback((name: string) => {
    prefs.set({ symbol: name });
    setIsSearching(false);
    pick('chart');
  }, [pick]);
  const search = useCallback(() => setIsSearching(true), []);
  const closeSearch = useCallback(() => setIsSearching(false), []);

  if (!hasSeenWelcome) return <WelcomeScreen onStart={() => prefs.set({ hasSeenWelcome: true })} />;

  return (
    <div className="app" data-tab={tab}>
      {tab === 'watchlist' && <WatchlistScreen onOpen={openMarket} onSearch={search} />}
      {(tab === 'chart' || hasOpenedChart) && (
        <div className="chart-layer" hidden={tab !== 'chart'}>
          <ChartScreen theme={theme} onSearch={search} />
        </div>
      )}
      {tab === 'settings' && <SettingsScreen />}
      <TabBar value={tab} onPick={pick} />
      {isSearching && <SearchSheet onOpen={openMarket} onClose={closeSearch} />}
    </div>
  );
}
