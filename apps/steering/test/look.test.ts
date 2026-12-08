/**
 * The look's rules that a test can hold (docs/tasks/steering-look.md, steering-ground.md): the
 * palette by token and nothing else, no reserved signal colour, the ground's colours and the
 * contrast of the text that sits on it, and no outside host in the built page (its fonts are its
 * own, its ground is markup in the page). The browser tests check that the fonts load, the page
 * works at 360 px, the ground is there and still under reduced motion, and no text sits on it bare.
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildUnconfiguredApp } from '../src/server/app.js';
import { parseTrack } from '../src/shared/ground-motion.js';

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
const SCENE = join(CLIENT, 'scene.svg');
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
          .replace(/\b(none|inset|solid|dashed|dark|inherit|currentcolor|!important)\b/gi, ' ')
          .replace(/[,\s]+/g, '');
        expect(rest, `${file}: ${prop}: ${value.trim()}`).toBe('');
      }
    }
  });

  it('the scripts and pages set no colour of their own', () => {
    for (const file of readdirSync(CLIENT).filter((f) => /\.(tsx?|html)$/.test(f))) {
      const text = read(file);
      expect(text, file).not.toMatch(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b(?![/\w])/i);
      // An inline style places a thing on the Calendar's grid and nothing else.
      for (const [, body = ''] of text.matchAll(/\bstyle=\{\{([^{}]*)\}\}/g)) {
        const props = [...body.matchAll(/(\w+):/g)].map(([, name]) => name);
        expect(props.length, `${file}: style={{${body}}}`).toBeGreaterThan(0);
        for (const name of props)
          expect(['top', 'left', 'height'], `${file}: ${body}`).toContain(name);
      }
      expect(text.replace(/\bstyle=\{\{[^{}]*\}\}/g, ''), file).not.toMatch(/\bstyle=/);
    }
  });
});

/** WCAG's relative luminance and contrast ratio, for two `#rrggbb` colours. */
const luminance = (hex: string): number => {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
};
const token = (name: string): string => resolve(byName.get(name) ?? '?');

