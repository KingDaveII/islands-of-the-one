/**
 * The library: a searchable copy of the project's text at one commit, held in memory, for the
 * Book tab (docs/tasks/steering-book.md) and the chat beside a ticket
 * (docs/tasks/steering-chat.md). The text files are read from GitHub once
 * per commit (the tree, then each blob; a blob already held from an earlier commit is not read
 * again); pictures are listed by path only and read when one is looked at or shown. Markdown is
 * indexed by heading, so a hit says which section it is in. Free of I/O but for `buildLibrary`
 * and `pictureBytes`.
 */
import { fold, parseQuery } from '../shared/book.js';
import type { GitHub, TreeEntry } from './github.js';

/** Where the library's text lives: a folder (every `.md` or `.json` under it) or one file. */
const TEXT_SOURCES: readonly { prefix: string; ext: string; deep: boolean }[] = [
  { prefix: 'docs/design-book/', ext: '.md', deep: true },
  { prefix: 'docs/design-system/', ext: '.md', deep: true },
  { prefix: 'docs/design/', ext: '.md', deep: true },
  { prefix: 'docs/reports/', ext: '.md', deep: true },
  { prefix: 'docs/tasks/', ext: '.md', deep: true },
  { prefix: 'packages/shared/data/', ext: '.json', deep: false },
  { prefix: 'art/jobs/', ext: '.md', deep: false },
];
const TEXT_FILES: readonly string[] = [
  'steering/README.md',
  'CLAUDE.md',
  'art/ledger.md',
  'docs/design-system/tokens.json',
];
/** A batch of candidate pictures says what became of each in its manifest. */
const MANIFEST_RE = /^art\/raw\/book\/[A-Za-z0-9._-]+\/manifest\.json$/;
/** The candidate pictures for the book: this folder of `art/raw/` and no other. */
export const CANDIDATES_ROOT = 'art/raw/book/';

/** The only folders a picture is ever listed in, looked at in or served from. */
export const PICTURE_ROOTS: readonly string[] = [
  'docs/design-book/media/',
  'art/review/',
  'art/sheets/',
  'docs/screenshots/',
  'docs/design-system/assets/',
  CANDIDATES_ROOT,
];
export const PICTURE_TYPES: Readonly<Record<string, string>> = {
  png: 'image/png',
  gif: 'image/gif',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

/** One text file at most this large; larger ones are left out and listed as such. */
export const MAX_FILE_BYTES = 2 * 1024 * 1024;
/** All text together at most this much (the real library is about 7 MB). */
export const MAX_LIBRARY_BYTES = 24 * 1024 * 1024;
/** A picture is looked at or shown only under this size. */
export const MAX_PICTURE_BYTES = 4 * 1024 * 1024;
/** `read_file` gives a whole file only under this size; `read_section` cuts a section at it. */
export const WHOLE_FILE_BYTES = 60 * 1024;
export const MAX_HITS = 40;

export interface Heading {
  /** 1-based line of the heading. */
  line: number;
  level: number;
  title: string;
  /** The titles from the file's top heading down to this one. */
  trail: string[];
  /** The last line of the section (before the next heading of its level or above). */
  end: number;
}

export interface Doc {
  path: string;
  sha: string;
  text: string;
  lines: string[];
  /** The lines without case or accents, for the search. */
  lower: string[];
  /** Markdown only; [] for JSON. */
  headings: Heading[];
}

export interface Picture {
  path: string;
  sha: string;
  size: number;
  /** From the markdown that embeds it (its alt text), if any does. */
  caption: string;
}

export interface Library {
  /** The commit it was read at. */
  sha: string;
  docs: Map<string, Doc>;
  pictures: Map<string, Picture>;
  /** Text files left out for their size. */
  skipped: string[];
  bytes: number;
}

export function isTextPath(path: string): boolean {
  if (TEXT_FILES.includes(path) || MANIFEST_RE.test(path)) return true;
  return TEXT_SOURCES.some(
    (s) =>
      path.startsWith(s.prefix) &&
      path.endsWith(s.ext) &&
      (s.deep || !path.slice(s.prefix.length).includes('/')),
  );
}

/** A picture's media type from its path, or null when the path is not a listable picture. */
export function pictureType(path: string): string | null {
  if (path.includes('..') || path.includes('\\') || path.startsWith('/')) return null;
  if (!PICTURE_ROOTS.some((r) => path.startsWith(r))) return null;
  const ext = /\.([A-Za-z0-9]+)$/.exec(path)?.[1]?.toLowerCase() ?? '';
  return PICTURE_TYPES[ext] ?? null;
}

/** What the bytes really are (a file's name proves nothing), or null. */
export function sniffPicture(bytes: Uint8Array): string | null {
  const at = (i: number): number => bytes[i] ?? -1;
  const ascii = (from: number, text: string): boolean =>
    Array.from({ length: text.length }, (_, i) => i).every(
      (i) => at(from + i) === text.charCodeAt(i),
    );
  if (at(0) === 0x89 && ascii(1, 'PNG') && at(4) === 0x0d && at(5) === 0x0a) return 'image/png';
  if (ascii(0, 'GIF87a') || ascii(0, 'GIF89a')) return 'image/gif';
  if (at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return 'image/jpeg';
  if (ascii(0, 'RIFF') && ascii(8, 'WEBP')) return 'image/webp';
  return null;
}

const HEADING_RE = /^(#{1,6})\s+(.+?)\s*#*\s*$/;
const FENCE_RE = /^\s*(```|~~~)/;

/** A markdown file's headings (those inside code fences are not headings). */
export function indexHeadings(lines: readonly string[]): Heading[] {
  const out: Heading[] = [];
  const open: Heading[] = [];
  let fenced = false;
  lines.forEach((line, i) => {
    if (FENCE_RE.test(line)) {
      fenced = !fenced;
      return;
    }
    if (fenced) return;
    const m = HEADING_RE.exec(line);
    if (m?.[1] === undefined || m[2] === undefined) return;
    const level = m[1].length;
    while (open.length > 0 && (open[open.length - 1]?.level ?? 0) >= level) {
      const done = open.pop();
      if (done !== undefined) done.end = i;
    }
    const h: Heading = {
      line: i + 1,
      level,
      title: m[2].replace(/[*_`]/g, '').trim(),
      trail: [],
      end: lines.length,
    };
    h.trail = [...open.map((o) => o.title), h.title];
    open.push(h);
    out.push(h);
  });
  return out;
}

