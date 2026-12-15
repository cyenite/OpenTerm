import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

const { version } = JSON.parse(readFileSync(new URL('./mobile/package.json', import.meta.url), 'utf8')) as { version: string };

// Account sync runs the desktop's sync service, which imports Node modules; the phone gets the web
// build's stand-ins for them.
const nodeShims = ['crypto', 'events', 'fs', 'http', 'path', 'zlib']
  .map((name) => ({ find: `node:${name}`, replacement: at(`./src/web/node/${name}.ts`) }));

// The feed's and the account server's addresses come from the build environment (repository
// secrets in release builds, a gitignored .env.local in development), so they never sit in the
// public source.
export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), 'OPENTERM_'), ...process.env };
  return {
    root: at('./mobile'),
    base: './',
    plugins: [react()],
    define: {
      __FEED_URL__: JSON.stringify(env.OPENTERM_FEED_URL ?? ''),
      __FEED_FILES_URL__: JSON.stringify(env.OPENTERM_FEED_FILES_URL ?? ''),
      __HAS_PUSH__: JSON.stringify(env.OPENTERM_PUSH === '1'),
      __ACCOUNT_URL__: JSON.stringify(env.OPENTERM_ACCOUNT_URL ?? ''),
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
    build: { outDir: at('./dist-mobile'), emptyOutDir: true, chunkSizeWarningLimit: 1600 },
  };
});
