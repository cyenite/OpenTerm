import { alertMessage, type AlertMessage } from '../../shared/alert-message';
import { feedSymbol } from '../../shared/feeds';
import { symbolDigits } from './feed-symbols';
import { firingOf } from './price-alerts';
import { conditionOf, type PriceAlert } from './price-alerts-model';
import { spanOf } from './zone-alerts-model';

export function firedMessage({ id, zone, price, symbol, condition }: PriceAlert): AlertMessage {
  const { field, isAbove } = conditionOf(condition);
  return alertMessage({
    note: zone?.label ?? '', symbol: feedSymbol(symbol), level: price, digits: symbolDigits(symbol), isAsk: field === 'ask',
    condition: isAbove ? 'above' : 'below', zone: spanOf(zone), ...firingOf(id),
  });
}
