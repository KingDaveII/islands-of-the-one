import { isObject, problem, undrawableChars, unknownFields, type ContentResult } from './content-checks.js';
import { PLOT_KINDS } from './holding.js';
import { ITEMS, SKILL_NAMES } from './items.js';
import { isSafe } from './safe-letters.js';
import { WORDS } from './words.js';
import { chargeWords, HOUR_MS } from './writ.js';

/**
 * Script lines (docs/design/content.md, "Script lines"): the one format for a
 * line of text the game shows, and the one function that fills its slots.
 *
 * A line is `{ "who": <speaker>, "text": <string> }`, plus the fields its
 * file allows (Kesh's `toss`, `only`, `m2Scaffold`). The text may carry slots
 * in braces, `{duration}`, which the game fills when it shows the line
 * (`fillLine`), and the article `{a|an}`, which reads the word after it. A
 * script file (`data/script/<scene-or-voice>.json`, `validateScriptData`)
 * declares the slots its lines may use and each one's kind; `kesh.json` keeps
 * its own shape and parses its lines through `parseScriptLine`.
 *
 * Nothing here changes a text: a line the fonts can't draw, or can't draw
 * once a slot is filled, is a problem by name for the line's owner.
 */

/** Who says a line, and how it is drawn. A new voice is one entry here, its style in the client, then data. */
export const SPEAKERS = {
  narrator: "the Narrator: the voice that follows the Kindled, in the talk box's muted style",
  hint: 'a hint: no speaker, what to do next, in the hint style',
  kesh: 'Old Kesh: his speech and his stage directions, in the talk box',
  tooltip: "a thing's tooltip",
  toast: 'a toast: one short line at the edge of the screen',
  sign: 'writing on a sign in the world',
  ui: "the game's own cards, panels and screens: a title, a button, a label, a card's line",
  youth: "the Youth: his entries in a guestbook, in the hand of the Bowl rims",
  faded: "a faded plot: its entry in a guestbook, in sand-light, as if the plot were a person",
} as const;
export type Speaker = keyof typeof SPEAKERS;
export const SPEAKER_IDS = Object.keys(SPEAKERS) as Speaker[];

/**
 * What a slot can hold. `fillLine` writes the value the game gives it the way
 * its kind says; the validator tries every value the kind can take.
 */
export const SLOT_KINDS = {
  count: 'a whole number, in digits ("14"); the declaration may give its largest value, `max`',
  duration: 'a span of time in ms, in LORE\'s words: "40 minutes", "5 hours", "1 tide and 3 hours" (`duration`)',
  item: "an item id: the item's name as items.json has it",
  items: "an item id: the item's plural",
  'item-count': 'an item id and a quantity: "1 twisted log", "18 twisted logs", "14 pale grain"',
  skill: "a skill id: the skill's name",
  epithet: "a word id: that Virtue's epithet (words.json)",
  'epithet-lower': 'a word id: that Virtue\'s epithet in lower case, as it reads before a noun ("old")',
  ground: 'a plot kind id (what a Ground builds, stations.json): its name in lower case, as it reads after an article ("field")',
  label: 'a plot\'s label as the away card writes it (`plotLabel`): "Old field", "Field", "Field 2"',
  tiles: "Old Letters drawn from the letter sheet, never typed in a line: a Name pressed as tiles, the Writ's reading",
  charge: 'the Writ\'s charge in words: "about four days", "less than a day" (`chargeWords`)',
  line: 'the text of another line of the same file (a label inside a longer line); the declaration lists which, `of`',
} as const;
export type SlotKind = keyof typeof SLOT_KINDS;
export const SLOT_KIND_IDS = Object.keys(SLOT_KINDS) as SlotKind[];

/** A file's declaration of one slot. */
export interface SlotSpec {
  kind: SlotKind;
  /** A count's largest value. */
  max?: number;
  /** For kind `line`: the ids of the lines whose text the slot can hold. */
  of?: readonly string[];
}

/** What the game hands `fillLine` for a slot: a number (count, duration), an id or text, or an item with its quantity. */
export type SlotValue = string | number | { itemId: string; quantity: number };

/** A parsed line. `slots` holds the declarations of the slots its text uses, and is absent when it uses none. */
export interface ScriptLine<W extends Speaker = Speaker> {
  who: W;
  text: string;
  slots?: Readonly<Record<string, SlotSpec>>;
}

