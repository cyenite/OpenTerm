import type { MeridianChart, MeridianTheme } from '@meridian/charts';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { feedSymbol } from '../../../shared/feeds';
import { useStore } from '../../../src/lib/store';
import { alertsState } from '../alerts';
import { onBack } from '../back';
import { calendar, countdown, nextEventFor } from '../calendar';
import { useNow } from '../use-now';
import { onPushOpened } from '../push';
import { shareChart } from '../share-chart';
import { synced, type SyncedState } from '../sync';
import { formatPercent, formatPrice, formatSigned, useMarketPrice } from '../use-market';
import { useMarketNames, useWatchlist } from '../watchlists';
import { workspaceDrawings, type WorkspaceRecords } from '../workspace-view';
import { useOpenWorkspace, useWorkspaces, workspaces } from '../workspaces';
import { showDrawings } from '../chart-drawings';
import { chartLayouts, timeframeLabel } from '../chart-options';
import { drawings, saveDrawings } from '../drawings';
import { feed } from '../feed';
import type { PriceAlert } from '../../../shared/feed-alerts';
import type { NewsEvent } from '../../../shared/news';
import type { Market } from '../markets';
import { prefs, type Prefs } from '../prefs';
import { AlertsSheet } from './AlertsSheet';
import { BottomBar, type DockTool } from './BottomBar';
import { CalendarSheet } from './CalendarSheet';
import { ChartTypeSheet } from './ChartTypeSheet';
import { ChartView } from './ChartView';
import { DrawBar } from './DrawBar';
import { DrawToolsSheet } from './DrawToolsSheet';
import { FeedNotice, SyntheticNotice } from './FeedNotice';
import { FiredBanner } from './FiredBanner';
import { IndicatorSheet } from './IndicatorSheet';
import { MiniChart } from './MiniChart';
import { MoreSheet } from './MoreSheet';
import { ReplayBar } from './ReplayBar';
import { SymbolInfoSheet } from './SymbolInfoSheet';
import { TimeframeSheet } from './TimeframeSheet';
import { TopBar, type Crosshair } from './TopBar';

interface ChartScreenProps {
  readonly theme: MeridianTheme;
  readonly onMarkets: () => void;
  readonly onSettings: () => void;
}

type ChartSheet = Exclude<DockTool, 'draw'> | 'drawTools' | 'type' | 'frames' | 'info' | null;

const selectChart = (state: Prefs) => state;
const selectMarkets = (state: { markets: readonly Market[] }) => state.markets;
const selectEvents = (state: { events: readonly NewsEvent[] }) => state.events;
const selectPrices = (state: { alerts: { prices: readonly PriceAlert[] } }) => state.alerts.prices;
const selectRevision = (state: { revision: number }) => state.revision;
const selectRecords = (state: { records: WorkspaceRecords }) => state.records;
const selectDrawings = (state: SyncedState) => state.drawings;

