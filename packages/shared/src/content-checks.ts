import { isDrawable } from './fonts.js';
import { isSafe } from './safe-letters.js';

/**
 * The checks every content validator repeats (docs/design/content.md): one
 * place for the message format and for the rules that are the same in every
 * file, so a design role reads the same words whichever file it edited.
 *
 * A problem is one line, `<path> (<id>): <what is wrong>; <what to do>`
 * (`problem()`); `pnpm content:check` puts the file's name in front. The
 * "what to do" half names the owner when the fix is another role's
 * (`ownerFix()`). A validator never changes a text and never "fixes" a layout.
 */

/** What a content validator returns: the parsed data, or every problem (not just the first). */
export type ContentResult<T> = { ok: true; data: T } | { ok: false; problems: string[] };

/** The roles that own content, and the agent that does each one's work (CLAUDE.md, the ownership table). */
export const CONTENT_OWNERS = {
  MAIN: 'lead-dev',
  'GAME DESIGN': 'game-designer',
  LORE: 'lore-writer',
  ART: 'art-director',
} as const;
export type ContentOwner = keyof typeof CONTENT_OWNERS;

/** "ART adds it (art-director)": who fixes a problem and how, the second half of a problem line. */
export function ownerFix(owner: ContentOwner, action: string): string {
  return `${owner} ${action} (${CONTENT_OWNERS[owner]})`;
}

/**
 * One problem line without its file: `<path> (<id>): <what>; <fix>`. `id` and
 * `fix` are left out when there is none; with no path the line starts at the id.
 */
export function problem(path: string, id: string | null, what: string, fix?: string): string {
  const where = [path, id === null ? '' : `(${id})`].filter((part) => part !== '').join(' ');
  return `${where === '' ? '' : `${where}: `}${what}${fix === undefined ? '' : `; ${fix}`}`;
}

export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The fields of `entry` that `allowed` doesn't name, as "unknown field(s) a, b", or null when there are none. */
export function unknownFields(entry: Record<string, unknown>, allowed: readonly string[]): string | null {
  const extra = Object.keys(entry).filter((key) => !allowed.includes(key));
  return extra.length > 0 ? `unknown field(s) ${extra.join(', ')}` : null;
}

/** A content id: kebab-case, lowercase, starting with a letter. Ids are permanent once shipped (the ledger may store them). */
export const KEBAB_ID = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

export function isKebabId(value: unknown): value is string {
  return typeof value === 'string' && KEBAB_ID.test(value);
}

/** Whether `id` was seen before in this file; it is remembered either way. */
export function isDuplicate(seen: Set<string>, id: string): boolean {
  const duplicate = seen.has(id);
  seen.add(id);
  return duplicate;
}

/** The characters of `text` the pixel fonts can't draw, each once, in the order they appear. */
export function undrawableChars(text: string): string[] {
  return [...new Set(Array.from(text).filter((ch) => !isDrawable(ch)))];
}

/**
 * What is wrong with a text the game draws, or null: the characters the fonts
 * lack, by name. The fix is never to change the words: it is flagged to the
 * text's owner (LORE unless the file says otherwise).
 */
export function undrawableText(text: string, owner: ContentOwner = 'LORE'): string | null {
  const missing = undrawableChars(text);
  if (missing.length === 0) return null;
  return `the fonts can't draw ${missing.map((ch) => JSON.stringify(ch)).join(', ')}; don't change the text, flag it to ${owner}`;
}

/**
 * Words the glossary retires (docs/design/glossary.md, "Retired terms"): no
 * item id or name may use them. "shard" is there because a Shard is always an
 * island, never a piece of something.
 */
export const RETIRED_WORDS = ['void', 'island', 'tether', 'crystal', 'fishing', 'shard'] as const;

/** The retired word `text` uses as a whole word, if any. */
export function retiredWord(text: string): string | undefined {
  const words = text.toLowerCase().split(/[^a-z]+/);
  return RETIRED_WORDS.find((w) => words.includes(w));
}

/**
 * What is wrong with a run of Old Letters, or null: the safe-letters filter's
 * refusal. `strict` for anything generated or tile-like (a word tile is a
 * generated Name's kin).
 */
export function unsafeLetters(letters: string, strict: boolean): string | null {
  const safe = isSafe(letters, { strict });
  return safe.ok ? null : `letters fail the safe-letters filter (${safe.reason ?? 'refused'})`;
}

/** Whether `value` is one of `ids`, the ids another content file defines (they come in through a validator's refs). */
export function isKnownId(value: unknown, ids: readonly string[]): value is string {
  return typeof value === 'string' && ids.includes(value);
}

/** What is wrong with a text's length, or null: "<n> characters, the most is <cap>". Counted in code points. */
export function tooLong(text: string, cap: number): string | null {
  const length = Array.from(text).length;
  return length > cap ? `${length} characters, the most is ${cap}` : null;
}