/** What the slots read from other content files: the items, the words and the plot kinds. Tests feed fixtures. */
export interface ScriptRefs {
  items: readonly { id: string; name: string; plural: string }[];
  words: readonly { id: string; epithet: string | null }[];
  plotKinds: readonly { id: string; name: string }[];
}

const SHIPPED_REFS: ScriptRefs = { items: ITEMS, words: WORDS, plotKinds: PLOT_KINDS };

/** A plot's label from its epithet (or none) and its kind's name, as `plotLabel` writes it before any number: "Old field", "Field". */
export function baseLabelOf(epithet: string | null, kindName: string): string {
  const label = epithet === null ? kindName : `${epithet} ${kindName.toLowerCase()}`;
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** A tide is 24 h of server time (Game design, "The tide and the lighting"): LORE counts time away in tides and hours. */
export const TIDE_MS = 24 * HOUR_MS;
const MINUTE_MS = 60_000;

/** `n` of a thing, the word plural when n is not 1: "1 tide", "3 hours". */
const counted = (n: number, one: string): string => `${n} ${n === 1 ? one : `${one}s`}`;

/**
 * A span as LORE words it: whole tides first, then hours, with minutes only
 * under an hour, in tens, rounded down: "1 tide and 3 hours", "2 tides",
 * "5 hours", "40 minutes" (30 to 39 minutes read "30 minutes"). A whole
 * number of tides drops the hours; tides and minutes never meet.
 */
export function duration(ms: number): string {
  const whole = Math.max(0, ms);
  if (whole < HOUR_MS) return counted(Math.floor(whole / (10 * MINUTE_MS)) * 10, 'minute');
  const tides = Math.floor(whole / TIDE_MS);
  const hours = Math.floor((whole % TIDE_MS) / HOUR_MS);
  if (tides === 0) return counted(hours, 'hour');
  if (hours === 0) return counted(tides, 'tide');
  return `${counted(tides, 'tide')} and ${counted(hours, 'hour')}`;
}

/** A slot's name, and a line's id in a script file: a lowercase letter, then letters and digits (`writDark`). */
const NAME = /^[a-z][A-Za-z0-9]*$/;
/** The article: `{a|an}`, or `{A|An}` at the start of a sentence. */
const ARTICLES: Readonly<Record<string, readonly [string, string]>> = { 'a|an': ['a', 'an'], 'A|An': ['A', 'An'] };
/** Old Letters as text: the Hebrew block (U+0590 to U+05FF) and its presentation forms (U+FB1D to U+FB4F). */
const OLD_LETTERS = /[\u0590-\u05FF\uFB1D-\uFB4F]/;

type Token =
  | { type: 'text'; text: string }
  | { type: 'slot'; name: string }
  | { type: 'article'; forms: readonly [string, string] }
  /** Braces that are neither: `{}`, `{a|the}`, a brace without its pair. Drawn as written, and a problem. */
  | { type: 'bad'; text: string };

/** A line's text cut into what is written, the slots and the articles. */
function tokens(text: string): Token[] {
  const out: Token[] = [];
  let at = 0;
  const literal = (to: number): void => {
    if (to > at) out.push({ type: 'text', text: text.slice(at, to) });
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '}') {
      literal(i);
      out.push({ type: 'bad', text: '}' });
      at = i + 1;
    } else if (ch === '{') {
      literal(i);
      const close = text.indexOf('}', i);
      const inner = close < 0 ? '' : text.slice(i + 1, close);
      const forms = ARTICLES[inner];
      if (close < 0 || inner.includes('{')) {
        out.push({ type: 'bad', text: '{' });
        at = i + 1;
        continue;
      }
      if (forms) out.push({ type: 'article', forms });
      else if (NAME.test(inner)) out.push({ type: 'slot', name: inner });
      else out.push({ type: 'bad', text: `{${inner}}` });
      i = close;
      at = close + 1;
    }
  }
  literal(text.length);
  return out;
}

/** The names of the slots a text uses, each once, in order. */
export function slotsIn(text: string): string[] {
  return [...new Set(tokens(text).flatMap((t) => (t.type === 'slot' ? [t.name] : [])))];
}

