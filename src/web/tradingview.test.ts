import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TradingViewRelayClient } from './tradingview';

const scriptId = 'PUB;8d48bf62d4dd4d4a83480b6ce9159801';
const listing = { rank: 1, likes: 685, version: 3, url: 'https://www.tradingview.com/script/6SgfnZ2H-CKD/', name: 'CKD', author: 'builtbyuba', scriptId };

function relay(answer: (url: string) => Response) {
  const seen: { url: string; init?: RequestInit }[] = [];
  const client = new TradingViewRelayClient('https://feed.example.test/', async (url, init) => {
    seen.push({ url, init });
    return answer(url);
  });
  return { client, seen };
}

test('lists, scripts and sources are read from the feed relay without credentials', async () => {
  const { client, seen } = relay((url) => {
    if (url.includes('/scripts?')) return Response.json({ total: 1000, hasMore: true, scripts: [listing, { ...listing, scriptId: 'USER;x' }] });
    if (url.includes('/script?')) return Response.json({ ...listing, rank: undefined, likes: undefined, source: '//@version=6' });
    return Response.json({ source: '//@version=6' });
  });
  const page = await client.scriptList('oscillator', 2);
  assert.deepEqual(page.scripts, [listing], 'a listing that fails its checks is left out');
  assert.equal((await client.script(` ${listing.url} `)).source, '//@version=6');
  assert.equal(await client.scriptSource(scriptId, 3), '//@version=6');
  assert.deepEqual(seen.map((request) => request.url), [
    'https://feed.example.test/tradingview/scripts?feed=oscillator&page=2',
    `https://feed.example.test/tradingview/script?url=${encodeURIComponent(listing.url)}`,
    `https://feed.example.test/tradingview/source?id=${encodeURIComponent(scriptId)}&version=3`,
  ]);
  assert.ok(seen.every((request) => request.init?.credentials === 'omit'));
});

test("the relay's refusals keep their words, so a rate limit is waited out", async () => {
  const { client } = relay((url) => url.includes('source')
    ? Response.json({ error: 'TradingView is limiting requests. Try again in a minute.' }, { status: 429 })
    : Response.json({ error: 'Only open-source scripts can be imported.' }, { status: 422 }));
  await assert.rejects(client.scriptSource(scriptId, 3), /limiting requests/);
  await assert.rejects(client.script(listing.url), /open-source/);
});

test('an unreadable answer, a missing feed or no connection is reported plainly', async () => {
  await assert.rejects(relay(() => Response.json({ scripts: 'no' })).client.scriptList('popular', 1), /unreadable list/);
  await assert.rejects(relay(() => Response.json({ source: '' })).client.scriptSource(scriptId, 1), /did not send/);
  await assert.rejects(new TradingViewRelayClient(undefined, fetch).scriptList('popular', 1), /no address/);
  await assert.rejects(new TradingViewRelayClient('https://feed.example.test', async () => { throw new TypeError('Failed to fetch'); }).scriptList('popular', 1), /could not be reached/);
});
