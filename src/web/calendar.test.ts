import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { FeedCalendar } from './calendar';

const original = globalThis.fetch;
afterEach(() => { globalThis.fetch = original; });

const soon = Date.now() + 3_600_000;
const feedEvents = [{ time: soon, title: 'CPI y/y', impact: 'high', currency: 'USD', forecast: '3.1%' }];

function answer(status: number, body: unknown): string[] {
  const asked: string[] = [];
  globalThis.fetch = (async (url: string) => {
    asked.push(url);
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch;
  return asked;
}

test('reads the week from the feed calendar route', async () => {
  const asked = answer(200, { fetchedAt: 1_000, events: feedEvents });
  const view = await new FeedCalendar('https://feed.example/').week();
  assert.deepEqual(asked, ['https://feed.example/calendar']);
  assert.equal(view.events.length, 1);
  assert.equal(view.events[0].title, 'CPI y/y');
  assert.equal(view.status.fetchedAt, 1_000);
  assert.equal(view.status.error, undefined);
});

test('a failed refresh keeps the last calendar and says why', async () => {
  answer(200, { fetchedAt: 1_000, events: feedEvents });
  const calendar = new FeedCalendar('https://feed.example');
  await calendar.week();
  answer(503, {});
  const view = await calendar.refresh();
  assert.equal(view.events.length, 1);
  assert.equal(view.status.error, 'the feed answered HTTP 503');
});

test('a build without the feed explains itself', async () => {
  const view = await new FeedCalendar(undefined).week();
  assert.deepEqual(view.events, []);
  assert.match(view.status.error ?? '', /without the OpenTerm Feed/);
});
