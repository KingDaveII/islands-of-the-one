import { describe, expect, it } from 'vitest';
import awayJson from '../data/script/away.json' with { type: 'json' };
import keshJson from '../data/kesh.json' with { type: 'json' };
import safeLettersJson from '../data/safe-letters.json' with { type: 'json' };
import {
  AWAY_SCRIPT_LINES,
  chargeWords,
  duration,
  fillLine,
  HOUR_MS,
  isDrawable,
  isSafe,
  itemCount,
  ITEMS,
  keshData,
  lettersFromPositions,
  MET,
  parseScriptLine,
  PLOT_KINDS,
  pluralItemName,
  SKILL_NAMES,
  SLOT_KIND_IDS,
  slotsIn,
  SPEAKER_IDS,
  TIDE_MS,
  validateAwayScript,
  validateKeshData,
  validateScriptData,
  WORDS,
  type ScriptLine,
  type ScriptRefs,
} from '../src/index.js';
import { BANNED } from './banned.js';

/**
 * Script lines with slots (docs/design/content.md "Script lines",
 * docs/tasks/content-pipeline.md CP2): `fillLine` and each slot kind, the
 * article, what the validator refuses (an unknown slot, a slot the file
 * doesn't declare, a slot the game doesn't fill in that line, a value the
 * fonts can't draw), data/script/away.json as shipped, and Kesh's lines on
 * the shared parser.
 */
const line = (text: string, slots: ScriptLine['slots'] = {}): ScriptLine => ({ who: 'ui', text, slots });
/** A script file with one line, `only`, and these slots. */
const file = (text: string, slots: Record<string, unknown> = {}, more: Record<string, unknown> = {}): unknown => ({ slots, lines: { only: { who: 'ui', text }, ...more } });
const problemsOf = (data: unknown, format: Parameters<typeof validateScriptData>[1] = {}): string[] => {
  const result = validateScriptData(data, format);
  return result.ok ? [] : result.problems;
};

