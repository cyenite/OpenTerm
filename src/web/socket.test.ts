import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { WebSocketServer } from 'ws';
import { openBrowserSocket } from './socket';

test('the browser socket opens, carries text both ways and reports the close', async () => {
  const server = new WebSocketServer({ port: 0 });
  await once(server, 'listening');
  server.on('connection', (peer) => peer.on('message', (data) => { peer.send(`echo ${String(data)}`); peer.close(); }));
  const socket = openBrowserSocket(`ws://127.0.0.1:${(server.address() as { port: number }).port}`);
  const events: string[] = [];
  const closed = new Promise<void>((resolve) => socket.on('close', () => { events.push('close'); resolve(); }));
  socket.on('open', () => { events.push('open'); socket.send('hello'); });
  socket.on('message', (data) => events.push(String(data)));
  await closed;
  server.close();
  assert.deepEqual(events, ['open', 'echo hello', 'close']);
});

test('a refused connection reports an error, then the close', async () => {
  const socket = openBrowserSocket('ws://127.0.0.1:9');
  const events: string[] = [];
  socket.on('error', (error) => events.push(`error ${error.message}`));
  await new Promise<void>((resolve) => socket.on('close', () => { events.push('close'); resolve(); }));
  assert.deepEqual(events, ['error The connection to 127.0.0.1:9 failed', 'close']);
});
