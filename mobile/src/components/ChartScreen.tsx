import type { MeridianChart, MeridianTheme } from '@meridian/charts';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { PriceAlert } from '../../../shared/feed-alerts';
import { feedSymbol, isSyntheticSymbol } from '../../../shared/feeds';
import type { NewsEvent } from '../../../shared/news';
import { useStore } from '../../../src/lib/store';
import { alertsState } from '../alerts';
import { onBack } from '../back';
import { calendar, nextEventFor } from '../calendar';
import { showDrawings } from '../chart-drawings';
import { chartLayouts, timeframeLabel } from '../chart-options';
import { drawings, saveDrawings } from '../drawings';
import { feed } from '../feed';
import type { Market } from '../markets';
import { prefs, type Prefs } from '../prefs';
import { shareChart } from '../share-chart';
import { synced, type SyncedState } from '../sync';
import { useDrawingCount } from '../use-chart';
import { formatPercent, formatPrice, formatSigned, useMarketPrice } from '../use-market';
import { useNow } from '../use-now';
import { useMarketNames, useWatchlist } from '../watchlists';
import { workspaceDrawings, workspaceMarkets, type WorkspaceRecords } from '../workspace-view';
import { useOpenWorkspace, useWorkspaces, workspaces } from '../workspaces';
import { AlertsPanel } from './AlertsPanel';
import { ChartOverlay } from './ChartOverlay';
import { ChartTypeSheet } from './ChartTypeSheet';
import { ChartView } from './ChartView';
import { CommandRow, type ChartTool } from './CommandRow';
import { DrawDock } from './DrawDock';
import { DrawToolsSheet } from './DrawToolsSheet';
import { FeedNotice, SyntheticNotice } from './FeedNotice';
import { IndicatorSheet } from './IndicatorSheet';
import { MarketStats } from './MarketStats';
import { MiniChart } from './MiniChart';
import { MoreSheet } from './MoreSheet';
import { ObjectsSheet } from './ObjectsSheet';
import { ReplayBar } from './ReplayBar';
import { SessionsCard } from './SessionsCard';
import { SessionTray } from './SessionTray';
import { Sheet } from './Sheet';
import { TimeframeSheet } from './TimeframeSheet';
import { TopBar, type Crosshair } from './TopBar';

interface ChartScreenProps {
  readonly theme: MeridianTheme;
  // Another tab is open over the chart.
  readonly isCovered: boolean;
  readonly isExpanded: boolean;
  readonly onExpand: (isExpanded: boolean) => void;
  readonly onMarkets: () => void;
  readonly onCalendar: () => void;
  readonly onWorkspaces: () => void;
}

type ChartSheet = Exclude<ChartTool, 'draw'> | 'drawTools' | 'frames' | 'market' | 'alert' | 'type' | null;

const selectChart = (state: Prefs) => state;
const selectMarkets = (state: { markets: readonly Market[] }) => state.markets;
const selectEvents = (state: { events: readonly NewsEvent[] }) => state.events;
const selectPrices = (state: { alerts: { prices: readonly PriceAlert[] } }) => state.alerts.prices;
const selectRevision = (state: { revision: number }) => state.revision;
const selectRecords = (state: { records: WorkspaceRecords }) => state.records;
const selectDrawings = (state: SyncedState) => state.drawings;

