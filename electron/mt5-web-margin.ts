// Reconstructed from MetaQuotes' web terminal, which computes margin in the browser because the
// server never sends it. Covers the retail netting and hedging calculators, calculation modes 0-5
// and margin rules that tier each symbol on its own (types 1 and 3). Anything else returns null so
// the account shows margin as unknown.

export const webMarginModes = ['netting', 'exchange', 'hedging'] as const;
export const webFreeMarginModes = ['none', 'floating', 'profit', 'loss'] as const;

export type WebMarginMode = (typeof webMarginModes)[number];
export type WebFreeMarginMode = (typeof webFreeMarginModes)[number];

const calcModes = { forex: 0, futures: 1, cfd: 2, cfdIndex: 3, cfdLeverage: 4, forexNoLeverage: 5 } as const;
const ruleTypes = { perSymbolLots: 1, perSymbolValue: 3 } as const;

// A band of a margin rule: margin for the part of a symbol's volume or value between `from` and
// `to` is multiplied by the band's rate (one for positions, one for pending orders).
export interface WebMarginTier {
  readonly to: number;
  readonly from: number;
  readonly orderRate: number;
  readonly positionRate: number;
}

// `type` -1 marks rules that could not be read, which leave every symbol unknown.
export interface WebMarginRule {
  readonly path: string;
  readonly type: number;
  readonly currency: string;
  readonly tiers: readonly WebMarginTier[];
}

export const unreadableMarginRule: WebMarginRule = { path: '*', type: -1, currency: '', tiers: [] };

export interface WebSymbolMargin {
  readonly calcMode: number;
  readonly tickSize: number;
  readonly tickValue: number;
  readonly contractSize: number;
  readonly hedgedMargin: number;
  readonly initialMargin: number;
  readonly maintenanceMargin: number;
  readonly currencyBase: string;
  readonly currencyMargin: string;
  readonly isLargeLeg: boolean;
  readonly rule: WebMarginRule | null;
  readonly initialRates: readonly number[];
  readonly maintenanceRates: readonly number[];
}

export interface MarginPosition {
  readonly side: 'buy' | 'sell';
  readonly volume: number;
  readonly priceOpen: number;
  readonly rateMargin: number;
}

// `type` is the wire order type (2-7 for pending orders); `rateMargin` is 0 when no conversion
// from the margin currency to the account currency is known.
export interface MarginOrder {
  readonly type: number;
  readonly price: number;
  readonly volume: number;
  readonly rateMargin: number;
}

export interface MarginAccount {
  readonly digits: number;
  readonly leverage: number;
  readonly currency: string;
  readonly mode: WebMarginMode;
}

interface Leg {
  readonly price: number;
  readonly volume: number;
  readonly rateMargin: number;
}

// A symbol's margin, split into the parts a margin rule tiers: positions and pending orders, each
// with the volume, average price and conversion rate the rule measures them by.
interface SymbolMargin {
  readonly margin: number;
  readonly orders: Leg;
  readonly positions: Leg;
  readonly orderMargin: number;
  readonly positionMargin: number;
}

const emptyLeg: Leg = { price: 0, volume: 0, rateMargin: 0 };

function round(value: number, digits: number): number {
  const scale = 10 ** Math.min(Math.max(digits, 0), 8);
  return Math.round(value * scale + (value >= 0 ? 1e-9 : -1e-9)) / scale;
}

// Volume-weighted price and conversion rate, as the official client averages a side.
function legOf(items: readonly Leg[]): Leg {
  const volume = items.reduce((sum, item) => sum + item.volume, 0);
  if (!volume) return emptyLeg;
  return {
    volume,
    price: items.reduce((sum, item) => sum + item.price * item.volume, 0) / volume,
    rateMargin: items.reduce((sum, item) => sum + item.rateMargin * item.volume, 0) / volume,
  };
}