export function makeDoc(path: string, sha: string, text: string): Doc {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  return {
    path,
    sha,
    text,
    lines,
    lower: lines.map(fold),
    headings: path.endsWith('.md') ? indexHeadings(lines) : [],
  };
}

/** The section a line is in: the last heading at or before it. */
export function headingAt(doc: Doc, line: number): Heading | null {
  let found: Heading | null = null;
  for (const h of doc.headings) {
    if (h.line > line) break;
    found = h;
  }
  return found;
}

const IMAGE_RE = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;

/** `media/x.png` in `docs/design-book/a.md` is `docs/design-book/media/x.png`. */
export function resolvePath(from: string, target: string): string | null {
  if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith('#')) return null;
  const parts = target.startsWith('/') ? [] : from.split('/').slice(0, -1);
  for (const seg of target.split(/[?#]/)[0]?.split('/') ?? []) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') {
      if (parts.length === 0) return null;
      parts.pop();
    } else parts.push(seg);
  }
  return parts.join('/');
}

/** Builds the library from a commit's files as text (the tests' way in, and `buildLibrary`'s). */
export function libraryOf(
  sha: string,
  texts: readonly { path: string; sha: string; text: string }[],
  pictures: readonly TreeEntry[],
  skipped: readonly string[] = [],
): Library {
  const docs = new Map<string, Doc>();
  let bytes = 0;
  for (const t of [...texts].sort((a, b) => a.path.localeCompare(b.path))) {
    docs.set(t.path, makeDoc(t.path, t.sha, t.text));
    bytes += t.text.length;
  }
  const pics = new Map<string, Picture>();
  for (const p of [...pictures].sort((a, b) => a.path.localeCompare(b.path))) {
    pics.set(p.path, { path: p.path, sha: p.sha, size: p.size, caption: '' });
  }
  for (const doc of docs.values()) {
    if (!doc.path.endsWith('.md')) continue;
    for (const m of doc.text.matchAll(IMAGE_RE)) {
      const target = resolvePath(doc.path, m[2] ?? '');
      const pic = target === null ? undefined : pics.get(target);
      if (pic !== undefined && pic.caption === '') pic.caption = (m[1] ?? '').trim();
    }
  }
  return { sha, docs, pictures: pics, skipped: [...skipped], bytes };
}

async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (t: T) => Promise<R>) {
  const out = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      for (let i = next++; i < items.length; i = next++) {
        out[i] = await fn(items[i] as T);
      }
    }),
  );
  return out;
}

/**
 * Reads the library at a commit. `held` is an earlier library: a file whose blob has not
 * changed is taken from it instead of from GitHub.
 */
