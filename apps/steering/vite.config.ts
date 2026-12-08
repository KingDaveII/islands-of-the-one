import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

/**
 * The steering client: a small Preact page and its login page, built into dist/client for the
 * server to serve. Every URL in it is relative (`base: './'`, `fetch('api/…')`), so one build
 * works at any base path the server is given (`/` locally, `/steer/` on staging).
 */
export const API_TARGET = 'http://127.0.0.1:5180';

/** Where each page takes the ground: the first thing in its body. */
export const GROUND_MARK = '<!-- the ground -->';
const SCENE = fileURLToPath(new URL('./src/client/scene.svg', import.meta.url));

/**
 * The ground (the island's edge and the foggy Hollow, drawn by tools/scene.py) as markup in
 * every page, in place of GROUND_MARK: no image to fetch, nothing the CSP has to allow, and the
 * stylesheet colours and moves it. After Vite's own HTML processing, so nothing in it is taken
 * for an asset.
 */
function ground(): Plugin {
  return {
    name: 'steering-ground',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        if (!html.includes(GROUND_MARK)) throw new Error(`${ctx.path}: no ${GROUND_MARK}`);
        const svg = readFileSync(SCENE, 'utf8')
          .replace(/^<!--[^]*?-->\s*/, '')
          .trim();
        return html.replace(GROUND_MARK, () => svg);
      },
    },
  };
}

export default defineConfig({
  root: fileURLToPath(new URL('./src/client', import.meta.url)),
  base: './',
  plugins: [ground()],
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  build: {
    outDir: fileURLToPath(new URL('./dist/client', import.meta.url)),
    emptyOutDir: true,
    target: 'es2022',
    // Never a data: URL: the CSP allows fonts and images from the page's own origin only.
    assetsInlineLimit: 0,
    rollupOptions: {
      input: {
        index: fileURLToPath(new URL('./src/client/index.html', import.meta.url)),
        login: fileURLToPath(new URL('./src/client/login.html', import.meta.url)),
        // The "not configured" page: the stand-in server serves it with its stylesheet.
        unconfigured: fileURLToPath(new URL('./src/client/unconfigured.html', import.meta.url)),
      },
    },
  },
  // `pnpm dev:ui`: hot reload on :5181, the API forwarded to the server on :5180 with the
  // page's Host kept (the server's Origin and Host checks compare against it).
  server: {
    port: 5181,
    host: '127.0.0.1',
    proxy: { '/api': { target: API_TARGET, changeOrigin: false } },
  },
});