// The chart edge to edge under its market, with the session tray and the controls on a panel below.
export function ChartScreen({ theme, isCovered, isExpanded, onExpand, onMarkets, onCalendar, onWorkspaces }: ChartScreenProps) {
  const [sheet, setSheet] = useState<ChartSheet>(null);
  const [shareError, setShareError] = useState('');
  const [isDrawing, setIsDrawing] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [isReplaying, setIsReplaying] = useState(false);
  const [chart, setChart] = useState<MeridianChart | null>(null);
  const [crosshair, setCrosshair] = useState<Crosshair | null>(null);
  const [alertPrice, setAlertPrice] = useState<number>();
  const { symbol, layout, chartLook, timeframe, priceStyle, holdAction, indicators, pinnedFrames } = useStore(prefs, selectChart);
  const price = useMarketPrice(symbol);
  const { rows, columns } = chartLayouts.find((option) => option.key === layout)!;
  const { names: watchlist } = useWatchlist();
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

  const viewedIds = useMemo(() => new Set(viewedDrawings.map((drawing) => drawing.id)), [viewedDrawings]);
  const drawingCount = useDrawingCount(chart);
  // Stepping through markets stays inside the open workspace, over every symbol it has.
  const listed = useMemo(() => {
    const own = workspace ? workspaceMarkets(workspace, available).flatMap((item) => item.market ?? []) : [];
    return own.length ? own : watchlist;
  }, [workspace, available, watchlist]);
  const others = listed.filter((name) => name !== symbol).slice(0, rows * columns - 1);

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

  // Steps through the list in its own order, wrapping at either end. A market on the chart that is
  // not in the list steps to its first or last.
  const swipe = useCallback((step: 1 | -1) => {
    if (!listed.length) return;
    const at = listed.indexOf(symbol);
    const next = at < 0 ? step === 1 ? 0 : listed.length - 1 : (at + step + listed.length) % listed.length;
    prefs.set({ symbol: listed[next] });
  }, [symbol, listed]);

  useEffect(() => isExpanded && !isCovered ? onBack(() => onExpand(false)) : undefined, [isExpanded, isCovered, onExpand]);

  const pickTool = (tool: ChartTool) => {
    if (tool !== 'draw') return setSheet(tool);
    if (isDrawing) stopDrawing();
    else setIsDrawing(true);
  };

  const openAlert = (price: number) => {
    setAlertPrice(price);
    setSheet('alert');
  };

  return (
    <main className="chart-screen" inert={isCovered}>
      <TopBar symbol={symbol} description={[workspace?.name, market?.description].filter(Boolean).join(' · ')} mark={workspace?.color} crosshair={crosshair} onMarkets={onMarkets} onSwipe={swipe} />
      <FeedNotice />
      <SyntheticNotice symbol={symbol} />
      <div className="chart-stage" style={{ gridTemplate: `repeat(${rows}, minmax(0, 1fr)) / repeat(${columns}, minmax(0, 1fr))` }}>
        <div className="chart-cell is-primary">
          <ChartView look={chartLook} theme={theme} symbol={symbol} timeframe={timeframe} priceStyle={priceStyle} onChart={setChart} />
          {chart && <ChartOverlay chart={chart} canAlert={!isDrawing && !isReplaying && !isSyntheticSymbol(symbol)} isExpanded={isExpanded} holdAction={holdAction} onAlert={openAlert} onShrink={() => onExpand(false)} />}
        </div>
        {others.map((name) => <MiniChart key={name} look={chartLook} theme={theme} symbol={name} timeframe={timeframe} priceStyle={priceStyle} />)}
      </div>
      <section className="control-panel" aria-label="Chart controls">
        {chart && isReplaying ? <ReplayBar chart={chart} onDone={stopReplay} />
          : chart && isDrawing ? <DrawDock chart={chart} holdAction={holdAction} onAllTools={() => setSheet('drawTools')} onDone={stopDrawing} />
          : <SessionTray next={next} onOpen={() => setSheet('market')} />}
        <CommandRow
          timeframe={timeframe}
          priceStyle={priceStyle}
          pinnedFrames={pinnedFrames}
          badges={{ indicators: indicators.length, objects: drawingCount }}
          activeTool={isDrawing ? 'draw' : null}
          canDraw={!!chart && !isReplaying}
          onTool={pickTool}
          onFrames={() => setSheet('frames')}
          onChartType={() => setSheet('type')}
          onTimeframe={(picked) => prefs.set({ timeframe: picked })}
        />
      </section>
      {sheet === 'type' && <ChartTypeSheet value={priceStyle} onPick={(picked) => prefs.set({ priceStyle: picked })} onClose={closeSheet} />}
      {sheet === 'frames' && <TimeframeSheet value={timeframe} pinned={pinnedFrames} onPick={(picked) => prefs.set({ timeframe: picked })} onPinned={(pinned) => prefs.set({ pinnedFrames: pinned })} onClose={closeSheet} />}
      {sheet === 'indicators' && chart && <IndicatorSheet chart={chart} onClose={closeSheet} />}
      {sheet === 'drawTools' && chart && <DrawToolsSheet chart={chart} onClose={closeSheet} />}
      {sheet === 'objects' && chart && <ObjectsSheet chart={chart} viewedIds={viewedIds} onIndicators={() => setSheet('indicators')} onClose={closeSheet} />}
      {sheet === 'alert' && <Sheet title="New alert" isTall onClose={closeSheet}><AlertsPanel symbol={symbol} startPrice={alertPrice} /></Sheet>}
      {sheet === 'market' && (
        <Sheet title={feedSymbol(symbol)} isTall onClose={closeSheet}>
          <MarketStats symbol={symbol} />
          <section className="sheet-section">
            <h3>Market sessions</h3>
            <SessionsCard />
          </section>
        </Sheet>
      )}
      {sheet === 'more' && (
        <MoreSheet
          error={shareError}
          isSharing={isSharing}
          onShare={() => void share()}
          onReplay={startReplay}
          onExpand={() => { closeSheet(); onExpand(true); }}
          onCalendar={() => { closeSheet(); onCalendar(); }}
          onWorkspaces={() => { closeSheet(); onWorkspaces(); }}
          onClose={() => { setShareError(''); closeSheet(); }}
        />
      )}
    </main>
  );
}
