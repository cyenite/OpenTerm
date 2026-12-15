import type { OpenSocket, StreamSocket } from '../../electron/bybit-stream';
import { EventEmitter } from './node/events';

const HANDSHAKE_TIMEOUT = 10_000;

// The browser's WebSocket in the shape the desktop's streams expect from the ws package,
// including its handshake timeout.
class BrowserSocket extends EventEmitter implements StreamSocket {
  private isClosed = false;
  private readonly socket: WebSocket;

  constructor(url: string) {
    super();
    const socket = new WebSocket(url);
    const handshake = setTimeout(() => this.fail(new Error('Opening handshake has timed out')), HANDSHAKE_TIMEOUT);
    socket.addEventListener('open', () => {
      clearTimeout(handshake);
      this.emit('open');
    });
    socket.addEventListener('message', (event) => this.emit('message', event.data));
    // The error event carries no detail.
    socket.addEventListener('error', () => {
      clearTimeout(handshake);
      this.fail(new Error(`The connection to ${new URL(url).host} failed`));
    });
    socket.addEventListener('close', () => {
      clearTimeout(handshake);
      this.closed();
    });
    this.socket = socket;
  }

  send(data: string): void {
    if (this.socket.readyState === WebSocket.OPEN) this.socket.send(data);
  }

  close(): void {
    this.socket.close();
  }

  // Not every WebSocket follows an error with 'close' (Node's on the CI runners did not, and closing
  // it there fired 'error' again at once), so this marks the socket closed before anything else runs
  // and reports the close itself, once.
  private fail(error: Error): void {
    if (this.isClosed) return;
    this.isClosed = true;
    if (this.listenerCount('error')) this.emit('error', error);
    this.socket.close();
    this.emit('close');
  }

  private closed(): void {
    if (this.isClosed) return;
    this.isClosed = true;
    this.emit('close');
  }
}

export const openBrowserSocket: OpenSocket = (url) => new BrowserSocket(url) as unknown as StreamSocket;