describe('fillLine', () => {
  it('fills each slot the way its kind says', () => {
    expect(fillLine(line('Away {duration}.', { duration: { kind: 'duration' } }), { duration: TIDE_MS + 3 * HOUR_MS })).toBe('Away 1 tide and 3 hours.');
    expect(fillLine(line('{n} of {max}', { n: { kind: 'count' }, max: { kind: 'count', max: 200 } }), { n: 7, max: 200 })).toBe('7 of 200');
    expect(fillLine(line('A {thing}.', { thing: { kind: 'item' } }), { thing: 'twisted-log' })).toBe(`A ${ITEMS.find((i) => i.id === 'twisted-log')?.name}.`);
    expect(fillLine(line('Store: {items} full.', { items: { kind: 'items' } }), { items: 'twisted-log' })).toBe('Store: twisted logs full.');
    const made = line('{made}', { made: { kind: 'item-count' } });
    for (const item of ITEMS) for (const quantity of [1, 2, 40]) expect(fillLine(made, { made: { itemId: item.id, quantity } })).toBe(itemCount(item.id, quantity));
    for (const item of ITEMS) expect(fillLine(line('{items}', { items: { kind: 'items' } }), { items: item.id })).toBe(pluralItemName(item.id));
    expect(fillLine(line('{skill} {level}.', { skill: { kind: 'skill' }, level: { kind: 'count' } }), { skill: 'mining', level: 2 })).toBe(`${SKILL_NAMES.mining} 2.`);
    expect(fillLine(line('{epithet} field', { epithet: { kind: 'epithet' } }), { epithet: 'yashan' })).toBe('Old field');
    expect(fillLine(line('Writ: {charge} left', { charge: { kind: 'charge' } }), { charge: chargeWords(4 * TIDE_MS) })).toBe('Writ: about four days left');
    expect(fillLine(line('{label}: ready', { label: { kind: 'line', of: ['fieldOne'] } }), { label: 'Field' })).toBe('Field: ready');
    expect(fillLine(line('Your Writ reads {reading}.', { reading: { kind: 'tiles' } }), { reading: MET })).toBe(`Your Writ reads ${MET}.`);
    // The guestbook's kinds (CP4): an epithet and a plot kind as they read inside a sentence, and a plot's label as given.
    const opening = line('I was {a|an} {epithet} {ground}.', { epithet: { kind: 'epithet-lower' }, ground: { kind: 'ground' } });
    expect(fillLine(opening, { epithet: 'yashan', ground: 'field' })).toBe('I was an old field.');
    expect(fillLine(line('- the one who was the {label}', { label: { kind: 'label' } }), { label: 'Field 2' })).toBe('- the one who was the Field 2');
    // With other refs, a plot kind nothing knows is drawn as its id.
    expect(fillLine(line('a {ground}', { ground: { kind: 'ground' } }), { ground: 'Orchard' }, { items: ITEMS, words: WORDS, plotKinds: [] })).toBe('a orchard');
  });

  it('runs a tiles value through the safe-letters filter: a run it refuses throws and is never written, in any slot of that kind', () => {
    // The banned runs are read from the filter's own data, as alphabet positions: they are never spelled here.
    const reading = line('Your Writ reads {reading}.', { reading: { kind: 'tiles' } });
    const reversed = (s: string): string => Array.from(s).reverse().join('');
    const runs = safeLettersJson.hebrew.runs.map(lettersFromPositions);
    expect(runs.length).toBeGreaterThan(0);
    for (const run of runs) {
      const padded = `${lettersFromPositions([0])}${run}${lettersFromPositions([12])}`;
      for (const value of [run, reversed(run), padded, Array.from(run).join(' ')]) {
        let thrown: unknown = null;
        try {
          fillLine(reading, { reading: value });
        } catch (error) {
          thrown = error;
        }
        expect(thrown).toBeInstanceOf(Error);
        const message = thrown instanceof Error ? thrown.message : '';
        expect(message).toBe('fillLine: a tiles value fails the safe-letters filter (name-hebrew)');
        // The refusal does not quote the letters.
        expect(/[\u0590-\u05FF\uFB1D-\uFB4F]/.test(message)).toBe(false);
      }
    }
    // The Latin forms of the same are refused too: a tiles slot takes no way round the filter.
    const latin = safeLettersJson.latin.runs.map((run) => run.map((at) => String.fromCharCode(97 + at)).join(''));
    expect(latin.length).toBeGreaterThan(0);
    for (const value of latin) expect(() => fillLine(reading, { reading: value })).toThrow('fillLine: a tiles value fails the safe-letters filter (name-latin)');
    // The same kind under another slot name, and beside other slots.
    const signature = line('- the one who was the {label}, of {name}', { label: { kind: 'label' }, name: { kind: 'tiles' } });
    for (const run of runs) expect(() => fillLine(signature, { label: 'Old field', name: run })).toThrow('safe-letters filter');
    // Safe letters are written as given. The strict pairs are a Name's rule, kept by whoever takes the Name, not by the fill.
    expect(fillLine(reading, { reading: MET })).toBe(`Your Writ reads ${MET}.`);
    expect(fillLine(signature, { label: 'Old field', name: lettersFromPositions([0, 12, 21]) })).toBe(`- the one who was the Old field, of ${lettersFromPositions([0, 12, 21])}`);
    for (const pair of safeLettersJson.hebrew.strictPairs.map(lettersFromPositions)) expect(fillLine(reading, { reading: pair })).toBe(`Your Writ reads ${pair}.`);
    // Only a tiles slot is filtered by the fill: a value of another kind is the caller's text.
    expect(fillLine(line('{label}', { label: { kind: 'label' } }), { label: 'Field 2' })).toBe('Field 2');
    // A value that is no text writes nothing, as for every kind.
    expect(fillLine(reading, { reading: { itemId: 'twisted-log', quantity: 1 } })).toBe('Your Writ reads .');
  });

  it('draws an id nothing knows as itself, the way itemCount does, and never refuses it', () => {
    expect(fillLine(line('{made}', { made: { kind: 'item-count' } }), { made: { itemId: 'salt-reed', quantity: 3 } })).toBe(itemCount('salt-reed', 3));
    expect(fillLine(line('{skill}', { skill: { kind: 'skill' } }), { skill: 'Woodcutting' })).toBe('Woodcutting');
    expect(fillLine(line('{epithet}', { epithet: { kind: 'epithet' } }), { epithet: 'adamah' })).toBe('');
  });

  it('a line without slots is its text; a value nobody asked for is ignored; the same slot twice is filled twice', () => {
    expect(fillLine({ who: 'toast', text: 'Pack full.' })).toBe('Pack full.');
    expect(fillLine({ who: 'toast', text: 'Pack full.' }, { duration: 5 })).toBe('Pack full.');
    expect(fillLine(line('{n}, {n}', { n: { kind: 'count' } }), { n: 3 })).toBe('3, 3');
  });

  it('throws on a slot without a value or a declaration, naming the slot: a hole in a line is the caller\'s bug', () => {
    expect(() => fillLine(line('Away {duration}.', { duration: { kind: 'duration' } }))).toThrow('fillLine: no value for {duration} in "Away {duration}."');
    expect(() => fillLine({ who: 'ui', text: 'Away {duration}.' }, { duration: 5 })).toThrow('fillLine: no declared slot for {duration}');
  });

  it('{a|an}: "an" before a vowel, "a" before a consonant, read from what follows once the slots are filled', () => {
    const found = line('You found {a|an} {thing}.', { thing: { kind: 'line', of: [] } });
    expect(fillLine(found, { thing: 'eel' })).toBe('You found an eel.');
    expect(fillLine(found, { thing: 'sliver' })).toBe('You found a sliver.');
    expect(fillLine(found, { thing: 'Old field' })).toBe('You found an Old field.');
    expect(fillLine({ who: 'sign', text: '{A|An} oar. {A|An} sail. {a|an}  urn, {a|an} 8.' })).toBe('An oar. A sail. an  urn, a 8.');
    // It needs no declaration and is no slot.
    expect(slotsIn('{A|An} {thing} for {a|an} {thing} and {n}')).toEqual(['thing', 'n']);
    expect(problemsOf(file('{A|An} oar for {a|an} sail.'))).toEqual([]);
  });

  it('duration: LORE\'s words (the away card\'s own tests have the rest)', () => {
    expect(duration(40 * 60_000)).toBe('40 minutes');
    expect(duration(2 * TIDE_MS + HOUR_MS)).toBe('2 tides and 1 hour');
  });
});

