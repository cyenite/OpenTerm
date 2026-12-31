import type { MeridianChart } from '@meridian/charts';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { PriceAlert } from '../../../shared/feed-alerts';
import { feedSymbol, isSyntheticSymbol } from '../../../shared/feeds';
import type { NewsEvent } from '../../../shared/news';
import type { Timeframe } from '../../../shared/protocol';
import { useStore } from '../../../src/lib/store';
import { alertsState } from '../alerts';
import { onBack } from '../back';
import { calendar, nextEventFor } from '../calendar';
import { showDrawings } from '../chart-drawings';
import { dayLabel, showTime, timeframeReaching } from '../chart-clock';
import { chartLayouts, timeframeLabel } from '../chart-options';
import { alertsOnDrawing, drawingAlerts, removeDrawingAlerts } from '../drawing-alerts';
import { drawingPrice, type DrawingLink } from '../drawing-alerts-model';
import { drawings, saveDrawings } from '../drawings';
import { feed } from '../feed';
import type { Market } from '../markets';
import { prefs, type Prefs } from '../prefs';
import { shareChart } from '../share-chart';
import { shownSplitCharts, swappedWithMain } from '../split-charts';
import { synced, type SyncedState } from '../sync';
import type { Appearance } from '../theme';
import { shownStep, tour } from '../tour';
import { useDrawingCount } from '../use-chart';
import { formatPercent, formatPrice, formatSigned, useMarketPrice, useWatchedPrices } from '../use-market';
import { useNow } from '../use-now';
import { useMarketNames, useWatchlist } from '../watchlists';
import { isRemovedHere, saveWorkspaceDrawings } from '../workspace-edits';
import { drawingsOf, marketHomes, rowHomes, type WorkspaceRecords } from '../workspace-view';
import { openWorkspace, useOpenRows, useOpenWorkspace, useWorkspaces, workspaces } from '../workspaces';
import type { AlertStart } from './AlertComposer';
import { AlertsPanel } from './AlertsPanel';
import { ChartOverlay } from './ChartOverlay';
import { ChartTypeSheet } from './ChartTypeSheet';
import { ChartView } from './ChartView';
import { CompareSheet } from './CompareSheet';
import { CommandRow, type ChartTool } from './CommandRow';
import { DrawDock } from './DrawDock';
import { DrawToolsSheet } from './DrawToolsSheet';
import { FeedNotice, SyntheticNotice } from './FeedNotice';
import { GoToSheet } from './GoToSheet';
import { Icon } from './Icon';
import { IndicatorSheet } from './IndicatorSheet';
import { MarketStats } from './MarketStats';
import { MiniChart } from './MiniChart';
import { MoreSheet } from './MoreSheet';
import { ObjectsSheet } from './ObjectsSheet';
import { ReplayBar } from './ReplayBar';
import { SessionsCard } from './SessionsCard';
import { SessionTray } from './SessionTray';
import { Sheet } from './Sheet';
import { SplitChartSheet } from './SplitChartSheet';
import { TimeframeSheet } from './TimeframeSheet';
import { TopBar, type Crosshair } from './TopBar';
import { TourOffer } from './TourOffer';

interface ChartScreenProps {
  readonly appearance: Appearance;
  // Another tab is open over the chart.
  readonly isCovered: boolean;
  readonly isExpanded: boolean;
  readonly onExpand: (isExpanded: boolean) => void;
  readonly onMarkets: () => void;
  readonly onCalendar: () => void;
  readonly onWorkspaces: () => void;
  readonly onZone: () => void;
}

interface Goal {
  readonly time: number;
  readonly timeframe: Timeframe;
}

type ChartSheet = Exclude<ChartTool, 'draw'> | 'drawTools' | 'frames' | 'market' | 'alert' | 'type' | 'compare' | 'goTo' | null;

