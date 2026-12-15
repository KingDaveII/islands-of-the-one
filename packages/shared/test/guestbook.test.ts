import { describe, expect, it } from 'vitest';
import guestbookJson from '../data/script/guestbook.json' with { type: 'json' };
import {
  checkContent,
  fadedCombinations,
  fadedPlotEntry,
  GUESTBOOK,
  GUESTBOOK_MAX_CHARS,
  GUESTBOOK_MAX_LINES,
  isDrawable,
  isSafe,
  ITEMS,
  PLOT_KINDS,
  plotLabel,
  slotsIn,
  validateGuestbookData,
  WORDS,
  youthEntry,
  type ScriptRefs,
} from '../src/index.js';
import { BANNED } from './banned.js';

/**
 * The guestbook's system entries as data (docs/design/content.md "Guestbook
 * pools", docs/tasks/content-pipeline.md CP4): data/script/guestbook.json as
 * shipped, LORE's §14.30 entry as combination 1-1, every combination against
 * the 360-character cap, the island Name through the safe-letters filter, and
 * what the validator refuses.
 */
const problemsOf = (data: unknown, refs?: ScriptRefs): string[] => {
  const result = validateGuestbookData(data, refs);
  return result.ok ? [] : result.problems;
};
/** guestbook.json with one faded field replaced. */
const withFaded = (field: string, value: unknown): unknown => ({ ...guestbookJson, faded: { ...guestbookJson.faded, [field]: value } });
/** Old Letters by alphabet position (1 = aleph), so no run is spelled out here. */
const letter = (position: number): string => String.fromCodePoint(0x5d0 + position - 1);

