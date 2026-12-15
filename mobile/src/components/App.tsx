import type { MeridianTheme } from '@meridian/charts';
import { useCallback, useEffect, useState } from 'react';
import { useStore } from '../../../src/lib/store';
import { feed } from '../feed';
import { prefs, type Prefs } from '../prefs';
import { themeStore } from '../theme';
import { ChartScreen } from './ChartScreen';
import { MarketsSheet } from './MarketsSheet';
import { SettingsSheet } from './SettingsSheet';
import { WelcomeScreen } from './WelcomeScreen';

type Panel = 'markets' | 'settings' | null;

const selectPrefs = (state: Prefs) => state;
const selectTheme = (state: { theme: MeridianTheme }) => state.theme;

// The chart is the only screen; the watchlist and settings rise over it as sheets.
export function App() {
  const [panel, setPanel] = useState<Panel>(null);
  const { symbol, watchlist, hasSeenWelcome } = useStore(prefs, selectPrefs);
  const theme = useStore(themeStore, selectTheme);
  const watchKey = [...new Set([...watchlist, symbol])].sort().join(' ');

  // One tick subscription covers the watchlist and the market on the chart.
  useEffect(() => feed.watch(watchKey.split(' ').filter(Boolean)), [watchKey]);

  const openMarkets = useCallback(() => setPanel('markets'), []);
  const openSettings = useCallback(() => setPanel('settings'), []);
  const closePanel = useCallback(() => setPanel(null), []);
  const openMarket = useCallback((name: string) => prefs.set({ symbol: name }), []);

  if (!hasSeenWelcome) return <WelcomeScreen onStart={() => prefs.set({ hasSeenWelcome: true })} />;

  return (
    <div className="app">
      <ChartScreen theme={theme} onMarkets={openMarkets} />
      {panel === 'markets' && <MarketsSheet onOpen={openMarket} onSettings={openSettings} onClose={closePanel} />}
      {panel === 'settings' && <SettingsSheet onClose={closePanel} />}
    </div>
  );
}
