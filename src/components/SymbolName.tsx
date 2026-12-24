import { feedOf, feedSymbol, feeds, isBrokerSymbol, isSyntheticSymbol } from '../../shared/feeds';

interface SymbolNameProps {
  symbol: string;
}

// A data feed's market shows its own name and that it does not trade.
export function SymbolName({ symbol }: SymbolNameProps) {
  if (isBrokerSymbol(symbol)) return <b>{symbol}</b>;
  const label = feeds.find((feed) => feed.key === feedOf(symbol))?.label;
  const isSynthetic = isSyntheticSymbol(symbol);
  return (
    <span className="symbol-name">
      <b>{feedSymbol(symbol)}</b>
      <span className="symbol-tag" title={isSynthetic ? 'Worked out from other symbols. Charts of it do not trade.' : `${label} market data. Charts of it do not trade.`}>{isSynthetic ? 'Synthetic' : 'Data only'}</span>
    </span>
  );
}
