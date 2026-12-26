import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const failedFlag = '--update-failed=';

// app.relaunch() starts the new copy with this flag set. Every child inherits it and the kernel then
// ignores setuid, so pkexec fails before it can ask for the password.
export function isPrivilegeBlocked(readStatus = () => readFileSync('/proc/self/status', 'utf8')): boolean {
  try { return /^NoNewPrivs:\s*1$/m.test(readStatus()); }
  catch { return false; }
}

// The flag cannot be cleared, so the user's service manager, which does not have it, runs pkexec instead.
export function installDebOutside(file: string, run: typeof spawnSync = spawnSync): boolean {
  if (!existsSync(file)) return false;
  const install = ['pkexec', '--disable-internal-agent', 'dpkg', '-i', file];
  return run('systemd-run', ['--user', '--wait', '--collect', '--quiet', ...install], { stdio: 'ignore' }).status === 0;
}

// Stands in for app.relaunch(), without the flag. The pipe closes when this process is gone, so the
// new copy starts only after the single-instance lock is free.
export function startAfterExit(execPath: string, args: readonly string[]): void {
  const script = 'cat >/dev/null; exec "$@" </dev/null';
  const child = spawn('/bin/sh', ['-c', script, 'sh', execPath, ...args], { detached: true, stdio: ['pipe', 'ignore', 'ignore'] });
  child.unref();
}

export function findFailedVersion(argv: readonly string[]): string | null {
  return argv.find((arg) => arg.startsWith(failedFlag))?.slice(failedFlag.length) || null;
}

export function restartArgs(argv: readonly string[], failedVersion: string | null): string[] {
  const args = argv.slice(1).filter((arg) => !arg.startsWith(failedFlag));
  return failedVersion ? [...args, failedFlag + failedVersion] : args;
}
