import type { PriceStyle } from '@meridian/charts';
import { feedSymbol } from '../../../shared/feeds';
import type { Timeframe } from '../../../shared/protocol';
import { timeframeLabel, type ChartLook } from '../chart-options';
import type { Appearance } from '../theme';
import { formatPercent, formatPrice, useMarketPrice } from '../use-market';
import { ChartView } from './ChartView';
import { Icon } from './Icon';

interface MiniChartProps {
  readonly look: ChartLook;
  readonly appearance: Appearance;
  readonly symbol: string;
  readonly timeframe: Timeframe;
  readonly priceStyle: PriceStyle;
  // Its timeframe is its own, so the label says it.
  readonly hasOwnFrame: boolean;
  readonly onMain: () => void;
  readonly onChange: () => void;
}

// Another chart beside the main one in a split layout, without indicators; its label makes it the
// main chart, and the button beside that says what it shows.
export function MiniChart({ look, appearance, symbol, timeframe, priceStyle, hasOwnFrame, onMain, onChange }: MiniChartProps) {
  const price = useMarketPrice(symbol);
  return (
    <div className="chart-cell">
      <ChartView look={look} appearance={appearance} symbol={symbol} timeframe={timeframe} priceStyle={priceStyle} isPrimary={false} />
      <div className="cell-head">
        <button className="cell-label tap" aria-label={`Show ${feedSymbol(symbol)} as the main chart`} onClick={onMain}>
          <b>{feedSymbol(symbol)}</b>
          {hasOwnFrame && <span className="num cell-frame">{timeframeLabel(timeframe)}</span>}
          <span className="num cell-price">{formatPrice(price.price, price.digits)}</span>
          <span className="num cell-change" data-tone={price.change >= 0 ? 'up' : 'down'}>{formatPercent(price.percent)}</span>
        </button>
        <button className="cell-change-button tap" aria-label={`Choose what the ${feedSymbol(symbol)} chart shows`} onClick={onChange}><Icon name="sliders" size={14} /></button>
      </div>
    </div>
  );
}
