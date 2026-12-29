import assert from 'node:assert/strict';
import net from 'node:net';
import { test } from 'node:test';
import { ADDRESS_CONNECT_MS } from './connect-timeout';

test('every address gets time to connect on a slow line', () => {
  assert.equal(net.getDefaultAutoSelectFamilyAttemptTimeout(), ADDRESS_CONNECT_MS);
});
