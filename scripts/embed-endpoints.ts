import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { EMBEDDED_ENDPOINTS_FILE, encodeEndpoints, endpointsFromEnv } from '../electron/shipped-endpoints';

// Run after the main process is compiled. The addresses come from the build environment
// (repository secrets in release builds), so they never sit in the public source.
const directory = join(process.cwd(), 'dist-electron', 'electron');
const endpoints = endpointsFromEnv(process.env);
rmSync(join(directory, 'embedded-feed.bin'), { force: true });
if (!endpoints.feed && !endpoints.account) {
  rmSync(join(directory, EMBEDDED_ENDPOINTS_FILE), { force: true });
  console.log('No OPENTERM_FEED_URL or OPENTERM_ACCOUNT_URL: this build has no OpenTerm Feed and no OpenTerm accounts.');
} else {
  writeFileSync(join(directory, EMBEDDED_ENDPOINTS_FILE), encodeEndpoints(endpoints));
  console.log(`Embedded: ${[endpoints.feed && 'the OpenTerm Feed', endpoints.account && 'OpenTerm accounts'].filter(Boolean).join(' and ')}.`);
}
