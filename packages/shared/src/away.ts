import awayJson from '../data/script/away.json' with { type: 'json' };
import type { AwayCard, PlotView, WritView } from './api.js';
import type { ContentResult } from './content-checks.js';
import { type HoldingLayout, plotKindDef, stationDef } from './holding.js';
import type { ItemSkill } from './items.js';
import { shippedFailed } from './shipped.js';
import { baseLabelOf, fillLine, validateScriptData, type ScriptData, type ScriptLine, type ScriptRefs, type SlotValue } from './script.js';
import { SKILLS, type Skill } from './skills.js';
import { wordDef } from './words.js';
import { writFromView, writView } from './writ.js';

/**
 * Sleep, the While you were away card and the toasts (docs/design/holding.md
 * "Sleep, the away card and toasts", M2 Task 7). The server writes the card
 * (what an absence of `awayCardMinMs` or more made, the levels gained); this
 * module turns it into GAME DESIGN's lines, pure. Every line of text the
 * card, the sleep screen and the toasts show is data, in
 * data/script/away.json: LORE's (Lore §14.22, 2026-10-19) and GAME DESIGN's,
 * word for word, as script lines with slots (docs/design/content.md, "Script
 * lines"). `AWAY_TEXT`, `SLEEP_TEXT` and `TOAST_TEXT` read them from there
 * and fill the slots (`fillLine`); which line is shown when stays here.
 */

/** The card shows at most this many lines (GAME DESIGN's screen); M2's lines never pass it. */
export const AWAY_MAX_LINES = 6;

/** The Writ's dark reading (mem, tav), drawn from the letter sheet wherever it appears in text. */
export const MET = 'מת';

/** The arrow between a skill's levels (GAME DESIGN's "Woodcutting 7 → 9"; in both atlases since ART's #109). */
export const LEVEL_ARROW = '→';
/** Between the skills on the card's one skills line. */
export const SKILL_JOIN = ' · ';

/**
 * The lines the game shows from data/script/away.json, each with the slots it
 * fills there. The file must hold exactly these (a missing line, or one that
 * uses a slot the game doesn't fill in it, fails the load and `pnpm
 * content:check`); a new line starts here, then gets its text in the file.
 */
export const AWAY_SCRIPT_LINES = {
  title: [],
  pressAny: [],
  away: ['duration'],
  fieldOne: [],
  fieldMany: [],
  treesOne: [],
  treesMany: [],
  outcropOne: [],
  outcropMany: [],
  basket: [],
  baskets: [],
  made: ['label', 'made', 'where'],
  levels: ['skill', 'from', 'to'],
  writ: ['charge'],
  writDark: ['duration'],
  writFadedOne: ['duration'],
  writFadedMany: ['duration', 'lines'],
  more: [],
  sleep: [],
  sleepHint: [],
  sleepLying: [],
  sleepLyingDark: [],
  toastSkillLevel: ['skill', 'level'],
  toastWritLow: [],
  toastWritDark: ['reading'],
  toastStoreFull: ['items'],
  toastPackFull: [],
} as const satisfies Readonly<Record<string, readonly string[]>>;
export type AwayScriptLine = keyof typeof AWAY_SCRIPT_LINES;

/** Check data/script/away.json-shaped data: the script format, and exactly the lines above; every problem is listed. */
export function validateAwayScript(data: unknown, refs?: ScriptRefs): ContentResult<ScriptData> {
  return validateScriptData(data, { lines: AWAY_SCRIPT_LINES, ...(refs === undefined ? {} : { refs }) });
}

function loadAwayScript(): Readonly<Record<AwayScriptLine, ScriptLine>> {
  const result = validateAwayScript(awayJson);
  const ids = Object.keys(AWAY_SCRIPT_LINES) as AwayScriptLine[];
  const missing = result.ok ? ids.filter((id) => result.data.lines[id] === undefined).map((id) => `lines.${id}: missing`) : result.problems;
  const lines = {} as Record<AwayScriptLine, ScriptLine>;
  // A file with problems: every line empty and without slots (only while pnpm content:check collects; otherwise this throws).
  if (!result.ok || missing.length > 0) {
    for (const id of ids) lines[id] = { who: 'ui', text: '' };
    return shippedFailed('script/away.json', missing, lines);
  }
  for (const id of ids) {
    const line = result.data.lines[id];
    if (line !== undefined) lines[id] = line;
  }
  return lines;
}

const AWAY_SCRIPT = loadAwayScript();

/** A line of data/script/away.json as the game shows it, its slots filled. */
const say = (id: AwayScriptLine, values?: Readonly<Record<string, SlotValue>>): string => fillLine(AWAY_SCRIPT[id], values);

