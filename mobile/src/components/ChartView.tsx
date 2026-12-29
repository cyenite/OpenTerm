import { MeridianChart, type MeridianTheme, type PriceStyle } from '@meridian/charts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { feedSymbol } from '../../../shared/feeds';
import type { Timeframe } from '../../../shared/protocol';
import { toChartTimeframe } from '../../../src/lib/mt5-timeframes';
import { chartTimeOffset, localZone } from '../../../src/lib/chart-time-zone';
import { useStore } from '../../../src/lib/store';
import type { ChartLook } from '../chart-options';
import { communityReady, isCommunityType } from '../community';
import { feed, syntheticStamp, type MarketState } from '../feed';
import { prefs } from '../prefs';
import { DrawLoupe } from './DrawLoupe';

interface ChartViewProps {
  readonly theme: MeridianTheme;
  readonly look: ChartLook;
  readonly symbol: string;
  readonly timeframe: Timeframe;
  readonly priceStyle: PriceStyle;
  readonly isPrimary?: boolean;
  readonly onChart?: (chart: MeridianChart | null) => void;
}

const HISTORY_BARS = 1000;

const settingsOf = ({ isGridShown, isVolumeShown: _, scaleMode, ...rest }: ChartLook) => ({ ...rest, scaleMode, isVerticalGridShown: isGridShown, isHorizontalGridShown: isGridShown });

const titleOf = (symbol: string, timeframe: Timeframe) => `${feedSymbol(symbol)} · ${timeframe}`;

// The chart engine in a box that fills the space it is given. The top bar shows the market and
// the bar under the crosshair, so the chart's own legend keeps only the indicators. It is made once; later changes of
// market, theme and style are applied to it. Indicators added or removed are saved as they change.
export function ChartView({ look, theme, symbol, timeframe, priceStyle, isPrimary = true, onChart }: ChartViewProps) {
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<MeridianChart | null>(null);
  const [shown, setShown] = useState<MeridianChart | null>(null);
  const market = useRef(`${symbol},${timeframe}`);
  const stamp = useStore(feed.state, useCallback((state: MarketState) => syntheticStamp(symbol, state), [symbol]));
  const stamped = useRef<{ readonly stamp: string; readonly symbol: string } | null>(null);

  useEffect(() => {
    const created = new MeridianChart(box.current!, {
      symbol,
      timeframe: toChartTimeframe(timeframe),
      provider: feed.provider,
      theme,
      title: titleOf(symbol, timeframe),
      watermark: '',
      priceStyle,
      historyBars: HISTORY_BARS,
      isVolumeShown: look.isVolumeShown,
      isDrawingToolbarShown: false,
      settings: { isTitleShown: false, isOhlcShown: false, isBarChangeShown: false, ...settingsOf(look) },
    });
    // The feed's bars are in UTC; the header, the sessions and the calendar are all in local time.
    created.setTimeOffset(chartTimeOffset(localZone, null));
    let isGone = false;
    let stop: () => void = () => undefined;
    const restore = () => {
      if (isGone) return;
      for (const saved of prefs.get().indicators) created.addIndicator(saved.type, saved.inputs);
      stop = created.onIndicatorsChange(() => prefs.set({ indicators: created.indicators().map(({ type, inputs }) => ({ type, inputs })) }));
    };
    // A community script's study type exists only once its saved record is read back.
    if (isPrimary && prefs.get().indicators.some((saved) => isCommunityType(saved.type))) void communityReady.then(restore);
    else if (isPrimary) restore();
    chart.current = created;
    setShown(created);
    onChart?.(created);
    return () => {
      isGone = true;
      stop();
      onChart?.(null);
      setShown(null);
      chart.current = null;
      created.destroy();
    };
    // Made once: the effects below apply every later change.
  }, []);

  useEffect(() => {
    const key = `${symbol},${timeframe}`;
    if (key === market.current) return;
    market.current = key;
    void chart.current?.setMarket(symbol, toChartTimeframe(timeframe), titleOf(symbol, timeframe));
  }, [symbol, timeframe]);

  // A synthetic is worked out again when its formula changes, or arrives from sync after the chart.
  useEffect(() => {
    if (stamp === null) return;
    const last = stamped.current;
    stamped.current = { stamp, symbol };
    if (last?.symbol === symbol && last.stamp !== stamp) void chart.current?.setMarket(symbol, toChartTimeframe(timeframe));
  }, [symbol, stamp]);

  useEffect(() => chart.current?.setTheme(theme), [theme]);

  useEffect(() => chart.current?.setPriceStyle(priceStyle), [priceStyle]);

  useEffect(() => {
    chart.current?.setSettings(settingsOf(look));
    chart.current?.setVolume(look.isVolumeShown);
  }, [look]);

  return <div className="chart-box" ref={box}>{shown && <DrawLoupe chart={shown} />}</div>;
}
