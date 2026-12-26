import type { MeridianTheme } from '@meridian/charts';
import { useCallback, useEffect, useState } from 'react';
import { useStore } from '../../../src/lib/store';
import { alertSymbols, alertsState } from '../alerts';
import { feed, type MarketState } from '../feed';
import { prefs, type Prefs } from '../prefs';
import { themeStore } from '../theme';
import { useWatchlist } from '../watchlists';
import { ChartScreen } from './ChartScreen';
import { MarketsSheet } from './MarketsSheet';
import { SettingsSheet } from './SettingsSheet';
import { WelcomeScreen } from './WelcomeScreen';

type Panel = 'markets' | 'settings' | null;

const selectPrefs = (state: Prefs) => state;
const selectMarkets = (state: MarketState) => state.markets;
const selectTheme = (state: { theme: MeridianTheme }) => state.theme;

// The chart is the only screen; the watchlist and settings rise over it as sheets.
export function App() {
  const [panel, setPanel] = useState<Panel>(null);
  const { symbol, hasSeenWelcome } = useStore(prefs, selectPrefs);
  const { names } = useWatchlist();
  const markets = useStore(feed.state, selectMarkets);
  const theme = useStore(themeStore, selectTheme);
  const alerted = useStore(alertsState, (state) => alertSymbols(state.alerts).join(' '));
  const watchKey = [...new Set([...names, symbol, ...alerted.split(' ')])].filter(Boolean).sort().join(' ');

  // One tick subscription covers the watchlist, the market on the chart and those with alerts. The
  // markets say which prices a synthetic takes.
  useEffect(() => feed.watch(watchKey.split(' ').filter(Boolean)), [watchKey, markets]);

  const openMarkets = useCallback(() => setPanel('markets'), []);
  const openSettings = useCallback(() => setPanel('settings'), []);
  const closePanel = useCallback(() => setPanel(null), []);
  const openMarket = useCallback((name: string) => prefs.set({ symbol: name }), []);

  if (!hasSeenWelcome) return <WelcomeScreen onStart={() => prefs.set({ hasSeenWelcome: true })} onSignIn={() => { prefs.set({ hasSeenWelcome: true }); setPanel('settings'); }} />;

  return (
    <div className="app">
      <ChartScreen theme={theme} onMarkets={openMarkets} onSettings={openSettings} />
      {panel === 'markets' && <MarketsSheet onOpen={openMarket} onSettings={openSettings} onClose={closePanel} />}
      {panel === 'settings' && <SettingsSheet onClose={closePanel} />}
    </div>
  );
}
