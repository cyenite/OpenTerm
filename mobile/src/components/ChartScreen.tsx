import type { MeridianChart, MeridianTheme } from '@meridian/charts';
import { useCallback, useState } from 'react';
import { useStore } from '../../../src/lib/store';
import { priceStyles, stripTimeframes } from '../chart-options';
import { feed } from '../feed';
import type { Market } from '../markets';
import { prefs, type Prefs } from '../prefs';
import { formatPercent, formatPrice, formatSigned, useMarketPrice } from '../use-market';
import { ChartTypeSheet } from './ChartTypeSheet';
import { ChartView } from './ChartView';
import { FeedNotice } from './FeedNotice';
import { Icon } from './Icon';
import { IndicatorSheet } from './IndicatorSheet';

interface ChartScreenProps {
  readonly theme: MeridianTheme;
  readonly onSearch: () => void;
}

type ChartSheet = 'indicators' | 'type' | null;

const selectChart = (state: Prefs) => state;
const selectMarkets = (state: { markets: readonly Market[] }) => state.markets;

export function ChartScreen({ theme, onSearch }: ChartScreenProps) {
  const [sheet, setSheet] = useState<ChartSheet>(null);
  const [chart, setChart] = useState<MeridianChart | null>(null);
  const { symbol, timeframe, priceStyle, indicators } = useStore(prefs, selectChart);
  const markets = useStore(feed.state, selectMarkets);
  const market = markets.find((candidate) => candidate.name === symbol);
  const { price, change, digits, percent } = useMarketPrice(symbol);
  const tone = Number.isFinite(change) ? change < 0 ? 'is-down' : 'is-up' : '';
  const style = priceStyles.find((candidate) => candidate.key === priceStyle) ?? priceStyles[0];
  const closeSheet = useCallback(() => setSheet(null), []);

  return (
    <main className="screen chart-screen">
      <header className="chart-head glass">
        <button className="chart-symbol tap" onClick={onSearch} aria-label={`${symbol}, change market`}>
          <b>{symbol} <Icon name="chevd" size={14} /></b>
          <small>{market?.description ?? ' '}</small>
        </button>
        <div className="chart-quote">
          <b>{formatPrice(price, digits)}</b>
          <small className={tone}>{formatSigned(change, digits)} {formatPercent(percent)}</small>
        </div>
      </header>
      <nav className="chart-strip glass-s" aria-label="Timeframe and chart tools">
        <div className="strip-frames">
          {stripTimeframes.map((period) => (
            <button key={period.key} className={period.key === timeframe ? 'chip is-on' : 'chip'} aria-pressed={period.key === timeframe} onClick={() => prefs.set({ timeframe: period.key })}>{period.label}</button>
          ))}
        </div>
        <span className="strip-rule" />
        <button className="icon-button tap" aria-label={`Chart type: ${style.label}`} onClick={() => setSheet('type')}><Icon name={style.icon} /></button>
        <button className="strip-studies tap" aria-label={`Indicators, ${indicators.length} on the chart`} disabled={!chart} onClick={() => setSheet('indicators')}>
          <Icon name="fx" />
          {!!indicators.length && <span>{indicators.length}</span>}
        </button>
      </nav>
      <FeedNotice />
      <ChartView theme={theme} symbol={symbol} timeframe={timeframe} priceStyle={priceStyle} onChart={setChart} />
      {sheet === 'type' && <ChartTypeSheet value={priceStyle} onPick={(picked) => prefs.set({ priceStyle: picked })} onClose={closeSheet} />}
      {sheet === 'indicators' && chart && <IndicatorSheet chart={chart} onClose={closeSheet} />}
    </main>
  );
}
