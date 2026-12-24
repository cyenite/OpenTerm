import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FeedSymbol } from '../../shared/feeds';
import { feedMarketFor, pricedSymbol } from './web-markets';

const markets = Object.fromEntries(['OPENTERM:EURUSD', 'OPENTERM:XAUUSD', 'OPENTERM:NAS100', 'HYPERLIQUID:BTC'].map((name): [string, FeedSymbol] => [name, { name, digits: 5, path: '', description: '' }]));

test('a broker\'s symbol finds the feed\'s market for the same instrument', () => {
  assert.equal(feedMarketFor('EURUSD.m', markets), 'OPENTERM:EURUSD');
  assert.equal(feedMarketFor('GOLD', markets), 'OPENTERM:XAUUSD');
  assert.equal(feedMarketFor('USTEC', markets), 'OPENTERM:NAS100');
  assert.equal(feedMarketFor('USDX', markets), 'SYNTHETIC:DXY');
  assert.equal(feedMarketFor('AAPL', markets), null);
});

test('a feed\'s own symbol is already its market, and nothing matches before the markets load', () => {
  assert.equal(feedMarketFor('HYPERLIQUID:BTC', markets), 'HYPERLIQUID:BTC');
  assert.equal(feedMarketFor('EURUSD', {}), null);
});

test('the desktop keeps the broker\'s own prices', () => {
  assert.equal(pricedSymbol('EURUSD', markets), 'EURUSD');
});