export async function buildLibrary(
  gh: Pick<GitHub, 'getTree' | 'getBlob'>,
  sha: string,
  held: Library | null = null,
): Promise<Library> {
  const tree = await gh.getTree(sha);
  const known = new Map<string, string>();
  for (const d of held?.docs.values() ?? []) known.set(d.sha, d.text);
  const wanted = tree.entries.filter((e) => isTextPath(e.path));
  const skipped: string[] = [];
  let budget = MAX_LIBRARY_BYTES;
  const take = wanted.filter((e) => {
    if (e.size > MAX_FILE_BYTES || e.size > budget) {
      skipped.push(e.path);
      return false;
    }
    budget -= e.size;
    return true;
  });
  const decoder = new TextDecoder('utf-8');
  const texts = await mapLimit(take, 8, async (e) => ({
    path: e.path,
    sha: e.sha,
    text: known.get(e.sha) ?? decoder.decode(await gh.getBlob(e.sha)),
  }));
  const pictures = tree.entries.filter((e) => pictureType(e.path) !== null);
  return libraryOf(sha, texts, pictures, skipped);
}

// --- search ----------------------------------------------------------------------------------

export interface Hit {
  path: string;
  /** The section's trail, or null (JSON, or text before a file's first heading). */
  heading: string[] | null;
  /** The line of the section that holds most of the words (the heading itself when it does). */
  line: number;
  /** The line before, the line and the line after. */
  context: string[];
}

export interface SearchResult {
  hits: Hit[];
  /** How many sections matched in all (hits are the first `limit`). */
  total: number;
  /** The query's words and phrases, without case or accents. */
  terms: string[];
}

export interface SearchOptions {
  /** Only files under this folder (or this file). */
  prefix?: string;
  /** Only these files. */
  only?: (path: string) => boolean;
  /** At most this many hits (MAX_HITS). */
  limit?: number;
}

const clip = (line: string): string => (line.length > 400 ? `${line.slice(0, 400)}…` : line);

/**
 * The sections that hold every word of the query, in any order; `"…"` is an exact phrase; case
 * and accents are ignored. A section is a heading with its own text, up to the next heading of
 * any level, and the headings above it count as its words too (so `Enemies Husk` finds the Husk
 * under Enemies). Sections whose own title holds every word come first, then the rest in path
 * order. The Book's search box and the chat's `search` tool are both this function.
 */
export function search(
  lib: Library,
  query: string,
  options: string | SearchOptions = {},
): SearchResult {
  const opts = typeof options === 'string' ? { prefix: options } : options;
  const terms = parseQuery(query);
  if (terms.length === 0) return { hits: [], total: 0, terms };
  const prefix = opts.prefix ?? '';
  const found: { doc: Doc; line: number; heading: Heading | null; title: boolean }[] = [];
  for (const doc of lib.docs.values()) {
    if (!doc.path.startsWith(prefix) || opts.only?.(doc.path) === false) continue;
    // The blocks: the text before the first heading, then each heading's own text.
    const starts = [0, ...doc.headings.map((h) => h.line - 1)];
    starts.forEach((start, b) => {
      const heading = b === 0 ? null : (doc.headings[b - 1] ?? null);
      const end = starts[b + 1] ?? doc.lines.length;
      if (b === 0 && end === 0) return;
      const above = heading === null ? '' : fold(heading.trail.slice(0, -1).join('\n'));
      const own = doc.lower.slice(start, end);
      const all = `${above}\n${own.join('\n')}`;
      if (!terms.every((t) => all.includes(t))) return;
      let best = start;
      let most = -1;
      for (let i = start; i < end; i++) {
        const lineText = doc.lower[i] ?? '';
        const n = terms.filter((t) => lineText.includes(t)).length;
        if (n > most) {
          most = n;
          best = i;
        }
      }
      const titleText = heading === null ? '' : (doc.lower[start] ?? '');
      found.push({
        doc,
        line: best + 1,
        heading,
        title: heading !== null && terms.every((t) => titleText.includes(t)),
      });
    });
  }
  const ordered = [...found.filter((f) => f.title), ...found.filter((f) => !f.title)];
  return {
    total: found.length,
    terms,
    hits: ordered.slice(0, opts.limit ?? MAX_HITS).map(({ doc, line, heading }) => ({
      path: doc.path,
      heading: heading?.trail ?? null,
      line,
      context: [doc.lines[line - 2], doc.lines[line - 1], doc.lines[line]]
        .filter((l): l is string => l !== undefined)
        .map(clip),
    })),
  };
}

// --- reading ---------------------------------------------------------------------------------

export interface Passage {
  path: string;
  heading: string[] | null;
  from: number;
  to: number;
  text: string;
  /** Cut at WHOLE_FILE_BYTES: read on from `to + 1`. */
  cut: boolean;
}

