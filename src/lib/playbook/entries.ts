import type { Bar } from '@meridian/charts';
import { parseChartTime } from '../agent/chart-tools-model';
import { caseSides, PlaybookError, type CaseLevels, type CaseSide, type PlaybookCase } from './model';

// Entries from a journal, as a file: the trades someone took before they taught in the app, each a
// time on the chart's clock, a side and the levels. Pure: reading the file and what is new in it.

export interface JournalEntry {
  readonly time: number;
  readonly side: CaseSide;
  readonly said: string | null;
  readonly levels: CaseLevels;
}

export interface EntriesFile {
  readonly symbol: string;
  readonly entries: readonly JournalEntry[];
}

export const MAX_ENTRIES = 500;

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const priceOf = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null);

// {"symbol": "XAUUSD", "entries": [{"time": "2025-04-17 15:25", "side": "long", "entry": 3301.5, "stop": 3284, "target": 3342, "said": "..."}]}
export function parseEntries(text: string): EntriesFile {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    throw new PlaybookError('The file is not JSON. It should hold a symbol and a list of entries.');
  }
  if (!isRecord(file) || typeof file.symbol !== 'string' || !file.symbol.trim() || !Array.isArray(file.entries)) throw new PlaybookError('The file needs "symbol" and "entries": a list of {time, side, entry, stop, target}.');
  if (!file.entries.length) throw new PlaybookError('The file holds no entries.');
  if (file.entries.length > MAX_ENTRIES) throw new PlaybookError(`The file holds ${file.entries.length} entries; at most ${MAX_ENTRIES} are imported at once.`);
  const entries = file.entries.map((item, index): JournalEntry => {
    const where = `Entry ${index + 1}`;
    if (!isRecord(item)) throw new PlaybookError(`${where} is not an object.`);
    const time = parseChartTime(item.time) ?? (() => { throw new PlaybookError(`${where}: time must be on the chart's clock, such as "2025-04-17 15:25".`); })();
    const side = caseSides.find((candidate) => candidate.key === item.side)?.key ?? (() => { throw new PlaybookError(`${where}: side must be "long" or "short".`); })();
    const entry = priceOf(item.entry) ?? (() => { throw new PlaybookError(`${where}: entry must be a price.`); })();
    const said = typeof item.said === 'string' && item.said.trim() ? item.said.trim() : null;
    return { time, side, said, levels: { entry, stop: priceOf(item.stop), target: priceOf(item.target) } };
  });
  return { symbol: file.symbol.trim(), entries: entries.sort((first, second) => first.time - second.time) };
}

// The entries the playbook does not hold yet: importing a file twice adds nothing the second time.
export function newEntries(cases: readonly PlaybookCase[], file: EntriesFile): JournalEntry[] {
  const held = new Set(cases.filter((item) => item.decision === 'take' && item.symbol === file.symbol).map((item) => `${item.time}|${item.side}`));
  return file.entries.filter((entry) => !held.has(`${entry.time}|${entry.side}`));
}

// Whether the trade was still on at `until`: neither its stop nor its target was reached by the bars
// that closed between the entry and then. A trade already over left no later bar to enter on.
export function isOpenUntil(bars: readonly Bar[], interval: number, entry: JournalEntry, until: number): boolean {
  const { stop, target } = entry.levels;
  const isLong = entry.side === 'long';
  return !bars.some((bar) => {
    if (bar.time < entry.time || bar.time + interval > until) return false;
    const isStopped = stop !== null && (isLong ? bar.low <= stop : bar.high >= stop);
    const isDone = target !== null && (isLong ? bar.high >= target : bar.low <= target);
    return isStopped || isDone;
  });
}
