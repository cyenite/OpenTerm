import type { AccountProfile, ConnectionSettings, Platform } from '../shared/protocol';

export const defaultEndpoint = 'wss://web.metatrader.app/terminal';

export function parseSettings(value: unknown): ConnectionSettings {
  if (!value || typeof value !== 'object') throw new Error('Invalid connection settings.');
  const { webEndpoint } = value as { webEndpoint?: unknown };
  const endpoint = webEndpoint === undefined ? defaultEndpoint : webEndpoint;
  if (typeof endpoint !== 'string') throw new Error('Invalid web endpoint.');
  const url = new URL(endpoint);
  if (url.protocol !== 'wss:' || url.username || url.password || url.hash) {
    throw new Error('Enter a secure WebSocket endpoint without credentials or a fragment.');
  }
  return { webEndpoint: url.href };
}

// Whether the window's MT5 link should be open before anyone logs in: it costs a hidden page of
// about 80 MB, and only someone with a saved MT5 account has a use for it. An account of another
// platform about to log in by itself brings its own link, and every MT5 login opens this one.
export function needsMt5Connection(profiles: readonly Pick<AccountProfile, 'platform'>[], automatic?: Platform): boolean {
  return (automatic ?? 'mt5') === 'mt5' && profiles.some((profile) => profile.platform === 'mt5');
}
