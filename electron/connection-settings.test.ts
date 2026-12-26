import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultEndpoint, needsMt5Connection, parseSettings } from './connection-settings';

test('legacy simulator settings migrate to direct web without retaining secrets or process options', () => {
  assert.deepEqual(parseSettings({ connectionMode: 'bridge', isSimulator: true, python: 'python3', url: 'ws://localhost:8765', token: 'legacy-secret' }), { webEndpoint: defaultEndpoint });
});

test('migration preserves a broker web endpoint and strips obsolete fields', () => {
  assert.deepEqual(parseSettings({ webEndpoint: 'wss://broker.example/terminal', connectionMode: 'bridge', password: 'obsolete-secret' }), { webEndpoint: 'wss://broker.example/terminal' });
});

test('settings reject endpoints with plaintext transport, credentials, fragments or invalid types', () => {
  for (const webEndpoint of ['ws://broker.example/terminal', 'https://broker.example', 'wss://user:secret@broker.example', 'wss://broker.example/#fragment', '', null, 5]) {
    assert.throws(() => parseSettings({ webEndpoint }));
  }
  assert.throws(() => parseSettings(null));
});

test('the MT5 link opens before a login only for someone with a saved MT5 account', () => {
  const [mt5, bybit, ctrader] = (['mt5', 'bybit', 'ctrader'] as const).map((platform) => ({ platform }));
  assert.equal(needsMt5Connection([]), false);
  assert.equal(needsMt5Connection([bybit, ctrader]), false);
  assert.equal(needsMt5Connection([bybit, mt5]), true);
  assert.equal(needsMt5Connection([mt5, bybit], 'mt5'), true);
  assert.equal(needsMt5Connection([bybit, mt5], 'bybit'), false);
  assert.equal(needsMt5Connection([ctrader, mt5], 'ctrader'), false);
});
