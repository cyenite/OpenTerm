import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { EMBEDDED_ENDPOINTS_FILE, accountEndpointOf, decodeEndpoints, encodeEndpoints, feedEndpointOf, shippedEndpoints } from './shipped-endpoints';

test('the embedded addresses round-trip and are not readable in the package', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'shipped-endpoints-'));
  try {
    const endpoints = { feed: feedEndpointOf('https://feed.example.net/', 'https://cdn.example.net'), account: accountEndpointOf('https://accounts.example.net/v1') };
    const encoded = encodeEndpoints(endpoints);
    assert.equal(encoded.includes('example'), false);
    assert.equal(Buffer.from(encoded, 'base64').toString('latin1').includes('example'), false);
    const expected = { feed: { url: 'https://feed.example.net', filesUrl: 'https://cdn.example.net' }, account: { url: 'https://accounts.example.net/v1', projectId: '6abde11700358583c7a8', resetUrl: 'https://tradescribe.io/reset-password' } };
    assert.deepEqual(decodeEndpoints(encoded), expected);
    assert.deepEqual(shippedEndpoints({}, directory), {}, 'a build without addresses has neither');
    await writeFile(join(directory, EMBEDDED_ENDPOINTS_FILE), encoded);
    assert.deepEqual(shippedEndpoints({}, directory), expected);
    assert.deepEqual(shippedEndpoints({ OPENTERM_FEED_URL: 'http://127.0.0.1:8787' }, directory), { ...expected, feed: { url: 'http://127.0.0.1:8787' } }, 'development overrides one server only');
    assert.deepEqual(shippedEndpoints({ OPENTERM_ACCOUNT_URL: 'http://localhost/v1', OPENTERM_ACCOUNT_PROJECT: 'dev' }, directory).account, { url: 'http://localhost/v1', projectId: 'dev' }, 'another project has no reset page unless one is given');
    assert.equal(shippedEndpoints({ OPENTERM_ACCOUNT_URL: 'http://localhost/v1', OPENTERM_ACCOUNT_PROJECT: 'dev', OPENTERM_ACCOUNT_RESET_URL: 'http://localhost:3000/reset' }, directory).account?.resetUrl, 'http://localhost:3000/reset');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('only https addresses are accepted, except on this computer', () => {
  assert.throws(() => feedEndpointOf('http://feed.example.net'), /https/);
  assert.equal(feedEndpointOf('http://localhost:8787').url, 'http://localhost:8787');
  assert.throws(() => accountEndpointOf('http://accounts.example.net/v1'), /https/);
  assert.throws(() => accountEndpointOf('https://accounts.example.net/v1', 'bad id!'), /project id/);
  assert.throws(() => decodeEndpoints(encodeEndpoints({ feed: { url: 'http://feed.example.net' } })), /https/);
});