describe('validateScriptData', () => {
  it('passes a file of lines with declared slots, and hands back each line with the slots it uses', () => {
    const result = validateScriptData(file('Away {duration}.', { duration: { kind: 'duration' }, n: { kind: 'count', max: 9 } }, { plain: { who: 'hint', text: 'Rest.' } }));
    expect(result).toEqual({
      ok: true,
      data: {
        slots: { duration: { kind: 'duration' }, n: { kind: 'count', max: 9 } },
        lines: { only: { who: 'ui', text: 'Away {duration}.', slots: { duration: { kind: 'duration' } } }, plain: { who: 'hint', text: 'Rest.' } },
      },
    });
  });

  it('refuses an unknown slot: braces that are no slot, and a slot kind the code does not have', () => {
    expect(problemsOf(file('Take {a|the} oar, {}, {two words} and {Big}.'))).toEqual([
      "lines.only: {a|the} is no slot; a slot is a name in braces, {duration}, and {a|an} is the one choice between words; don't change the text, flag it to LORE",
      "lines.only: {} is no slot; a slot is a name in braces, {duration}, and {a|an} is the one choice between words; don't change the text, flag it to LORE",
      "lines.only: {two words} is no slot; a slot is a name in braces, {duration}, and {a|an} is the one choice between words; don't change the text, flag it to LORE",
      "lines.only: {Big} is no slot; a slot is a name in braces, {duration}, and {a|an} is the one choice between words; don't change the text, flag it to LORE",
    ]);
    expect(problemsOf(file('Half {open and shut} here'))).toHaveLength(1);
    expect(problemsOf(file('Half {open'))[0]).toMatch(/^lines\.only: a "\{" without its pair; /);
    expect(problemsOf(file('Half shut}'))[0]).toMatch(/^lines\.only: a "\}" without its pair; /);
    expect(problemsOf(file('In {mood}.', { mood: { kind: 'feeling' } }))).toEqual([
      `slots.mood: unknown slot kind "feeling"; the kinds are ${SLOT_KIND_IDS.join(', ')}; a new kind is a code change, MAIN adds it in packages/shared/src/script.ts (lead-dev)`,
      "lines.only: {mood} is a slot this file doesn't declare (it declares none); use a declared slot, or ask MAIN for a new one (lead-dev)",
    ]);
  });

  it('refuses a slot the file does not declare, and one the game does not fill in that line', () => {
    expect(problemsOf(file('Away {days}.', { duration: { kind: 'duration' } }))).toEqual([
      "lines.only: {days} is a slot this file doesn't declare (it declares {duration}); use a declared slot, or ask MAIN for a new one (lead-dev)",
    ]);
    const slots = { duration: { kind: 'duration' }, n: { kind: 'count' } };
    expect(problemsOf(file('Away {duration}, {n} times.', slots), { lines: { only: ['duration'] } })).toEqual([
      "lines.only: the game doesn't fill {n} in this line (it fills {duration} here); take it out, or ask MAIN to fill it here (lead-dev)",
    ]);
    expect(problemsOf(file('Away {duration}, {n} times.', slots), { lines: { only: ['duration', 'n'] } })).toEqual([]);
    // Without the game's list, every declared slot may be used.
    expect(problemsOf(file('Away {duration}, {n} times.', slots))).toEqual([]);
  });

  it('refuses a slot filled with a value the fonts cannot draw, by the value and the character, and never changes it', () => {
    const refs: ScriptRefs = {
      items: [
        { id: 'ash-salt', name: 'Ash ☃ Salt', plural: 'ash ☃ salt' },
        { id: 'grey-seeds', name: 'Grey Seeds', plural: 'grey seeds' },
      ],
      words: [
        { id: 'yashan', epithet: 'Old' },
        { id: 'ram', epithet: 'High†' },
        { id: 'adamah', epithet: null },
      ],
      plotKinds: PLOT_KINDS,
    };
    const slots = { thing: { kind: 'item' }, made: { kind: 'item-count' }, items: { kind: 'items' }, epithet: { kind: 'epithet' } };
    expect(problemsOf(file('{thing}', slots), { refs })).toEqual(['lines.only: {thing} can be "Ash ☃ Salt", and the fonts can\'t draw "☃"; don\'t change the text, flag it to LORE']);
    expect(problemsOf(file('{made}', slots), { refs })).toEqual(['lines.only: {made} can be "1 ash ☃ salt", and the fonts can\'t draw "☃"; don\'t change the text, flag it to LORE']);
    expect(problemsOf(file('{items}', slots), { refs })).toEqual(['lines.only: {items} can be "ash ☃ salt", and the fonts can\'t draw "☃"; don\'t change the text, flag it to LORE']);
    expect(problemsOf(file('{epithet} field', slots), { refs })).toEqual(['lines.only: {epithet} can be "High†", and the fonts can\'t draw "†"; don\'t change the text, flag it to LORE']);
    // The same lines pass with items and words the fonts can draw (the shipped ones).
    for (const text of ['{thing}', '{made}', '{items}', '{epithet} field']) expect(problemsOf(file(text, slots)), text).toEqual([]);
    // A label inside a longer line: every line the slot lists is tried.
    const label = { label: { kind: 'line', of: ['fine', 'odd'] } };
    expect(problemsOf(file('{label}: ready', label, { fine: { who: 'ui', text: 'Field' }, odd: { who: 'ui', text: 'Fjord ☃' } }))).toEqual([
      'lines.only: {label} can be "Fjord ☃", and the fonts can\'t draw "☃"; don\'t change the text, flag it to LORE',
      'lines.odd: the fonts can\'t draw "☃"; don\'t change the text, flag it to LORE',
    ]);
  });

  it('refuses text the fonts cannot draw, and Old Letters typed into a line (they belong in a tiles slot)', () => {
    expect(problemsOf(file('A ☃ star'))).toEqual(['lines.only: the fonts can\'t draw "☃"; don\'t change the text, flag it to LORE']);
    expect(problemsOf(file(`Your Writ reads ${MET}.`))).toEqual([
      'lines.only: Old Letters are typed into the text; they are drawn from the letter sheet: MAIN gives the line a slot of kind tiles for them (lead-dev)',
    ]);
    expect(problemsOf(file('Your Writ reads {reading}.', { reading: { kind: 'tiles' } }))).toEqual([]);
  });

  it('checks the declarations: names, max only on a count, of only and always on a line slot, naming lines without slots', () => {
    expect(
      problemsOf({
        slots: {
          Bad: { kind: 'count' },
          big: { kind: 'duration', max: 3 },
          none: { kind: 'count', max: 0 },
          bare: { kind: 'line' },
          extra: { kind: 'count', of: ['only'], colour: 1 },
          gone: { kind: 'line', of: ['nowhere', 'nested'] },
          flat: 'count',
        },
        lines: { only: { who: 'ui', text: 'Fine.' }, nested: { who: 'ui', text: '{big} later' } },
        more: 1,
      }),
    ).toEqual([
      'unknown field(s) more',
      'slots.Bad: a slot name is a lowercase letter, then letters and digits',
      'slots.big: only a count has a max',
      'slots.none: max must be a positive whole number',
      'slots.bare: a slot of kind line lists the lines it can hold: of, a non-empty list of line ids',
      'slots.extra: unknown field(s) colour',
      'slots.extra: only a slot of kind line has of',
      'slots.flat: must be { kind }',
      'slots.gone: of names "nowhere", which is no line of this file',
      'slots.gone: of names "nested", a line with slots of its own; a line put inside another carries none',
    ]);
  });

  it('checks the lines: an object of them, their ids, their speakers, their fields, and with the game\'s list exactly its lines', () => {
    expect(validateScriptData(null)).toEqual({ ok: false, problems: ['expected an object'] });
    expect(problemsOf({ lines: [] })).toEqual(['lines: must be a non-empty object: each line id with { who, text }']);
    expect(problemsOf({ slots: [], lines: { 'bad-id': { who: 'cook', text: '', mood: 1 }, flat: 'Hello.' } })).toEqual([
      'slots: must be an object: each slot name with { kind }',
      'lines.bad-id: a line id is a lowercase letter, then letters and digits (writDark)',
      'lines.bad-id: unknown field(s) mood',
      `lines.bad-id: who must be one of ${SPEAKER_IDS.join(', ')}`,
      'lines.bad-id: text must be a non-empty string',
      'lines.flat: not an object',
    ]);
    expect(SPEAKER_IDS).toEqual(['narrator', 'hint', 'kesh', 'tooltip', 'toast', 'sign', 'ui', 'youth', 'faded']);
    expect(problemsOf(file('Fine.', {}, { stray: { who: 'ui', text: 'Also fine.' } }), { lines: { only: [], title: [] } })).toEqual([
      'lines.stray: the game shows no line of this name; a new line is a code change first, MAIN adds it (lead-dev)',
      "lines.title: missing: the game shows this line; LORE's or GAME DESIGN's text goes back in, word for word",
    ]);
  });
});