// The home screen: the chart edge to edge between a flat top bar and the controls under it.
export function ChartScreen({ theme, onMarkets, onSettings }: ChartScreenProps) {
  const [sheet, setSheet] = useState<ChartSheet>(null);
  const [shareError, setShareError] = useState('');
  const [isDrawing, setIsDrawing] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [isReplaying, setIsReplaying] = useState(false);
  const [chart, setChart] = useState<MeridianChart | null>(null);
  const [crosshair, setCrosshair] = useState<Crosshair | null>(null);
  const { symbol, layout, chartLook, timeframe, priceStyle, indicators, pinnedFrames } = useStore(prefs, selectChart);
  const price = useMarketPrice(symbol);
  const cellCount = chartLayouts.find((option) => option.key === layout)!.count;
  const { names: watchlist } = useWatchlist();
  const others = watchlist.filter((name) => name !== symbol).slice(0, cellCount - 1);
  const markets = useStore(feed.state, selectMarkets);
  const market = markets.find((candidate) => candidate.name === symbol);
  const closeSheet = useCallback(() => setSheet(null), []);
  const now = useNow(30_000);
  const events = useStore(calendar, selectEvents);
  const next = nextEventFor(events, symbol, now);
  const prices = useStore(alertsState, selectPrices);
  const activeAlerts = prices.filter((alert) => alert.triggeredAt === null && alert.isEnabled);
  const drawingsRevision = useStore(drawings, selectRevision);
  const workspace = useOpenWorkspace();
  const allWorkspaces = useWorkspaces();
  const workspaceRecords = useStore(workspaces, selectRecords);
  const brokerDrawings = useStore(synced, selectDrawings);
  const available = useMarketNames();
  // With no workspace chosen, a drawing made in any of them shows on its market.
  const viewedDrawings = useMemo(() => workspaceDrawings(workspaceRecords, brokerDrawings, workspace ? [workspace] : allWorkspaces, symbol, available), [workspace, allWorkspaces, workspaceRecords, brokerDrawings, symbol, available]);

  useEffect(() => {
    if (!chart) return;
    return showDrawings(chart, drawings.get().bySymbol[symbol] ?? [], viewedDrawings, (own) => saveDrawings(symbol, own));
  }, [chart, symbol, drawingsRevision, viewedDrawings]);

  const lineKey = activeAlerts.filter((alert) => alert.symbol === symbol).map((alert) => `${alert.id}:${alert.price}`).join(' ');

  useEffect(() => {
    if (!chart) return;
    const color = getComputedStyle(document.documentElement).getPropertyValue('--accent-ink').trim() || '#4C9BFF';
    chart.setPriceLines(lineKey ? lineKey.split(' ').map((entry) => {
      const [id, price] = entry.split(':');
      return { id, price: Number(price), color, style: 'dashed' as const, label: 'Alert' };
    }) : []);
  }, [chart, lineKey, theme]);

  const stopDrawing = useCallback(() => {
    chart?.setTool(null);
    setIsDrawing(false);
  }, [chart]);

  useEffect(() => isDrawing ? onBack(stopDrawing) : undefined, [isDrawing, stopDrawing]);

  const stopReplay = useCallback(() => setIsReplaying(false), []);

  useEffect(() => onPushOpened((data) => {
    if (data.kind === 'price' && data.symbol) prefs.set({ symbol: data.symbol });
    setSheet(data.kind === 'calendar' ? 'calendar' : 'alerts');
  }), []);

  useEffect(() => isReplaying ? onBack(stopReplay) : undefined, [isReplaying, stopReplay]);

  const startReplay = () => {
    stopDrawing();
    setSheet(null);
    setIsReplaying(true);
  };

  const share = async () => {
    if (!chart) return;
    setShareError('');
    setIsSharing(true);
    try {
      await shareChart(chart, { symbol: feedSymbol(symbol), timeframe: timeframeLabel(timeframe), price: formatPrice(price.price, price.digits), change: `${formatSigned(price.change, price.digits)}  ${formatPercent(price.percent)}` });
      setSheet(null);
    } catch (error) {
      setShareError(`The chart couldn't be shared: ${(error as Error).message}`);
    } finally {
      setIsSharing(false);
    }
  };

  useEffect(() => chart?.onHover((hover) => setCrosshair(hover.time !== null && hover.ohlc ? { time: hover.ohlc.time, bar: hover.ohlc } : null)), [chart]);

  // Steps through the watchlist in its own order, wrapping at either end. A market on the chart
  // that is not in the watchlist steps to the watchlist's first or last.
  const swipe = useCallback((step: 1 | -1) => {
    if (!watchlist.length) return;
    const at = watchlist.indexOf(symbol);
    const next = at < 0 ? step === 1 ? 0 : watchlist.length - 1 : (at + step + watchlist.length) % watchlist.length;
    prefs.set({ symbol: watchlist[next] });
  }, [symbol, watchlist]);

  const activeTool = sheet === 'indicators' || sheet === 'alerts' || sheet === 'calendar' || sheet === 'more' ? sheet : null;

  const pickTool = (tool: DockTool) => {
    if (tool === 'draw') {
      if (chart && !isReplaying) setIsDrawing(true);
      return;
    }
    setSheet(sheet === tool ? null : tool);
  };

  return (
    <main className="chart-screen">
      <TopBar symbol={symbol} description={[workspace?.name, market?.description].filter(Boolean).join(' · ')} crosshair={crosshair} onMarkets={onMarkets} onSwipe={swipe} />
      <FeedNotice />
      <SyntheticNotice symbol={symbol} />
      {sheet !== 'alerts' && <FiredBanner onOpen={() => setSheet('alerts')} />}
      {next && !isReplaying && (
        <button className={next.isSoon ? 'event-chip tap is-soon' : 'event-chip tap'} data-impact={next.event.impact} onClick={() => setSheet('calendar')}>
          <span className="impact-dot" data-impact={next.event.impact} />
          <span className="event-chip-title">{next.event.title}</span>
          <span className="event-chip-time num">{next.event.currency} in {countdown(next.event.time - now)}</span>
        </button>
      )}
      <div className="chart-stage" data-layout={layout}>
        <div className="chart-cell is-primary">
          <ChartView look={chartLook} theme={theme} symbol={symbol} timeframe={timeframe} priceStyle={priceStyle} onChart={setChart} />
        </div>
        {others.map((name) => <MiniChart key={name} look={chartLook} theme={theme} symbol={name} timeframe={timeframe} priceStyle={priceStyle} />)}
      </div>
      <BottomBar
        timeframe={timeframe}
        priceStyle={priceStyle}
        pinnedFrames={pinnedFrames}
        badges={{ indicators: indicators.length, alerts: activeAlerts.length }}
        activeTool={activeTool}
        replacement={chart && isReplaying ? <ReplayBar chart={chart} onDone={stopReplay} /> : chart && isDrawing ? <DrawBar chart={chart} onAllTools={() => setSheet('drawTools')} onDone={stopDrawing} /> : undefined}
        hasEventSoon={!!next?.isSoon}
        onTool={pickTool}
        onFrames={() => setSheet('frames')}
        onChartType={() => setSheet('type')}
        onTimeframe={(picked) => prefs.set({ timeframe: picked })}
      />
      {sheet === 'type' && <ChartTypeSheet value={priceStyle} onPick={(picked) => prefs.set({ priceStyle: picked })} onClose={closeSheet} />}
      {sheet === 'frames' && <TimeframeSheet value={timeframe} pinned={pinnedFrames} onPick={(picked) => prefs.set({ timeframe: picked })} onPinned={(pinned) => prefs.set({ pinnedFrames: pinned })} onClose={closeSheet} />}
      {sheet === 'indicators' && chart && <IndicatorSheet chart={chart} onClose={closeSheet} />}
      {sheet === 'drawTools' && chart && <DrawToolsSheet chart={chart} onClose={closeSheet} />}
      {sheet === 'calendar' && <CalendarSheet onClose={closeSheet} />}
      {sheet === 'alerts' && <AlertsSheet symbol={symbol} onClose={closeSheet} />}
      {sheet === 'more' && <MoreSheet error={shareError} isSharing={isSharing} onInfo={() => setSheet('info')} onShare={() => void share()} onReplay={startReplay} onAccount={() => { closeSheet(); onSettings(); }} onClose={() => { setShareError(''); closeSheet(); }} />}
      {sheet === 'info' && <SymbolInfoSheet symbol={symbol} onClose={closeSheet} />}
    </main>
  );
}
