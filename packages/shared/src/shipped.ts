/**
 * What a data module does when the shipped file it reads fails its validator
 * (docs/design/content.md): it throws, `data/<file>:` and one problem per
 * line, so a bad file never reaches the game. Every module's load goes
 * through `shippedFailed`, so the rule and its words are in one place.
 *
 * One caller turns the throw off: `pnpm content:check`, which has to load
 * every module to reach the validators and must go on to the other files when
 * one is bad. It calls `collectShippedProblems()` before it imports any data
 * module; from then on a failing module notes its problems here and loads
 * with an empty stand-in instead. The stand-ins are never game data: nothing
 * but the command (and its test) may turn this on, so it is not exported from
 * the package's index.
 */

const failed = new Map<string, readonly string[]>();
let collecting = false;

/** From now on a shipped file that fails its validator is noted (`shippedProblems`) instead of thrown. Only for `pnpm content:check`. */
export function collectShippedProblems(): void {
  collecting = true;
}

/** The shipped files that failed while their modules loaded, by registry name (`items.json`, `script/away.json`), with their problems. Empty unless collecting. */
export function shippedProblems(): ReadonlyMap<string, readonly string[]> {
  return failed;
}

/**
 * A shipped file failed its validator while its module loads. Throws
 * `data/<file>:\n<one problem per line>`; while `pnpm content:check` collects,
 * notes the problems and returns `standIn` (something empty of the right
 * shape, so the modules that read it still load).
 */
export function shippedFailed<T>(file: string, problems: readonly string[], standIn: T): T {
  if (!collecting) throw new Error(`data/${file}:\n${problems.join('\n')}`);
  failed.set(file, [...problems]);
  return standIn;
}

/** What another file's validator reads of an item: its id and its kind (an `ItemDef` is one). */
export interface ItemRef {
  id: string;
  kind: string;
}

const entriesOf = (data: unknown, list: string): unknown[] => {
  const entries: unknown = typeof data === 'object' && data !== null ? (data as Record<string, unknown>)[list] : undefined;
  return Array.isArray(entries) ? entries : [];
};

/**
 * The items of items.json as the file has them, before items.ts validates it
 * in full: every entry with an id, and its kind ('' when it has none). What
 * the files that name items are checked against while items.json has problems
 * of its own, so one bad item doesn't hold them back. A file too broken to
 * have any gives none.
 */
export function rawItemRefs(items: unknown): ItemRef[] {
  return entriesOf(items, 'items').flatMap((item: unknown) => {
    const { id, kind } = typeof item === 'object' && item !== null ? (item as { id?: unknown; kind?: unknown }) : {};
    return typeof id === 'string' ? [{ id, kind: typeof kind === 'string' ? kind : '' }] : [];
  });
}

/** The word ids of words.json as the file has them, before words.ts validates it in full: what Kesh's gift is checked against while words.json has problems of its own. */
export function rawWordIds(words: unknown): string[] {
  return entriesOf(words, 'words').flatMap((word: unknown) => {
    const id: unknown = typeof word === 'object' && word !== null ? (word as { id?: unknown }).id : undefined;
    return typeof id === 'string' ? [id] : [];
  });
}

/**
 * The plot kind ids of stations.json as the file has them, before holding.ts
 * validates it in full: what words.json and pieces.json are checked against
 * when they load. A file too broken to have any gives none.
 */
export function rawPlotKindIds(stations: unknown): string[] {
  const kinds: unknown = typeof stations === 'object' && stations !== null ? (stations as { plotKinds?: unknown }).plotKinds : undefined;
  if (!Array.isArray(kinds)) return [];
  return kinds.flatMap((kind: unknown) => {
    const id: unknown = typeof kind === 'object' && kind !== null ? (kind as { id?: unknown }).id : undefined;
    return typeof id === 'string' ? [id] : [];
  });
}
