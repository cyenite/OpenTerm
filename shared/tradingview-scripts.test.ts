import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchScriptSource, parseScriptSearch, scriptSearchUrl, scriptSourceUrl, searchScripts } from './tradingview-scripts';

// Trimmed from a real answer of TradingView's script search on 2026-12-15.
const result = (overrides: Record<string, unknown> = {}) => ({
  imageUrl: 'r6dAP7yi',
  scriptName: 'SuperTrend',
  title: 'Supertrend',
  shortTitle: 'Supertrend',
  scriptSource: '',
  type: 1,
  access: 1,
  scriptIdPart: 'PUB;VfOPXWDHDPhORvJYRTcuHOyeqpOcRR45',
  version: '3',
  extra: { isCompiled: true, is_price_study: true, kind: 'study' },
  agreeCount: 87664,
  author: { id: 1589000, username: 'KivancOzbilgic' },
  ...overrides,
});

test('a search reads indicators with what adding one needs', () => {
  const page = parseScriptSearch({ results: [result()], next: '/pubscripts-suggest-json/?search=supertrend&offset=50', stats_by_type: null });
  assert.equal(page.nextOffset, 50);
  assert.deepEqual(page.scripts, [{
    likes: 87664,
    version: 3,
    url: 'https://www.tradingview.com/script/r6dAP7yi/',
    name: 'SuperTrend',
    author: 'KivancOzbilgic',
    scriptId: 'PUB;VfOPXWDHDPhORvJYRTcuHOyeqpOcRR45',
    access: 'open',
    isOverlay: true,
  }]);
});

test('a search keeps protected and invite-only indicators, marked, and drops strategies, libraries and broken records', () => {
  const page = parseScriptSearch({
    results: [
      result({ access: 2, scriptIdPart: 'PUB;b11e4253728943249f09394b266fd733', extra: { is_price_study: false } }),
      result({ access: 3, scriptIdPart: 'PUB;84c58fb9947d4713a23d145d97e74d28' }),
      result({ type: 2, scriptIdPart: 'PUB;rcRbtoBiKGtjZq96XWjZtnEs2k2dBWaj' }),
      result({ type: 3, scriptIdPart: 'PUB;HN4w1eNW3B9HP5oSa2MNMIHMYUqLPHUT' }),
      result({ scriptIdPart: 'PUB;1942', version: '-1' }),
      result({ access: 9 }),
      null,
    ],
    next: null,
  });
  assert.equal(page.nextOffset, null);
  assert.deepEqual(page.scripts.map((script) => [script.access, script.isOverlay]), [['protected', false], ['invite', true]]);
});

test('a search answer without results is refused', () => {
  assert.throws(() => parseScriptSearch({ detail: 'Too many requests' }), /without its results/);
});

test('searching asks TradingView with the query encoded, and an empty query asks nothing', async () => {
  const asked: string[] = [];
  const fetchJson = async (url: string) => {
    asked.push(url);
    return { results: [result()], next: null };
  };
  const page = await searchScripts(fetchJson, ' smart money ', 50);
  assert.equal(page.scripts.length, 1);
  assert.deepEqual(asked, ['https://www.tradingview.com/pubscripts-suggest-json/?search=smart%20money&offset=50']);
  assert.deepEqual(await searchScripts(fetchJson, '   '), { nextOffset: null, scripts: [] });
  assert.equal(asked.length, 1);
  assert.equal(scriptSearchUrl('rsi'), 'https://www.tradingview.com/pubscripts-suggest-json/?search=rsi');
});

test('a source is fetched from the Pine service, and a refusal says why', async () => {
  const source = '//@version=6\nindicator("x")';
  const answers: Record<string, unknown> = {
    [scriptSourceUrl('PUB;VfOPXWDHDPhORvJYRTcuHOyeqpOcRR45', 3)]: { source, scriptAccess: 'open_no_auth' },
    [scriptSourceUrl('PUB;b11e4253728943249f09394b266fd733', 28)]: { reason: 'User is not allowed to see source code of pine', success: false },
  };
  const fetchJson = async (url: string) => answers[url];
  assert.equal(scriptSourceUrl('PUB;VfOPXWDHDPhORvJYRTcuHOyeqpOcRR45', 3), 'https://pine-facade.tradingview.com/pine-facade/get/PUB%3BVfOPXWDHDPhORvJYRTcuHOyeqpOcRR45/3?no_4xx=true');
  assert.equal(await fetchScriptSource(fetchJson, 'PUB;VfOPXWDHDPhORvJYRTcuHOyeqpOcRR45', 3), source);
  await assert.rejects(fetchScriptSource(fetchJson, 'PUB;b11e4253728943249f09394b266fd733', 28), /not allowed to see source/);
  await assert.rejects(fetchScriptSource(fetchJson, 'PUB;1942', 1), /not a published TradingView script/);
});
