import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { awayPinOutputs } from './awayPin.js';

/**
 * The away card's, the sleep screen's and the toasts' text, pinned
 * (docs/tasks/content-pipeline.md, CP2): test/golden/away-text.json was
 * written from away.ts while its lines were still code, and this test has
 * to pass unchanged now that they are data (data/script/away.json). The
 * golden changes only when LORE or GAME DESIGN changes a line, or when a new
 * item ships and gains its own lines (added, none changed: the Glowing Shell,
 * #376), never for a change to the format or to `fillLine`.
 */
describe('the away card, the sleep screen and the toasts: pinned output', () => {
  it('says exactly what it said before its lines moved into data/script/away.json', () => {
    const golden = JSON.parse(readFileSync(new URL('./golden/away-text.json', import.meta.url), 'utf8')) as unknown;
    // Through JSON, as the golden was written: what is compared is the text, byte for byte.
    expect(JSON.parse(JSON.stringify(awayPinOutputs()))).toEqual(golden);
  });
});
