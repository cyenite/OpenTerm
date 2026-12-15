import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// The feed's addresses come from the build environment (a repository secret in release builds,
// a gitignored .env.local in development), so they never sit in the public source.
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
    },
    resolve: {
      alias: [
        { find: /^@meridian\/charts$/, replacement: at('./packages/meridian-charts/src/index.ts') },
        { find: /^@meridian\/charts\/(.*)$/, replacement: at('./packages/meridian-charts/src/') + '$1' },
      ],
    },
    server: { port: 5201, strictPort: true, host: true },
    preview: { port: 5202, strictPort: true, host: true },
    // The Pine runtime worker loads PineTS with a dynamic import, which classic workers cannot do.
    worker: { format: 'es' },
    build: { outDir: at('./dist-mobile'), emptyOutDir: true, chunkSizeWarningLimit: 1600 },
  };
});