describe('data/script/guestbook.json', () => {
  it('validates, through the content registry too', () => {
    expect(validateGuestbookData(guestbookJson)).toEqual({ ok: true, data: GUESTBOOK });
    expect(checkContent(new Map([['script/guestbook.json', guestbookJson]]))).toEqual([{ file: 'script/guestbook.json', problems: [] }]);
  });

  it("holds LORE's pools as the book has them: three keeping and three waiting lines, two thanks lines, twelve Youth entries", () => {
    expect(GUESTBOOK.faded.keeping).toHaveLength(3);
    expect(GUESTBOOK.faded.waiting).toHaveLength(3);
    expect(GUESTBOOK.youth.entries).toHaveLength(12);
    // Entries 7 and 12 hint at earlier Tellings: never among an account's first three generic slots (GAME DESIGN 2026-12-09).
    expect(GUESTBOOK.youth.entries.map((e) => e.earliestSlot)).toEqual([1, 1, 1, 1, 1, 1, 4, 1, 1, 1, 1, 4]);
  });

  it("the Old field's entry of Lore §14.30 is combination 1-1, in the owner's book", () => {
    const plot = { id: 'plot-2', kind: 'field', virtue: 'yashan' };
    const entry = fadedPlotEntry({ kind: 'field', virtue: 'yashan', keeping: 0, waiting: 0, book: 'own', label: plotLabel(plot, [plot]) });
    expect(`${entry.body} ${entry.signature}`).toBe(
      "I was an old field. I kept my name warm by saying it. It helped, a little. Everyone I was waiting for had gone quiet, and the quiet had edges. I'd like to thank whoever came back. - the one who was the Old field",
    );
    // A plot with no Virtue: "I was {a|an} {ground}.", and it signs Field.
    const bare = { id: 'plot-1', kind: 'field', virtue: null };
    expect(fadedPlotEntry({ kind: 'field', virtue: null, keeping: 2, waiting: 2, book: 'own', label: plotLabel(bare, [bare]) })).toEqual({
      body: "I was a field. I counted my own rows in the dark. Most of them held. The haze came in the way a tide does, slowly, and nobody told me to leave. I'd like to thank whoever came back.",
      signature: '- the one who was the Field',
    });
  });

  it('the bare opening takes its article from the Ground: "a" before every Ground there is, "an" before a vowel (#347)', () => {
    expect(GUESTBOOK.faded.openingBare.text).toBe('I was {a|an} {ground}.');
    const bare = { virtue: null, keeping: 0, waiting: 0, book: 'own' } as const;
    // No Ground starts with a vowel today, so each one reads "I was a ...", as it did before the article was a choice.
    expect(PLOT_KINDS.length).toBeGreaterThan(0);
    for (const kind of PLOT_KINDS) {
      const { body } = fadedPlotEntry({ ...bare, kind: kind.id, label: kind.name });
      expect(body.startsWith(`I was a ${kind.name.toLowerCase()}. `), kind.id).toBe(true);
    }
    // A Ground that does (a fixture: none is planned) reads "an", bare and with an epithet that starts with a consonant.
    const refs: ScriptRefs = { items: ITEMS, words: [{ id: 'yashan', epithet: 'Old' }, { id: 'tov', epithet: 'Good' }], plotKinds: [{ id: 'orchard', name: 'Orchard' }] };
    expect(fadedPlotEntry({ ...bare, kind: 'orchard', label: 'Orchard' }, GUESTBOOK, refs).body.startsWith('I was an orchard. ')).toBe(true);
    expect(fadedPlotEntry({ ...bare, kind: 'orchard', virtue: 'tov', label: 'Good orchard' }, GUESTBOOK, refs).body.startsWith('I was a good orchard. ')).toBe(true);
    expect(problemsOf(guestbookJson, refs)).toEqual([]);
  });

  it("the article follows the word after it: the epithet where there is one, else the Ground's name (Lore §4.5, §14.30; #364)", () => {
    // LORE's ruling: with an epithet the article goes by the epithet, so only "old" takes "an"; without one it goes
    // by the plot kind's name; and {ground} is that name in lower case. Fixture words and kinds, so each case is there.
    const refs: ScriptRefs = {
      items: ITEMS,
      words: [{ id: 'yashan', epithet: 'Old' }, { id: 'shaqet', epithet: 'Quiet' }, { id: 'bare', epithet: null }],
      plotKinds: [{ id: 'field', name: 'Field' }, { id: 'pier', name: 'Pier' }, { id: 'orchard', name: 'Orchard' }, { id: 'ice-house', name: 'Ice House' }],
    };
    const opening = (kind: string, virtue: string | null): string => {
      const { body } = fadedPlotEntry({ kind, virtue, keeping: 0, waiting: 0, book: 'own', label: 'Field' }, GUESTBOOK, refs);
      return body.slice(0, body.indexOf('.') + 1);
    };
    // With an epithet: "an" before "old" whatever the Ground, "a" before any other, also before a Ground that starts with a vowel.
    expect(opening('field', 'yashan')).toBe('I was an old field.');
    expect(opening('pier', 'yashan')).toBe('I was an old pier.');
    expect(opening('orchard', 'yashan')).toBe('I was an old orchard.');
    expect(opening('pier', 'shaqet')).toBe('I was a quiet pier.');
    expect(opening('field', 'shaqet')).toBe('I was a quiet field.');
    expect(opening('orchard', 'shaqet')).toBe('I was a quiet orchard.');
    // Without one: by the Ground's name, in lower case, every word of it.
    expect(opening('field', null)).toBe('I was a field.');
    expect(opening('pier', null)).toBe('I was a pier.');
    expect(opening('orchard', null)).toBe('I was an orchard.');
    expect(opening('ice-house', null)).toBe('I was an ice house.');
    expect(opening('ice-house', 'shaqet')).toBe('I was a quiet ice house.');
    // Every entry the fixture can build opens one of those two ways, and the article always agrees with the next letter.
    for (const { entry } of fadedCombinations(GUESTBOOK, refs)) {
      const [, article, next] = /^I was (an?) (\w)/.exec(entry.body) ?? [];
      expect(article, entry.body).toBe('aeiou'.includes(next ?? '') ? 'an' : 'a');
    }
    // The shipped words and kinds: the same rule, read off the data.
    for (const { choice, entry } of fadedCombinations(GUESTBOOK)) {
      const epithet = WORDS.find((w) => w.id === choice.virtue)?.epithet ?? null;
      const ground = (PLOT_KINDS.find((k) => k.id === choice.kind)?.name ?? '').toLowerCase();
      const after = epithet === null ? ground : `${epithet.toLowerCase()} ${ground}`;
      expect(entry.body.startsWith(`I was ${/^[aeiou]/.test(after) ? 'an' : 'a'} ${after}. `), JSON.stringify(choice)).toBe(true);
    }
  });

  it('builds every combination, and none runs over 360 characters before the signature', () => {
    const all = fadedCombinations(GUESTBOOK);
    const epithets = WORDS.filter((w) => w.epithet !== null).length;
    // Each plot kind bare and with every epithet, 3 keeping x 3 waiting, the owner's book and a neighbour's with and without the Name.
    expect(all).toHaveLength(PLOT_KINDS.length * (1 + epithets) * 3 * 3 * 3);
    for (const { choice, entry } of all) {
      const at = JSON.stringify(choice);
      expect(Array.from(entry.body).length, at).toBeLessThanOrEqual(GUESTBOOK_MAX_CHARS);
      expect(isDrawable(entry.body), at).toBe(true);
      expect(BANNED.test(`${entry.body} ${entry.signature}`), at).toBe(false);
      expect(entry.body, at).not.toMatch(/[֐-׿]/);
    }
    // GAME DESIGN's Visits guessed "about 310" for the longest; with today's words (an Old field, a neighbour's book) it is 242.
    expect(Math.max(...all.map(({ entry }) => entry.body.length))).toBe(242);
    // The 8-line cap (GUESTBOOK_MAX_LINES) needs the guestbook panel's width, which comes with guestbooks in M5; it is checked then.
    expect(GUESTBOOK_MAX_LINES).toBe(8);
  });

  it('every Youth entry, with his signature, is drawable, short, and carries no Old Letters', () => {
    GUESTBOOK.youth.entries.forEach((_, i) => {
      const entry = youthEntry(i);
      expect(entry.signature).toBe('- the Youth');
      expect(Array.from(entry.body).length, `${i}`).toBeLessThanOrEqual(GUESTBOOK_MAX_CHARS);
      // Lore §15.10: "Each is under 100 characters before the signature."
      expect(entry.body.length, `${i}`).toBeLessThan(100);
      expect(isDrawable(`${entry.body} ${entry.signature}`), `${i}`).toBe(true);
      expect(`${entry.body} ${entry.signature}`).not.toMatch(/[֐-׿]/);
      expect(BANNED.test(entry.body), `${i}`).toBe(false);
    });
    expect(youthEntry(0).body).toBe('The tide comes in at the same hour every day. Notice who is glad of it.');
    expect(() => youthEntry(12)).toThrow('youthEntry: no entry 12');
  });

  it("only the neighbour's signature carries Old Letters: the island Name, in a tiles slot", () => {
    const tiles = Object.entries(guestbookJson.slots).filter(([, spec]) => spec.kind === 'tiles').map(([name]) => name);
    expect(tiles).toEqual(['name']);
    const lines = [GUESTBOOK.faded.openingVirtue, GUESTBOOK.faded.openingBare, ...GUESTBOOK.faded.keeping, ...GUESTBOOK.faded.waiting, GUESTBOOK.faded.thanksOwn, GUESTBOOK.faded.thanksNeighbour, GUESTBOOK.faded.signatureOwn, GUESTBOOK.faded.signatureNeighbour];
    expect(lines.filter((l) => slotsIn(l.text).includes('name'))).toEqual([GUESTBOOK.faded.signatureNeighbour]);
  });
});

