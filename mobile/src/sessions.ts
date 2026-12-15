import { marketSessions, nextSessionOpen, type MarketSessionKey } from '../../src/lib/market-sessions';

export interface SessionBand {
  readonly start: number;
  readonly end: number;
}

export interface SessionStatus {
  readonly key: MarketSessionKey;
  readonly label: string;
  readonly isOpen: boolean;
  readonly changeAt: number;
  readonly bands: readonly SessionBand[];
}

const HOUR = 3_600_000;
export const STRIP_BEFORE_MS = 8 * HOUR;
export const STRIP_AFTER_MS = 16 * HOUR;

// Every session's state now, and its opening hours inside the strip from eight hours ago to
// sixteen ahead, as UTC milliseconds.
export function sessionStatuses(now: number): SessionStatus[] {
  const from = now - STRIP_BEFORE_MS;
  const to = now + STRIP_AFTER_MS;
  return marketSessions.map((session) => {
    const length = (session.closeHour - session.openHour) * HOUR;
    const bands: SessionBand[] = [];
    let open = nextSessionOpen(session.key, from - length);
    while (open < to) {
      bands.push({ start: Math.max(open, from), end: Math.min(open + length, to) });
      open = nextSessionOpen(session.key, open);
    }
    const current = bands.find((band) => band.start <= now && now < band.end);
    const nextOpen = bands.find((band) => band.start > now)?.start ?? nextSessionOpen(session.key, now);
    return { key: session.key, label: session.label, isOpen: !!current, changeAt: current ? current.end : nextOpen, bands };
  });
}
