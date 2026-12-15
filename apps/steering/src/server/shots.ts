/**
 * The candidate pictures for the book (docs/tasks/steering-book.md, section 5). Each batch is a
 * folder `art/raw/book/<batch>/` with a shot table `art/jobs/book-<batch>.md` that names, per
 * shot, its source in the book and its files, and a `manifest.json` that says what became of
 * each picture. Both were written by many sessions in many shapes, so everything here reads
 * tolerantly: a row that does not parse is skipped and counted, a source that names no section
 * ties the shot to none, a picture no shot names is listed apart. Nothing here throws on a
 * file's content. Free of I/O.
 */
import { slugOf } from '../shared/book.js';
import { CANDIDATES_ROOT, findHeading, type Doc, type Heading, type Library } from './library.js';

export const JOBS_PREFIX = 'art/jobs/book-';
const BOOK = 'docs/design-book/';
const LORE = `${BOOK}lore-and-setting.md`;
/** The short names the tables use for the book's files. */
const FILE_KEYS: readonly [RegExp, string][] = [
  [/^(?:lore(?:-and-setting(?:\.md)?)?|L)\b/i, LORE],
  [/^(?:game(?:-design(?:\.md)?)?|G|GD)\b/i, `${BOOK}game-design.md`],
  [
    /^(?:art(?:-direction[\w-]*(?:\.md)?)?|A|AF|AD)\b/i,
    `${BOOK}art-direction-and-visual-briefs.md`,
  ],
  [/^(?:engineering(?:\.md)?|E)\b/i, `${BOOK}engineering.md`],
];

export interface ShotRow {
  n: string;
  name: string;
  source: string;
  /** The row's verdict cell ('' when the table has no such column). */
  verdict: string;
  /** File names (or their stems) the row names. */
  files: string[];
}

export interface ShotTable {
  title: string;
  rows: ShotRow[];
  /** Rows that did not parse. */
  skipped: number;
}

/** A table row's cells; `\|` is a bar inside a cell. Null when the line is not a row. */
function cells(line: string): string[] | null {
  const t = line.trim();
  if (!t.startsWith('|')) return null;
  const parts = t
    .replace(/\\\|/g, '\u0000')
    .split('|')
    .map((c) => c.replaceAll('\u0000', '|').trim());
  parts.shift();
  if (t.endsWith('|')) parts.pop();
  return parts;
}

