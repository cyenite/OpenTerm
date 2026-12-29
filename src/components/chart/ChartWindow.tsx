import { useEffect, useMemo, useRef, useState } from 'react';
import { defaultSettings, MeridianChart, type ChartSettings, type MeridianHover, type MeridianPriceLine, type SerializedDrawing } from '@meridian/charts';
import { chartInstance, registerChart } from '../../lib/chart-instances';
import { attachDrawingTools } from '../../lib/drawing-tools';
import { loadMarket, pressChart, startLayoutSync, wheelChart } from '../../lib/layout-sync';
import { attachReplay, followReplay } from '../../lib/replay';
import { replayTradingHint, useIsReplayingChart } from '../../lib/replay-session';
import { indicatorConfig, type IndicatorConfig } from '../../lib/chart-model';
import { priceAlerts } from '../../lib/price-alerts';
import { isArmed, isWatchedOn } from '../../lib/price-alerts-model';
import { drawingAlertActions } from '../../lib/zone-alerts';
import { AlertOverlay } from './AlertOverlay';
import { cursor } from '../../lib/cursor';
import { tickBars } from '../../lib/mt5-provider';
import { chartProvider } from '../../lib/feed-provider';
import { feedSymbols, loadFeedSymbols, symbolDigits } from '../../lib/feed-symbols';
import { canTradeSymbol, dataOnlyHint, feedOf, feeds, feedSymbol, isBrokerSymbol, isSyntheticSymbol } from '../../../shared/feeds';
import { isSecondsTimeframe, timeframeSeconds, toChartTimeframe } from '../../lib/mt5-timeframes';
import { log, requireSymbols, session, signingIn } from '../../lib/session';
import { useStore } from '../../lib/store';
import { drawingTemplateStore } from '../../lib/drawing-templates';
import { drawingsForSymbol, setSymbolDrawings, symbolDrawings } from '../../lib/symbol-drawings';
import { getTheme } from '@meridian/charts/themes';
import { applySurface, chartTheme, clearSurface, themeStore } from '../../lib/theme';
import { importedThemes } from '../../lib/custom-themes';
import { isSyncedDrawings, layoutDrawings, setLayoutDrawings, updateChart, workspace, type ChartConfig } from '../../lib/workspace';
import { chartMenu, liteChartMenu } from '../../lib/chart-menu';
import { openContextMenu } from '../../lib/context-menu';
import { OneClickPanel } from './OneClickPanel';
import { TradeMarks } from './TradeMarks';
import { WatchLines } from './WatchLines';
import { WatchMarks } from './WatchMarks';
import { TradeOverlay } from './TradeOverlay';
import { SigningIn } from '../ui/SigningIn';
import { pineScriptsReady } from '../../lib/pine/pine-scripts';
import { activeBacktest, backtest, useIsBacktestingChart } from '../../lib/backtest/runtime';
import { isOnBrokerClock, planOf, syntheticSources } from '../../lib/synthetics/plans';
import { shownChartTime } from '../../lib/chart-time-zone';
import { useChartTimeOffset } from '../../lib/chart-time';
import { ChartStatus } from './ChartStatus';
import { SyntheticStatus } from './SyntheticStatus';
import { netOf } from '../../lib/backtest/stats';
import { isWeb } from '../../lib/platform';
import { hasOpenTermMarkets, pricedSymbol } from '../../lib/web-markets';

interface ChartWindowProps {
  chart: ChartConfig;
  isActive: boolean;
  // A Lite pop-out: the chart alone, with no drawing tools or trading panels.
  isLite?: boolean;
}

