import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { toastGlyphsSheet } from '../src/index.js';

/**
 * The design system's Toast cannot load the shared toast glyph sheet from the repo (a preview must
 * run without it), so its bundle embeds the PNG as a data URI, `TOAST_GLYPHS`. The shared PNG is
 * the one source; that string is the one copy that can go stale. This test fails when the two
 * differ by a byte, and says how to refresh the string
 * (docs/design-system/components/Toast/README.md).
 */
const SHEET_PATH = `packages/shared/assets/${toastGlyphsSheet.image}`;
const BUNDLE_PATH = 'docs/design-system/components/bundle.js';
const PREFIX = 'data:image/png;base64,';

const REFRESH = [
  "To refresh it (docs/design-system/components/Toast/README.md; the bundle is ART DIRECTION's file):",
  `  1. base64 -w0 ${SHEET_PATH}`,
  `  2. prefix the output with ${PREFIX}`,
  `  3. paste the result over the TOAST_GLYPHS string in ${BUNDLE_PATH}`,
].join('\n');

/** What is wrong with the bundle's embedded copy of the sheet, with the refresh steps; null when it equals the PNG. */
function embedProblem(bundle: string, png: Uint8Array): string | null {
  const found = [...bundle.matchAll(/\bTOAST_GLYPHS\s*=\s*(["'])([^"'\n]*)\1/g)];
  const only = found.length === 1 ? found[0] : undefined;
  if (!only) {
    return `${BUNDLE_PATH}: expected one TOAST_GLYPHS = "…" string, found ${found.length}. It must hold ${SHEET_PATH} as a data URI.\n${REFRESH}`;
  }
  const uri = only[2] ?? '';
  const base64 = uri.slice(PREFIX.length);
  if (!uri.startsWith(PREFIX) || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    return `${BUNDLE_PATH}: TOAST_GLYPHS is not a "${PREFIX}…" data URI.\n${REFRESH}`;
  }
  const embedded = Buffer.from(base64, 'base64');
  if (Buffer.compare(embedded, png) === 0) return null;
  const length = Math.min(embedded.length, png.length);
  let at = 0;
  while (at < length && embedded[at] === png[at]) at += 1;
  return (
    `${BUNDLE_PATH}: TOAST_GLYPHS is stale. It decodes to ${embedded.length} bytes, ${SHEET_PATH} is ` +
    `${png.length} bytes, and they first differ at byte ${at}.\n${REFRESH}`
  );
}

const uriOf = (bytes: Uint8Array): string => PREFIX + Buffer.from(bytes).toString('base64');

describe("the design system's embedded toast glyph sheet", () => {
  const png = readFileSync(new URL(`../assets/${toastGlyphsSheet.image}`, import.meta.url));

  it('equals the shared PNG byte for byte', () => {
    const bundle = readFileSync(new URL(`../../../${BUNDLE_PATH}`, import.meta.url), 'utf8');
    const problem = embedProblem(bundle, png);
    if (problem !== null) throw new Error(problem);
  });

  it('passes a bundle that embeds the sheet', () => {
    expect(embedProblem(`var TOAST_GLYPHS = "${uriOf(png)}";`, png)).toBeNull();
  });

  it('fails a bundle whose copy differs by one byte, with the refresh steps', () => {
    const changed = Uint8Array.from(png);
    changed[40] = (changed[40] ?? 0) ^ 1;
    const problem = embedProblem(`var TOAST_GLYPHS = "${uriOf(png)}";`, changed);
    expect(problem).toContain('first differ at byte 40');
    expect(problem).toContain(`base64 -w0 ${SHEET_PATH}`);
    expect(problem).toContain(PREFIX);
    expect(problem).toContain('paste the result over the TOAST_GLYPHS string');
  });

  it('fails a bundle with a truncated copy, no copy, or something that is not a PNG data URI', () => {
    expect(embedProblem(`var TOAST_GLYPHS = "${uriOf(png.subarray(0, 300))}";`, png)).toContain(
      'is stale',
    );
    expect(embedProblem('var TOAST_CELLS = {};', png)).toContain('found 0');
    expect(embedProblem('var TOAST_GLYPHS = "toast-glyphs-12px.png";', png)).toContain(
      'is not a "data:image/png;base64,',
    );
  });
});
