import type { Bar } from './protocol';

// The data-only feed publishes closed bars as fixed files a CDN can cache. A chunk holds one
// symbol's bars of one period over a calendar month or year (UTC). Its key names whether it is
// final: a final chunk never changes and is cached for good, an open one (the current month or
// year) is rewritten as bars close and cached briefly.

export const feedPeriods = [
  { key: 'M1', seconds: 60, span: 'month' },
  { key: 'M5', seconds: 300, span: 'month' },
  { key: 'M15', seconds: 900, span: 'year' },
  { key: 'H1', seconds: 3_600, span: 'year' },
  { key: 'H4', seconds: 14_400, span: 'year' },
  { key: 'D1', seconds: 86_400, span: 'year' },
] as const;

export type FeedPeriod = (typeof feedPeriods)[number];
export type FeedPeriodKey = FeedPeriod['key'];

export interface ChunkRange {
  readonly to: number;
  readonly from: number;
}

export interface BarChunk {
  readonly digits: number;
  readonly through: number;
  readonly bars: readonly Bar[];
}

export interface FeedSymbol {
  readonly name: string;
  readonly digits: number;
  readonly category: string;
  readonly description: string;
}

// A price update for one symbol. `bar` is the forming M1 bar; higher timeframes are built from it.
export interface FeedTick {
  readonly bid: number;
  readonly ask: number;
  readonly time: number;
  readonly symbol: string;
  readonly bar?: Bar;
}

export interface FeedFill {
  readonly through: number;
  readonly isFinal: boolean;
}

export interface FeedSubscription {
  readonly op: 'subscribe' | 'unsubscribe';
  readonly symbols: readonly string[];
}

const MAGIC = [0x4f, 0x54, 0x42, 0x31];
const chunkPattern = /^(\d{4})(?:-(\d{2}))?$/;

export const feedPeriodOf = (key: string): FeedPeriod | undefined => feedPeriods.find((period) => period.key === key);