/** The card's words: LORE's and GAME DESIGN's, final, from data/script/away.json. The counts use items.json's `plural`: "14 pale grain", "18 twisted logs". */
export const AWAY_TEXT = {
  /** The card's title (GAME DESIGN). */
  TITLE: say('title'),
  /** Under the lines, muted (LORE): the card closes on any input, the one "press X" line allowed. */
  PRESS_ANY: say('pressAny'),
  /** Line 1 (LORE): "Away " + the duration + ".". */
  away: (ms: number): string => say('away', { duration: ms }),
  /** The short kind labels of the station lines (GAME DESIGN), one and several. */
  KIND: {
    field: { one: say('fieldOne'), many: say('fieldMany') },
    trees: { one: say('treesOne'), many: say('treesMany') },
    outcrop: { one: say('outcropOne'), many: say('outcropMany') },
  } as Readonly<Record<string, { one: string; many: string }>>,
  /** The station lines' ending (GAME DESIGN): where the things wait, "basket" for one station, "baskets" for several. */
  BASKET: say('basket'),
  BASKETS: say('baskets'),
  /** One line per station kind, summed (GAME DESIGN's format): "Fields: 56 pale grains, in the baskets". */
  made: (label: string, itemId: string, quantity: number, baskets: number): string =>
    say('made', { label, made: { itemId, quantity }, where: baskets > 1 ? AWAY_TEXT.BASKETS : AWAY_TEXT.BASKET }),
  /** One skill's levels, by the skill's id (GAME DESIGN): "Woodcutting 7 → 9"; the skills join with " · " on one line. */
  levels: (skill: ItemSkill, from: number, to: number): string => say('levels', { skill, from, to }),
  /** The Writ lit or flickering (GAME DESIGN): the HUD chip's words. */
  writ: (words: string): string => say('writ', { charge: words }),
  /** The Writ dark, in the grace (LORE). */
  writDark: (darkMs: number): string => say('writDark', { duration: darkMs }),
  /** The Writ past the grace (LORE): one line faded, or more in later milestones. */
  writFaded: (darkMs: number, faded: number): string =>
    faded === 1 ? say('writFadedOne', { duration: darkMs }) : say('writFadedMany', { duration: darkMs, lines: faded }),
  /** LORE's fold line, for the milestones that pass six lines; not drawn in M2. */
  MORE: say('more'),
} as const;

/** Sleep (GAME DESIGN: lying down by the Writ post is the in-world log-out; LORE's lines). */
export const SLEEP_TEXT = {
  /** The button at the foot of the Writ panel. */
  SLEEP: say('sleep'),
  /** Under it, muted: the hint that "says so plainly" (LORE). */
  HINT: say('sleepHint'),
  /** The sleep screen's line (LORE), while the Writ hums. */
  LYING: say('sleepLying'),
  /** The sleep screen's line when the Writ is dark (LORE). */
  LYING_DARK: say('sleepLyingDark'),
} as const;

/** The toasts of M2 (GAME DESIGN, final). */
export const TOAST_TEXT = {
  /** A skill gains a level while on the holding: "Woodcutting 2.". */
  skillLevel: (skill: Skill, level: number): string => say('toastSkillLevel', { skill, level }),
  /** The Writ falls under a day, once per drain. */
  WRIT_LOW: say('toastWritLow'),
  /** The Writ goes dark (מת is drawn from the letter sheet). */
  WRIT_DARK: say('toastWritDark', { reading: MET }),
  /** A take-all leaves some of a stack in the basket: "Store: twisted logs full." (the take-all's line, BUILD_TEXT.STORE_FULL's words). */
  storeFull: (itemId: string): string => say('toastStoreFull', { items: itemId }),
  /** Anything refused as `pack-full`. */
  PACK_FULL: say('toastPackFull'),
} as const;

/** The toast kinds of M2, each with a glyph of ART's toast glyph sheet (#109). */
export const TOAST_KINDS = ['skill-level', 'writ-low', 'writ-dark', 'store-full', 'pack-full'] as const;
export type ToastKind = (typeof TOAST_KINDS)[number];

/** The glyph sheet's cell for a toast: a skill level the skill's own (`skill-woodcutting`), the others by kind. */
export function toastGlyphName(kind: ToastKind, skill: Skill | null = null): string {
  return kind === 'skill-level' ? `skill-${skill ?? 'woodcutting'}` : kind;
}

/**
 * A plot's label in the Latin UI (LORE, Lore §14.22): its Virtue's epithet
 * and its kind, "Old field"; just "Field" without a Virtue. Only when two
 * named plots still share a label does the plot's number follow it ("Field
 * 2"), by Writ line order (the layout's plot order). Capitalised at the
 * start of a line. An unnamed plot keeps its id.
 */
