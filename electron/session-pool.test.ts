import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import { SessionPool, type TradeGate, type TradingLink } from './session-pool';

class GatedLink extends EventEmitter {
  gate?: TradeGate;
  setTradeGate(gate: TradeGate | undefined) { this.gate = gate; }
}

test('every trade on the window link is refused for a data feed market before any other admission', () => {
  const ui = new GatedLink();
  const pool = new SessionPool(ui as unknown as TradingLink, () => undefined, () => new GatedLink() as unknown as TradingLink);
  pool.setAdmission(() => 'equity guard');
  assert.equal(ui.gate?.({ action: 'deal', symbol: 'HYPERLIQUID:BTC', type: 'buy', volume: 1 }), 'BTC is market data from another feed and cannot be traded on this account');
  assert.equal(ui.gate?.({ action: 'deal', symbol: 'BTCUSD', type: 'buy', volume: 1 }), null, 'no account is active, so admission is not asked');
  assert.equal(ui.gate?.({ action: 'remove', order: 7 }), null);
});

class SignedInLink extends GatedLink {
  loggedIn = false;
  state = { url: '', state: 'idle' as const };
  async signIn() { this.loggedIn = true; return {} as never; }
  setPollInterval() {}
  disconnect() {}
  async request() { return { positions: [], orders: [] } as never; }
}

test('a background session reports its state once, not on every latency ping', async () => {
  const links: SignedInLink[] = [];
  const pool = new SessionPool(new GatedLink() as unknown as TradingLink, () => ({ platform: 'mt5', login: 1, password: 'x', endpoint: 'wss://example/terminal' }), () => {
    const link = new SignedInLink();
    links.push(link);
    return link as unknown as TradingLink;
  });
  const states: string[] = [];
  pool.on('state', (state: { state: string }) => states.push(state.state));
  await pool.acquire('wss://example/terminal|1', 'copier');
  for (let ping = 0; ping < 5; ping++) links[0].emit('event', 'link', { url: '', state: 'open', latency: 40 + ping });
  assert.deepEqual(states, ['connecting', 'connected']);
  links[0].emit('event', 'link', { url: '', state: 'closed', error: 'lost' });
  links[0].emit('event', 'link', { url: '', state: 'open', latency: 50 });
  assert.deepEqual(states, ['connecting', 'connected', 'connecting', 'connected']);
});
