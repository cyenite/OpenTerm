import { useMemo } from 'react';
import type { TimeOffset } from '@meridian/charts/core/time-offset';
import { brokerClock } from './broker-clock';
import { brokerZone, chartTimeOffset } from './chart-time-zone';
import type { ServerClock } from './server-clock';
import { log, session, type SessionState } from './session';
import { Store, useStore } from './store';
import { isOnBrokerClock, syntheticSources } from './synthetics/plans';
import { workspace } from './workspace';

const DAY = 86_400_000;

// The MT5 server's clock over its history, with the account it was read from. The offset it reports
// is only today's, an hour out for half the year.
const serverClock = new Store<{ clock: ServerClock | null; profileId: string | null }>({ clock: null, profileId: null });

// cTrader and the crypto exchanges stamp their bars in UTC; only an MT5 server has a clock of its own.
const hasServerClock = ({ account, status }: SessionState): boolean => !!account && status?.mode === 'mt5-web';

function hasSymbols({ symbols }: SessionState): boolean {
  for (const _ in symbols) return true;
  return false;
}

// Reads the clock when a chart first needs it, for each account, and once a day after that, so an
// app left open follows a daylight saving change. The session changes on every tick, so this only
// compares a key.
export function startChartTime(): void {
  let readKey = '';
  const refresh = () => {
    const state = session.get();
    const { profileId } = state;
    if (workspace.get().chartTimeZone === brokerZone || !hasServerClock(state) || !hasSymbols(state)) return;
    const key = `${profileId}|${Math.floor(Date.now() / DAY)}`;
    if (key === readKey) return;
    readKey = key;
    brokerClock()
      .then(({ clock }) => { if (session.get().profileId === profileId) serverClock.set({ clock, profileId }); })
      .catch((error: Error) => log(`The broker's clock could not be read (${error.message}); chart times use the offset it reports.`, 'Charts'));
  };
  session.subscribe(refresh);
  workspace.subscribe(refresh);
  refresh();
}

// What moves a symbol's bar times into the chosen zone; null leaves them as they are.
export function useChartTimeOffset(symbol: string): TimeOffset | null {
  const zone = useStore(workspace, (state) => state.chartTimeZone);
  const isServerStamped = useStore(session, hasServerClock);
  const hasBrokerClock = useStore(syntheticSources, () => isOnBrokerClock(symbol)) && isServerStamped;
  const reportedMs = useStore(session, (state) => (state.account?.utcOffsetSeconds ?? 0) * 1000);
  const profileId = useStore(session, (state) => state.profileId);
  const read = useStore(serverClock, (state) => (state.profileId === profileId ? state.clock : null));
  return useMemo(() => chartTimeOffset(zone, hasBrokerClock ? read ?? { weeks: [], bySeason: {}, reportedMs } : null), [zone, hasBrokerClock, read, reportedMs]);
}

// How far the clock a symbol's bars are stamped with runs ahead of UTC now.
export function useBarClockOffset(symbol: string | undefined): number {
  const hasBrokerClock = useStore(syntheticSources, () => !!symbol && isOnBrokerClock(symbol));
  return useStore(session, (state) => (hasBrokerClock ? (state.account?.utcOffsetSeconds ?? 0) * 1000 : 0));
}
