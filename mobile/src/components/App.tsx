import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { useStore } from '../../../src/lib/store';
import { alertSymbols, alertsState } from '../alerts';
import { onBack } from '../back';
import { useChartAppearance } from '../chart-appearance';
import { feed, type MarketState } from '../feed';
import { prefs, type Prefs } from '../prefs';
import { onPushOpened } from '../push';
import { paintPage, themeStore, type Appearance } from '../theme';
import { declineTour, endTour, shownStep, startTour, tour } from '../tour';
import { useWatchlist } from '../watchlists';
import { AlertsPanel } from './AlertsPanel';
import { CalendarSheet } from './CalendarSheet';
import { ChartScreen } from './ChartScreen';
import { FiredBanner } from './FiredBanner';
import { HomePage } from './HomePage';
import { MarketsSheet, type MarketView } from './MarketsSheet';
import { MenuPage } from './MenuPage';
import { Page } from './Page';
import { TabBar, type AppTab } from './TabBar';
import { Tour } from './Tour';
import { WatchlistPage } from './WatchlistPage';
import { WatchlistSheet } from './WatchlistSheet';
import { WelcomeScreen } from './WelcomeScreen';
import { ZoneSheet } from './ZoneSheet';

type Panel = 'markets' | 'search' | 'calendar' | 'lists' | 'zone' | null;

const selectPrefs = (state: Prefs) => state;
const selectMarkets = (state: MarketState) => state.markets;
const selectAppearance = (state: { appearance: Appearance }) => state.appearance;

// The chart is always there; the other tabs open over it, so coming back finds it as it was left.
export function App() {
  const [pickedTab, setTab] = useState<AppTab>('chart');
  const [panel, setPanel] = useState<Panel>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [marketView, setMarketView] = useState<MarketView>('watchlists');
  const { up, symbol, hasSeenWelcome } = useStore(prefs, selectPrefs);
  const step = useStore(tour, shownStep);
  // The walkthrough shows each step's own tab and leaves the one that was picked as it was.
  const tab = step?.tab ?? pickedTab;
  const { names } = useWatchlist();
  const markets = useStore(feed.state, selectMarkets);
  const ownAppearance = useStore(themeStore, selectAppearance);
  const chartAppearance = useChartAppearance();
  const { ground } = tab === 'chart' && hasSeenWelcome ? chartAppearance : ownAppearance;
  const alerted = useStore(alertsState, (state) => alertSymbols(state.alerts).join(' '));
  const watchKey = [...new Set([...names, symbol, ...alerted.split(' ')])].filter(Boolean).sort().join(' ');

  // One tick subscription covers the watchlist, the market on the chart and those with alerts. The
  // markets say which prices a synthetic takes.
  useEffect(() => feed.watch(watchKey.split(' ').filter(Boolean)), [watchKey, markets]);

  // The page takes the chart's colours while the chart is on it; the other tabs keep the app's.
  useLayoutEffect(() => paintPage(ground, up), [ground, up]);

  const showChart = useCallback(() => setTab('chart'), []);
  const closePanel = useCallback(() => setPanel(null), []);
  const openMarket = useCallback((name: string) => {
    prefs.set({ symbol: name });
    setTab('chart');
  }, []);
  const openSearch = useCallback(() => setPanel('search'), []);
  const openMarkets = useCallback(() => setPanel('markets'), []);
  const openCalendar = useCallback(() => setPanel('calendar'), []);
  const openLists = useCallback(() => setPanel('lists'), []);
  const openZone = useCallback(() => setPanel('zone'), []);
  const openWorkspaces = useCallback(() => {
    setMarketView('workspaces');
    setTab('markets');
  }, []);

  const pickTab = useCallback((picked: AppTab) => {
    setMarketView('watchlists');
    setTab(picked);
  }, []);

  useEffect(() => pickedTab === 'chart' ? undefined : onBack(showChart), [pickedTab, showChart]);

  useEffect(() => onPushOpened(({ kind, symbol: opened }) => {
    endTour();
    if (kind === 'price' && opened) prefs.set({ symbol: opened });
    if (kind === 'calendar') setPanel('calendar');
    else setTab('alerts');
  }), []);

  if (!hasSeenWelcome) return <WelcomeScreen onSkip={() => { prefs.set({ hasSeenWelcome: true }); declineTour(); }} onStart={() => { prefs.set({ hasSeenWelcome: true }); setTab('chart'); startTour(); }} onSignIn={() => { prefs.set({ hasSeenWelcome: true }); setTab('menu'); }} />;

  return (
    <div className={isExpanded && !step && tab === 'chart' ? 'app is-expanded' : 'app'}>
      <ChartScreen appearance={chartAppearance} isCovered={tab !== 'chart'} isExpanded={isExpanded && !step} onExpand={setIsExpanded} onMarkets={openMarkets} onCalendar={openCalendar} onWorkspaces={openWorkspaces} onZone={openZone} />
      {tab === 'today' && <HomePage onOpen={openMarket} onSearch={openSearch} onCalendar={openCalendar} onWorkspaces={openWorkspaces} />}
      {tab === 'markets' && <WatchlistPage key={marketView} view={marketView} onChart={showChart} onOpen={openMarket} onSearch={openSearch} onEdit={openLists} />}
      {tab === 'alerts' && <Page title="Alerts"><AlertsPanel key={symbol} symbol={symbol} /></Page>}
      {tab === 'menu' && <MenuPage onZone={openZone} onCalendar={openCalendar} />}
      <TabBar value={tab} onPick={pickTab} />
      {tab !== 'alerts' && <FiredBanner onOpen={() => setTab('alerts')} />}
      {(panel === 'markets' || panel === 'search') && <MarketsSheet key={panel} isSearch={panel === 'search'} onOpen={openMarket} onEdit={openLists} onClose={closePanel} />}
      {panel === 'lists' && <WatchlistSheet onAdd={openSearch} onClose={closePanel} />}
      {panel === 'zone' && <ZoneSheet onClose={closePanel} />}
      {panel === 'calendar' && <CalendarSheet onClose={closePanel} />}
      {step && <Tour step={step} onFinish={showChart} />}
    </div>
  );
}
