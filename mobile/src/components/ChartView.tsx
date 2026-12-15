import { MeridianChart, type MeridianTheme, type PriceStyle } from '@meridian/charts';
import { useEffect, useRef, useState } from 'react';
import type { Timeframe } from '../../../shared/protocol';
import { toChartTimeframe } from '../../../src/lib/mt5-timeframes';
import type { ChartLook } from '../chart-options';
import { communityReady, isCommunityType } from '../community';
import { feed } from '../feed';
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

const settingsOf = ({ isGridShown, scaleMode, ...rest }: ChartLook) => ({ ...rest, scaleMode, isVerticalGridShown: isGridShown, isHorizontalGridShown: isGridShown });

const titleOf = (symbol: string, timeframe: Timeframe) => `${symbol} · ${timeframe}`;

// The chart engine in a box that fills the space it is given. The top bar shows the market and
// the bar under the crosshair, so the chart's own legend keeps only the indicators. It is made once; later changes of
// market, theme and style are applied to it. Indicators added or removed are saved as they change.
export function ChartView({ look, theme, symbol, timeframe, priceStyle, isPrimary = true, onChart }: ChartViewProps) {
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<MeridianChart | null>(null);
  const [shown, setShown] = useState<MeridianChart | null>(null);
  const market = useRef(titleOf(symbol, timeframe));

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
      isVolumeShown: false,
      isDrawingToolbarShown: false,
      settings: { isTitleShown: false, isOhlcShown: false, isBarChangeShown: false, ...settingsOf(look) },
    });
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
    const title = titleOf(symbol, timeframe);
    if (title === market.current) return;
    market.current = title;
    void chart.current?.setMarket(symbol, toChartTimeframe(timeframe), title);
  }, [symbol, timeframe]);

  useEffect(() => chart.current?.setTheme(theme), [theme]);

  useEffect(() => chart.current?.setPriceStyle(priceStyle), [priceStyle]);

  useEffect(() => chart.current?.setSettings(settingsOf(look)), [look]);

  return <div className="chart-box" ref={box}>{shown && <DrawLoupe chart={shown} />}</div>;
}
