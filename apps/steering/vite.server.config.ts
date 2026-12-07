import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

/**
 * The server, bundled into dist/server/main.js for `pnpm start`. Bundling takes in the one file
 * outside the package it imports (scripts/steer-resolve.mjs); npm packages stay external.
 */
export default defineConfig({
  build: {
    ssr: fileURLToPath(new URL('./src/server/main.ts', import.meta.url)),
    outDir: fileURLToPath(new URL('./dist/server', import.meta.url)),
    emptyOutDir: true,
    target: 'node22',
    rollupOptions: { output: { entryFileNames: 'main.js' } },
  },
});
