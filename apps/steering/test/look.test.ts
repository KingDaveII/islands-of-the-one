/**
 * The look's rules that a test can hold (docs/tasks/steering-look.md): the palette by token and
 * nothing else, no reserved signal colour, and no outside host in the built page (its fonts are
 * its own). The browser tests check that the fonts load and the page works at 360 px.
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildUnconfiguredApp } from '../src/server/app.js';

const CLIENT = fileURLToPath(new URL('../src/client/', import.meta.url));
const TOKENS = fileURLToPath(new URL('../../../docs/design-system/tokens.json', import.meta.url));
const FONTS = fileURLToPath(new URL('../../../docs/design-system/fonts/', import.meta.url));

interface Token {
  name: string;
  value: string;
}
const tokens = (JSON.parse(readFileSync(TOKENS, 'utf8')) as { color: { tokens: Token[] } }).color
  .tokens;
const byName = new Map(tokens.map((t) => [t.name, t.value]));
const resolve = (value: string): string => {
  const ref = /^\{(.+)\}$/.exec(value)?.[1];
  return ref === undefined ? value.toLowerCase() : resolve(byName.get(ref) ?? '?');
};
const isSignal = (name: string): boolean => name.startsWith('signal-');
/** The palette the app may use: every colour token's value but the reserved signals'. */
const allowed = new Set(tokens.filter((t) => !isSignal(t.name)).map((t) => resolve(t.value)));
const signals = new Set(tokens.filter((t) => isSignal(t.name)).map((t) => resolve(t.value)));

const cssFiles = readdirSync(CLIENT).filter((f) => f.endsWith('.css'));
const read = (f: string): string => readFileSync(join(CLIENT, f), 'utf8');
const stripComments = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '');

