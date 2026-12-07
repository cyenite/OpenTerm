import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accountMargin, freeMargin, symbolMargin, unreadableMarginRule, type MarginAccount, type MarginOrder, type MarginPosition, type WebMarginRule, type WebSymbolMargin } from './mt5-web-margin';

const rates = (buy: number, sell: number, pending = 0) => [buy, sell, pending, pending, pending, pending, pending, pending];
const forex: WebSymbolMargin = {
  calcMode: 0, tickSize: 0.00001, tickValue: 1, contractSize: 100000, hedgedMargin: 50000, initialMargin: 0, maintenanceMargin: 0,
  currencyBase: 'EUR', currencyMargin: 'EUR', isLargeLeg: false, rule: null, initialRates: rates(1, 1), maintenanceRates: rates(0, 0),
};
const hedging: MarginAccount = { digits: 2, leverage: 100, currency: 'USD', mode: 'hedging' };
const netting: MarginAccount = { ...hedging, mode: 'netting' };
const buy = (volume: number, priceOpen = 1.1, rateMargin = 1.1): MarginPosition => ({ side: 'buy', volume, priceOpen, rateMargin });
const sell = (volume: number, priceOpen = 1.1, rateMargin = 1.1): MarginPosition => ({ ...buy(volume, priceOpen, rateMargin), side: 'sell' });

test('forex margin is lots times contract over leverage, converted at the position\'s own rate', () => {
  assert.equal(symbolMargin(forex, hedging, [buy(1)], []), 1100);
  assert.equal(symbolMargin(forex, netting, [sell(0.1)], []), 110);
  assert.equal(symbolMargin({ ...forex, initialMargin: 2000 }, hedging, [buy(1)], []), 22);
  assert.equal(symbolMargin({ ...forex, maintenanceRates: rates(0.5, 0.5) }, hedging, [buy(1)], []), 550);
  assert.equal(symbolMargin(forex, { ...hedging, leverage: 0 }, [buy(1)], []), null);
});

test('each calculation mode follows the official client', () => {
  const gold = { ...forex, contractSize: 100 };
  assert.equal(symbolMargin({ ...gold, calcMode: 4 }, hedging, [buy(0.05, 3712.07, 1)], []), 185.6);
  assert.equal(symbolMargin({ ...gold, calcMode: 2 }, hedging, [buy(0.05, 3712.07, 1)], []), 18560.35);
  assert.equal(symbolMargin({ ...forex, calcMode: 5 }, hedging, [buy(0.01)], []), 1100);
  assert.equal(symbolMargin({ ...forex, calcMode: 1, initialMargin: 2500 }, hedging, [buy(2, 100, 1)], []), 5000);
  assert.equal(symbolMargin({ ...forex, calcMode: 3, contractSize: 1, tickSize: 0.25, tickValue: 0.5 }, hedging, [buy(2, 5000, 1)], []), 20000);
  assert.equal(symbolMargin({ ...forex, calcMode: 32 }, hedging, [buy(1)], []), null);
});

test('hedged volume is charged at the hedged margin size and the average of both sides', () => {
  assert.equal(symbolMargin(forex, hedging, [buy(1), sell(1)], []), 550);
  assert.equal(symbolMargin({ ...forex, hedgedMargin: 0 }, hedging, [buy(1), sell(1)], []), 0);
  assert.equal(symbolMargin(forex, hedging, [buy(2), sell(0.5)], []), 1650 + 275);
  assert.equal(symbolMargin(forex, hedging, [buy(1, 1.1, 1.1), buy(1, 1.1, 1.3)], []), 2400);
  assert.equal(symbolMargin({ ...forex, isLargeLeg: true }, hedging, [buy(1), sell(0.5)], []), 1100);
});

test('pending orders add margin only for order types with a rate, and need a conversion rate', () => {
  const limit = (rateMargin: number): MarginOrder => ({ type: 2, price: 1.05, volume: 1, rateMargin });
  assert.equal(symbolMargin(forex, hedging, [buy(1)], [limit(1.1)]), 1100);
  const charged = { ...forex, initialRates: rates(1, 1, 1) };
  assert.equal(symbolMargin(charged, hedging, [buy(1)], [limit(1.1)]), 2200);
  assert.equal(symbolMargin(charged, hedging, [], [limit(0)]), null);
  assert.equal(symbolMargin(charged, netting, [buy(1)], [limit(1.1)]), null);
  assert.equal(symbolMargin(forex, netting, [buy(1)], [{ type: 0, price: 1.1, volume: 1, rateMargin: 1.1 }]), 1100);
});