/** A slot's value as the line shows it. An id nothing knows is drawn as itself (an item id with spaces for its hyphens), never refused. */
function shown(spec: SlotSpec, value: SlotValue, refs: ScriptRefs): string {
  const item = (id: string): { name: string; plural: string } => {
    const def = refs.items.find((i) => i.id === id);
    return { name: def?.name ?? id.replaceAll('-', ' '), plural: def?.plural ?? id.replaceAll('-', ' ') };
  };
  switch (spec.kind) {
    case 'duration':
      return typeof value === 'number' ? duration(value) : '';
    case 'item':
      return typeof value === 'string' ? item(value).name : '';
    case 'items':
      return typeof value === 'string' ? item(value).plural : '';
    case 'item-count': {
      if (typeof value !== 'object') return '';
      const { name, plural } = item(value.itemId);
      return `${value.quantity} ${value.quantity === 1 ? name.toLowerCase() : plural}`;
    }
    case 'skill':
      return typeof value === 'string' ? ((SKILL_NAMES as Readonly<Record<string, string>>)[value] ?? value) : '';
    case 'epithet':
      return typeof value === 'string' ? (refs.words.find((w) => w.id === value)?.epithet ?? '') : '';
    case 'epithet-lower':
      return typeof value === 'string' ? (refs.words.find((w) => w.id === value)?.epithet ?? '').toLowerCase() : '';
    case 'ground':
      return typeof value === 'string' ? (refs.plotKinds.find((k) => k.id === value)?.name ?? value).toLowerCase() : '';
    case 'tiles': {
      if (typeof value !== 'string') return '';
      // The value is never quoted in the error: letters the filter refuses are not written anywhere.
      const safe = isSafe(value);
      if (!safe.ok) throw new Error(`fillLine: a tiles value fails the safe-letters filter (${safe.reason ?? 'refused'})`);
      return value;
    }
    case 'label':
    case 'count':
    case 'charge':
    case 'line':
      return typeof value === 'object' ? '' : String(value);
  }
}

const VOWEL = /^[aeiou]/i;

function fill(line: ScriptLine, values: Readonly<Record<string, SlotValue>>, refs: ScriptRefs): string {
  const parts = tokens(line.text);
  const written = parts.map((t): string | null => {
    if (t.type === 'text' || t.type === 'bad') return t.text;
    if (t.type === 'article') return null;
    const spec = line.slots?.[t.name];
    const value = values[t.name];
    if (spec === undefined || value === undefined) throw new Error(`fillLine: no ${spec === undefined ? 'declared slot' : 'value'} for {${t.name}} in "${line.text}"`);
    return shown(spec, value, refs);
  });
  // The article reads what follows it once the slots are filled: "an" before a vowel letter, "a" before anything else.
  return parts
    .map((t, i) => {
      if (t.type !== 'article') return written[i] ?? '';
      const after = written
        .slice(i + 1)
        .map((part) => part ?? '')
        .join('')
        .trimStart();
      return VOWEL.test(after) ? t.forms[1] : t.forms[0];
    })
    .join('');
}

/**
 * A line's text with its slots filled: the one function that does it.
 * `values` has a value for every slot the text uses (more is fine), each as
 * its kind takes it (`SLOT_KINDS`); a slot without one throws, since a line
 * shown with a hole in it is a bug in the caller, never the player's to see
 * (a script file's validator checks which slots the game fills in each line).
 *
 * `{a|an}` goes by the letter after it once the slots are filled: "an"
 * before a, e, i, o, u, "a" before anything else. It reads spelling, not
 * sound, so a word like "hour" needs its article written out.
 *
 * A `tiles` value is written as given, and the letters are drawn from the
 * letter sheet. It goes through the safe-letters filter here (`isSafe`, the
 * ban itself, in any script), and a value that fails it throws without being
 * quoted: no path puts such letters into a line. The strict rule for Names
 * (the stand-in pairs) stays with whoever takes the Name (`validateIslandName`,
 * `fadedPlotEntry`), since not every run of tiles is a Name.
 * `refs` are the items, words and plot kinds the slots read: the shipped
 * ones unless a validator checks another set.
 */
export function fillLine(line: ScriptLine, values: Readonly<Record<string, SlotValue>> = {}, refs: ScriptRefs = SHIPPED_REFS): string {
  return fill(line, values, refs);
}

