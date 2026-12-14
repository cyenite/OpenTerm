import { createHash } from 'node:crypto';
import type { Bar } from '../shared/protocol';

export { aggregateBars, planKlines, type KlinePlan } from '../shared/klines';

export type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export type Query = Record<string, string | number | boolean | undefined>;

export function queryString(query: Query): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) if (value !== undefined && value !== '') params.append(name, String(value));
  return params.toString();
}

export const num = (value: unknown): number => {
  if (value === '' || value === null || value === undefined) return 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

// Exchanges identify orders by UUID or 64-bit id and positions by symbol; the terminal needs
// numeric tickets. 52 bits of a hash stay safe integers and collide with negligible probability.
export function ticketOf(id: string): number {
  return parseInt(createHash('sha256').update(id).digest('hex').slice(0, 13), 16) || 1;
}

export const decimalsOf = (step: number) => {
  const text = String(step);
  if (text.includes('e-')) return Number(text.split('e-')[1]);
  return text.includes('.') ? text.split('.')[1].length : 0;
};

export const roundTo = (value: number, step: number) => step > 0 ? Number((Math.round(value / step) * step).toFixed(decimalsOf(step))) : value;

export const formatQty = (value: number, step: number) => (Math.floor(value / step + 1e-9) * step).toFixed(decimalsOf(step));

export const formatPrice = (value: number, tickSize: number) => roundTo(value, tickSize).toFixed(decimalsOf(tickSize));

export const klineBar = (row: readonly string[]): Bar => ({
  time: Math.floor(num(row[0]) / 1000), open: num(row[1]), high: num(row[2]), low: num(row[3]), close: num(row[4]), volume: num(row[5]),
});