export function chunkAt(period: FeedPeriod, time: number): string {
  const date = new Date(time * 1000);
  const year = String(date.getUTCFullYear());
  return period.span === 'year' ? year : `${year}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function chunkRange(period: FeedPeriod, chunk: string): ChunkRange | undefined {
  const match = chunkPattern.exec(chunk);
  const isMonthly = period.span === 'month';
  if (!match || isMonthly !== (match[2] !== undefined)) return undefined;
  const year = Number(match[1]);
  const month = isMonthly ? Number(match[2]) - 1 : 0;
  if (month < 0 || month > 11) return undefined;
  const to = isMonthly ? Date.UTC(year, month + 1, 1) : Date.UTC(year + 1, 0, 1);
  return { from: Date.UTC(year, month, 1) / 1000, to: to / 1000 };
}

export const previousChunk = (period: FeedPeriod, chunk: string): string => chunkAt(period, chunkRange(period, chunk)!.from - 1);

// Bars opening before this time (seconds) have closed. A bar's open is not its period boundary
// everywhere (brokers open D1 at their own hour), so only a full period since the open counts.
export const chunkThrough = (period: FeedPeriod, range: ChunkRange, now: number): number => Math.min(range.to, Math.floor(now) - period.seconds);

// Whether a bar can have closed between two `through` times. Bars open on period boundaries up to
// H1 and on whole hours above it (brokers open D1 and H4 at their own hour), so only those count.
export function hasClosedSince(period: FeedPeriod, earlier: number, later: number): boolean {
  const step = Math.min(period.seconds, 3_600);
  return Math.ceil(earlier / step) * step < later;
}

// Symbol names may hold any character (US30#, BTC/USD); keys keep only ones every store and URL
// takes as they are, and spell the rest as _hh UTF-8 bytes. `_` is spelt too, so no two names meet.
export const symbolSlug = (symbol: string): string => Array.from(symbol, (char) => /[A-Za-z0-9.-]/.test(char)
  ? char
  : Array.from(new TextEncoder().encode(char), (byte) => `_${byte.toString(16).padStart(2, '0')}`).join('')).join('');

export const chunkKey = (symbol: string, period: FeedPeriod, chunk: string, isFinal: boolean): string =>
  `bars/${symbolSlug(symbol)}/${period.key}/${chunk}${isFinal ? '' : '.open'}.otb.gz`;

class ByteWriter {
  private readonly bytes: number[] = [];

  // LEB128 with arithmetic, not bit operators, so values past 2^31 survive.
  unsigned(value: number): void {
    let rest = value;
    while (rest >= 0x80) {
      this.bytes.push((rest % 0x80) + 0x80);
      rest = Math.floor(rest / 0x80);
    }
    this.bytes.push(rest);
  }

  signed(value: number): void {
    this.unsigned(value >= 0 ? value * 2 : -value * 2 - 1);
  }

  raw(values: readonly number[]): void {
    this.bytes.push(...values);
  }

  done(): Uint8Array {
    return Uint8Array.from(this.bytes);
  }
}

class ByteReader {
  private offset = 0;

  constructor(private readonly bytes: Uint8Array) {}

  unsigned(): number {
    let value = 0;
    let scale = 1;
    for (;;) {
      if (this.offset >= this.bytes.length) throw new Error('The bar chunk ends early');
      const byte = this.bytes[this.offset++];
      value += (byte & 0x7f) * scale;
      if (byte < 0x80) return value;
      scale *= 0x80;
    }
  }

  signed(): number {
    const zigzag = this.unsigned();
    return zigzag % 2 ? -(zigzag + 1) / 2 : zigzag / 2;
  }

  raw(count: number): number[] {
    if (this.offset + count > this.bytes.length) throw new Error('The bar chunk ends early');
    return Array.from(this.bytes.subarray(this.offset, (this.offset += count)));
  }
}

// Each bar is deltas from the one before: minutes since its open, open from its close, then high,
// low and close from its own open, all in points, so a quiet M1 bar takes about seven bytes.
export function encodeChunk(chunk: BarChunk): Uint8Array {
  const writer = new ByteWriter();
  const scale = 10 ** chunk.digits;
  const points = (price: number) => Math.round(price * scale);
  writer.raw(MAGIC);
  writer.unsigned(chunk.digits);
  writer.unsigned(chunk.through);
  writer.unsigned(chunk.bars.length);
  let minutes = 0;
  let close = 0;
  for (const bar of chunk.bars) {
    const open = points(bar.open);
    const time = Math.floor(bar.time / 60);
    writer.signed(time - minutes);
    writer.signed(open - close);
    writer.signed(points(bar.high) - open);
    writer.signed(open - points(bar.low));
    writer.signed(points(bar.close) - open);
    writer.unsigned(Math.max(0, Math.round(bar.volume)));
    minutes = time;
    close = points(bar.close);
  }
  return writer.done();
}

export function decodeChunk(bytes: Uint8Array): BarChunk {
  const reader = new ByteReader(bytes);
  if (reader.raw(MAGIC.length).some((byte, index) => byte !== MAGIC[index])) throw new Error('Not a bar chunk');
  const digits = reader.unsigned();
  const through = reader.unsigned();
  const count = reader.unsigned();
  const scale = 10 ** digits;
  const price = (value: number) => Number((value / scale).toFixed(digits));
  const bars: Bar[] = [];
  let minutes = 0;
  let close = 0;
  for (let index = 0; index < count; index++) {
    minutes += reader.signed();
    const open = close + reader.signed();
    const high = open + reader.signed();
    const low = open - reader.signed();
    close = open + reader.signed();
    bars.push({ time: minutes * 60, open: price(open), high: price(high), low: price(low), close: price(close), volume: reader.unsigned() });
  }
  return { digits, through, bars };
}
