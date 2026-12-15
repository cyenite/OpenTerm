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

test("a search is read from the relay, and a match that fails the shared checks is left out", async () => {
  const match = { likes: 12, version: 3, url: 'https://www.tradingview.com/script/6SgfnZ2H/', name: 'CKD', author: 'builtbyuba', scriptId, access: 'open', isOverlay: true };
  const { client, seen } = relay(() => Response.json({ nextOffset: 50, scripts: [match, { ...match, url: 'https://evil.example.com/script/x/' }, { ...match, access: 'secret' }] }));
  assert.deepEqual(await client.scriptSearch('CKD', 0), { nextOffset: 50, scripts: [match] });
  assert.equal(seen[0].url, 'https://feed.example.test/tradingview/search?q=CKD&offset=0');
  await assert.rejects(relay(() => Response.json({ scripts: [] })).client.scriptSearch('rsi', 0), /unreadable search/);
});

test('older mixed-case script ids are accepted alongside hex ones', async () => {
  const older = 'PUB;VfOPXWDHgMvY6dsk8Gv8z0Bq3jQ7rTla';
  const { client, seen } = relay(() => Response.json({ source: '//@version=4' }));
  assert.equal(await client.scriptSource(older, 1), '//@version=4');
  assert.equal(seen.length, 1);
});
