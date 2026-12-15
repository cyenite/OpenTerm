import type { RulesSpec } from '../agent/rules-check';
import type { WatchFrame } from '../watch/watch-model';
import type { CaseMark, CaseReading, CaseSide } from './model';

// Setups the trader passed on while teaching: the card's tested conditions fire, no order follows,
// and the app asks why. Pure: which firings count, and when one becomes a question.

// A condition of the card that says a setup is on, with the side it trades.
export interface Detector {
  readonly on: WatchFrame;
  readonly when: string;
  readonly side: CaseSide;
}

// A firing the trader placed no order on. Read from the charts at the bar it fired.
export interface PassedSetup {
  readonly id: string;
  readonly when: string;
  readonly symbol: string;
  readonly time: number;
  readonly side: CaseSide;
  readonly marks: readonly CaseMark[];
  readonly readings: readonly CaseReading[];
}

// Bars of the focus timeframe either side of a firing in which an order means the setup was taken.
export const PASS_WINDOW_BARS = 4;
// Bars after a firing in which the same side firing again is the same setup, still on.
export const COOLDOWN_BARS = 8;

// The long and short conditions the honesty check traded, for the market being taught.
export function detectorsOf(spec: RulesSpec | null, symbol: string): Detector[] {
  if (!spec || spec.symbol !== symbol) return [];
  const sides: readonly (readonly [CaseSide, string | null])[] = [['long', spec.long], ['short', spec.short]];
  return sides.flatMap(([side, when]) => (when?.trim() ? [{ side, when: when.trim(), on: spec.timeframe }] : []));
}

export const isRepeatFiring = (last: number | undefined, time: number, cooldown: number) => last !== undefined && time - last < cooldown;

const isTaken = (setup: PassedSetup, orders: readonly number[], window: number) => orders.some((time) => Math.abs(time - setup.time) <= window);

// Firings still inside their window wait; one an order was placed near is dropped as taken; the
// rest, their window over with no order, are the setups passed on.
export function settlePassed(waiting: readonly PassedSetup[], clock: number, orders: readonly number[], window: number): { readonly passed: PassedSetup[]; readonly waiting: PassedSetup[] } {
  const open = waiting.filter((setup) => !isTaken(setup, orders, window));
  return { passed: open.filter((setup) => clock - setup.time > window), waiting: open.filter((setup) => clock - setup.time <= window) };
}
