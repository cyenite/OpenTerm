import type { Bar } from './protocol';
import {
  chunkAt, chunkKey, chunkRange, chunkThrough, decodeChunk, feedPeriodOf, hasClosedSince, previousChunk,
  type BarChunk, type FeedFill, type FeedPeriod, type FeedSubscription, type FeedSymbol, type FeedTick,
} from './feed-chunks';

export interface FeedClientOptions {
  // Where the published files are read, normally a CDN in front of the feed's store.
  readonly filesUrl: string;
  // The feed server itself: chunk fills and, without a hosted fan-out, tick sockets.
  readonly serverUrl: string;
  readonly ticksUrl?: string;
  readonly now?: () => number;
  readonly fetcher?: typeof fetch;
}

type TickListener = (tick: FeedTick) => void;

const MAX_EMPTY_CHUNKS = 2;
const MAX_CHUNKS = 240;
const MAX_BACKOFF = 30_000;

async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
  // A CDN that sends the file with Content-Encoding has already unpacked it.
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes;
  const stream = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

const trimmed = (url: string) => url.replace(/\/+$/, '');

// Reads the data-only feed: closed bars from published chunk files, live prices from the tick
// socket. Everything past that (timeframes, indicators, the forming bar) is the caller's work.
export class FeedClient {
  private ticks?: FeedTicks;

  constructor(private readonly options: FeedClientOptions) {}

  async symbols(): Promise<FeedSymbol[]> {
    const response = await this.fetcher(`${trimmed(this.options.filesUrl)}/symbols.json`);
    if (!response.ok) throw new Error(`The feed's symbol list answered ${response.status}`);
    return await response.json() as FeedSymbol[];
  }

  // Closed bars opening in [from, to) (epoch seconds), oldest first.
  async bars(symbol: string, periodKey: string, from: number, to: number): Promise<Bar[]> {
    const period = this.period(periodKey);
    const last = chunkAt(period, Math.min(to, this.now()) - 1);
    const chunks = [last];
    while (chunks.length < MAX_CHUNKS && chunkRange(period, chunks[0])!.from > from) chunks.unshift(previousChunk(period, chunks[0]));
    const loaded = await Promise.all(chunks.map((chunk) => this.chunk(symbol, period, chunk)));
    return loaded.flatMap((chunk) => chunk.bars).filter((bar) => bar.time >= from && bar.time < to);
  }

  // The `count` newest closed bars opening before `before` (epoch seconds, default now). Two empty
  // chunks in a row are taken as the start of history.
  async latest(symbol: string, periodKey: string, count: number, before?: number): Promise<Bar[]> {
    const period = this.period(periodKey);
    const end = Math.min(before ?? Infinity, this.now());
    const pages: (readonly Bar[])[] = [];
    let total = 0;
    let empty = 0;
    let chunk = chunkAt(period, end - 1);
    for (let read = 0; total < count && empty < MAX_EMPTY_CHUNKS && read < MAX_CHUNKS; read++) {
      const bars = (await this.chunk(symbol, period, chunk)).bars.filter((bar) => bar.time < end);
      pages.unshift(bars);
      total += bars.length;
      empty = bars.length ? 0 : empty + 1;
      chunk = previousChunk(period, chunk);
    }
    return pages.flat().slice(-count);
  }

  // Live prices for `symbols` until the returned function is called. One socket serves every call.
  subscribe(symbols: readonly string[], listener: TickListener): () => void {
    this.ticks ??= new FeedTicks(this.options.ticksUrl ?? `${trimmed(this.options.serverUrl).replace(/^http/, 'ws')}/ticks`);
    return this.ticks.add(symbols, listener);
  }

  close(): void {
    this.ticks?.close();
    this.ticks = undefined;
  }

