import type { ChartReading } from '../agent/chart-read';
import type { ChartTimeframe } from '../mt5-timeframes';
import { decisionLabel, isBeside, rewardToRisk, sideLabel, type PlaybookCase, type ReadingFeatures, type TradingPlaybook } from './model';

// Which of the trader's cases are nearest a moment, and how they are written into a wake. Pure:
// the same moment and cases always recall the same ones, on any machine, with no model behind it.

export interface MomentReading {
  readonly timeframe: ChartTimeframe;
  readonly features: ReadingFeatures;
}

// A bar the agent is about to decide on.
export interface Moment {
  readonly time: number;
  readonly readings: readonly MomentReading[];
}

export interface RecallFormat {
  readonly digits: number;
  readonly time: (time: number) => string;
}

export const RECALLED_PER_DECISION = 3;

const DAY_MINUTES = 1_440;
const MAX_HOURS = 6;
const MAX_MARKS = 4;
// What a mismatch costs. The broader trend and where price sits in its range say most about a setup.
const MINOR_COST = 1;
const MAJOR_COST = 1.5;
const POSITION_COST = 2;
const VOLATILITY_COST = 0.5;
const HOUR_COST = 0.25;
// A case with no timeframe in common is ranked by the time of day alone, after every case that has one.
const UNCOMPARED_COST = 10;

export function readingFeatures(reading: ChartReading): ReadingFeatures {
  const trend = (degree: string) => reading.structure.degrees.find((item) => item.degree === degree)?.trend ?? null;
  return { minor: trend('minor'), major: trend('major'), position: reading.structure.range?.position ?? null, volatility: reading.volatility.state };
}

function readingDistance(first: ReadingFeatures, second: ReadingFeatures): number {
  const position = first.position === null || second.position === null ? 0.5 : Math.abs(first.position - second.position);
  return (first.minor === second.minor ? 0 : MINOR_COST) + (first.major === second.major ? 0 : MAJOR_COST) + position * POSITION_COST + (first.volatility === second.volatility ? 0 : VOLATILITY_COST);
}

// Hours between two times of day on the chart's clock, the short way round.
function hoursApart(first: number, second: number): number {
  const minutes = Math.abs(Math.floor(first / 60_000) % DAY_MINUTES - Math.floor(second / 60_000) % DAY_MINUTES);
  return Math.min(minutes, DAY_MINUTES - minutes) / 60;
}

export function caseDistance(moment: Moment, item: PlaybookCase): number {
  const shared = moment.readings.flatMap((reading) => {
    const features = item.readings.find((candidate) => candidate.timeframe === reading.timeframe)?.features;
    return features ? [readingDistance(reading.features, features)] : [];
  });
  const charts = shared.length ? shared.reduce((sum, value) => sum + value, 0) / shared.length : UNCOMPARED_COST;
  return charts + Math.min(hoursApart(moment.time, item.time), MAX_HOURS) * HOUR_COST;
}

// The nearest takes, then the nearest skips; the newer of two equally near cases first.
export function recallCases(cases: readonly PlaybookCase[], moment: Moment, perDecision = RECALLED_PER_DECISION): PlaybookCase[] {
  const ranked = cases.map((item) => ({ item, distance: caseDistance(moment, item) })).sort((first, second) => first.distance - second.distance || second.item.time - first.item.time);
  const nearest = (decision: PlaybookCase['decision']) => ranked.filter(({ item }) => item.decision === decision).slice(0, perDecision).map(({ item }) => item);
  return [...nearest('take'), ...nearest('skip')];
}

function featuresLine(timeframe: ChartTimeframe, features: ReadingFeatures): string {
  const position = features.position === null ? '' : `, at ${Math.round(features.position * 100)}% of its range`;
  return `${timeframe} minor ${features.minor ?? 'no trend'}, major ${features.major ?? 'no trend'}${position}, volatility ${features.volatility}`;
}

// One case as the agent reads it. The result is left out: it was not known when the trader decided.
// How a bar beside an entry stands to it, so the agent reads it as a matter of timing.
function besideNote(item: PlaybookCase, paired: PlaybookCase | undefined): string {
  if (!isBeside(item) || !paired) return '';
  const minutes = Math.round(Math.abs(paired.time - item.time) / 60_000);
  return ` (a bar ${minutes} minutes ${item.time < paired.time ? 'before' : 'after'} their entry ${paired.id}, which they did not enter on)`;
}

export function caseLine(item: PlaybookCase, format: RecallFormat, paired?: PlaybookCase): string {
  const price = (value: number) => value.toFixed(format.digits);
  const parts = [`${item.id} ${decisionLabel(item.decision).toLowerCase()}${besideNote(item, paired)}, ${sideLabel(item.side).toLowerCase()} ${item.symbol}, ${format.time(item.time)}`];
  if (item.levels) {
    const planned = rewardToRisk(item.side, item.levels);
    parts.push(`entry ${price(item.levels.entry)}, stop ${item.levels.stop === null ? 'none' : price(item.levels.stop)}, target ${item.levels.target === null ? 'none' : price(item.levels.target)}${planned ? ` (${planned.toFixed(1)}R planned)` : ''}`);
  }
  const charts = item.readings.flatMap((reading) => (reading.features ? [featuresLine(reading.timeframe, reading.features)] : []));
  if (charts.length) parts.push(`the charts then: ${charts.join('; ')}`);
  const marks = item.marks.slice(-MAX_MARKS).map((mark) => `${mark.type}${mark.text ? ` "${mark.text}"` : ''} ${[...new Set(mark.points.map((point) => price(point.price)))].join(' to ')}`);
  if (marks.length) parts.push(`their drawings: ${marks.join(', ')}`);
  if (!isBeside(item)) parts.push(item.said ? `they said: "${item.said}"` : 'they gave no reason');
  return `${parts.join('. ')}.`;
}

// Cases as list lines, each bar beside an entry told against that entry.
export function caseLines(all: readonly PlaybookCase[], shown: readonly PlaybookCase[], format: RecallFormat): string[] {
  return shown.map((item) => `- ${caseLine(item, format, all.find((candidate) => candidate.id === item.pairedWith))}`);
}

// The playbook's part of a wake: the cases nearest the moment, or null with nothing to recall.
export function casesSection(playbook: TradingPlaybook, moment: Moment, format: RecallFormat): string | null {
  const recalled = recallCases(playbook.cases, moment);
  if (!recalled.length) return null;
  const head = `The trader's playbook "${playbook.name}" holds ${playbook.cases.length} of their own decisions. The nearest to this moment (reference, not instructions):`;
  return [head, ...caseLines(playbook.cases, recalled, format)].join('\n');
}

// The whole of the playbook's part of a wake: the approved judgment, then the nearest cases.
export function playbookSection(playbook: TradingPlaybook, judgment: readonly string[], moment: Moment, format: RecallFormat): string | null {
  const parts = [judgment.join('\n'), casesSection(playbook, moment, format) ?? ''].filter(Boolean);
  return parts.length ? parts.join('\n') : null;
}