describe('the ground', () => {
  const svg = readFileSync(SCENE, 'utf8');
  const sceneCss = stripComments(read('scene.css'));
  /** The scene's colours: each class it paints with, and the token scene.css gives it. */
  const fills = new Map(
    [...sceneCss.matchAll(/\.ground \.([a-z])\{fill:var\(--([a-z-]+)\)\}/g)].map(
      ([, cls = '', name = '']) => [cls, name],
    ),
  );
  /** The dithers: each class, and the token of its strokes. */
  const dithers = new Map(
    [...sceneCss.matchAll(/\.ground \.(p[a-z])\{stroke:var\(--([a-z-]+)\)\}/g)].map(
      ([, cls = '', name = '']) => [cls, name],
    ),
  );
  /** Each `<svg>` layer: its attributes and its content. */
  const layers = [...svg.matchAll(/<svg ([^>]*)>([^]*?)<\/svg>/g)].map(
    ([, attrs = '', body = '']) => ({
      attrs,
      body,
    }),
  );

  it('paints with the palette by class only: the Hollow, the Sleeper’s soil and flesh, two of the spark', () => {
    expect(svg).not.toMatch(/#[0-9a-f]{3,8}\b|\bstyle=|\burl\(|\b(?:fill|stroke)="(?!none")/i);
    expect(svg).not.toMatch(/<(?:image|script|foreignObject|style|text|use|pattern)\b/i);
    const used = new Set(
      [...svg.matchAll(/\bclass="([^"]+)"/g)].flatMap(([, c = '']) => c.split(' ')),
    );
    const colourClasses = [...used].filter((c) => /^[a-z]$|^p[a-z]$/.test(c)).sort();
    expect(colourClasses).toEqual([...fills.keys(), ...dithers.keys()].sort());
    expect([...fills.values()].sort()).toEqual(
      [
        'hollow-light',
        'hollow-lavender',
        'hollow-dusk',
        'hollow-below',
        'hollow-deep',
        'sleeper-soil',
        'sleeper-flesh',
        'spark-amber',
        'spark-glow',
      ].sort(),
    );
    // The dithers are five of the same colours.
    expect(dithers.size).toBe(5);
    for (const name of dithers.values()) expect([...fills.values()]).toContain(name);
    // One region's colours beside the Hollow's (the Sleeper's), as the design system allows.
    expect(
      [...fills.values()]
        .filter((n) => !/^(hollow|spark)-/.test(n))
        .every((n) => n.startsWith('sleeper-')),
    ).toBe(true);
    for (const name of fills.values()) expect(allowed.has(token(name)), name).toBe(true);
    // A dither is a dashed line of one-unit dashes on the half-unit, so its units are whole.
    for (const [, path = ''] of svg.matchAll(/<path class="p[a-z]"([^>]*)>/g)) {
      expect(path).toContain('fill="none" stroke-width="1" stroke-dasharray="1 1"');
      const d = /d="([^"]*)"/.exec(path)?.[1] ?? '';
      expect(d).toMatch(/^(M\d+ \d+\.5h\d+)+$/);
    }
  });

  it('is fixed behind the content, covers the window from the bottom, and is hidden from screen readers', () => {
    expect(svg).toMatch(/^<!--[^]*?-->\s*<div class="ground" aria-hidden="true"><svg /);
    // Four layers, each the whole picture: the still ones and the moving ones apart, so a step
    // redraws only its own layer.
    expect(layers.map((l) => /class="(\w+)"/.exec(l.attrs)?.[1])).toEqual([
      'still',
      'moving',
      'still',
      'moving',
    ]);
    for (const { attrs } of layers) {
      expect(attrs).toContain('viewBox="0 0 960 540"');
      expect(attrs).toContain('preserveAspectRatio="xMidYMax slice"');
      expect(attrs).toContain('shape-rendering="crispEdges"');
    }
    for (const [i, { body }] of layers.entries()) {
      expect(body.includes('data-period'), `layer ${i}`).toBe(i % 2 === 1);
    }
    const css = stripComments(read('style.css'));
    const rule = /\n\.ground \{([^}]*)\}/.exec(css)?.[1] ?? '';
    for (const decl of ['position: fixed', 'inset: 0', 'z-index: -1', 'pointer-events: none']) {
      expect(rule).toContain(decl);
    }
    const each = /\n\.ground svg \{([^}]*)\}/.exec(css)?.[1] ?? '';
    for (const decl of ['position: absolute', 'inset: 0', 'width: 100%', 'height: 100%']) {
      expect(each).toContain(decl);
    }
  });

  it('moves by script, a step of whole units at a time: nine parts, no CSS animation in it', () => {
    expect(sceneCss).not.toMatch(/animation|@keyframes|transition/);
    const parts = [...svg.matchAll(/<(g|rect) ([^>]*data-period[^>]*)>/g)].map(
      ([, tag = '', attrs = '']) => {
        const attr = (n: string): string | null =>
          new RegExp(`${n}="([^"]*)"`).exec(attrs)?.[1] ?? null;
        return {
          tag,
          cls: attr('class'),
          track: parseTrack({
            period: attr('data-period'),
            phase: attr('data-phase'),
            steps: attr('data-steps'),
            frames: attr('data-frames'),
          }),
        };
      },
    );
    expect(parts.map((p) => p.cls)).toEqual([
      'fog fog-a',
      'hang hang1',
      'hang hang2',
      'fog fog-b',
      'hang hang3',
      'fog fog-c',
      'glint g',
      'fall s',
      'fog fog-d',
    ]);
    for (const p of parts) expect(p.track, p.cls ?? '').not.toBeNull();
    const track = (cls: string) => parts.find((p) => p.cls === cls)?.track;
    // The fog: 480 steps of two units left, one width a loop, the nearest fastest.
    const loops = ['fog fog-a', 'fog fog-b', 'fog fog-c', 'fog fog-d'].map((c) => {
      const t = track(c);
      expect(t?.frames).toHaveLength(480);
      expect(t?.frames[1]).toMatchObject({ dx: -2, dy: 0 });
      expect(t?.frames.at(-1)).toMatchObject({ dx: -958, dy: 0 });
      return t?.period;
    });
    expect(loops).toEqual([300_000, 190_000, 120_000, 80_000]);
    // The shards bob two units, each group on its own beat.
    const hangs = ['hang hang1', 'hang hang2', 'hang hang3'].map((c) => track(c));
    for (const t of hangs) expect(t?.frames.map((f) => f.dy)).toEqual([0, 2]);
    expect(new Set(hangs.map((t) => `${t?.period} ${t?.phase}`)).size).toBe(3);
    // The grain shows at five spots in turn, the glint over two pieces.
    const spots = (cls: string) =>
      new Set(
        track(cls)
          ?.frames.filter((f) => f.visible === true)
          .map((f) => `${f.dx} ${f.dy}`),
      ).size;
    expect(spots('fall s')).toBe(5);
    expect(spots('glint g')).toBe(2);
    // The glint starts hidden; nothing moves by a fraction of a unit.
    expect(svg).toMatch(/<rect [^>]*class="glint g" visibility="hidden"/);
    for (const p of parts) {
      for (const f of p.track?.frames ?? []) {
        expect(Number.isInteger(f.dx) && Number.isInteger(f.dy), p.cls ?? '').toBe(true);
      }
    }
    // The page's own CSS motion stops under reduced motion and while the tab is hidden.
    const style = stripComments(read('style.css'));
    expect(style).toMatch(
      /@media \(prefers-reduced-motion: reduce\) \{\s*\*,\s*\*::before,\s*\*::after \{\s*animation: none !important;/,
    );
    expect(style).toMatch(
      /\.away \*,\s*\.away \*::before,\s*\.away \*::after \{\s*animation-play-state: paused !important;/,
    );
  });

  it('text on it is hollow-deep, which fails only on the rim’s colours, so it sits on a hollow-light plate', () => {
    const ink = token('hollow-deep');
    const plate = token('hollow-light');
    // Every text style that sits on the ground is hollow-deep: the brand (Silkscreen 24/24, Tiny5
    // 16/24), the h1 (Silkscreen 24/32), the h2 and column heads (Silkscreen 16/24), the empty
    // columns (Tiny5 16/24). 4.5:1 for all of them, the 24 px ones included.
    const style = stripComments(read('style.css'));
    expect(/:root \{[^}]*\n {2}color: var\(--hollow-deep\);/.exec(style)).not.toBeNull();
    const table = [...fills.values()].map((name) => [name, contrast(ink, token(name))] as const);
    const fails = table.filter(([, ratio]) => ratio < 4.5).map(([name]) => name);
    // The rock rim and its shadow, the shards' tips, the stones and the sparkglass's foot.
    expect(fails.sort()).toEqual(['hollow-below', 'hollow-deep']);
    for (const [name, ratio] of table) {
      if (!fails.includes(name)) expect(ratio, name).toBeGreaterThanOrEqual(4.5);
    }
    // The plate: text on it passes whatever is behind it.
    expect(contrast(ink, plate)).toBeGreaterThanOrEqual(7);
    const rule = /\n\.plate \{([^}]*)\}/.exec(style)?.[1] ?? '';
    expect(rule).toContain('background: var(--hollow-light)');
    expect(rule).toMatch(/-4px 0 0 var\(--hollow-light\),\s*4px 0 0 var\(--hollow-light\)/);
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

  it('puts the ground into every page as markup, the first thing in the body', () => {
    const scene = readFileSync(SCENE, 'utf8')
      .replace(/^<!--[^]*?-->\s*/, '')
      .trim();
    for (const page of ['index.html', 'login.html', 'unconfigured.html']) {
      const html = readFileSync(join(outDir, page), 'utf8');
      expect(html, page).toMatch(/<body>\s*<div class="ground" aria-hidden="true">/);
      expect(html.split(scene), page).toHaveLength(2);
      expect(html, page).not.toContain('<!-- the ground -->');
    }
    expect(files().filter((f) => /\.(svg|png|gif|jpe?g|webp)$/.test(f))).toEqual([]);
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
        expect(page.body).toMatch(/<body>\s*<div class="ground" aria-hidden="true">/);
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
