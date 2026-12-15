import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fullSiteKey } from './phone-layout';

test('the redirect that runs before the bundle reads the same full-site key', () => {
  const script = readFileSync(new URL('../web/public/phone.js', import.meta.url), 'utf8');
  assert.ok(script.includes(`'${fullSiteKey}'`));
});