const sameIndicators = (left: readonly IndicatorConfig[], right: readonly IndicatorConfig[]) => JSON.stringify(left) === JSON.stringify(right);
const addSavedIndicator = (engine: MeridianChart, { kind, params, isHidden }: IndicatorConfig) => engine.addIndicator(kind, Object.keys(params).length ? params : undefined, { isVisible: !isHidden });
const sameDrawings = (left: readonly SerializedDrawing[], right: readonly SerializedDrawing[]) => JSON.stringify(left) === JSON.stringify(right);
const byId = (drawings: readonly SerializedDrawing[]) => [...drawings].sort((left, right) => left.id.localeCompare(right.id));
// The chart lists its own and its symbol's drawings in whatever order edits leave them.
const sameDrawingSet = (left: readonly SerializedDrawing[], right: readonly SerializedDrawing[]) => sameDrawings(byId(left), byId(right));

function hoverToCursor(hover: MeridianHover, symbol: string) {
  const { ohlc, readout } = hover;
  const bar = ohlc ? { time: Math.floor(ohlc.time / 1000), open: ohlc.open, high: ohlc.high, low: ohlc.low, close: ohlc.close, volume: ohlc.volume ?? 0 } : null;
  const values = (readout?.groups ?? []).flatMap((group) => group.rows.map((row) => ({ label: row.label && row.label !== group.name ? `${group.name} ${row.label}` : group.name, text: row.value })));
  return { bar, values, symbol };
}

// True while a seconds chart has fewer than two bars: its history is still being recorded.
function useCollectingTicks(chart: ChartConfig): boolean {
  const seconds = isSecondsTimeframe(chart.timeframe) ? timeframeSeconds(chart.timeframe) : 0;
  const isShort = () => seconds > 0 && tickBars.coverage(chart.symbol) < seconds * 1000;
  const [isCollecting, setIsCollecting] = useState(isShort);
  useEffect(() => {
    setIsCollecting(isShort());
    if (!seconds) return;
    return tickBars.onBar((symbol) => { if (symbol === chart.symbol) setIsCollecting(isShort()); });
  }, [chart.symbol, seconds]);
  return isCollecting;
}

const chartTitle = (chart: ChartConfig, description?: string) => [feedSymbol(chart.symbol), chart.timeframe, description].filter(Boolean).join(' · ');

// The broker's symbol, or a data feed's market (HYPERLIQUID:BTC) once its list has loaded.
const descriptionOf = (symbol: string) => session.get().symbols[symbol]?.description ?? feedSymbols.get().symbols[pricedSymbol(symbol, feedSymbols.get().symbols)]?.description;

const sameSettings = (left: ChartSettings | undefined, right: ChartSettings | undefined) => JSON.stringify(left ?? defaultSettings) === JSON.stringify(right ?? defaultSettings);