/** A count with no `max` is tried up to this. */
const COUNT_SAMPLE_MAX = 9_999_999;
const DURATION_SAMPLES = [0, 10, 50, 60, 120, 23 * 60, 24 * 60, 25 * 60, 26 * 60, 48 * 60, 49 * 60, 71 * 60, 999 * 24 * 60 + 23 * 60].map((minutes) => minutes * MINUTE_MS);
/** The charge in words is spelled out to twenty and in digits past it; a Writ holds six days today. */
const CHARGE_SAMPLES = Array.from({ length: 32 }, (_, days) => days * TIDE_MS);

/**
 * Every value a slot can take, as the line would show it (for a count: 1 and
 * the largest; for an item's name: every item; for a `line`: each line it
 * lists). `tiles` has none: its letters are drawn from the letter sheet, not
 * by the fonts.
 */
function samples(spec: SlotSpec, refs: ScriptRefs, lineTexts: Readonly<Record<string, string>>): string[] {
  const show = (value: SlotValue): string => shown(spec, value, refs);
  switch (spec.kind) {
    case 'count':
      return [1, spec.max ?? COUNT_SAMPLE_MAX].map(show);
    case 'duration':
      return DURATION_SAMPLES.map(show);
    case 'item':
    case 'items':
      return refs.items.map((item) => show(item.id));
    case 'item-count':
      return refs.items.flatMap((item) => [1, COUNT_SAMPLE_MAX].map((quantity) => show({ itemId: item.id, quantity })));
    case 'skill':
      return Object.keys(SKILL_NAMES).map(show);
    case 'epithet':
    case 'epithet-lower':
      return refs.words.filter((word) => word.epithet !== null).map((word) => show(word.id));
    case 'ground':
      return refs.plotKinds.map((kind) => show(kind.id));
    case 'label': {
      // Every kind bare and with every epithet; a number follows only when two plots share a label, and digits always draw.
      const epithets = [null, ...refs.words.flatMap((word) => (word.epithet === null ? [] : [word.epithet]))];
      return refs.plotKinds.flatMap((kind) => epithets.flatMap((epithet) => [baseLabelOf(epithet, kind.name), `${baseLabelOf(epithet, kind.name)} 2`]));
    }
    case 'charge':
      return CHARGE_SAMPLES.map((ms) => chargeWords(ms));
    case 'line':
      return (spec.of ?? []).flatMap((id) => (lineTexts[id] === undefined ? [] : [lineTexts[id]]));
    case 'tiles':
      return [];
  }
}

const quoted = (chars: readonly string[]): string => chars.map((ch) => JSON.stringify(ch)).join(', ');
const braced = (names: readonly string[]): string => (names.length === 0 ? 'none' : names.map((name) => `{${name}}`).join(', '));

/** How a file's lines are read. */
export interface LineFormat<W extends Speaker = Speaker> {
  /** The speakers the file allows; every speaker when absent. */
  speakers?: readonly W[];
  /** The fields a line may have beside `who` and `text`; their values are the file's own to check (they come back as `extra`). */
  fields?: readonly string[];
  /** The slots the file declares; none when absent, and then any slot in a text is a problem. */
  slots?: Readonly<Record<string, SlotSpec>>;
  /** The slots the game fills when it shows this line; when absent, every declared slot. */
  filled?: readonly string[];
  /** The texts of the file's lines by id, for the slots of kind `line`. */
  lineTexts?: Readonly<Record<string, string>>;
  /** The items and words the slots read; the shipped ones when absent. */
  refs?: ScriptRefs;
}

/**
 * Read one line: `{ who, text }` and the file's own fields. Every problem
 * goes to `problems` as `<here>: <what is wrong>; <what to do>`. What comes
 * back is the line (null when its `who` or `text` is refused) and the fields
 * the file allows beside them, as found, for the file's own checks; null for
 * an entry that is no object. Checked here, for every file: unknown
 * fields, the speaker, a text that is empty, braces that are no slot, a slot
 * the file doesn't declare or the game doesn't fill in this line, Old Letters
 * typed into the text, and characters the fonts can't draw, in the text or in
 * any value a slot can take.
 */
