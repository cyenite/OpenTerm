import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_CALENDAR_CURRENCIES, MAX_PRICE_ALERTS, MAX_SYMBOL_LENGTH, readDeviceAlerts, type PriceAlert } from './feed-alerts';

const alertOf = (patch: Partial<PriceAlert> = {}): PriceAlert => ({
  id: 'alert-1', symbol: 'EURUSD', condition: 'above', price: 1.085, note: '', isOnce: true, isEnabled: true,
  createdAt: 1, triggeredAt: null, ...patch,
});

const symbolsOf = (prices: readonly unknown[]): string[] => readDeviceAlerts({ prices }).prices.map((alert) => alert.symbol);

test('broker symbol names are kept as they are', () => {
  const names = ['EURUSD', 'GER40.cash', 'eurusd.r', '#AAPL', 'BTC/USD', 'US 500', 'XAU_USD-m'];
  assert.deepEqual(symbolsOf(names.map((symbol, index) => alertOf({ id: `a${index}`, symbol }))), names);
});

test('a symbol that is too long, empty or not a symbol name is dropped', () => {
  const longest = 'A'.repeat(MAX_SYMBOL_LENGTH);
  const symbols = [longest, `${longest}B`, '', ' EURUSD', '<script>', 'EUR\nUSD', 'EUR\u0000USD', 42];
  assert.deepEqual(symbolsOf(symbols.map((symbol, index) => ({ ...alertOf({ id: `a${index}` }), symbol }))), [longest]);
});

test('only the first price alerts up to the cap are read', () => {
  const prices = Array.from({ length: MAX_PRICE_ALERTS + 50 }, (_, index) => alertOf({ id: `a${index}` }));
  const read = readDeviceAlerts({ prices }).prices;
  assert.equal(read.length, MAX_PRICE_ALERTS);
  assert.equal(read.at(-1)?.id, `a${MAX_PRICE_ALERTS - 1}`);
});

test('broken entries past the cap are never looked at', () => {
  let reads = 0;
  const watched = new Proxy(alertOf(), { get: (target, key) => { reads += 1; return Reflect.get(target, key); } });
  const prices = [...Array.from({ length: MAX_PRICE_ALERTS }, (_, index) => alertOf({ id: `a${index}` })), watched];
  readDeviceAlerts({ prices });
  assert.equal(reads, 0);
});

test('calendar impacts and currencies are deduplicated, filtered and capped', () => {
  const currencies = Array.from({ length: MAX_CALENDAR_CURRENCIES + 10 }, (_, index) => `C${String.fromCharCode(65 + Math.floor(index / 26))}${String.fromCharCode(65 + (index % 26))}`);
  const { calendar } = readDeviceAlerts({
    calendar: { impacts: ['high', 'high', 'medium', 'extreme', 'medium'], currencies: ['USD', 'USD', 'usd', 'EURO', ...currencies] },
  });
  assert.deepEqual(calendar.impacts, ['high', 'medium']);
  assert.equal(calendar.currencies.length, MAX_CALENDAR_CURRENCIES);
  assert.deepEqual(calendar.currencies.slice(0, 2), ['USD', currencies[0]]);
  assert.equal(new Set(calendar.currencies).size, calendar.currencies.length);
});

test('a missing calendar rule reads as the default', () => {
  assert.deepEqual(readDeviceAlerts(undefined).calendar, { isEnabled: false, minutesBefore: 15, impacts: ['high'], currencies: [] });
});