describe('the island Name in a neighbour\'s book goes through the safe-letters filter', () => {
  const choice = { kind: 'field', virtue: 'yashan', keeping: 0, waiting: 0, label: 'Old field' } as const;

  it('a Name that passes (strict) is pressed into the signature as given', () => {
    const name = 'אמת';
    expect(isSafe(name, { strict: true })).toEqual({ ok: true });
    const entry = fadedPlotEntry({ ...choice, book: 'neighbour', name });
    expect(entry.signature).toBe(`- the one who was the Old field of ${name}`);
    expect(entry.body.endsWith("I'd like to thank whoever is reading this.")).toBe(true);
    expect(isSafe(entry.signature, { strict: true })).toEqual({ ok: true });
  });

  it('a Name that fails the filter, strict, is never shown: the signature stops at the label', () => {
    const yodYod = letter(10) + letter(10);
    expect(isSafe(yodYod, { strict: true })).toEqual({ ok: false, reason: 'strict-pair' });
    expect(fadedPlotEntry({ ...choice, book: 'neighbour', name: `${letter(1)}${yodYod}` }).signature).toBe('- the one who was the Old field');
  });

  it("no Name, or one the reader can't be shown, stops at the label; the owner's book never carries it", () => {
    expect(fadedPlotEntry({ ...choice, book: 'neighbour' }).signature).toBe('- the one who was the Old field');
    expect(fadedPlotEntry({ ...choice, book: 'neighbour', name: null }).signature).toBe('- the one who was the Old field');
    expect(fadedPlotEntry({ ...choice, book: 'neighbour', name: ' ' }).signature).toBe('- the one who was the Old field');
    const own = fadedPlotEntry({ ...choice, book: 'own', name: 'אמת' });
    expect(own.signature).toBe('- the one who was the Old field');
    expect(own.body.endsWith("I'd like to thank whoever came back.")).toBe(true);
  });

  it('a pool index the data has not got is the caller\'s bug', () => {
    expect(() => fadedPlotEntry({ ...choice, book: 'own', keeping: 3 })).toThrow('fadedPlotEntry: no keeping line 3 or waiting line 0');
  });
});