export function ChartWindow({ chart, isActive, isLite = false }: ChartWindowProps) {
  const container = useRef<HTMLDivElement>(null);
  const cell = useRef<HTMLDivElement>(null);
  const look = useStore(workspace, (state) => state.look);
  const [instance, setInstance] = useState<MeridianChart | null>(null);
  const tool = useStore(workspace, (state) => state.tool);
  const appTheme = useStore(themeStore, (state) => state.theme);
  // The chart's own theme may be an imported one, re-registered or removed by an import.
  const imported = useStore(importedThemes, (state) => state.themes);
  const theme = useMemo(() => chartTheme(chart.theme, appTheme), [chart.theme, appTheme, imported]);
  const isOneClickEnabled = useStore(workspace, (state) => state.isOneClickEnabled && !state.isAnalysisMode) && !isLite;
  const isTradeOverlayShown = useStore(workspace, (state) => !state.isAnalysisMode || state.isAnalysisPositionsShown);
  const isReplaying = useIsReplayingChart(chart.id);
  const isBacktesting = useIsBacktestingChart(chart.id);
  const backtestBook = useStore(backtest, (state) => (isBacktesting ? activeBacktest(state)?.book : undefined));
  const isCollectingTicks = useCollectingTicks(chart);
  const isLinked = useStore(session, (state) => state.link.state === 'open' && (state.status?.mode !== 'mt5-web' || !!state.account));
  const signIn = useStore(session, signingIn);
  const profileId = useStore(session, (state) => state.profileId);
  const priced = useStore(feedSymbols, (state) => pricedSymbol(chart.symbol, state.symbols));
  const isBroker = isBrokerSymbol(priced);
  const isSynthetic = isSyntheticSymbol(priced);
  const hasMarkets = useStore(feedSymbols, (state) => hasOpenTermMarkets(state.symbols));
  const planState = useStore(syntheticSources, (state) => planOf(priced, state.sources));
  const planKey = planState?.state === 'ready' ? planState.key : planState?.state === 'failed' ? '' : null;
  const hasBrokerClock = useStore(syntheticSources, () => isOnBrokerClock(chart.symbol));
  const spec = useStore(session, (state) => state.symbols[chart.symbol]);
  const listing = useStore(feedSymbols, (state) => state.symbols[priced]);
  const brokerAsk = useStore(session, (state) => state.ticks[chart.symbol]?.ask ?? 0);
  const feedAsk = useStore(feedSymbols, (state) => state.quotes[priced]?.ask ?? 0);
  // A synthetic has one value, not a bid and an ask.
  const ask = isBroker ? brokerAsk : isSynthetic ? 0 : feedAsk;
  const digits = spec?.digits ?? listing?.digits ?? 5;
  const description = spec?.description ?? listing?.description;
  const clockOffsetMs = useStore(session, (state) => (hasBrokerClock ? (state.account?.utcOffsetSeconds ?? 0) * 1000 : 0));
  // A backtest, its trade lists and its notes all speak the bars' own time, so its charts do too.
  const zoneOffset = useChartTimeOffset(chart.symbol);
  const timeOffset = isBacktesting ? null : zoneOffset;
  const timeOffsetRef = useRef(timeOffset);
  timeOffsetRef.current = timeOffset;
  const activeRef = useRef(isActive);
  activeRef.current = isActive;
  const liteRef = useRef(isLite);
  liteRef.current = isLite;
  const chartRef = useRef(chart);
  chartRef.current = chart;
  const shared = useStore(symbolDrawings, (state) => drawingsForSymbol(state, chart.symbol));
  const sharedRef = useRef(shared);
  sharedRef.current = shared;
  const tabShared = useStore(workspace, (state) => layoutDrawings(state, chart));
  const tabSharedRef = useRef(tabShared);
  tabSharedRef.current = tabShared;
  // The symbol's and the tab's drawings as last handed to the chart, and every id each has had
  // while this chart showed the symbol: an undo can bring back a shared drawing, which must return
  // where it came from. Ids the chart has kept as its own stay its own; any other id is a new
  // drawing, which goes where drawing sync sends it.
  const shownShared = useRef<readonly SerializedDrawing[]>([]);
  const shownTabShared = useRef<readonly SerializedDrawing[]>([]);
  const ownIds = useRef(new Set<string>());
  const sharedIds = useRef({ symbol: chart.symbol, symbolIds: new Set<string>(), tabIds: new Set<string>() });
  const currentIds = () => {
    if (sharedIds.current.symbol !== chartRef.current.symbol) sharedIds.current = { symbol: chartRef.current.symbol, symbolIds: new Set(), tabIds: new Set() };
    return sharedIds.current;
  };
  const showShared = (drawings: readonly SerializedDrawing[]) => {
    drawings.forEach((drawing) => currentIds().symbolIds.add(drawing.id));
    shownShared.current = drawings;
  };
  const showTabShared = (drawings: readonly SerializedDrawing[]) => {
    drawings.forEach((drawing) => currentIds().tabIds.add(drawing.id));
    shownTabShared.current = drawings;
  };
  const keepOwn = (drawings: readonly SerializedDrawing[]) => drawings.forEach((drawing) => ownIds.current.add(drawing.id));
  const market = useRef(`${chart.symbol},${chart.timeframe}`);

  useEffect(() => {
    const current = chartRef.current;
    const meridian = new MeridianChart(container.current!, {
      symbol: current.symbol,
      timeframe: toChartTimeframe(current.timeframe),
      provider: chartProvider,
      title: chartTitle(current, descriptionOf(current.symbol)),
      theme: chartTheme(current.theme, themeStore.get().theme),
      priceStyle: current.type,
      isGridShown: current.isGridShown,
      isVolumeShown: current.isVolumeShown,
      // The layout's one rail (`DrawingRail`) drives every chart; charts show none of their own.
      isDrawingToolbarShown: false,
      digits: symbolDigits(current.symbol),
      settings: current.settings,
      drawingTemplates: drawingTemplateStore,
    });
    let isApplying = true;
    // A remount (layout change, maximizing) destroys this engine while its restore below may still
    // be pending; a destroyed engine must never become `instance`, or the chart stops following its
    // symbol, timeframe and indicators.
    let isDisposed = false;
    const unregister = registerChart(current.id, meridian);

    // Chart → workspace: what the user changed inside the chart (study settings, the legend's
    // hide and remove buttons, drawing and editing objects) is saved with the chart.
    const saveIndicators = () => {
      if (isApplying) return;
      const indicators = meridian.indicators().map(indicatorConfig);
      // Several changes can come before the next render, so this compares with the store, not `chartRef`.
      const saved = workspace.get().charts.find((candidate) => candidate.id === chartRef.current.id);
      if (saved && !sameIndicators(indicators, saved.indicators)) updateChart(saved.id, { indicators });
    };
    const saveDrawings = () => {
      if (isApplying) return;
      const { symbolIds, tabIds } = currentIds();
      const sync = workspace.get().drawingSync;
      const all = meridian.drawings();
      for (const { id } of all) {
        if (symbolIds.has(id) || tabIds.has(id) || ownIds.current.has(id)) continue;
        (sync === 'global' ? symbolIds : sync === 'layout' ? tabIds : ownIds.current).add(id);
      }
      const own = all.filter((drawing) => ownIds.current.has(drawing.id) && !symbolIds.has(drawing.id) && !tabIds.has(drawing.id));
      const symbolOwned = all.filter((drawing) => symbolIds.has(drawing.id));
      const tabOwned = all.filter((drawing) => tabIds.has(drawing.id) && !symbolIds.has(drawing.id));
      if (!sameDrawings(own, chartRef.current.drawings)) updateChart(chartRef.current.id, { drawings: own });
      if (!sameDrawingSet(tabOwned, shownTabShared.current)) {
        showTabShared(tabOwned);
        setLayoutDrawings(chartRef.current.id, chartRef.current.symbol, tabOwned);
      }
      if (!sameDrawingSet(symbolOwned, shownShared.current)) {
        showShared(symbolOwned);
        setSymbolDrawings(chartRef.current.symbol, symbolOwned);
      }
    };
    meridian.onIndicatorsChange(saveIndicators);
    meridian.onDrawingsChange(saveDrawings);
    meridian.onSettingsChange(() => {
      const settings = meridian.settings();
      if (!sameSettings(settings, chartRef.current.settings)) updateChart(chartRef.current.id, { settings });
    });
    meridian.onHover((hover) => {
      if (activeRef.current) cursor.set({ ...hoverToCursor(hover, chartRef.current.symbol), shownTime: hover.ohlc ? shownChartTime(hover.ohlc.time, timeOffsetRef.current, timeframeSeconds(chartRef.current.timeframe) * 1000) : 0 });
    });
    const stopLayoutSync = startLayoutSync(current.id, meridian);
    const detachReplay = attachReplay(current.id, meridian);
    // A right-click on the plot opens the terminal's chart menu, which holds the engine's commands.
    meridian.onContextMenu((info, event) => {
      const current = chartRef.current;
      openContextMenu(event, liteRef.current ? liteChartMenu(current.id) : chartMenu(current.id, info.price ?? undefined));
      return true;
    });

    // Pine studies are only known once the script store has loaded. An engine torn down before its
    // bars came (React mounts twice in development) must not become the window's engine after its
    // successor did.
    void Promise.all([meridian.ready(), pineScriptsReady]).then(() => {
      if (isDisposed) return;
      // Saved studies are added afresh; the chart assigns their ids, written back below.
      for (const indicator of chartRef.current.indicators) {
        if (!addSavedIndicator(meridian, indicator)) {
          log(`${chartRef.current.symbol}: the ${indicator.kind} study is no longer available and was removed.`, 'Charts');
        }
      }
      meridian.setDrawings([...chartRef.current.drawings, ...tabSharedRef.current, ...sharedRef.current]);
      keepOwn(chartRef.current.drawings);
      showTabShared(tabSharedRef.current);
      showShared(sharedRef.current);
      // Restoring the saved chart is not something to undo.
      meridian.clearHistory();
      isApplying = false;
      saveIndicators();
      saveDrawings();
      setInstance(meridian);
      void followReplay(chartRef.current.id);
    });
    return () => {
      isDisposed = true;
      setInstance(null);
      stopLayoutSync();
      detachReplay();
      unregister();
      meridian.destroy();
    };
  }, []);

  // The layout's drawing tools drive the chart; a Lite pop-out keeps its drawings still instead.
  useEffect(() => {
    const engine = chartInstance(chart.id);
    if (!engine) return;
    if (!isLite) return attachDrawingTools(engine);
    engine.setDrawingTools({ tool: null, cursor: 'cross', isLocked: true });
  }, [instance, chart.id, isLite]);

  // Settings apply while the chart still waits for its bars too, such as an import made offline.
  useEffect(() => {
    const engine = chartInstance(chart.id);
    if (engine && !sameSettings(engine.settings(), chart.settings)) engine.setSettings(chart.settings ?? defaultSettings);
  }, [instance, chart.id, chart.settings]);

  // Workspace → chart: menus, templates and the objects list change the saved chart directly.
  useEffect(() => {
    if (!instance) return;
    const live = instance.indicators();
    if (sameIndicators(live.map(indicatorConfig), chart.indicators)) return;
    const wanted = new Set(chart.indicators.map((indicator) => indicator.id));
    for (const indicator of live) if (!wanted.has(indicator.id)) instance.removeIndicator(indicator.id);
    const present = new Set(live.map((indicator) => indicator.id));
    for (const indicator of chart.indicators) {
      if (present.has(indicator.id)) instance.setIndicatorVisible(indicator.id, !indicator.isHidden);
      else addSavedIndicator(instance, indicator);
    }
  }, [instance, chart.indicators]);

  // A change to the chart's own list came from this chart's menus or dialogs and can be undone there;
  // a change to its tab's or symbol's list alone came from another chart or an import, and one from
  // sync came from another computer.
  const appliedOwn = useRef(chart.drawings);
  useEffect(() => {
    if (!instance) return;
    const isOwnChange = appliedOwn.current !== chart.drawings && !isSyncedDrawings(chart.drawings);
    appliedOwn.current = chart.drawings;
    const drawings = [...chart.drawings, ...tabShared, ...shared];
    keepOwn(chart.drawings);
    showTabShared(tabShared);
    showShared(shared);
    if (!sameDrawingSet(instance.drawings(), drawings)) instance.setDrawings(drawings, { isUndoable: isOwnChange });
  }, [instance, chart.drawings, tabShared, shared]);

  useEffect(() => {
    const key = `${chart.symbol},${chart.timeframe}`;
    if (!instance || market.current === key) return;
    const isSameTimeframe = market.current.endsWith(`,${chart.timeframe}`);
    market.current = key;
    const id = chart.id;
    void loadMarket(id, isSameTimeframe, () => instance.setMarket(chart.symbol, toChartTimeframe(chart.timeframe), chartTitle(chart, descriptionOf(chart.symbol)))).then(() => followReplay(id));
  }, [instance, chart.symbol, chart.timeframe]);

  // Another account serves other prices; reload once its connection is up. A data feed's chart
  // does not depend on the account.
  const loadedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!instance || !isLinked || !isBrokerSymbol(chartRef.current.symbol)) return;
    const account = profileId ?? '';
    if (loadedFor.current !== null && loadedFor.current !== account) {
      const id = chartRef.current.id;
      void loadMarket(id, true, () => instance.setMarket(chartRef.current.symbol, toChartTimeframe(chartRef.current.timeframe))).then(() => followReplay(id));
    }
    loadedFor.current = account;
  }, [instance, isLinked, profileId]);

  // A synthetic is worked out again when its formula changes or its prices come from another source.
  const plannedFor = useRef<{ symbol: string; key: string } | null>(null);
  useEffect(() => {
    if (!instance || planKey === null) return;
    const last = plannedFor.current;
    plannedFor.current = { symbol: chart.symbol, key: planKey };
    if (last?.symbol !== chart.symbol || last.key === planKey) return;
    const id = chartRef.current.id;
    void loadMarket(id, true, () => instance.setMarket(chart.symbol, toChartTimeframe(chartRef.current.timeframe))).then(() => followReplay(id));
  }, [instance, chart.symbol, planKey]);

  useEffect(() => instance?.setTitle(chartTitle(chart, description)), [instance, chart, description]);
  useEffect(() => { if (!isBroker || isWeb) void loadFeedSymbols(); }, [isBroker]);
  useEffect(() => instance?.setTheme(theme), [instance, theme]);
  // Trading lines and panels over a chart with its own theme resolve every token to that theme.
  useEffect(() => {
    const element = cell.current;
    const own = chart.theme ? getTheme(chart.theme) : undefined;
    if (!element) return;
    if (own) applySurface(element, own, look);
    else clearSurface(element);
  }, [chart.theme, look, imported]);
  useEffect(() => instance?.setPriceStyle(chart.type), [instance, chart.type]);
  useEffect(() => instance?.setGrid(chart.isGridShown), [instance, chart.isGridShown]);
  useEffect(() => instance?.setVolume(chart.isVolumeShown), [instance, chart.isVolumeShown]);
  useEffect(() => instance?.setDigits(digits), [instance, digits]);
  useEffect(() => instance?.setClockOffset(clockOffsetMs), [instance, clockOffsetMs]);
  useEffect(() => instance?.setTimeOffset(timeOffset), [instance, timeOffset]);
  // A replayed or backtested chart is not at the price an alert waits for.
  const isAlertMovable = !isReplaying && !isBacktesting;
  const alerts = useStore(priceAlerts, (state) => state.alerts.filter((alert) => alert.symbol === chart.symbol && isWatchedOn(alert, profileId) && isArmed(alert)));
  useEffect(() => {
    const lines: MeridianPriceLine[] = alerts.filter((alert) => !alert.zone).map((alert) => ({ id: `alert-${alert.id}`, price: alert.price, color: theme.ui.warn, style: 'dashed', ...(isAlertMovable ? {} : { label: 'Alert' }) }));
    if (ask) lines.push({ id: 'ask', price: ask, color: theme.chart.askLine, style: 'dotted' });
    instance?.setPriceLines(lines);
  }, [instance, ask, theme, alerts, isAlertMovable]);
  useEffect(() => instance?.setDrawingActions(isAlertMovable ? (drawing) => drawingAlertActions(chart.symbol, drawing) : null), [instance, chart.symbol, isAlertMovable, alerts]);
  useEffect(() => void requireSymbols([chart.symbol]), [chart.symbol]);
  // A backtest marks its trades on the bars they opened and closed in.
  useEffect(() => {
    if (!instance) return;
    const trades = backtestBook?.trades.filter((trade) => trade.symbol === chart.symbol) ?? [];
    const positions = backtestBook?.positions.filter((position) => position.symbol === chart.symbol) ?? [];
    instance.setTradeMarkers([
      ...trades.map((trade) => ({ id: `trade-${trade.ticket}`, side: trade.side, openTime: trade.openTime, openPrice: trade.priceOpen, closeTime: trade.closeTime, closePrice: trade.priceClose, isProfit: netOf(trade) > 0 })),
      ...positions.map((position) => ({ id: `position-${position.ticket}`, side: position.side, openTime: position.time, openPrice: position.priceOpen })),
    ]);
  }, [instance, backtestBook?.trades, backtestBook?.positions, chart.symbol]);

  useEffect(() => {
    if (isActive) cursor.set({ digits, symbol: chart.symbol, hasSeconds: isSecondsTimeframe(chart.timeframe) });
  }, [isActive, digits, chart.symbol, chart.timeframe]);

  useEffect(() => {
    if (!instance) return;
    const zoom = (event: Event) => {
      if (!activeRef.current) return;
      const factor = (event as CustomEvent<number>).detail;
      if (factor === 0) instance.scrollToEnd();
      else instance.zoom(factor);
    };
    const save = () => {
      if (!activeRef.current) return;
      const canvas = instance.screenshot();
      if (!canvas) { log('Chart image could not be created.', 'Charts'); return; }
      canvas.toBlob((blob) => {
        if (!blob) { log('Chart image could not be created.', 'Charts'); return; }
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${chartRef.current.symbol}-${chartRef.current.timeframe}.png`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      });
    };
    window.addEventListener('openterm:zoom', zoom);
    window.addEventListener('openterm:chart-image', save);
    return () => {
      window.removeEventListener('openterm:zoom', zoom);
      window.removeEventListener('openterm:chart-image', save);
    };
  }, [instance]);

  return (
    <div
      className={`chart-window${isActive ? ' is-active' : ''}`}
      data-chart-id={chart.id}
      ref={cell}
      onMouseDown={() => pressChart(chart.id)}
      onWheelCapture={() => wheelChart(chart.id)}
    >
      <div className="chart-canvas" ref={container} data-tool={tool} />
      <ChartStatus chartId={chart.id} isActive={isActive} isBacktesting={isBacktesting} />
      {isBacktesting && <TradeMarks controller={instance} symbol={chart.symbol} />}
      {isBacktesting && <WatchLines symbol={chart.symbol} controller={instance} />}
      {isBacktesting && <WatchMarks symbol={chart.symbol} controller={instance} />}
      {(isTradeOverlayShown || isBacktesting) && <TradeOverlay chart={instance} symbol={chart.symbol} digits={digits} isReplaying={isReplaying} isBacktesting={isBacktesting} />}
      {isAlertMovable && alerts.length > 0 && <AlertOverlay controller={instance} alerts={alerts} digits={digits} />}
      {isOneClickEnabled && canTradeSymbol(chart.symbol) && (!isReplaying || isBacktesting) && <OneClickPanel symbol={chart.symbol} digits={digits} isBacktesting={isBacktesting} />}
      {isOneClickEnabled && canTradeSymbol(chart.symbol) && isReplaying && !isBacktesting && <div className="one-click-off" role="status">{replayTradingHint}</div>}
      {isOneClickEnabled && !canTradeSymbol(chart.symbol) && <div className="one-click-off" role="status">{dataOnlyHint(chart.symbol)}</div>}
      {isBroker && signIn && <div className="chart-status"><SigningIn signIn={signIn} /></div>}
      {isBroker && !signIn && !isLinked && <div className="chart-status">{isWeb && hasMarkets ? `The OpenTerm Feed has no ${chart.symbol} market` : 'Waiting for connection'}</div>}
      {!isBroker && isSecondsTimeframe(chart.timeframe) && <div className="chart-status">{feeds.find((feed) => feed.key === feedOf(priced))!.label} charts start at one minute.</div>}
      {isSynthetic && !isSecondsTimeframe(chart.timeframe) && <SyntheticStatus symbol={priced} timeframe={chart.timeframe} />}
      {isBroker && !signIn && isLinked && isCollectingTicks && <div className="chart-status">Building {chart.timeframe} bars from live quotes. Seconds charts start when OpenTerm receives the symbol's first quotes.</div>}
    </div>
  );
}
