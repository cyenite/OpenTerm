import assert from 'node:assert/strict';
import type { spawnSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { findFailedVersion, installDebOutside, isPrivilegeBlocked, restartArgs } from './linux-install';

test('reads whether this process may gain privileges', () => {
  assert.equal(isPrivilegeBlocked(() => 'Name:\topenterm5\nNoNewPrivs:\t1\nSeccomp:\t0\n'), true);
  assert.equal(isPrivilegeBlocked(() => 'Name:\topenterm5\nNoNewPrivs:\t0\nSeccomp:\t0\n'), false);
  assert.equal(isPrivilegeBlocked(() => { throw new Error('ENOENT'); }), false);
});

test('installs through the service manager and reports whether it worked', () => {
  const calls: string[][] = [];
  const runWith = (status: number | null) => ((command: string, args: string[]) => { calls.push([command, ...args]); return { status }; }) as unknown as typeof spawnSync;
  assert.equal(installDebOutside(__filename, runWith(0)), true);
  assert.equal(installDebOutside(__filename, runWith(126)), false);
  assert.equal(installDebOutside(__filename, runWith(null)), false);
  assert.deepEqual(calls[0], ['systemd-run', '--user', '--wait', '--collect', '--quiet', 'pkexec', '--disable-internal-agent', 'dpkg', '-i', __filename]);
  assert.equal(installDebOutside('/missing/openterm.deb', runWith(0)), false);
  assert.equal(calls.length, 3);
});

test('carries a failed version to the next start only once', () => {
  const argv = ['/opt/OpenTerm/openterm5', '--ozone-platform=x11'];
  const failed = restartArgs(argv, '0.6.0');
  assert.deepEqual(failed, ['--ozone-platform=x11', '--update-failed=0.6.0']);
  assert.equal(findFailedVersion(failed), '0.6.0');
  assert.deepEqual(restartArgs([argv[0], ...failed], null), ['--ozone-platform=x11']);
  assert.equal(findFailedVersion(argv), null);
});

test('starts the next copy only after this process is gone, still able to gain privileges', { skip: process.platform !== 'linux' }, async () => {
  const { spawnSync: run } = await import('node:child_process');
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'openterm-restart-'));
  const file = path.join(folder, 'out put.txt');
  const parent = `
    const { startAfterExit } = require(${JSON.stringify(path.join(__dirname, 'linux-install.ts'))});
    const { appendFileSync } = require('node:fs');
    startAfterExit('/bin/sh', ['-c', 'grep NoNewPrivs /proc/self/status >> "$1"', 'sh', ${JSON.stringify(file)}]);
    setTimeout(() => { appendFileSync(${JSON.stringify(file)}, 'parent done\\n'); process.exit(0); }, 300);
  `;
  assert.equal(run(process.execPath, ['--import', 'tsx', '-e', parent], { cwd: path.join(__dirname, '..') }).status, 0);
  const expected = `parent done\nNoNewPrivs:\t${isPrivilegeBlocked() ? 1 : 0}\n`;
  let text = '';
  for (let attempt = 0; attempt < 50 && text !== expected; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 50));
    text = await fs.readFile(file, 'utf8').catch(() => '');
  }
  assert.equal(text, expected);
  await fs.rm(folder, { recursive: true });
});