describe('data/script/away.json', () => {
  const result = validateAwayScript(awayJson);
  if (!result.ok) throw new Error(result.problems.join('\n'));
  const script = result.data;

  it('validates, and holds exactly the lines the game shows, each using only slots the game fills there', () => {
    expect(Object.keys(script.lines).sort()).toEqual(Object.keys(AWAY_SCRIPT_LINES).sort());
    for (const [id, text] of Object.entries(script.lines)) {
      const filled: readonly string[] = AWAY_SCRIPT_LINES[id as keyof typeof AWAY_SCRIPT_LINES];
      for (const slot of slotsIn(text.text)) expect(filled, `${id} {${slot}}`).toContain(slot);
    }
    // Every declared slot is used by some line.
    const used = new Set(Object.values(script.lines).flatMap((l) => slotsIn(l.text)));
    expect(Object.keys(script.slots).filter((name) => !used.has(name))).toEqual([]);
  });

  it('every line is drawable as written, carries no Old Letters and no banned name', () => {
    for (const [id, l] of Object.entries(script.lines)) {
      expect(isDrawable(l.text.replace(/\{[^{}]*\}/g, '')), id).toBe(true);
      expect(/[\u0590-\u05FF]/.test(l.text), id).toBe(false);
      expect(BANNED.test(l.text), id).toBe(false);
    }
  });

  it('the one run of Old Letters a line is filled with, the Writ\'s dark reading, passes the safe-letters filter (strict too)', () => {
    const tiles = Object.entries(script.slots).filter(([, spec]) => spec.kind === 'tiles').map(([name]) => name);
    expect(tiles).toEqual(['reading']);
    expect(Object.entries(AWAY_SCRIPT_LINES).filter(([, filled]) => (filled as readonly string[]).includes('reading')).map(([id]) => id)).toEqual(['toastWritDark']);
    expect(isSafe(MET)).toEqual({ ok: true });
    expect(isSafe(MET, { strict: true })).toEqual({ ok: true });
    const dark = script.lines.toastWritDark;
    if (!dark) throw new Error('no toastWritDark');
    const filled = fillLine(dark, { reading: MET });
    expect(filled).toBe(`Your Writ reads ${MET}.`);
    expect(isSafe(filled, { strict: true })).toEqual({ ok: true });
  });

  it('refuses an edit that breaks it: a slot the game does not fill in that line, a missing line, an undrawable character', () => {
    const edit = (id: string, text: string): unknown => ({ ...awayJson, lines: { ...awayJson.lines, [id]: { who: 'ui', text } } });
    expect(validateAwayScript(edit('title', 'Away {duration}'))).toEqual({
      ok: false,
      problems: ["lines.title: the game doesn't fill {duration} in this line (it fills none here); take it out, or ask MAIN to fill it here (lead-dev)"],
    });
    expect(validateAwayScript(edit('writDark', 'Writ: dark for {duration} ☃'))).toEqual({
      ok: false,
      problems: ['lines.writDark: the fonts can\'t draw "☃"; don\'t change the text, flag it to LORE'],
    });
    const rest = Object.fromEntries(Object.entries(awayJson.lines).filter(([id]) => id !== 'more'));
    expect(validateAwayScript({ ...awayJson, lines: rest })).toEqual({
      ok: false,
      problems: ["lines.more: missing: the game shows this line; LORE's or GAME DESIGN's text goes back in, word for word"],
    });
    // An item the fonts can't draw fails the lines that name items, by the value.
    const refs: ScriptRefs = { items: [{ id: 'ash-salt', name: 'Ash ☃', plural: 'ash ☃' }], words: WORDS, plotKinds: PLOT_KINDS };
    const bad = validateAwayScript(awayJson, refs);
    expect(bad.ok ? [] : bad.problems).toEqual([
      'lines.made: {made} can be "1 ash ☃", and the fonts can\'t draw "☃"; don\'t change the text, flag it to LORE',
      'lines.toastStoreFull: {items} can be "ash ☃", and the fonts can\'t draw "☃"; don\'t change the text, flag it to LORE',
    ]);
  });
});