describe('the palette', () => {
  it('tokens.css gives each token the value tokens.json gives it, and no signal colour', () => {
    const css = stripComments(read('tokens.css'));
    const lines = [...css.matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)];
    expect(lines.length).toBeGreaterThan(10);
    for (const [, name = '', raw = ''] of lines) {
      expect(byName.has(name), `--${name} is not a token`).toBe(true);
      expect(isSignal(name), `--${name} is reserved`).toBe(false);
      const value = raw.trim();
      const ref = /^var\(--([a-z0-9-]+)\)$/.exec(value)?.[1];
      const token = byName.get(name) ?? '';
      if (ref !== undefined) expect(`{${ref}}`, `--${name}`).toBe(token);
      else expect(value.toLowerCase(), `--${name}`).toBe(resolve(token));
    }
  });

  it('every colour in the app’s CSS is one of the palette’s, by token outside tokens.css', () => {
    expect(cssFiles).toContain('style.css');
    for (const file of cssFiles) {
      const css = stripComments(read(file));
      for (const hex of css.match(/#[0-9a-f]{3,8}\b/gi) ?? []) {
        expect(file, `raw colour ${hex} outside tokens.css`).toBe('tokens.css');
        expect(allowed.has(hex.toLowerCase()), `${hex} is not in the palette`).toBe(true);
        expect(signals.has(hex.toLowerCase()), `${hex} is a signal colour`).toBe(false);
      }
      expect(css, file).not.toMatch(/\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color-mix)\(/i);
      // In every colour-bearing declaration only tokens, lengths and a few keywords remain.
      for (const [, prop = '', value = ''] of css.matchAll(
        /([a-z-]*(?:color|background|border|outline|fill|stroke|shadow)[a-z-]*)\s*:\s*([^;{}]+)/gi,
      )) {
        if (prop === 'border-collapse') continue;
        let rest = value;
        while (/var\([^()]*\)/.test(rest)) rest = rest.replace(/var\([^()]*\)/g, ' ');
        rest = rest
          .replace(/repeating-linear-gradient\(|[()]/g, ' ')
          .replace(/-?\d*\.?\d+(px|deg|%|em)?\b/g, ' ')
          .replace(/\b(none|inset|solid|dark|inherit|currentcolor|!important)\b/gi, ' ')
          .replace(/[,\s]+/g, '');
        expect(rest, `${file}: ${prop}: ${value.trim()}`).toBe('');
      }
    }
  });

  it('the scripts and pages set no colour of their own', () => {
    for (const file of readdirSync(CLIENT).filter((f) => /\.(tsx?|html)$/.test(f))) {
      const text = read(file);
      expect(text, file).not.toMatch(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b(?![/\w])/i);
      expect(text, file).not.toMatch(/\bstyle=/);
    }
  });
});

describe('the built page', () => {
  let outDir = '';
  beforeAll(async () => {
    outDir = mkdtempSync(join(tmpdir(), 'steering-look-'));
    await build({
      configFile: fileURLToPath(new URL('../vite.config.ts', import.meta.url)),
      build: { outDir, emptyOutDir: true },
      logLevel: 'silent',
    });
  });
  afterAll(() => {
    if (outDir !== '') rmSync(outDir, { recursive: true, force: true });
  });

  const files = (): string[] => [
    ...readdirSync(outDir).filter((f) => f.endsWith('.html')),
    ...readdirSync(join(outDir, 'assets')).map((f) => `assets/${f}`),
  ];

  it('references no outside host in its CSS and HTML, its fonts included', () => {
    const texts = files().filter((f) => /\.(css|html)$/.test(f));
    expect(texts.filter((f) => f.endsWith('.html')).sort()).toEqual([
      'index.html',
      'login.html',
      'unconfigured.html',
    ]);
    for (const f of texts) {
      const text = readFileSync(join(outDir, f), 'utf8');
      expect(text, f).not.toMatch(/(https?:)?\/\/[a-z0-9-]+(\.[a-z0-9-]+)+/i);
      expect(text, f).not.toMatch(/@import/);
      for (const [, url = ''] of text.matchAll(/url\(\s*['"]?([^'")]+)/g)) {
        expect(url, f).toMatch(/^\.{0,2}\/?[\w./-]+$/);
      }
      for (const [, url = ''] of text.matchAll(/\b(?:src|href)="([^"]*)"/g)) {
        expect(url === 'data:,' || /^\.\/[\w./-]+$/.test(url), `${f}: ${url}`).toBe(true);
      }
    }
  });

  it('carries the design system’s two fonts as files of its own', () => {
    const fonts = files().filter((f) => f.endsWith('.woff2'));
    expect(fonts).toHaveLength(2);
    for (const name of ['Silkscreen-Regular', 'Tiny5-Regular']) {
      const built = fonts.find((f) => f.startsWith(`assets/${name}-`)) ?? '';
      expect(readFileSync(join(outDir, built))).toEqual(readFileSync(join(FONTS, `${name}.woff2`)));
    }
    const css = files().find((f) => f.endsWith('.css')) ?? '';
    expect(readFileSync(join(outDir, css), 'utf8')).toMatch(/font-family:\s*Silkscreen/);
  });

  it('serves the "not configured" page in the same look, with its stylesheet and fonts only', async () => {
    for (const base of ['/', '/steer/']) {
      const app = buildUnconfiguredApp({ basePath: base, clientDir: outDir });
      try {
        const page = await app.inject({ method: 'GET', url: base });
        expect(page.statusCode).toBe(503);
        expect(page.body).toContain('Steering is not configured');
        expect(page.body).not.toMatch(/<script/);
        const assets = [...page.body.matchAll(/href="([^"]+\.css)"/g)].map((m) => m[1] ?? '');
        expect(assets).toHaveLength(1);
        expect(assets[0]?.startsWith(`${base}assets/`)).toBe(true);
        const css = await app.inject({ method: 'GET', url: assets[0] ?? '' });
        expect(css.statusCode).toBe(200);
        expect(css.headers['content-type']).toMatch(/^text\/css/);
        expect(css.headers['content-security-policy']).toContain("font-src 'self'");
        const font = files().find((f) => f.endsWith('.woff2')) ?? '';
        const woff = await app.inject({ method: 'GET', url: `${base}${font}` });
        expect(woff.statusCode).toBe(200);
        expect(woff.headers['content-type']).toBe('font/woff2');
        // The app's scripts and pages are not served: the notice again.
        const js = files().find((f) => f.endsWith('.js')) ?? '';
        for (const url of [`${base}${js}`, `${base}index.html`, `${base}login.html`]) {
          const res = await app.inject({ method: 'GET', url });
          expect(res.statusCode, url).toBe(503);
          expect(res.body, url).toContain('Steering is not configured');
        }
      } finally {
        await app.close();
      }
    }
  });
});
