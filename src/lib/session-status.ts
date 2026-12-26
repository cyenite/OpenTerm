import { marketSessions, nextSessionOpen, type MarketSessionKey } from './market-sessions';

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

// What a trader waits for: the open session that closes first, or the next to open when none is.
export function nextSessionChange(statuses: readonly SessionStatus[]): SessionStatus {
  const open = statuses.filter((status) => status.isOpen);
  return (open.length ? open : statuses).reduce((first, status) => (status.changeAt < first.changeAt ? status : first));
}

// Rounded up, so a session with seconds to go never reads as over.
export function timeLeft(ms: number): string {
  const minutes = Math.max(0, Math.ceil(ms / 60_000));
  const hours = Math.floor(minutes / 60);
  if (hours >= 24) return `${Math.floor(hours / 24)}d ${hours % 24}h`;
  return hours ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
}