const plain = (cell: string): string => cell.replace(/[*_`]/g, '').trim();

/** File names in a cell: `a.png`, a stem like `raft-waking-pro-344x192-a`, `x-a/b.png` for two. */
function fileNames(cell: string): string[] {
  const out: string[] = [];
  for (const m of cell.matchAll(/[A-Za-z0-9][A-Za-z0-9._-]*(?:\/[A-Za-z0-9._-]+)*/g)) {
    const word = m[0];
    if (!/-/.test(word) && !/\.(png|gif|jpe?g|webp)$/i.test(word)) continue;
    // `channels-pixen-384x216-a/b.png`: the same name ending in a and in b.
    const alt = /^(.*-)([a-z0-9])((?:\/[a-z0-9])+)(\.[a-z]+)?$/i.exec(word);
    if (alt?.[1] !== undefined && alt[2] !== undefined && alt[3] !== undefined) {
      for (const last of [alt[2], ...alt[3].split('/').filter((x) => x !== '')]) {
        out.push(`${alt[1]}${last}${alt[4] ?? ''}`);
      }
    } else out.push(word);
  }
  return out;
}

/**
 * The shot tables of a job file: every table with a Shot (or Beat) column and a Source column.
 * A row without a shot's name, or more than two cells off its header, is skipped and counted.
 */
export function parseShotTable(text: string): ShotTable {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const title =
    /^#\s+(.+?)\s*$/m
      .exec(text)?.[1]
      ?.replace(/^Art job\s+/i, '')
      .trim() ?? '';
  const rows: ShotRow[] = [];
  let skipped = 0;
  for (let i = 0; i < lines.length; i++) {
    const head = cells(lines[i] ?? '');
    const rule = cells(lines[i + 1] ?? '');
    if (head === null || rule === null || !rule.every((c) => /^:?-{1,}:?$/.test(c))) continue;
    const names = head.map((h) => plain(h).toLowerCase());
    const shotAt = names.findIndex((h) => /^(shot|beat)\b/.test(h));
    const sourceAt = names.findIndex((h) => /^source\b/.test(h));
    let end = i + 2;
    while (end < lines.length && cells(lines[end] ?? '') !== null) end++;
    if (shotAt !== -1 && sourceAt !== -1) {
      const numberAt = names.findIndex((h) => h === '#' || h === 'no' || h === 'no.');
      const verdictAt = names.findIndex((h) => /verdict/.test(h));
      const filesAt = names.findIndex((h) => /^(files?|pictures?)\b/.test(h));
      for (let r = i + 2; r < end; r++) {
        const row = cells(lines[r] ?? '') ?? [];
        const name = plain(row[shotAt] ?? '');
        // A row a cell or two short of its header (or over) is still read by its first columns.
        const whole = row.length === head.length;
        if (
          name === '' ||
          row.length <= Math.max(shotAt, sourceAt) ||
          Math.abs(row.length - head.length) > 2
        ) {
          skipped += 1;
          continue;
        }
        const verdictCell = !whole || verdictAt === -1 ? '' : (row[verdictAt] ?? '');
        const filesCell = !whole
          ? row.slice(Math.max(shotAt, sourceAt) + 1).join(' ')
          : filesAt === -1
            ? ''
            : (row[filesAt] ?? '');
        rows.push({
          n: numberAt === -1 ? '' : plain(row[numberAt] ?? ''),
          name,
          source: plain(row[sourceAt] ?? ''),
          verdict: plain(verdictCell),
          files: [
            ...new Set(fileNames(`${filesCell} ${verdictAt === filesAt ? '' : verdictCell}`)),
          ],
        });
      }
    }
    i = end - 1;
  }
  return { title, rows, skipped };
}

// --- a shot's source: which sections of the book it illustrates --------------------------------

export interface ShotSection {
  path: string;
  heading: Heading;
}

/** A heading by its number: `14.3` is "14.3 Setting the Writ", `7` is "7. The player's origin". */
function byNumber(doc: Doc, number: string): Heading | null {
  const re = new RegExp(`^${number.replace(/\./g, '\\.')}(?:\\.?\\s|[.:]?$)`);
  return doc.headings.find((h) => re.test(h.title)) ?? null;
}

/**
 * The sections a Source cell names. The file is the one a part opens with (`L`, `lore →`,
 * `G`, `art →`), else the one the part before it used, else `fallback`; the section is each
 * number in the part (`14.3`), else the part's words as a heading's name.
 */
export function resolveSources(lib: Library, cell: string, fallback: string): ShotSection[] {
  const out: ShotSection[] = [];
  let path = fallback;
  for (const raw of cell.split(/[;,]|\band\b/)) {
    let part = raw.trim();
    if (part === '' || /^media\//.test(part)) continue;
    for (const [re, file] of FILE_KEYS) {
      const m = re.exec(part);
      if (m !== null) {
        path = file;
        part = part
          .slice(m[0].length)
          .replace(/^\s*(?:→|->|:|§)\s*/, '')
          .trim();
        break;
      }
    }
    const doc = lib.docs.get(path);
    if (doc === undefined) continue;
    const add = (heading: Heading | null): void => {
      if (heading !== null && !out.some((s) => s.path === path && s.heading === heading)) {
        out.push({ path, heading });
      }
    };
    // A part's section number stands at its start, before any words (`2.2 The Breaking`).
    const number = /^§?\s*(\d{1,2}(?:\.\d{1,2}){0,3})\b/.exec(part)?.[1];
    if (number !== undefined) add(byNumber(doc, number));
    else if (/[A-Za-z]{3}/.test(part)) {
      const named = findHeading(doc, part.replace(/\(.*?\)/g, '').trim());
      add(named);
    }
  }
  return out;
}

// --- a batch's manifest: what became of each picture -------------------------------------------

export interface ManifestEntry {
  shot: string;
  verdict: string;
}

const words = (v: unknown): string =>
  typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : typeof v === 'number' ? String(v) : '';

/**
 * Every picture a manifest speaks of, by file name: any object with a `file` (or `files`), and
 * any object stored under a key that is a picture's name. Its verdict is its `placement` and
 * `verdict` (or `pick`, `note`), as written. A manifest that does not parse has no entries.
 */
export function parseManifest(text: string): Map<string, ManifestEntry> {
  const out = new Map<string, ManifestEntry>();
  let root: unknown;
  try {
    root = JSON.parse(text);
  } catch {
    return out;
  }
  const entry = (o: Record<string, unknown>): ManifestEntry => ({
    shot: words(o.shot) || words(o.item),
    verdict: [o.placement, o.verdict ?? o.pick ?? o.note]
      .map(words)
      .filter((w, i, all) => w !== '' && all.indexOf(w) === i)
      .join(': ')
      .slice(0, 400),
  });
  const walk = (v: unknown, depth: number): void => {
    if (depth > 6 || typeof v !== 'object' || v === null) return;
    if (Array.isArray(v)) {
      for (const x of v) walk(x, depth + 1);
      return;
    }
    const o = v as Record<string, unknown>;
    const files = [o.file, ...(Array.isArray(o.files) ? (o.files as unknown[]) : [])].filter(
      (f): f is string => typeof f === 'string',
    );
    for (const f of files) if (!out.has(f)) out.set(f, entry(o));
    for (const [key, value] of Object.entries(o)) {
      if (/\.(png|gif|jpe?g|webp)$/i.test(key) && typeof value === 'object' && value !== null) {
        if (!out.has(key)) out.set(key, entry(value as Record<string, unknown>));
      } else walk(value, depth + 1);
    }
  };
  walk(root, 0);
  return out;
}

// --- the index ---------------------------------------------------------------------------------

export interface Candidate {
  path: string;
  shot: string;
  verdict: string;
  batch: string;
}

export interface Shot {
  n: string;
  name: string;
  source: string;
  verdict: string;
  sections: ShotSection[];
  candidates: Candidate[];
}

export interface Batch {
  id: string;
  title: string;
  job: string | null;
  contacts: string[];
  shots: Shot[];
  other: Candidate[];
  skipped: number;
  pictures: number;
}

export interface ShotIndex {
  batches: Map<string, Batch>;
  /** `<path>#<heading line>` → the candidates made for that section. */
  bySection: Map<string, Candidate[]>;
}

const cache = new WeakMap<Library, ShotIndex>();

/** The file a job's sources are in when a cell names none: the first book file its text names. */
function fallbackFile(lib: Library, text: string): string {
  for (const m of text.matchAll(/`?((?:docs\/design-book\/)?[a-z-]+\.md)`?/g)) {
    const name = m[1] ?? '';
    const path = name.startsWith(BOOK) ? name : `${BOOK}${name}`;
    if (lib.docs.has(path) && !path.endsWith('/README.md')) return path;
  }
  return LORE;
}

/** Every batch of candidates in a library, shot by shot, and the sections they were made for. */
export function shotIndex(lib: Library): ShotIndex {
  const held = cache.get(lib);
  if (held !== undefined) return held;
  const folders = new Map<string, string[]>();
  for (const path of lib.pictures.keys()) {
    if (!path.startsWith(CANDIDATES_ROOT)) continue;
    const rest = path.slice(CANDIDATES_ROOT.length);
    const slash = rest.indexOf('/');
    if (slash <= 0) continue;
    const id = rest.slice(0, slash);
    folders.set(id, [...(folders.get(id) ?? []), path]);
  }
  const batches = new Map<string, Batch>();
  const bySection = new Map<string, Candidate[]>();
  for (const [id, paths] of [...folders].sort((a, b) => a[0].localeCompare(b[0]))) {
    const root = `${CANDIDATES_ROOT}${id}/`;
    const jobPath = `${JOBS_PREFIX}${id}.md`;
    const job = lib.docs.get(jobPath);
    const table =
      job === undefined ? { title: '', rows: [], skipped: 0 } : parseShotTable(job.text);
    const manifest = parseManifest(lib.docs.get(`${root}manifest.json`)?.text ?? '');
    const isContact = (p: string): boolean => /^contact[\w-]*\.png$/i.test(p.slice(root.length));
    const contacts = paths
      .filter(isContact)
      .sort((a, b) => a.length - b.length || (a < b ? -1 : 1));
    const pictures = paths.filter((p) => !isContact(p));
    const fallback = job === undefined ? LORE : fallbackFile(lib, job.text);
    const shots: Shot[] = table.rows.map((row) => ({
      n: row.n,
      name: row.name,
      source: row.source,
      verdict: row.verdict,
      sections: resolveSources(lib, row.source, fallback),
      candidates: [],
    }));
    const slugs = table.rows.map((row) =>
      // `quarry-layers: the four layers of stone…` is named by what stands before the colon.
      [...row.name.split(','), row.name.split(':')[0] ?? '']
        .map((part) => slugOf(part))
        .filter((s) => s.length >= 3),
    );
    const other: Candidate[] = [];
    for (const path of pictures) {
      const rel = path.slice(root.length);
      const stem = rel.replace(/\.[a-z]+$/i, '');
      const told = manifest.get(rel) ?? manifest.get(rel.split('/').pop() ?? rel);
      // The row that names the file; else the manifest's shot; else the shot its name opens with.
      let at = table.rows.findIndex((row) => row.files.some((f) => f === rel || f === stem));
      if (at === -1 && told !== undefined && told.shot !== '') {
        const wanted = slugOf(told.shot);
        at = table.rows.findIndex((row) => row.n === told.shot || slugOf(row.name) === wanted);
        // `14.8 Malkhut from the water` for the row "Malkhut from the water".
        if (at === -1) {
          at = table.rows.findIndex((row) => {
            const name = slugOf(row.name);
            return (
              name.length >= 6 && (wanted.endsWith(`-${name}`) || wanted.startsWith(`${name}-`))
            );
          });
        }
      }
      if (at === -1) {
        let longest = 0;
        const name = slugOf(stem);
        slugs.forEach((list, i) => {
          for (const s of list) {
            if (s.length > longest && (name === s || name.startsWith(`${s}-`))) {
              longest = s.length;
              at = i;
            }
          }
        });
      }
      const shot = at === -1 ? undefined : shots[at];
      const candidate: Candidate = {
        path,
        shot: shot?.name ?? '',
        verdict: told?.verdict ?? '',
        batch: id,
      };
      if (shot === undefined) other.push(candidate);
      else shot.candidates.push(candidate);
    }
    // A section's candidates in the table's order, shot by shot.
    for (const shot of shots) {
      for (const s of shot.sections) {
        const key = `${s.path}#${String(s.heading.line)}`;
        bySection.set(key, [...(bySection.get(key) ?? []), ...shot.candidates]);
      }
    }
    batches.set(id, {
      id,
      title: table.title === '' ? id : table.title,
      job: job === undefined ? null : jobPath,
      contacts,
      shots,
      other,
      skipped: table.skipped,
      pictures: pictures.length,
    });
  }
  const index = { batches, bySection };
  cache.set(lib, index);
  return index;
}
