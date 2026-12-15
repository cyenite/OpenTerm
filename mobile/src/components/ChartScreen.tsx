import type { MeridianChart, MeridianTheme } from '@meridian/charts';
import { useCallback, useEffect, useState } from 'react';
import { useStore } from '../../../src/lib/store';
import { feed } from '../feed';
import type { Market } from '../markets';
import { prefs, type Prefs } from '../prefs';
import { ChartTypeSheet } from './ChartTypeSheet';
import { ChartView } from './ChartView';
import { FeedNotice } from './FeedNotice';
import { IndicatorSheet } from './IndicatorSheet';
import { ToolBar } from './ToolBar';
import { TopBar, type Crosshair } from './TopBar';

interface ChartScreenProps {
  readonly theme: MeridianTheme;
  readonly onMarkets: () => void;
}

type ChartSheet = 'indicators' | 'type' | null;

const selectChart = (state: Prefs) => state;
const selectMarkets = (state: { markets: readonly Market[] }) => state.markets;

// The home screen: the chart edge to edge between a flat top bar and the controls under it.
export function ChartScreen({ theme, onMarkets }: ChartScreenProps) {
  const [sheet, setSheet] = useState<ChartSheet>(null);
  const [chart, setChart] = useState<MeridianChart | null>(null);
  const [crosshair, setCrosshair] = useState<Crosshair | null>(null);
  const { symbol, timeframe, priceStyle, indicators, watchlist } = useStore(prefs, selectChart);
  const markets = useStore(feed.state, selectMarkets);
  const market = markets.find((candidate) => candidate.name === symbol);
  const closeSheet = useCallback(() => setSheet(null), []);

  useEffect(() => chart?.onHover((hover) => setCrosshair(hover.time !== null && hover.ohlc ? { time: hover.ohlc.time, bar: hover.ohlc } : null)), [chart]);

  // Steps through the watchlist in its own order, wrapping at either end. A market on the chart
  // that is not in the watchlist steps to the watchlist's first or last.
  const swipe = useCallback((step: 1 | -1) => {
    if (!watchlist.length) return;
    const at = watchlist.indexOf(symbol);
    const next = at < 0 ? step === 1 ? 0 : watchlist.length - 1 : (at + step + watchlist.length) % watchlist.length;
    prefs.set({ symbol: watchlist[next] });
  }, [symbol, watchlist]);

  return (
    <main className="chart-screen">
      <TopBar symbol={symbol} description={market?.description ?? ''} crosshair={crosshair} onMarkets={onMarkets} onSwipe={swipe} />
      <FeedNotice />
      <ChartView theme={theme} symbol={symbol} timeframe={timeframe} priceStyle={priceStyle} onChart={setChart} />
      <ToolBar
        timeframe={timeframe}
        priceStyle={priceStyle}
        indicatorCount={indicators.length}
        canEditIndicators={!!chart}
        onTimeframe={(picked) => prefs.set({ timeframe: picked })}
        onChartType={() => setSheet('type')}
        onIndicators={() => setSheet('indicators')}
      />
      {sheet === 'type' && <ChartTypeSheet value={priceStyle} onPick={(picked) => prefs.set({ priceStyle: picked })} onClose={closeSheet} />}
      {sheet === 'indicators' && chart && <IndicatorSheet chart={chart} onClose={closeSheet} />}
    </main>
  );
}