// Margin in the margin currency before the rate, for `lots` at `price`. `perLot` is the symbol's
// fixed margin per lot, which replaces the contract-size formula when set.
function exposure(symbol: WebSymbolMargin, account: MarginAccount, lots: number, price: number, perLot: number, size = symbol.contractSize): number | null {
  const units = lots * size;
  const hasLeverage = account.leverage > 0;
  switch (symbol.calcMode) {
    case calcModes.forex: return !hasLeverage ? null : perLot > 0 ? perLot * lots / account.leverage : units / account.leverage;
    case calcModes.forexNoLeverage: return perLot > 0 ? perLot * lots : units;
    case calcModes.futures: return perLot * lots;
    case calcModes.cfd: return perLot > 0 ? perLot * lots : units * price;
    case calcModes.cfdIndex: return perLot > 0 ? perLot * lots : symbol.tickSize > 0 ? units * price / symbol.tickSize * symbol.tickValue : null;
    case calcModes.cfdLeverage: return !hasLeverage ? null : perLot > 0 ? perLot * lots / account.leverage : units * price / account.leverage;
    default: return null;
  }
}

const positionPerLot = (symbol: WebSymbolMargin) => symbol.maintenanceMargin || symbol.initialMargin;
const positionRate = (symbol: WebSymbolMargin, index: number) => symbol.maintenanceRates[index] || symbol.initialRates[index] || 0;
const chargedOrders = (symbol: WebSymbolMargin, orders: readonly MarginOrder[], types: readonly number[]) => orders.filter((order) => types.includes(order.type) && order.volume > 0 && (symbol.initialRates[order.type] ?? 0) > 0);

// Pending orders charge the initial rate for their own type; a type whose rate is 0 is free.
function pendingMargin(symbol: WebSymbolMargin, account: MarginAccount, orders: readonly MarginOrder[], types: readonly number[]): number | null {
  let total = 0;
  for (const type of types) {
    const matching = chargedOrders(symbol, orders, [type]);
    if (!matching.length) continue;
    if (matching.some((order) => order.rateMargin <= 0)) return null;
    const leg = legOf(matching.map((order) => ({ price: order.price, volume: order.volume, rateMargin: order.rateMargin })));
    const base = exposure(symbol, account, leg.volume, leg.price, symbol.initialMargin);
    if (base === null) return null;
    total += base * leg.rateMargin * symbol.initialRates[type];
  }
  return total;
}

function legMargin(symbol: WebSymbolMargin, account: MarginAccount, leg: Leg, lots: number, rate: number): number | null {
  if (!lots) return 0;
  const base = exposure(symbol, account, lots, leg.price, positionPerLot(symbol));
  return base === null ? null : base * leg.rateMargin * rate;
}

const orderLeg = (symbol: WebSymbolMargin, orders: readonly MarginOrder[], types: readonly number[]) => legOf(chargedOrders(symbol, orders, types).map((order) => ({ price: order.price, volume: order.volume, rateMargin: order.rateMargin })));

