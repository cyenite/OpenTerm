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

test('an error with no close after it still reports one close', () => {
  const real = globalThis.WebSocket;
  class ErrorOnly extends EventTarget {
    static readonly OPEN = 1;
    readyState = 0;
    constructor() { super(); queueMicrotask(() => this.dispatchEvent(new Event('error'))); }
    close() { /* fires nothing, like the CI runners' socket */ }
    send() { /* never open */ }
  }
  globalThis.WebSocket = ErrorOnly as unknown as typeof WebSocket;
  try {
    const socket = openBrowserSocket('ws://127.0.0.1:9');
    const events: string[] = [];
    socket.on('error', () => events.push('error'));
    socket.on('close', () => events.push('close'));
    return new Promise<void>((resolve) => setTimeout(() => {
      assert.deepEqual(events, ['error', 'close']);
      resolve();
    }, 10));
  } finally {
    globalThis.WebSocket = real;
  }
});

test('a socket that errors again as it closes still reports one error and one close', () => {
  const real = globalThis.WebSocket;
  class ErrorOnClose extends EventTarget {
    static readonly OPEN = 1;
    readyState = 0;
    constructor() { super(); queueMicrotask(() => this.dispatchEvent(new Event('error'))); }
    close() { this.dispatchEvent(new Event('error')); }
    send() { /* never open */ }
  }
  globalThis.WebSocket = ErrorOnClose as unknown as typeof WebSocket;
  try {
    const socket = openBrowserSocket('ws://127.0.0.1:9');
    const events: string[] = [];
    socket.on('error', () => events.push('error'));
    socket.on('close', () => events.push('close'));
    return new Promise<void>((resolve) => setTimeout(() => {
      assert.deepEqual(events, ['error', 'close']);
      resolve();
    }, 10));
  } finally {
    globalThis.WebSocket = real;
  }
});