export function parseScriptLine<W extends Speaker = Speaker>(
  entry: unknown,
  here: string,
  problems: string[],
  format: LineFormat<W> = {},
): { line: ScriptLine<W> | null; extra: Record<string, unknown> } | null {
  const say = (what: string, fix?: string): void => void problems.push(problem(here, null, what, fix));
  if (!isObject(entry)) {
    say('not an object');
    return null;
  }
  const fields = format.fields ?? [];
  const unknown = unknownFields(entry, ['who', 'text', ...fields]);
  if (unknown !== null) say(unknown);
  const speakers: readonly string[] = format.speakers ?? SPEAKER_IDS;
  const { who, text } = entry;
  const knownSpeaker = typeof who === 'string' && speakers.includes(who);
  if (!knownSpeaker) say(`who must be one of ${speakers.join(', ')}`);
  const hasText = typeof text === 'string' && text.trim() !== '';
  if (!hasText) say('text must be a non-empty string');
  const extra = Object.fromEntries(fields.filter((field) => entry[field] !== undefined).map((field) => [field, entry[field]]));
  if (!hasText) return { line: null, extra };

  const declared = format.slots ?? {};
  const filled = format.filled ?? Object.keys(declared);
  const parts = tokens(text);
  const used: Record<string, SlotSpec> = {};
  const bad = [...new Set(parts.flatMap((t) => (t.type === 'bad' ? [t.text] : [])))];
  for (const braces of bad)
    say(
      braces.length === 1 ? `a "${braces}" without its pair` : `${braces} is no slot`,
      'a slot is a name in braces, {duration}, and {a|an} is the one choice between words; don\'t change the text, flag it to LORE',
    );
  for (const name of slotsIn(text)) {
    const spec = declared[name];
    if (spec === undefined) say(`{${name}} is a slot this file doesn't declare (it declares ${braced(Object.keys(declared))})`, 'use a declared slot, or ask MAIN for a new one (lead-dev)');
    else if (!filled.includes(name)) say(`the game doesn't fill {${name}} in this line (it fills ${braced(filled)} here)`, 'take it out, or ask MAIN to fill it here (lead-dev)');
    else used[name] = spec;
  }
  const written = parts.flatMap((t) => (t.type === 'text' ? [t.text] : [])).join('');
  if (OLD_LETTERS.test(written)) say('Old Letters are typed into the text', 'they are drawn from the letter sheet: MAIN gives the line a slot of kind tiles for them (lead-dev)');
  const missing = undrawableChars(written.replace(new RegExp(OLD_LETTERS.source, 'g'), ''));
  if (missing.length > 0) say(`the fonts can't draw ${quoted(missing)}`, "don't change the text, flag it to LORE");
  // Once filled: every value each slot can take, by name.
  const refs = format.refs ?? SHIPPED_REFS;
  for (const [name, spec] of Object.entries(used)) {
    const seen = new Set<string>();
    for (const value of samples(spec, refs, format.lineTexts ?? {})) {
      const lacking = undrawableChars(value).filter((ch) => !seen.has(ch));
      if (lacking.length === 0) continue;
      for (const ch of lacking) seen.add(ch);
      say(`{${name}} can be "${value}", and the fonts can't draw ${quoted(lacking)}`, "don't change the text, flag it to LORE");
    }
  }
  if (!knownSpeaker) return { line: null, extra };
  const line: ScriptLine<W> = { who: who as W, text };
  if (Object.keys(used).length > 0) line.slots = used;
  return { line, extra };
}

/** A script file, parsed: its slots and its lines by id. */
export interface ScriptData {
  slots: Readonly<Record<string, SlotSpec>>;
  lines: Readonly<Record<string, ScriptLine>>;
}

/** What a script file's own module knows about it. */
export interface ScriptFormat {
  /**
   * The lines the game shows from this file, each with the slots it fills
   * there. When given, the file must hold exactly these lines: a missing one
   * and one the game doesn't know are both problems.
   */
  lines?: Readonly<Record<string, readonly string[]>>;
  refs?: ScriptRefs;
}

