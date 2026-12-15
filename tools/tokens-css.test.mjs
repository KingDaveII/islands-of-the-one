/**
 * docs/design-system/tokens.css is generated from tokens.json by make-tokens-css.mjs and both are committed (#365,
 * #384). Nothing else noticed a change to one without the other: this runs ART's script on a copy of tokens.json in a
 * temporary folder (the script writes next to itself) and compares what it makes with the committed file.
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect, it } from 'vitest';

const DESIGN_SYSTEM = join(dirname(fileURLToPath(import.meta.url)), '../docs/design-system');
const box = mkdtempSync(join(tmpdir(), 'iot-tokens-'));
afterAll(() => rmSync(box, { recursive: true, force: true }));

it('docs/design-system/tokens.css is what make-tokens-css.mjs makes from tokens.json', () => {
  for (const file of ['make-tokens-css.mjs', 'tokens.json']) copyFileSync(join(DESIGN_SYSTEM, file), join(box, file));
  const made = spawnSync(process.execPath, [join(box, 'make-tokens-css.mjs')], { encoding: 'utf8' });
  expect(made.status, made.stderr).toBe(0);
  expect(
    readFileSync(join(box, 'tokens.css'), 'utf8'),
    'tokens.css and tokens.json differ: run `node docs/design-system/make-tokens-css.mjs` and commit both (ART)',
  ).toBe(readFileSync(join(DESIGN_SYSTEM, 'tokens.css'), 'utf8'));
});
