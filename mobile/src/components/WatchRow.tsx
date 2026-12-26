import { feedSymbol } from '../../../shared/feeds';
import { problemOf, type Market } from '../markets';
import { formatPercent, formatPrice, formatSigned, useMarketPrice } from '../use-market';
import { Sparkline } from './Sparkline';

interface WatchRowProps {
  readonly market: Market;
  readonly isOnChart: boolean;
  readonly onOpen: (name: string) => void;
}

export function WatchRow({ market, isOnChart, onOpen }: WatchRowProps) {
  const { price, change, digits, closes, percent, isLive } = useMarketPrice(market.name);
  const isUp = !(change < 0);
  const tone = Number.isFinite(change) ? isUp ? 'is-up' : 'is-down' : '';
  return (
    <li>
      <button className={isOnChart ? 'watch-row tap is-on-chart' : 'watch-row tap'} aria-current={isOnChart || undefined} onClick={() => onOpen(market.name)}>
        <span className="watch-name">
          <b>{feedSymbol(market.name)}</b>
          <small>{problemOf(market) ?? market.description}</small>
        </span>
        <Sparkline values={closes} isUp={isUp} />
        <span className="watch-price">
          <b>{formatPrice(price, digits)}</b>
          <small className={tone}>{formatSigned(change, digits)}</small>
        </span>
        <span className={`watch-change ${tone}${isLive ? '' : ' is-stale'}`}>{formatPercent(percent) || '-'}</span>
      </button>
    </li>
  );
}