const selectLinks = (state: { links: readonly DrawingLink[] }) => state.links;
const selectChart = (state: Prefs) => state;
const selectMarkets = (state: { markets: readonly Market[] }) => state.markets;
const selectEvents = (state: { events: readonly NewsEvent[] }) => state.events;
const selectPrices = (state: { alerts: { prices: readonly PriceAlert[] } }) => state.alerts.prices;
const selectRevision = (state: { revision: number }) => state.revision;
const selectRecords = (state: { records: WorkspaceRecords }) => state.records;
const selectDrawings = (state: SyncedState) => state.drawings;

// The chart edge to edge under its market, with the session tray and the controls on a panel below.
export function ChartScreen({ appearance, isCovered, isExpanded, onExpand, onMarkets, onCalendar, onWorkspaces, onZone }: ChartScreenProps) {
  const [sheet, setSheet] = useState<ChartSheet>(null);
  const [shareError, setShareError] = useState('');
  const [isDrawing, setIsDrawing] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [isReplaying, setIsReplaying] = useState(false);
  const [chart, setChart] = useState<MeridianChart | null>(null);
  const [crosshair, setCrosshair] = useState<Crosshair | null>(null);
  const [alertStart, setAlertStart] = useState<AlertStart>();
  const [goal, setGoal] = useState<Goal | null>(null);
  const [goNotice, setGoNotice] = useState('');
  const [changedSplit, setChangedSplit] = useState<number | null>(null);
  const { symbol, layout, chartLook, timeframe, priceStyle, holdAction, compared, chartZone, indicators, splitCharts, pinnedFrames } = useStore(prefs, selectChart);
  const isDockLent = useStore(tour, (state) => !!shownStep(state)?.hasDrawDock);
  const hasDrawDock = isDrawing || isDockLent;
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
  const { rows: workspaceRows, shown: shownRow } = useOpenRows();
  const allWorkspaces = useWorkspaces();
  const workspaceRecords = useStore(workspaces, selectRecords);
  const brokerDrawings = useStore(synced, selectDrawings);
  const available = useMarketNames();
  // With no workspace chosen, a drawing made in any of them shows on its market.
  const [sharedHomes, sharedDrawings] = useMemo(() => {
    const held = { records: workspaceRecords, bySymbol: brokerDrawings };
    const homes = workspace && shownRow ? rowHomes(workspace.id, shownRow) : marketHomes(held, workspace ? [workspace] : allWorkspaces, symbol, available);
    return [homes, drawingsOf(held, homes)] as const;
  }, [workspace, shownRow, allWorkspaces, workspaceRecords, brokerDrawings, symbol, available]);

  const sharedIds = useMemo(() => new Set(sharedDrawings.map((drawing) => drawing.id)), [sharedDrawings]);
  const drawingCount = useDrawingCount(chart);
  // Stepping stays inside the open workspace, over its charts and then every other market it has.
  const steps = useMemo(() => workspaceRows.filter((row) => row.market !== null), [workspaceRows]);
  const listed = useMemo(() => {
    const own = [...new Set(steps.flatMap((row) => row.market ?? []))];
    return own.length ? own : watchlist;
  }, [steps, watchlist]);
  const splits = shownSplitCharts(splitCharts, rows * columns - 1, listed, { symbol, timeframe });
  const comparedHere = useMemo(() => compared.filter((other) => other.symbol !== symbol), [compared, symbol]);
  const links = useStore(drawingAlerts, selectLinks);

  useWatchedPrices(splits.flatMap((split) => split?.symbol ?? []));

  useEffect(() => {
    if (!chart) return;
    return showDrawings(chart, {
      own: drawings.get().bySymbol[symbol] ?? [],
      shared: sharedDrawings,
      isRemoved: isRemovedHere,
      saveOwn: (own) => saveDrawings(symbol, own),
      saveShared: (edits) => saveWorkspaceDrawings(sharedHomes, edits),
    });
  }, [chart, symbol, drawingsRevision, sharedHomes, sharedDrawings]);

  // Undo on another chart would bring back this one's drawings there, and save them to it.
  useEffect(() => chart?.clearHistory(), [chart, symbol, workspace?.id, shownRow?.id]);

  const lineKey = activeAlerts.filter((alert) => alert.symbol === symbol).map((alert) => `${alert.id}:${alert.price}`).join(' ');

  useEffect(() => {
    if (!chart) return;
    const color = getComputedStyle(document.documentElement).getPropertyValue('--accent-ink').trim() || '#4C9BFF';
    chart.setPriceLines(lineKey ? lineKey.split(' ').map((entry) => {
      const [id, price] = entry.split(':');
      return { id, price: Number(price), color, style: 'dashed' as const, label: 'Alert' };
    }) : []);
  }, [chart, lineKey, appearance]);

  // Shown on a drawing's toolbar. An alert follows only the phone's own drawings; one on a
  // workspace's waits at its price.
  useEffect(() => {
    if (!chart) return;
    const canAlert = !isReplaying && !isSyntheticSymbol(symbol);
    chart.setDrawingActions(canAlert ? (drawing) => {
      const at = drawingPrice(drawing, market?.digits ?? 5, feed.quotes.get().quotes[symbol]?.bid);
      if (!at) return [];
      if (alertsOnDrawing(links, drawing.id).length) return [{ icon: 'alert', isOn: true, label: 'Remove the alert', action: () => removeDrawingAlerts(drawing.id) }];
      return [{ icon: 'alert', isOn: false, label: 'Alert at this price', action: () => {
        setAlertStart({ price: at.price, ...(sharedIds.has(drawing.id) ? {} : { drawing: { ...at, id: drawing.id } }) });
        setSheet('alert');
      } }];
    } : null);
  }, [chart, symbol, market, prices, links, sharedIds, isReplaying]);

  const goTo = (time: number) => {
    const reaching = timeframeReaching(time, Date.now(), timeframe);
    if (reaching !== timeframe) prefs.set({ timeframe: reaching });
    setGoal({ time, timeframe: reaching });
  };

  // A date out of the timeframe's reach changes that first, so this waits for the chart to be on it.
  useEffect(() => {
    if (!chart || !goal || goal.timeframe !== timeframe) return;
    let isCurrent = true;
    setGoNotice('Loading older prices...');
    showTime(chart, goal.time)
      .then((earliest) => isCurrent && setGoNotice(earliest === null ? '' : `The feed has no ${feedSymbol(symbol)} prices before ${dayLabel(earliest)}.`))
      .catch((error: Error) => isCurrent && setGoNotice(`That date can't be shown: ${error.message}.`));
    return () => { isCurrent = false; };
  }, [chart, goal, timeframe]);

  useEffect(() => {
    setGoal(null);
    setGoNotice('');
  }, [symbol]);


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
    const after = (at: number, count: number) => at < 0 ? step === 1 ? 0 : count - 1 : (at + step + count) % count;
    if (workspace && steps.length) openWorkspace(workspace, steps[after(steps.findIndex((row) => row.id === shownRow?.id), steps.length)]);
    else if (listed.length) prefs.set({ symbol: listed[after(listed.indexOf(symbol), listed.length)] });
  }, [symbol, listed, steps, shownRow, workspace]);

  useEffect(() => isExpanded && !isCovered ? onBack(() => onExpand(false)) : undefined, [isExpanded, isCovered, onExpand]);

  const pickTool = (tool: ChartTool) => {
    if (tool !== 'draw') return setSheet(tool);
    if (isDrawing) stopDrawing();
    else setIsDrawing(true);
  };

  const openAlert = (price: number) => {
    setAlertStart({ price });
    setSheet('alert');
  };

  return (
    <main className="chart-screen" inert={isCovered}>
      <TopBar symbol={symbol} description={[workspace?.name, market?.description].filter(Boolean).join(' · ')} mark={workspace?.color} crosshair={crosshair} onMarkets={onMarkets} onSwipe={swipe} />
      <FeedNotice />
      <TourOffer />
      <SyntheticNotice symbol={symbol} />
      {goNotice && <p className="notice is-quiet go-notice" role="status"><span className="grow">{goNotice}</span><button className="icon-button tap" aria-label="Dismiss" onClick={() => setGoNotice('')}><Icon name="close" size={14} /></button></p>}
      <div className="chart-stage" data-columns={columns} style={{ gridTemplate: `repeat(${rows}, minmax(0, 1fr)) / repeat(${columns}, minmax(0, 1fr))` }}>
        <div className="chart-cell is-primary">
          <ChartView look={chartLook} appearance={appearance} symbol={symbol} timeframe={timeframe} priceStyle={priceStyle} compared={comparedHere} onChart={setChart} />
          {chart && <ChartOverlay chart={chart} canAlert={!isDrawing && !isReplaying && !isSyntheticSymbol(symbol)} isExpanded={isExpanded} holdAction={holdAction} onAlert={openAlert} onShrink={() => onExpand(false)} />}
        </div>
        {splits.map((split, index) => split && (
          <MiniChart
            key={index}
            look={chartLook}
            appearance={appearance}
            symbol={split.symbol}
            timeframe={split.timeframe}
            priceStyle={priceStyle}
            hasOwnFrame={split.timeframe !== timeframe}
            onMain={() => {
              const { main, splitCharts: next } = swappedWithMain(splitCharts, index, split, { symbol, timeframe });
              prefs.set({ ...main, splitCharts: next });
            }}
            onChange={() => setChangedSplit(index)}
          />
        ))}
      </div>
      <section className="control-panel" aria-label="Chart controls">
        {chart && isReplaying ? <ReplayBar chart={chart} onDone={stopReplay} />
          : chart && hasDrawDock ? <DrawDock chart={chart} holdAction={holdAction} onAllTools={() => setSheet('drawTools')} onDone={stopDrawing} />
          : <SessionTray next={next} onOpen={() => setSheet('market')} />}
        <CommandRow
          timeframe={timeframe}
          priceStyle={priceStyle}
          pinnedFrames={pinnedFrames}
          badges={{ indicators: indicators.length, objects: drawingCount }}
          activeTool={hasDrawDock ? 'draw' : null}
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
      {sheet === 'drawTools' && chart && <DrawToolsSheet chart={chart} sharedIds={sharedIds} onClose={closeSheet} />}
      {sheet === 'objects' && chart && <ObjectsSheet chart={chart} sharedIds={sharedIds} onIndicators={() => setSheet('indicators')} onClose={closeSheet} />}
      {sheet === 'alert' && <Sheet title="New alert" isTall onClose={closeSheet}><AlertsPanel symbol={symbol} start={alertStart} onCreated={alertStart?.drawing && closeSheet} /></Sheet>}
      {sheet === 'market' && (
        <Sheet title={feedSymbol(symbol)} isTall onClose={closeSheet}>
          <MarketStats symbol={symbol} />
          <section className="sheet-section">
            <h3>Market sessions</h3>
            <SessionsCard />
          </section>
        </Sheet>
      )}
      {sheet === 'compare' && <CompareSheet symbol={symbol} onClose={closeSheet} />}
      {sheet === 'goTo' && <GoToSheet zone={chartZone} timeframe={timeframe} onGo={goTo} onClose={closeSheet} />}
      {changedSplit !== null && splits[changedSplit] && <SplitChartSheet index={changedSplit} symbol={splits[changedSplit].symbol} onClose={() => setChangedSplit(null)} />}
      {sheet === 'more' && (
        <MoreSheet
          symbol={symbol}
          isReplaying={isReplaying}
          onZone={() => { closeSheet(); onZone(); }}
          onGoTo={() => setSheet('goTo')}
          onCompare={() => setSheet('compare')}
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