  // A final chunk comes from the files and is asked for once if missing. An open chunk is also
  // refreshed when a bar can have closed since it was written; the fill reply's `through` then names
  // the new copy, so a cache holding the older one is passed by.
  private async chunk(symbol: string, period: FeedPeriod, chunk: string): Promise<BarChunk> {
    const range = chunkRange(period, chunk)!;
    const through = chunkThrough(period, range, this.now());
    const isFinal = through >= range.to;
    const stored = await this.read(chunkKey(symbol, period, chunk, isFinal));
    if (stored && (isFinal || !hasClosedSince(period, stored.through, through))) return stored;
    const fill = await this.fill(symbol, period, chunk);
    const fresh = await this.read(chunkKey(symbol, period, chunk, fill.isFinal), fill.isFinal ? undefined : fill.through);
    if (!fresh) throw new Error(`The feed filled ${symbol} ${period.key} ${chunk} but the file is not there`);
    return fresh;
  }

  private async read(key: string, version?: number): Promise<BarChunk | undefined> {
    const response = await this.fetcher(`${trimmed(this.options.filesUrl)}/${key}${version === undefined ? '' : `?v=${version}`}`);
    if (response.status === 404) return undefined;
    if (!response.ok) throw new Error(`The feed file ${key} answered ${response.status}`);
    return decodeChunk(await gunzip(new Uint8Array(await response.arrayBuffer())));
  }

  private async fill(symbol: string, period: FeedPeriod, chunk: string): Promise<FeedFill> {
    const response = await this.fetcher(`${trimmed(this.options.serverUrl)}/fill`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ symbol, period: period.key, chunk }),
    });
    const reply = await response.json() as FeedFill & { error?: string };
    if (!response.ok) throw new Error(reply.error ?? `The feed answered ${response.status}`);
    return reply;
  }

  private period(key: string): FeedPeriod {
    const period = feedPeriodOf(key);
    if (!period) throw new Error(`The feed has no ${key} bars`);
    return period;
  }

  private fetcher(input: string, init?: RequestInit): Promise<Response> {
    return (this.options.fetcher ?? fetch)(input, init);
  }

  private now(): number {
    return Math.floor((this.options.now?.() ?? Date.now()) / 1000);
  }
}

// One tick socket shared by every subscriber, which reconnects and asks again for what is wanted.
class FeedTicks {
  private backoff = 1_000;
  private isClosed = false;
  private socket?: WebSocket;
  private retry?: ReturnType<typeof setTimeout>;
  private readonly listeners = new Map<TickListener, ReadonlySet<string>>();

  constructor(private readonly url: string) {
    this.open();
  }

  add(symbols: readonly string[], listener: TickListener): () => void {
    const before = this.wanted();
    this.listeners.set(listener, new Set(symbols));
    this.send('subscribe', [...this.wanted()].filter((symbol) => !before.has(symbol)));
    return () => {
      const held = this.wanted();
      this.listeners.delete(listener);
      const after = this.wanted();
      this.send('unsubscribe', [...held].filter((symbol) => !after.has(symbol)));
    };
  }

  close(): void {
    this.isClosed = true;
    clearTimeout(this.retry);
    this.socket?.close();
  }

  private open(): void {
    const socket = new WebSocket(this.url);
    this.socket = socket;
    socket.addEventListener('open', () => {
      this.backoff = 1_000;
      this.send('subscribe', [...this.wanted()]);
    });
    socket.addEventListener('message', (event) => {
      for (const tick of JSON.parse(String(event.data)) as FeedTick[]) {
        for (const [listener, symbols] of this.listeners) if (symbols.has(tick.symbol)) listener(tick);
      }
    });
    socket.addEventListener('close', () => {
      if (this.isClosed || this.socket !== socket) return;
      this.retry = setTimeout(() => this.open(), this.backoff);
      this.backoff = Math.min(MAX_BACKOFF, this.backoff * 2);
    });
  }

  private send(op: FeedSubscription['op'], symbols: readonly string[]): void {
    if (symbols.length && this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify({ op, symbols } satisfies FeedSubscription));
  }

  private wanted(): Set<string> {
    return new Set([...this.listeners.values()].flatMap((symbols) => [...symbols]));
  }
}