function hedgingMargin(symbol: WebSymbolMargin, account: MarginAccount, positions: readonly MarginPosition[], orders: readonly MarginOrder[]): SymbolMargin | null {
  const toLeg = (side: 'buy' | 'sell') => legOf(positions.filter((position) => position.side === side).map((position) => ({ price: position.priceOpen, volume: position.volume, rateMargin: position.rateMargin })));
  const buy = toLeg('buy');
  const sell = toLeg('sell');
  const buyRate = positionRate(symbol, 0);
  const sellRate = positionRate(symbol, 1);
  const pendingBuy = pendingMargin(symbol, account, orders, [2, 4, 6]);
  const pendingSell = pendingMargin(symbol, account, orders, [3, 5, 7]);
  if (pendingBuy === null || pendingSell === null) return null;
  if (symbol.isLargeLeg) {
    const buySide = legMargin(symbol, account, buy, buy.volume, buyRate);
    const sellSide = legMargin(symbol, account, sell, sell.volume, sellRate);
    if (buySide === null || sellSide === null) return null;
    const isBuy = buySide + pendingBuy >= sellSide + pendingSell;
    return isBuy
      ? { margin: buySide + pendingBuy, positions: buy, positionMargin: buySide, orders: orderLeg(symbol, orders, [2, 4, 6]), orderMargin: pendingBuy }
      : { margin: sellSide + pendingSell, positions: sell, positionMargin: sellSide, orders: orderLeg(symbol, orders, [3, 5, 7]), orderMargin: pendingSell };
  }
  const net = buy.volume - sell.volume;
  const unhedged = net >= 0 ? legMargin(symbol, account, buy, net, buyRate) : legMargin(symbol, account, sell, -net, sellRate);
  if (unhedged === null) return null;
  const hedgedLots = Math.min(buy.volume, sell.volume);
  const both = legOf([buy, sell]);
  let hedged = 0;
  if (hedgedLots > 0) {
    const perLot = positionPerLot(symbol) ? symbol.hedgedMargin : 0;
    const base = exposure(symbol, account, hedgedLots, both.price, perLot, symbol.hedgedMargin);
    if (base === null) return null;
    hedged = base * both.rateMargin * (buyRate + sellRate) / 2;
  }
  // A rule measures the hedged part at the hedged-margin share of its volume.
  const ruledLots = Math.abs(net) + (symbol.contractSize ? hedgedLots * symbol.hedgedMargin / symbol.contractSize : 0);
  return {
    margin: unhedged + hedged + pendingBuy + pendingSell,
    positions: { ...both, volume: ruledLots }, positionMargin: unhedged + hedged,
    orders: orderLeg(symbol, orders, [2, 3, 4, 5, 6, 7]), orderMargin: pendingBuy + pendingSell,
  };
}

// One position per symbol. Pending orders with a margin rate are offset against the position in a
// way not reconstructed yet, so they make the margin unknown rather than approximate.
function nettingMargin(symbol: WebSymbolMargin, account: MarginAccount, positions: readonly MarginPosition[], orders: readonly MarginOrder[]): SymbolMargin | null {
  if (chargedOrders(symbol, orders, [2, 3, 4, 5, 6, 7]).length) return null;
  let total = 0;
  for (const position of positions) {
    const leg = { price: position.priceOpen, volume: position.volume, rateMargin: position.rateMargin };
    const margin = legMargin(symbol, account, leg, position.volume, positionRate(symbol, position.side === 'buy' ? 0 : 1));
    if (margin === null) return null;
    total += margin;
  }
  const leg = legOf(positions.map((position) => ({ price: position.priceOpen, volume: position.volume, rateMargin: position.rateMargin })));
  return { margin: total, positions: leg, positionMargin: total, orders: emptyLeg, orderMargin: 0 };
}

// What a value rule (type 3) measures: the leg's value in the rule's currency. Only the case the
// stored rate covers is supported: a base currency equal to the margin currency, and a rule in the
// account currency.
function ruledValue(symbol: WebSymbolMargin, account: MarginAccount, rule: WebMarginRule, leg: Leg): number | null {
  if (symbol.currencyBase !== symbol.currencyMargin || (rule.currency && rule.currency !== account.currency)) return null;
  const units = leg.volume * symbol.contractSize;
  switch (symbol.calcMode) {
    case calcModes.forex: case calcModes.forexNoLeverage: return round(units * leg.rateMargin, account.digits);
    case calcModes.futures: return symbol.tickSize > 0 ? round(leg.volume * leg.price * symbol.tickValue / symbol.tickSize * leg.rateMargin, account.digits) : null;
    case calcModes.cfd: case calcModes.cfdIndex: case calcModes.cfdLeverage: return round(units * leg.price * leg.rateMargin, account.digits);
    default: return null;
  }
}

interface TierCursor {
  index: number;
  carry: number;
}

