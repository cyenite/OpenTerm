import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { DeviceRegistration } from '../../shared/feed-alerts';
import type { RegisterResult } from './feed-device';
import { registerPush } from './push-registration';
import type { PushAnswer } from './push-status';

function device(...results: RegisterResult[]) {
  const sent: DeviceRegistration[] = [];
  return { sent, register: async (registration: DeviceRegistration) => { sent.push(registration); return results.shift()!; } };
}

const on = (token: string): PushAnswer => ({ status: 'on', token });

test('a subscription the server knows has ended is renewed once, and only then', async () => {
  const fine = device('kept');
  assert.deepEqual(await registerPush(fine, 'web', on('one'), () => assert.fail('nothing to renew')), { ...on('one'), isKept: true });
  const stale = device('stale', 'kept');
  assert.deepEqual(await registerPush(stale, 'web', on('one'), async () => on('two')), { ...on('two'), isKept: true });
  assert.deepEqual(stale.sent.map((each) => each.pushToken), ['one', 'two']);
  await assert.rejects(registerPush(device('stale', 'stale'), 'web', on('one'), async () => on('two')), /ended the new subscription too/);
});

test('without a token the device is still registered, and an older server is told apart', async () => {
  const off = device('kept');
  await registerPush(off, 'web', { status: 'off' }, () => assert.fail('nothing to renew'));
  assert.deepEqual(off.sent, [{ platform: 'web' }]);
  assert.equal((await registerPush(device('unsupported'), 'android', on('one'), () => assert.fail('nothing to renew'))).isKept, false);
});
