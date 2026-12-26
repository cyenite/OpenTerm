import type { MeridianTheme, PriceStyle } from '@meridian/charts';
import { feedSymbol } from '../../../shared/feeds';
import type { Timeframe } from '../../../shared/protocol';
import type { ChartLook } from '../chart-options';
import { prefs } from '../prefs';
import { formatPercent, formatPrice, useMarketPrice } from '../use-market';
import { ChartView } from './ChartView';

interface MiniChartProps {
  readonly look: ChartLook;
  readonly theme: MeridianTheme;
  readonly symbol: string;
  readonly timeframe: Timeframe;
  readonly priceStyle: PriceStyle;
}

// Another market beside the main chart in a split layout, without indicators; its label makes it
// the main chart.
export function MiniChart({ look, theme, symbol, timeframe, priceStyle }: MiniChartProps) {
  const price = useMarketPrice(symbol);
  return (
    <div className="chart-cell">
      <ChartView look={look} theme={theme} symbol={symbol} timeframe={timeframe} priceStyle={priceStyle} isPrimary={false} />
      <button className="cell-label tap" aria-label={`Show ${feedSymbol(symbol)} as the main chart`} onClick={() => prefs.set({ symbol })}>
        <b>{feedSymbol(symbol)}</b>
        <span className="num">{formatPrice(price.price, price.digits)}</span>
        <span className="num" data-tone={price.change >= 0 ? 'up' : 'down'}>{formatPercent(price.percent)}</span>
      </button>
    </div>
  );
}