function parseSlots(value: unknown, problems: string[]): Record<string, SlotSpec> {
  const slots: Record<string, SlotSpec> = {};
  if (value === undefined) return slots;
  if (!isObject(value)) {
    problems.push(problem('slots', null, 'must be an object: each slot name with { kind }'));
    return slots;
  }
  for (const [name, entry] of Object.entries(value)) {
    const here = `slots.${name}`;
    const say = (what: string, fix?: string): void => void problems.push(problem(here, null, what, fix));
    if (!NAME.test(name)) say('a slot name is a lowercase letter, then letters and digits');
    if (!isObject(entry)) {
      say('must be { kind }');
      continue;
    }
    const unknown = unknownFields(entry, ['kind', 'max', 'of']);
    if (unknown !== null) say(unknown);
    const { kind, max, of } = entry;
    if (typeof kind !== 'string' || !(SLOT_KIND_IDS as readonly string[]).includes(kind)) {
      say(`unknown slot kind ${JSON.stringify(kind)}; the kinds are ${SLOT_KIND_IDS.join(', ')}`, 'a new kind is a code change, MAIN adds it in packages/shared/src/script.ts (lead-dev)');
      continue;
    }
    const spec: SlotSpec = { kind: kind as SlotKind };
    if (max !== undefined) {
      if (kind !== 'count') say('only a count has a max');
      else if (typeof max !== 'number' || !Number.isSafeInteger(max) || max < 1) say('max must be a positive whole number');
      else spec.max = max;
    }
    if (kind === 'line') {
      if (!Array.isArray(of) || of.length === 0 || !of.every((id): id is string => typeof id === 'string')) say('a slot of kind line lists the lines it can hold: of, a non-empty list of line ids');
      else spec.of = of;
    } else if (of !== undefined) say('only a slot of kind line has of');
    slots[name] = spec;
  }
  return slots;
}

/**
 * Check a script file, `{ "$comment", "slots": { <name>: { kind, max?, of? } },
 * "lines": { <id>: { who, text } } }`; every problem is listed, not just the
 * first. Beside what `parseScriptLine` checks in each line: the slot
 * declarations, the line ids, that a slot of kind `line` lists lines of this
 * file that carry no slots themselves, and (with `format.lines`) that the
 * file holds exactly the lines the game shows.
 */
export function validateScriptData(data: unknown, format: ScriptFormat = {}): ContentResult<ScriptData> {
  if (!isObject(data)) return { ok: false, problems: ['expected an object'] };
  const problems: string[] = [];
  const unknown = unknownFields(data, ['$comment', 'slots', 'lines']);
  if (unknown !== null) problems.push(unknown);
  const slots = parseSlots(data.slots, problems);
  const lines: Record<string, ScriptLine> = {};
  if (!isObject(data.lines) || Object.keys(data.lines).length === 0) {
    problems.push(problem('lines', null, 'must be a non-empty object: each line id with { who, text }'));
    return { ok: false, problems };
  }
  const lineTexts: Record<string, string> = {};
  for (const [id, entry] of Object.entries(data.lines)) if (isObject(entry) && typeof entry.text === 'string') lineTexts[id] = entry.text;
  for (const [name, spec] of Object.entries(slots)) {
    for (const id of spec.of ?? []) {
      const text = lineTexts[id];
      if (text === undefined) problems.push(problem(`slots.${name}`, null, `of names "${id}", which is no line of this file`));
      else if (slotsIn(text).length > 0) problems.push(problem(`slots.${name}`, null, `of names "${id}", a line with slots of its own`, 'a line put inside another carries none'));
    }
  }
  for (const [id, entry] of Object.entries(data.lines)) {
    const here = `lines.${id}`;
    if (!NAME.test(id)) problems.push(problem(here, null, 'a line id is a lowercase letter, then letters and digits (writDark)'));
    const known = format.lines === undefined || Object.hasOwn(format.lines, id);
    if (!known) problems.push(problem(here, null, 'the game shows no line of this name', 'a new line is a code change first, MAIN adds it (lead-dev)'));
    const filled = format.lines !== undefined && Object.hasOwn(format.lines, id) ? format.lines[id] : undefined;
    const parsed = parseScriptLine(entry, here, problems, { slots, lineTexts, ...(filled === undefined ? {} : { filled }), ...(format.refs === undefined ? {} : { refs: format.refs }) });
    if (parsed?.line) lines[id] = parsed.line;
  }
  for (const id of Object.keys(format.lines ?? {}))
    if (!Object.hasOwn(data.lines, id)) problems.push(problem(`lines.${id}`, null, 'missing: the game shows this line', "LORE's or GAME DESIGN's text goes back in, word for word"));
  if (problems.length > 0) return { ok: false, problems };
  return { ok: true, data: { slots, lines } };
}