describe('validateGuestbookData refuses an edit that breaks it', () => {
  it('a body over 360 characters, by the lines that build it', () => {
    const long = `${'I waited. '.repeat(30)}Then more.`;
    const problems = problemsOf(withFaded('waiting', [guestbookJson.faded.waiting[0], { who: 'faded', text: long }]));
    expect(problems.length).toBeGreaterThan(0);
    expect(problems[0]).toMatch(/^faded: the field with no Virtue, keeping\[0\], waiting\[1\] and thanksOwn build an entry of \d+ characters, the most is 360 before the signature; don't change the text, flag it to LORE$/);
    const youth = { ...guestbookJson.youth, entries: [...guestbookJson.youth.entries.slice(0, 11), { who: 'youth', text: 'x'.repeat(361), earliestSlot: 1 }] };
    expect(problemsOf({ ...guestbookJson, youth })).toEqual(["youth.entries[11]: 361 characters, the most is 360 before the signature; don't change the text, flag it to LORE"]);
  });

  it('Old Letters typed into a line, a slot the game does not fill there, an undrawable character, the wrong speaker', () => {
    expect(problemsOf(withFaded('thanksOwn', { who: 'faded', text: 'Thanks, אמת.' }))).toEqual([
      'faded.thanksOwn: Old Letters are typed into the text; they are drawn from the letter sheet: MAIN gives the line a slot of kind tiles for them (lead-dev)',
    ]);
    expect(problemsOf(withFaded('signatureOwn', { who: 'faded', text: '- the one who was the {label} of {name}' }))).toEqual([
      "faded.signatureOwn: the game doesn't fill {name} in this line (it fills {label} here); take it out, or ask MAIN to fill it here (lead-dev)",
    ]);
    expect(problemsOf(withFaded('keeping', [{ who: 'faded', text: 'I kept ☃.' }]))).toEqual(['faded.keeping[0]: the fonts can\'t draw "☃"; don\'t change the text, flag it to LORE']);
    expect(problemsOf(withFaded('openingBare', { who: 'youth', text: 'I was {a|an} {ground}.' }))).toEqual(['faded.openingBare: who must be one of faded']);
  });

  it('a missing line or pool, an unknown field, slots that are not the code\'s', () => {
    const rest = Object.fromEntries(Object.entries(guestbookJson.faded).filter(([field]) => field !== 'thanksNeighbour'));
    expect(problemsOf({ ...guestbookJson, faded: rest, more: 1 })).toEqual([
      'unknown field(s) more',
      "faded.thanksNeighbour: missing: the entry is built from it; LORE's text goes back in, word for word",
    ]);
    expect(problemsOf(withFaded('keeping', []))).toEqual(['faded.keeping: must be a non-empty list of lines { who, text }']);
    expect(problemsOf(withFaded('farewell', { who: 'faded', text: 'Bye.' }))).toEqual(['faded: unknown field(s) farewell; a new line is a code change first, MAIN adds it (lead-dev)']);
    expect(problemsOf({ ...guestbookJson, slots: { ...guestbookJson.slots, ground: { kind: 'epithet' }, mood: { kind: 'count' } } })).toEqual([
      'slots.ground: must be { "kind": "ground" }',
      'slots.mood: the game fills no slot of this name in a guestbook; a new slot is a code change first, MAIN adds it (lead-dev)',
    ]);
  });

  it("earliestSlot: a whole number within the bank, and the first slots can always be filled", () => {
    const entries = (slots: readonly unknown[]): unknown => ({ ...guestbookJson, youth: { ...guestbookJson.youth, entries: guestbookJson.youth.entries.map((e, i) => ({ ...e, earliestSlot: slots[i] })) } });
    expect(problemsOf(entries([0, 1, 1, 1, 1, 1, 4, 1, 1, 1, 1, 13]))).toEqual([
      'youth.entries[0]: earliestSlot must be a whole number from 1 to 12 (the entries in the bank); GAME DESIGN sets it (game-designer)',
      'youth.entries[11]: earliestSlot must be a whole number from 1 to 12 (the entries in the bank); GAME DESIGN sets it (game-designer)',
    ]);
    expect(problemsOf(entries([1, 1, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4]))).toEqual(["youth.entries: only 2 entries may fill the first 3 generic slots; GAME DESIGN lowers an earliestSlot (game-designer)"]);
    expect(problemsOf(entries([1, 1, 1, 4, 4, 4, 4, 4, 4, 4, 4, 4]))).toEqual([]);
  });

  it('a Ground or an epithet the fonts cannot draw fails the lines that name them, by the value', () => {
    const refs: ScriptRefs = { items: ITEMS, words: [{ id: 'yashan', epithet: 'Old ☃' }], plotKinds: [{ id: 'field', name: 'Field ✦' }] };
    expect(problemsOf(guestbookJson, refs)).toEqual([
      'faded.openingVirtue: {epithet} can be "old ☃", and the fonts can\'t draw "☃"; don\'t change the text, flag it to LORE',
      'faded.openingVirtue: {ground} can be "field ✦", and the fonts can\'t draw "✦"; don\'t change the text, flag it to LORE',
      'faded.openingBare: {ground} can be "field ✦", and the fonts can\'t draw "✦"; don\'t change the text, flag it to LORE',
      'faded.signatureOwn: {label} can be "Field ✦", and the fonts can\'t draw "✦"; don\'t change the text, flag it to LORE',
      'faded.signatureOwn: {label} can be "Old ☃ field ✦", and the fonts can\'t draw "☃"; don\'t change the text, flag it to LORE',
      'faded.signatureNeighbour: {label} can be "Field ✦", and the fonts can\'t draw "✦"; don\'t change the text, flag it to LORE',
      'faded.signatureNeighbour: {label} can be "Old ☃ field ✦", and the fonts can\'t draw "☃"; don\'t change the text, flag it to LORE',
    ]);
  });
});
