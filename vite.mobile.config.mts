import react from '@vitejs/plugin-react';
import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv, type Plugin } from 'vite';

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

const { version } = JSON.parse(readFileSync(new URL('./mobile/package.json', import.meta.url), 'utf8')) as { version: string };

// Account sync runs the desktop's sync service, which imports Node modules; the phone gets the web
// build's stand-ins for them.
const nodeShims = ['crypto', 'events', 'fs', 'http', 'path', 'zlib']
  .map((name) => ({ find: `node:${name}`, replacement: at(`./src/web/node/${name}.ts`) }));

// In a phone's browser the page may reach only its own origin and the servers the build names.
// The native app gets no policy: its web view serves from capacitor:// and https://localhost.
function contentSecurity(servers: readonly string[]): Plugin {
  const connect = new Set<string>();
  for (const url of servers.filter(Boolean)) {
    const { origin, protocol, host } = new URL(url);
    connect.add(origin);
    connect.add(`${protocol === 'https:' ? 'wss' : 'ws'}://${host}`);
  }
  const policy = `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; worker-src 'self'; connect-src 'self' ${[...connect].join(' ')}; manifest-src 'self'; base-uri 'self'; form-action 'self'; object-src 'none'`;
  return {
    name: 'openterm-phone-web-csp',
    apply: 'build',
    transformIndexHtml: (html) => ({ html, tags: [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' }] }),
  };
}

// The Android and iOS apps have push of their own and never start this worker.
const pushWorker = (): Plugin => ({
  name: 'openterm-phone-web-push',
  apply: 'build',
  writeBundle: ({ dir }) => appendFileSync(join(dir!, 'sw.js'), `\n${readFileSync(at('./src/web/push-worker.js'), 'utf8')}`),
});

// The feed's and the account server's addresses come from the build environment (repository
// secrets in release builds, a gitignored .env.local in development), so they never sit in the
// public source. `--mode web` builds the phone layout for phone browsers into the web app's /m/,
// from the web build's own addresses.
export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), ['OPENTERM_', 'VITE_OPENTERM_']), ...process.env };
  const isWeb = mode === 'web';
  const feedUrl = env.OPENTERM_FEED_URL ?? env.VITE_OPENTERM_FEED_URL ?? '';
  const filesUrl = env.OPENTERM_FEED_FILES_URL ?? env.VITE_OPENTERM_FEED_FILES_URL ?? '';
  const accountUrl = env.OPENTERM_ACCOUNT_URL ?? env.VITE_OPENTERM_ACCOUNT_URL ?? '';
  return {
    root: at('./mobile'),
    base: './',
    plugins: [react(), pushWorker(), ...(isWeb ? [contentSecurity([feedUrl, filesUrl, accountUrl])] : [])],
    define: {
      __FEED_URL__: JSON.stringify(feedUrl),
      __FEED_FILES_URL__: JSON.stringify(filesUrl),
      __HAS_PUSH__: JSON.stringify(env.OPENTERM_PUSH === '1'),
      __ACCOUNT_URL__: JSON.stringify(accountUrl),
      __APP_VERSION__: JSON.stringify(version),
      'process.pid': '0',
    },
    resolve: {
      alias: [
        { find: /^@meridian\/charts$/, replacement: at('./packages/meridian-charts/src/index.ts') },
        { find: /^@meridian\/charts\/(.*)$/, replacement: at('./packages/meridian-charts/src/') + '$1' },
        ...nodeShims,
      ],
    },
    server: { port: 5201, strictPort: true, host: true },
    preview: { port: 5202, strictPort: true, host: true },
    // The Pine runtime worker loads PineTS with a dynamic import, which classic workers cannot do.
    worker: { format: 'es' },
    build: { outDir: at(isWeb ? './dist-web/m' : './dist-mobile'), emptyOutDir: true, chunkSizeWarningLimit: 1600 },
  };
});