const norm = (s: string): string =>
  s.replace(/[*_`]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * The heading a name means: its title exactly; else a trail written `A → B` or `A > B`; else
 * the first title that contains it. Null when none does.
 */
export function findHeading(doc: Doc, name: string): Heading | null {
  const parts = name
    .split(/\s*(?:→|->|>|\/)\s*/)
    .map(norm)
    .filter((p) => p !== '');
  const last = parts[parts.length - 1];
  if (last === undefined) return null;
  const whole = norm(name);
  const exact = doc.headings.filter((h) => norm(h.title) === whole || norm(h.title) === last);
  if (exact.length > 0) {
    // With a trail, the heading whose own trail holds every part given.
    return (
      exact.find((h) => parts.every((p) => h.trail.some((t) => norm(t) === p))) ?? exact[0] ?? null
    );
  }
  return doc.headings.find((h) => norm(h.title).includes(last)) ?? null;
}

function passage(doc: Doc, from: number, to: number, heading: string[] | null): Passage {
  let end = Math.min(to, doc.lines.length);
  let size = 0;
  let cut = false;
  for (let i = from; i <= end; i++) {
    size += (doc.lines[i - 1]?.length ?? 0) + 1;
    if (size > WHOLE_FILE_BYTES) {
      end = Math.max(from, i - 1);
      cut = true;
      break;
    }
  }
  return {
    path: doc.path,
    heading,
    from,
    to: end,
    text: doc.lines.slice(from - 1, end).join('\n'),
    cut,
  };
}

/** A section: from its heading to the next heading of its level or above. */
export function readSection(lib: Library, path: string, heading: string): Passage | null {
  const doc = lib.docs.get(path);
  if (doc === undefined) return null;
  const h = findHeading(doc, heading);
  return h === null ? null : passage(doc, h.line, h.end, h.trail);
}

/** Lines of a file; the whole of it only when it is under WHOLE_FILE_BYTES. */
export function readFile(lib: Library, path: string, from?: number, to?: number): Passage | null {
  const doc = lib.docs.get(path);
  if (doc === undefined) return null;
  const start = Math.max(1, Math.min(from ?? 1, doc.lines.length));
  const end = Math.max(start, Math.min(to ?? doc.lines.length, doc.lines.length));
  return passage(doc, start, end, headingAt(doc, start)?.trail ?? null);
}

/** What is directly in a folder: sub-folders (with a `/`) and files, text and pictures. */
export function listDir(lib: Library, path: string): string[] {
  const prefix =
    path === '' || path === '/' || path === '.' ? '' : `${path.replace(/^\/+|\/+$/g, '')}/`;
  const names = new Set<string>();
  for (const p of [...lib.docs.keys(), ...lib.pictures.keys()]) {
    if (!p.startsWith(prefix)) continue;
    const rest = p.slice(prefix.length);
    const slash = rest.indexOf('/');
    names.add(slash === -1 ? rest : rest.slice(0, slash + 1));
  }
  return [...names].sort();
}

/** Pictures whose path or caption holds every word, those with a caption first. */
export function findPictures(lib: Library, words: string, limit = 40): Picture[] {
  const wanted = parseQuery(words);
  if (wanted.length === 0) return [];
  const found = [...lib.pictures.values()].filter((p) => {
    const hay = fold(`${p.path} ${p.caption}`);
    return wanted.every((w) => hay.includes(w));
  });
  return [...found.filter((p) => p.caption !== ''), ...found.filter((p) => p.caption === '')].slice(
    0,
    limit,
  );
}

/** Why a picture cannot be looked at or shown, or null when it can. */
export function pictureRefusal(lib: Library, path: string): string | null {
  if (pictureType(path) === null) {
    return 'Not a picture the library holds: only PNG, GIF, JPEG and WebP files under its picture folders.';
  }
  const pic = lib.pictures.get(path);
  if (pic === undefined) return 'There is no such picture at this commit.';
  if (pic.size > MAX_PICTURE_BYTES) return 'That picture is over 4 MB.';
  return null;
}

/** A picture's bytes and what they are; null when the bytes are not one of the picture types. */
export async function pictureBytes(
  gh: Pick<GitHub, 'getBlob'>,
  lib: Library,
  path: string,
): Promise<{ type: string; bytes: Uint8Array } | null> {
  const pic = lib.pictures.get(path);
  if (pic === undefined || pictureRefusal(lib, path) !== null) return null;
  const bytes = await gh.getBlob(pic.sha);
  const type = sniffPicture(bytes);
  if (type === null || bytes.length > MAX_PICTURE_BYTES) return null;
  return { type, bytes };
}
