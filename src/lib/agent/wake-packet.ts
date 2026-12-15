import { wakeMarker } from '../../../shared/agent';
import type { ClosedTrade } from '../backtest/model';
import { rMultiple } from '../backtest/stats';
import type { WatchedPrice } from '../watch/run-watches';
import type { Watch } from '../watch/watch-model';

// The message that wakes the agent in a backtest run: what woke it, where the run stands, and its
// own notes, so each wake reads on its own however much of the run's history the model still holds.

export interface WakeFiring {
  readonly id: string;
  readonly name: string;
  readonly when: string;
  readonly note: string;
  readonly time: number;
  readonly values: Readonly<Record<string, number>>;
  // The market it read, told when a run has several.
  readonly market?: string;
}

// What the wake reads of the account: a backtest's book, or a demo account's agent trades.
export interface WakeBook {
  readonly balance: number;
  readonly trades: readonly ClosedTrade[];
  readonly orders: readonly { readonly ticket: number; readonly type: string; readonly volume: number; readonly price: number; readonly symbol?: string }[];
  readonly positions: readonly { readonly sl: number; readonly tp: number; readonly side: string; readonly ticket: number; readonly volume: number; readonly priceOpen: number; readonly symbol?: string }[];
  readonly maxDrawdownPercent: number;
}

export interface WakeInput {
  readonly number: number;
  readonly time: number;
  readonly startedAt: number;
  readonly until: number | null;
  readonly fired: readonly WakeFiring[];
  readonly expired: readonly string[];
  readonly events: readonly string[];
  readonly book: WakeBook;
  // A line in place of the results from the book's closed trades (a demo account's day so far).
  readonly results?: string;
  // Trades that closed since the agent last looked.
  readonly closed: readonly ClosedTrade[];
  readonly watches: readonly Watch[];
  // Each price the run's watches have read from the bars, at its value now.
  readonly levels: readonly WatchedPrice[];
  readonly memory: string;
  // The taught cases nearest this moment, already written (playbook/recall.ts); absent without a playbook.
  readonly playbook?: string | null;
  readonly digits: number;
  // With several markets: each market's own digits, and its name beside each watch and trade.
  readonly digitsOf?: (symbol: string) => number;
  readonly isSeveral?: boolean;
  readonly currency: string;
  readonly format: (time: number) => string;
}

const DAY_MS = 86_400_000;

// A change or a standard deviation of changes is a small fraction, not a price: written to six places.
const readout = (name: string, value: number, asPrice: string) => (/(^|[.(])change\b|stdev\(change/.test(name) ? value.toFixed(6) : asPrice);

const signed = (value: number, digits = 2) => `${value >= 0 ? '+' : ''}${value.toFixed(digits)}`;

export function wakePacket(input: WakeInput): string {
  const { book, digits } = input;
  const price = (value: number, symbol?: string) => value.toFixed(symbol && input.digitsOf ? input.digitsOf(symbol) : digits);
  const market = (symbol: string | undefined) => (input.isSeveral && symbol ? ` ${symbol}` : '');
  const days = Math.floor((input.time - input.startedAt) / DAY_MS) + 1;
  const total = input.until === null ? null : Math.max(days, Math.ceil((input.until - input.startedAt) / DAY_MS));
  const lines = [`${wakeMarker} ${input.number} · ${input.format(input.time)} · day ${days}${total ? ` of ${total}` : ''}]`];
  for (const firing of input.fired) {
    const values = Object.entries(firing.values).map(([name, value]) => `${name} ${Number.isInteger(value) ? value : readout(name, value, price(value, firing.market))}`).join(', ');
    lines.push(`${firing.id}${market(firing.market)} "${firing.name}" fired at ${input.format(firing.time)}: ${firing.when}${values ? ` (${values})` : ''}.`, `Your note: ${firing.note}`);
  }
  for (const expired of input.expired) lines.push(`Ended: ${expired}.`);
  for (const event of input.events) lines.push(event);
  for (const trade of input.closed) {
    const r = rMultiple(trade);
    lines.push(`Closed since you last looked: #${trade.ticket} ${trade.side} ${trade.volume} at ${price(trade.priceClose)} (${trade.reason}), ${r === null ? `${trade.profit.toFixed(2)} ${input.currency}` : `${signed(r)}R`}.`);
  }
  const positions = book.positions.map((position) => `#${position.ticket} ${position.side} ${position.volume}${market(position.symbol)} from ${price(position.priceOpen, position.symbol)}, stop ${position.sl ? price(position.sl, position.symbol) : 'none'}, target ${position.tp ? price(position.tp, position.symbol) : 'none'}`);
  const orders = book.orders.map((order) => `#${order.ticket} ${order.type} ${order.volume}${market(order.symbol)} at ${price(order.price, order.symbol)}`);
  lines.push(`Account: balance ${book.balance.toFixed(2)} ${input.currency}; ${positions.length ? `open ${positions.join('; ')}` : 'no open trade'}${orders.length ? `; orders ${orders.join('; ')}` : ''}.`);
  const rs = book.trades.map(rMultiple).filter((value): value is number => value !== null);
  const wins = rs.filter((value) => value > 0).length;
  if (input.results) lines.push(input.results);
  else lines.push(book.trades.length ? `Results so far: ${book.trades.length} trades, ${wins} won, ${signed(rs.reduce((sum, value) => sum + value, 0))}R, worst drawdown ${book.maxDrawdownPercent.toFixed(1)}%.` : 'Results so far: no trades yet.');
  lines.push(input.watches.length ? `Watching: ${input.watches.map((watch) => `${watch.id}${market(watch.market)} "${watch.name}" (${watch.when} on ${watch.on}${watch.expires ? `, until ${watch.expires}` : ''})`).join('; ')}.` : 'Watching: nothing.');
  if (input.levels.length) lines.push(`Levels now: ${input.levels.map((level) => `${level.name} ${price(level.price)}`).join(', ')}.`);
  if (input.memory.trim()) lines.push(`Your run notes: ${input.memory.trim()}`);
  if (input.playbook) lines.push(input.playbook);
  lines.push(input.playbook
    ? 'Read the chart as it stands, decide as this trader would by the strategy and their cases, act, set the next watches, and end with two or three sentences on what you did, why, and which case you leaned on.'
    : 'Read the chart as it stands, decide by the strategy, act, set the next watches, and end with two or three sentences on what you did and why.');
  return lines.join('\n');
}