test('rules, exchange accounts and missing rates leave margin unknown', () => {
  assert.equal(symbolMargin({ ...forex, rule: unreadableMarginRule }, hedging, [buy(1)], []), null);
  const pooled: WebMarginRule = { path: 'Forex\\*', type: 2, currency: 'USD', tiers: [{ from: 0, to: 1e10, orderRate: 1, positionRate: 1 }] };
  assert.equal(symbolMargin({ ...forex, rule: pooled }, hedging, [buy(1)], []), null);
  assert.equal(symbolMargin({ ...forex, rule: { ...pooled, tiers: [] } }, hedging, [buy(1)], []), 1100);
  assert.equal(symbolMargin(forex, { ...hedging, mode: 'exchange' }, [buy(1)], []), null);
  assert.equal(symbolMargin(forex, hedging, [buy(1, 1.1, 0)], []), null);
});

test('the account margin sums its symbols, or is unknown when any symbol is', () => {
  const symbols = new Map([['EURUSD', forex], ['XAUUSD', { ...forex, calcMode: 4, contractSize: 100 }]]);
  const positions = [{ ...buy(1), symbol: 'EURUSD' }, { ...buy(0.05, 3712.07, 1), symbol: 'XAUUSD' }];
  assert.equal(accountMargin(hedging, (name) => symbols.get(name), positions, []), 1285.6);
  assert.equal(accountMargin(hedging, (name) => symbols.get(name), [...positions, { ...buy(1), symbol: 'GBPUSD' }], []), null);
  assert.equal(accountMargin(hedging, (name) => symbols.get(name), [], []), 0);
});

test('free margin counts floating profit and loss as the account\'s group says', () => {
  assert.equal(freeMargin(10000, 0, -250, 1100, 'floating', 2), 8650);
  assert.equal(freeMargin(10000, 0, -250, 1100, 'none', 2), 8900);
  assert.equal(freeMargin(10000, 0, 300, 1100, 'profit', 2), 9200);
  assert.equal(freeMargin(10000, 0, 300, 1100, 'loss', 2), 8900);
  assert.equal(freeMargin(10000, 50, -250, 1100, 'loss', 2), 8700);
});

// Recorded on 2026-12-07 from MetaQuotes-Demo account 116767656 (hedging, 1:100, USD): the official
// web terminal showed Margin 248.43 for these positions, and 3 848.31 after a 3-lot EURUSD buy took
// EURUSD past the Forex rule's 300 000 USD band. The symbol inputs are the ones the server sent.
const forexRule: WebMarginRule = {
  path: 'Forex\\*', type: 3, currency: 'USD',
  tiers: [{ from: 0, to: 300000, orderRate: 1, positionRate: 1 }, { from: 300000, to: 500000, orderRate: 2, positionRate: 2 }, { from: 500000, to: 1e10, orderRate: 3, positionRate: 3 }],
};
const demoSymbols = new Map<string, WebSymbolMargin>([
  ['EURUSD', { ...forex, hedgedMargin: 100000, rule: forexRule }],
  ['GBPUSD', { ...forex, hedgedMargin: 100000, currencyBase: 'GBP', currencyMargin: 'GBP', rule: forexRule }],
  ['XAUUSD', { ...forex, calcMode: 4, tickSize: 0.01, tickValue: 0, contractSize: 100, hedgedMargin: 100, currencyBase: 'XAU', currencyMargin: 'USD', isLargeLeg: true }],
]);
const demoPositions = [
  { ...buy(0.1, 1.08186, 1.08186), symbol: 'EURUSD' },
  { ...sell(0.02, 3766.5, 1), symbol: 'XAUUSD' },
  { ...buy(0.05, 1.29815, 1.29815), symbol: 'GBPUSD' },
  { ...sell(0.03, 1.29813, 1.29813), symbol: 'GBPUSD' },
];
const demoLimit = { type: 2, price: 1.06019, volume: 0.1, rateMargin: 1.06019, symbol: 'EURUSD' };

test('matches the official terminal on a live demo account, including a margin rule band', () => {
  const symbolOf = (name: string) => demoSymbols.get(name);
  assert.equal(accountMargin(hedging, symbolOf, demoPositions, [demoLimit]), 248.43);
  assert.equal(accountMargin(hedging, symbolOf, [...demoPositions, { ...buy(3, 1.08195, 1.08195), symbol: 'EURUSD' }], [demoLimit]), 3848.31);
});

test('a lot-measured rule charges each band\'s rate on its share of the volume', () => {
  const lots: WebMarginRule = { path: '*', type: 1, currency: '', tiers: [{ from: 0, to: 1, orderRate: 1, positionRate: 1 }, { from: 1, to: 1e10, orderRate: 2, positionRate: 2 }] };
  assert.equal(symbolMargin({ ...forex, rule: lots }, hedging, [buy(2)], []), 3300);
  assert.equal(symbolMargin({ ...forex, rule: lots }, hedging, [buy(0.5)], []), 550);
});
