import { conditionLabel, type AlertCondition, type AlertSpan } from './feed-alerts';

// What an alert says once it fires, the same wherever it shows: a push from the feed server, a
// notice of the page, the desktop's notification or a chat channel.

export interface AlertFiring {
  readonly price: number;
  // The price before it, which tells a crossing from an alert that was already past its level.
  readonly previous?: number;
}

interface FiredAlert extends Partial<AlertFiring> {
  readonly note: string;
  readonly symbol: string;
  readonly level: number;
  readonly digits: number;
  readonly isAsk: boolean;
  readonly condition: AlertCondition;
  readonly zone?: AlertSpan;
}

export interface AlertMessage {
  readonly body: string;
  readonly title: string;
}

function eventOf({ level, price, previous, condition }: FiredAlert): string {
  if (price !== undefined && previous !== undefined) {
    if (previous < level && price >= level) return 'Crossing Up';
    if (previous > level && price <= level) return 'Crossing Down';
  }
  return conditionLabel(condition);
}

export function alertMessage(alert: FiredAlert): AlertMessage {
  const { note, zone, isAsk, level, price, digits, symbol } = alert;
  const written = (value: number) => value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const lines = [note, price === undefined ? '' : `${isAsk ? 'Ask' : 'Price'} is now ${written(price)}`];
  return {
    body: lines.filter(Boolean).join('\n'),
    title: zone ? `${symbol} Entering ${written(zone.low)} - ${written(zone.high)}` : `${symbol} ${eventOf(alert)} ${written(level)}`,
  };
}

export const onOneLine = ({ title, body }: AlertMessage): string => [title, ...body.split('\n').filter(Boolean)].join(', ');