export function plotLabel(plot: Pick<PlotView, 'id' | 'kind' | 'virtue'>, plots: readonly Pick<PlotView, 'id' | 'kind' | 'virtue'>[]): string {
  const base = baseLabel(plot);
  if (base === null) return plot.id;
  const sharing = plots.filter((p) => baseLabel(p) === base);
  if (sharing.length <= 1) return base;
  const n = sharing.findIndex((p) => p.id === plot.id);
  return n <= 0 ? base : `${base} ${n + 1}`;
}

/** "Old field" / "Field", or null for an unnamed plot. */
function baseLabel(plot: Pick<PlotView, 'kind' | 'virtue'>): string | null {
  const kind = plot.kind === null ? undefined : plotKindDef(plot.kind);
  if (!kind) return null;
  const epithet = plot.virtue === null ? null : (wordDef(plot.virtue)?.epithet ?? null);
  return baseLabelOf(epithet, kind.name);
}

/** The station kinds the card sums, in GAME DESIGN's order: the fields, the trees, the outcrop. */
const KIND_ORDER = ['field', 'trees', 'outcrop'] as const;

/** The kind of a place the card may name: a station's kind (stations.json) or a named plot's kind, or null. */
function placeKind(placeId: string, plots: readonly PlotView[]): string | null {
  const station = stationDef(placeId);
  if (station) return station.kind;
  return plots.find((p) => p.id === placeId)?.kind ?? null;
}

/**
 * The card's lines, in GAME DESIGN's order, each only when it has something
 * to say: the time away; one line per station kind, summed (the fields, the
 * trees, the outcrop: the item and the count made into their baskets, the
 * active action's output with the cycle's, ending with "basket" for one
 * station or "baskets" for several); one line for every skill level gained,
 * in skills order; the Writ now, read from the answer's own view at
 * `serverMs` (none while the island is unnamed). Six lines at most, which
 * M2 never passes; the fold line waits for later milestones.
 */
export function awayLines(card: AwayCard, layout: HoldingLayout, plots: readonly PlotView[], writ: WritView, serverMs: number): string[] {
  const from = Date.parse(card.from);
  const to = Date.parse(card.to);
  const lines = [AWAY_TEXT.away(Number.isNaN(from) || Number.isNaN(to) ? 0 : to - from)];
  const places = [...layout.stations.map((s) => s.id), ...layout.plots.map((p) => p.id)];
  for (const kind of KIND_ORDER) {
    let itemId: string | null = null;
    let quantity = 0;
    let baskets = 0;
    for (const id of places) {
      const made = card.made[id];
      if (!made || made.quantity <= 0 || placeKind(id, plots) !== kind) continue;
      itemId ??= made.itemId;
      quantity += made.quantity;
      baskets++;
    }
    if (itemId === null) continue;
    const label = AWAY_TEXT.KIND[kind] ?? { one: kind, many: kind };
    lines.push(AWAY_TEXT.made(baskets > 1 ? label.many : label.one, itemId, quantity, baskets));
  }
  const skills = SKILLS.filter((s) => (card.levels[s]?.to ?? 0) > (card.levels[s]?.from ?? 0)).map((s) => {
    const level = card.levels[s];
    return AWAY_TEXT.levels(s, level?.from ?? 1, level?.to ?? 1);
  });
  if (skills.length > 0) lines.push(skills.join(SKILL_JOIN));
  if (writ.name !== null) {
    const d = writView(writFromView(writ), serverMs);
    if (d.state === 'lit' || d.state === 'flickering') lines.push(AWAY_TEXT.writ(d.words));
    else {
      const dark = Math.max(0, serverMs - (d.darkSince ?? serverMs));
      const faded = d.lines.filter((l) => l.state === 'faded').length;
      lines.push(d.state === 'dark' ? AWAY_TEXT.writDark(dark) : AWAY_TEXT.writFaded(dark, Math.max(1, faded)));
    }
  }
  return lines.slice(0, AWAY_MAX_LINES);
}

/** Every fixed line of text this module holds, for the tests (drawable, and the banned names). */
export const AWAY_FIXED_TEXTS: readonly string[] = [
  AWAY_TEXT.TITLE,
  AWAY_TEXT.PRESS_ANY,
  AWAY_TEXT.MORE,
  AWAY_TEXT.BASKET,
  AWAY_TEXT.BASKETS,
  ...Object.values(AWAY_TEXT.KIND).flatMap((k) => [k.one, k.many]),
  SLEEP_TEXT.SLEEP,
  SLEEP_TEXT.HINT,
  SLEEP_TEXT.LYING,
  SLEEP_TEXT.LYING_DARK,
  TOAST_TEXT.WRIT_LOW,
  TOAST_TEXT.WRIT_DARK,
  TOAST_TEXT.PACK_FULL,
];