// Splits `amount` across the rule's bands, continuing from where the symbol's previous leg left
// off, and charges each slice its share of `margin` times the band's rate.
function tiered(rule: WebMarginRule, cursor: TierCursor, amount: number, margin: number, isOrder: boolean, digits: number): number {
  const rateOf = (tier: WebMarginTier) => isOrder ? tier.orderRate : tier.positionRate;
  let remaining = amount;
  let total = 0;
  while (cursor.index < rule.tiers.length) {
    const tier = rule.tiers[cursor.index];
    if (tier.to === Number.MAX_VALUE || tier.from === Number.MAX_VALUE) break;
    let width = tier.to - tier.from;
    if (width > 0) {
      if (cursor.carry) width = Math.min(cursor.carry, width);
      if (remaining < width) { cursor.carry = width - remaining; width = remaining; } else cursor.carry = 0;
      total = round(total + width / amount * margin * rateOf(tier), digits);
      if (width >= remaining) {
        remaining = 0;
        if (!cursor.carry) cursor.index += 1;
        break;
      }
      remaining -= width;
    }
    cursor.index += 1;
  }
  const last = rule.tiers.at(-1);
  return remaining && last ? round(total + remaining / amount * margin * rateOf(last), digits) : total;
}

function ruledMargin(symbol: WebSymbolMargin, account: MarginAccount, margin: SymbolMargin): number | null {
  const rule = symbol.rule;
  if (!rule) return margin.margin;
  if (rule.type === unreadableMarginRule.type) return null;
  if (!rule.tiers.length) return margin.margin;
  if (rule.type !== ruleTypes.perSymbolLots && rule.type !== ruleTypes.perSymbolValue) return null;
  const cursor: TierCursor = { index: 0, carry: 0 };
  let total = 0;
  for (const [leg, legMargin, isOrder] of [[margin.positions, margin.positionMargin, false], [margin.orders, margin.orderMargin, true]] as const) {
    const amount = rule.type === ruleTypes.perSymbolLots ? leg.volume : leg.volume ? ruledValue(symbol, account, rule, leg) : 0;
    if (amount === null) return null;
    if (amount && legMargin) total = round(total + tiered(rule, cursor, amount, legMargin, isOrder, account.digits), account.digits);
  }
  return total;
}

export function symbolMargin(symbol: WebSymbolMargin, account: MarginAccount, positions: readonly MarginPosition[], orders: readonly MarginOrder[]): number | null {
  if (account.mode === 'exchange') return null;
  if (positions.some((position) => !(position.rateMargin > 0) || !(position.priceOpen > 0))) return null;
  const margin = account.mode === 'hedging' ? hedgingMargin(symbol, account, positions, orders) : nettingMargin(symbol, account, positions, orders);
  if (!margin) return null;
  const total = ruledMargin(symbol, account, margin);
  return total === null || !Number.isFinite(total) ? null : round(total, account.digits);
}

// The account's margin: the sum over every symbol with positions or orders, or null when any of
// them cannot be computed, so a partial sum is never shown as the whole.
export function accountMargin(
  account: MarginAccount,
  symbolOf: (name: string) => WebSymbolMargin | undefined,
  positions: readonly (MarginPosition & { readonly symbol: string })[],
  orders: readonly (MarginOrder & { readonly symbol: string })[],
): number | null {
  let total = 0;
  for (const name of new Set([...positions, ...orders].map((item) => item.symbol))) {
    const symbol = symbolOf(name);
    if (!symbol) return null;
    const margin = symbolMargin(symbol, account, positions.filter((item) => item.symbol === name), orders.filter((item) => item.symbol === name));
    if (margin === null) return null;
    total = round(total + margin, account.digits);
  }
  return total;
}

export function freeMargin(balance: number, credit: number, floating: number, margin: number, mode: WebFreeMarginMode, digits: number): number {
  const counted = mode === 'floating' ? floating : mode === 'profit' ? Math.max(0, floating) : mode === 'loss' ? Math.min(0, floating) : 0;
  return round(balance + credit - margin + counted, digits);
}
