import { feedSymbol } from '../../../shared/feeds';
import { problemOf, type Market } from '../markets';
import { formatPercent, formatPrice, formatSigned, useMarketPrice } from '../use-market';
import { Icon } from './Icon';
import { Sparkline } from './Sparkline';

interface WatchRowProps {
  readonly market: Market;
  // Said in place of the market's description.
  readonly note?: string;
  readonly isOnChart: boolean;
  readonly isWatched?: boolean;
  readonly onOpen: (name: string) => void;
  readonly onWatch?: (name: string) => void;
}

// One market in any list: its name, the month behind it, its price and the day's move. A list
// that can change the watchlist gives it a star.
export function WatchRow({ market, note, isOnChart, isWatched = false, onOpen, onWatch }: WatchRowProps) {
  const { price, change, digits, closes, percent, isLive } = useMarketPrice(market.name);
  const isUp = !(change < 0);
  const tone = Number.isFinite(change) ? isUp ? 'is-up' : 'is-down' : '';
  return (
    <li className={onWatch ? 'watch-item has-star' : 'watch-item'}>
      <button className={isOnChart ? 'watch-row tap is-on-chart' : 'watch-row tap'} aria-current={isOnChart || undefined} onClick={() => onOpen(market.name)}>
        <span className="watch-name">
          <b>{feedSymbol(market.name)}</b>
          <small>{problemOf(market) ?? note ?? market.description}</small>
        </span>
        <Sparkline values={closes} isUp={isUp} />
        <span className="watch-price">
          <b>{formatPrice(price, digits)}</b>
          <small className={tone}>{formatSigned(change, digits)}</small>
        </span>
        <span className={`watch-change ${tone}${isLive ? '' : ' is-stale'}`}>{formatPercent(percent) || '-'}</span>
      </button>
      {onWatch && (
        <button className={isWatched ? 'icon-button tap is-on' : 'icon-button tap'} aria-pressed={isWatched} aria-label={isWatched ? `Remove ${feedSymbol(market.name)} from the watchlist` : `Add ${feedSymbol(market.name)} to the watchlist`} onClick={() => onWatch(market.name)}>
          <Icon name="star" isFilled={isWatched} />
        </button>
      )}
    </li>
  );
}
