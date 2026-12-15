import type { OpenSocket, StreamSocket } from '../../electron/bybit-stream';
import { EventEmitter } from './node/events';

const HANDSHAKE_TIMEOUT = 10_000;

// The browser's WebSocket in the shape the desktop's streams expect from the ws package,
// including its handshake timeout.
class BrowserSocket extends EventEmitter implements StreamSocket {
  private readonly socket: WebSocket;

  constructor(url: string) {
    super();
    const socket = new WebSocket(url);
    const handshake = setTimeout(() => {
      this.emit('error', new Error('Opening handshake has timed out'));
      socket.close();
    }, HANDSHAKE_TIMEOUT);
    socket.addEventListener('open', () => {
      clearTimeout(handshake);
      this.emit('open');
    });
    socket.addEventListener('message', (event) => this.emit('message', event.data));
    // The browser gives an error no detail, and always follows it with 'close'.
    socket.addEventListener('error', () => {
      clearTimeout(handshake);
      if (this.listenerCount('error')) this.emit('error', new Error(`The connection to ${new URL(url).host} failed`));
    });
    socket.addEventListener('close', () => {
      clearTimeout(handshake);
      this.emit('close');
    });
    this.socket = socket;
  }

  send(data: string): void {
    if (this.socket.readyState === WebSocket.OPEN) this.socket.send(data);
  }

  close(): void {
    this.socket.close();
  }
}

export const openBrowserSocket: OpenSocket = (url) => new BrowserSocket(url) as unknown as StreamSocket;