describe("Kesh's lines on the shared parser", () => {
  const base = Object.fromEntries(Object.entries(keshJson).filter(([k]) => k !== '$comment'));
  const withLine = (entry: unknown): string[] => {
    const result = validateKeshData({ ...base, afterFirstFeeding: [entry] });
    return result.ok ? [] : result.problems;
  };

  it('kesh.json validates as before: the same data, lines of { who, text } and his own fields, no slots', () => {
    expect(validateKeshData(keshJson)).toEqual({ ok: true, data: keshData });
    expect(keshData.afterFirstFeeding).toEqual([
      { who: 'kesh', text: '"There. Now it\'ll hold while you\'re gone. Two days, give or take. After that it starts forgetting the edges first."' },
    ]);
    expect(keshData.tideSliver[0]).toMatchObject({ who: 'kesh', toss: 'sliver', m2Scaffold: true });
    for (const l of [...keshData.afterNaming, ...keshData.topics.flatMap((t) => t.lines)]) expect(Object.keys(l).filter((k) => !['who', 'text', 'toss', 'only', 'm2Scaffold'].includes(k))).toEqual([]);
  });

  it('a Kesh line is refused as before: his three speakers only, his fields only, a text, the fonts', () => {
    expect(withLine({ who: 'kesh', text: 'Fine.' })).toEqual([]);
    expect(withLine({ who: 'toast', text: 'Fine.' })).toEqual(['afterFirstFeeding[0]: who must be one of kesh, narrator, hint']);
    expect(withLine({ who: 'kesh', text: ' ' })).toEqual(['afterFirstFeeding[0]: text must be a non-empty string']);
    expect(withLine({ who: 'kesh', text: 'Fine.', mood: 1 })).toEqual(['afterFirstFeeding[0]: unknown field(s) mood']);
    expect(withLine({ who: 'kesh', text: 'Fine.', only: 'later' })).toEqual(['afterFirstFeeding[0]: only must be one of first-sliver, tide-taken']);
    expect(withLine({ who: 'kesh', text: 'Fine.', m2Scaffold: false })).toEqual(['afterFirstFeeding[0]: m2Scaffold must be true when present']);
    expect(withLine('Fine.')).toEqual(['afterFirstFeeding[0]: not an object']);
    expect(withLine({ who: 'narrator', text: 'A ✦ star' })).toEqual(['afterFirstFeeding[0]: the fonts can\'t draw "✦"; don\'t change the text, flag it to LORE']);
    // His own fields are still checked on a line whose speaker is refused.
    expect(withLine({ who: 'cook', text: 'Fine.', toss: 'net' })).toEqual([
      'afterFirstFeeding[0]: who must be one of kesh, narrator, hint',
      'afterFirstFeeding[0]: toss must be one of sliver, word, seeds',
      'afterFirstFeeding[0]: only Kesh tosses',
    ]);
  });

  it('his lines carry no slots: a slot in one is a slot the file does not declare', () => {
    expect(withLine({ who: 'kesh', text: '"{duration}, give or take."' })).toEqual([
      "afterFirstFeeding[0]: {duration} is a slot this file doesn't declare (it declares none); use a declared slot, or ask MAIN for a new one (lead-dev)",
    ]);
  });

  it('parseScriptLine hands a file its own fields back, as found', () => {
    const problems: string[] = [];
    expect(parseScriptLine({ who: 'sign', text: 'Malkhut', carved: true }, 'signs[0]', problems, { fields: ['carved', 'worn'] })).toEqual({
      line: { who: 'sign', text: 'Malkhut' },
      extra: { carved: true },
    });
    expect(problems).toEqual([]);
  });
});
