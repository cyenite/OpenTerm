import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, mergeConfig, type Plugin } from 'vite';
import desktop from './vite.config.mts';

const root = fileURLToPath(new URL('./src/web', import.meta.url));
const publicDir = join(root, 'public');
const port = 5198;

const filesIn = (dir: string): string[] => readdirSync(dir, { withFileTypes: true })
  .flatMap((entry) => entry.isDirectory() ? filesIn(join(dir, entry.name)) : [join(dir, entry.name)]);

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

// The sync code in electron/ imports Node modules; the browser gets small stand-ins for them.
const nodeShims = ['crypto', 'events', 'fs', 'http', 'path', 'zlib']
  .map((name) => ({ find: `node:${name}`, replacement: fileURLToPath(new URL(`./src/web/node/${name}.ts`, import.meta.url)) }));

// The feed and the account server are on their own origins, so the page may only reach the
// origins the build was given, and Hyperliquid's public market data.
function serverOrigins(env: Record<string, string>, isServe: boolean): string {
  const origins = new Set<string>(['https://api.hyperliquid.xyz', 'wss://api.hyperliquid.xyz']);
  for (const url of [env.VITE_OPENTERM_FEED_URL, env.VITE_OPENTERM_FEED_FILES_URL]) {
    if (!url) continue;
    const { origin, protocol, host } = new URL(url);
    origins.add(origin);
    origins.add(`${protocol === 'https:' ? 'wss' : 'ws'}://${host}`);
  }
  if (env.VITE_OPENTERM_ACCOUNT_URL) origins.add(new URL(env.VITE_OPENTERM_ACCOUNT_URL).origin);
  if (isServe) origins.add(`ws://localhost:${port}`);
  return [...origins].join(' ');
}

const contentSecurity = (connect: string): Plugin => ({
  name: 'openterm-web-csp',
  transformIndexHtml: (html) => html.replace('%OPENTERM_CONNECT%', connect),
});

// Precaches the app shell so the installed app opens without a network; fonts are kept as the
// page asks for them, since it needs only the subsets its text uses. Market data is never cached:
// it lives on the feed's origin, which the worker leaves alone.
const serviceWorker = (): Plugin => ({
  name: 'openterm-web-service-worker',
  apply: 'build',
  // After writing, because the bundle still names chunks the build drops (CSS-only imports), and
  // one missing file fails the whole install.
  writeBundle(options) {
    const dir = options.dir!;
    const shell = ['./', ...filesIn(dir).map((file) => `./${relative(dir, file)}`)]
      .filter((file) => !/\.(map|woff2?|html)$/.test(file) && file !== './sw.js');
    const version = createHash('sha256').update(shell.join('\n')).digest('hex').slice(0, 12);
    const source = `const CACHE = 'openterm-charts-${version}';
const SHELL = ${JSON.stringify(shell)};
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((key) => key.startsWith('openterm-charts-') && key !== CACHE).map((key) => caches.delete(key))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  // The phone layout under m/ has a worker and cache of its own.
  if (url.pathname.startsWith(new URL('./m/', self.location).pathname)) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('./')));
    return;
  }
  event.respondWith(caches.match(request).then((cached) => cached ?? fetch(request).then((response) => {
    if (response.ok) {
      const copy = response.clone();
      event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)));
    }
    return response;
  })));
});
`;
    writeFileSync(join(dir, 'sw.js'), `${source}\n${readFileSync(join(root, 'push-worker.js'), 'utf8')}`);
  },
});

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  return mergeConfig(desktop, {
    root,
    publicDir,
    envDir: process.cwd(),
    plugins: [contentSecurity(serverOrigins(env, command === 'serve')), serviceWorker()],
    resolve: { alias: nodeShims },
    define: { 'process.pid': '0', 'import.meta.env.VITE_OPENTERM_VERSION': JSON.stringify(version) },
    server: { port },
    build: { outDir: fileURLToPath(new URL('./dist-web', import.meta.url)) },
  });
});
