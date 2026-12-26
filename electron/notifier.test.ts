import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { NotificationTarget } from '../shared/automation';
import { Notifier } from './notifier';

const channel = (id: string, events: NotificationTarget['events']): NotificationTarget => ({ id, events, kind: 'telegram', name: id, url: '123:test', chatId: '42', isEnabled: true });

test('a fired price alert goes to the channels that ask for alerts, and only to them', async () => {
  const posts: { url: string; body: unknown }[] = [];
  const notifier = new Notifier(() => undefined, async (url, body) => { posts.push({ url, body }); return { ok: true, status: 200 }; });
  notifier.setTargets([channel('alerts', ['alert']), channel('signals', ['signal']), { ...channel('off', ['alert']), isEnabled: false }]);
  notifier.notify('alert', 'Price alert', 'EURUSD: 1H POI 1.084 - 1.0865');
  await Promise.resolve();
  assert.deepEqual(posts, [{ url: 'https://api.telegram.org/bot123:test/sendMessage', body: { chat_id: '42', text: 'Price alert\nEURUSD: 1H POI 1.084 - 1.0865', disable_web_page_preview: true } }]);
});
