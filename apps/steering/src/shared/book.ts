/**
 * The Book tab (docs/tasks/steering-book.md): what the server and the page exchange, and the few
 * rules both sides must agree on (how a query is read, how a heading becomes an address, how a
 * note names its source).
 */
import type { Role } from './types.js';

export const SHELVES = ['book', 'system', 'rules', 'reports', 'pictures'] as const;
export type ShelfId = (typeof SHELVES)[number];
export const SHELF_NAMES: Readonly<Record<ShelfId, string>> = {
  book: 'The book',
  system: 'Design system',
  rules: 'Rules',
  reports: 'Reports',
  pictures: 'Pictures',
};

// --- text ------------------------------------------------------------------------------------

/** Case and accents aside: `Séfer` and `sefer` are the same word. */
export function fold(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** A text folded, with where each folded character came from in the original. */
function foldMap(text: string): { folded: string; at: number[] } {
  let folded = '';
  const at: number[] = [];
  let i = 0;
  for (const ch of text) {
    const f = fold(ch);
    folded += f;
    for (let k = 0; k < f.length; k++) at.push(i);
    i += ch.length;
  }
  at.push(i);
  return { folded, at };
}

export const MAX_TERMS = 12;

/**
 * A query's terms, folded: each word, and each `"…"` as one exact phrase. Every term must occur
 * for a section to match.
 */
export function parseQuery(query: string): string[] {
  const terms: string[] = [];
  for (const m of query.matchAll(/"([^"]*)"|(\S+)/g)) {
    const raw = m[1] ?? m[2] ?? '';
    const term = fold(raw.replace(/"/g, '')).replace(/\s+/g, ' ').trim();
    if (term !== '' && !terms.includes(term)) terms.push(term);
  }
  return terms.slice(0, MAX_TERMS);
}

/** Where the terms occur in a text, as ranges of the original, in order and without overlaps. */
export function markRanges(text: string, terms: readonly string[]): [number, number][] {
  const { folded, at } = foldMap(text);
  const found: [number, number][] = [];
  for (const term of terms) {
    if (term === '') continue;
    for (let i = folded.indexOf(term); i !== -1; i = folded.indexOf(term, i + term.length)) {
      found.push([at[i] ?? 0, at[i + term.length] ?? text.length]);
    }
  }
  found.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const out: [number, number][] = [];
  for (const r of found) {
    const last = out[out.length - 1];
    if (last === undefined || r[0] >= last[1]) out.push(r);
  }
  return out;
}

/** A heading's part of an address: `2.1 The Fountain of Bowls` is `2-1-the-fountain-of-bowls`. */
export function slugOf(title: string): string {
  const slug = fold(title)
    .replace(/[^a-z0-9֐-׿]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug === '' ? 'section' : slug;
}

// --- addresses -------------------------------------------------------------------------------

export interface BookAddress {
  /** A file of the library, or null: the Book's front page. */
  path: string | null;
  slug: string | null;
  /** The Pictures shelf: `` for its front, else a batch. */
  pictures: string | null;
  /** A line to scroll to. */
  line: number | null;
  /** Words to mark (a search hit). */
  query: string;
}

/** `#book/<path>/<heading slug>`, `#book/pictures/<batch>`; `?l=<line>&q=<words>` for a hit. */
export function bookHash(a: Partial<BookAddress>): string {
  let hash = '#book';
  if (a.pictures != null) hash += `/pictures${a.pictures === '' ? '' : `/${a.pictures}`}`;
  else if (a.path != null) hash += `/${a.path}${a.slug == null ? '' : `/${a.slug}`}`;
  const params: string[] = [];
  if (a.line != null) params.push(`l=${String(a.line)}`);
  if (a.query != null && a.query !== '') params.push(`q=${encodeURIComponent(a.query)}`);
  return params.length === 0 ? hash : `${hash}?${params.join('&')}`;
}

/** Reads `#book…` (also `#/book…`); null when the hash is not the Book's. */
export function parseBookHash(hash: string): BookAddress | null {
  const m = /^#\/?book(?:\/([^?]*))?(?:\?(.*))?$/.exec(hash);
  if (m === null) return null;
  const out: BookAddress = { path: null, slug: null, pictures: null, line: null, query: '' };
  for (const pair of (m[2] ?? '').split('&')) {
    const [key, value = ''] = pair.split('=');
    if (key === 'l' && /^\d{1,7}$/.test(value)) out.line = Number(value);
    if (key === 'q') {
      try {
        out.query = decodeURIComponent(value).slice(0, 300);
      } catch {
        out.query = '';
      }
    }
  }
  let rest: string;
  try {
    rest = decodeURIComponent(m[1] ?? '');
  } catch {
    return out;
  }
  const parts = rest.split('/').filter((p) => p !== '');
  if (parts[0] === 'pictures') {
    out.pictures = parts[1] ?? '';
    return out;
  }
  const end = parts.findIndex((p) => /\.(md|json)$/.test(p));
  if (end === -1) return out;
  out.path = parts.slice(0, end + 1).join('/');
  out.slug = parts[end + 1] ?? null;
  return out;
}

// --- notes -----------------------------------------------------------------------------------

/** Where a note points: the same source the chat's chips use, so it always resolves. */
export interface NoteSource {
  /** The commit the note was made on. */
  sha: string;
  path: string;
  /** The section's trail, top heading first; [] for a picture or text before any heading. */
  heading: string[];
  from: number | null;
  to: number | null;
}

export const NOTE_KINDS = ['note', 'pick', 'not', 'none'] as const;
/** `pick`, `not` and `none` are the Pictures shelf's keys: Pick, Not this, None is right. */
export type NoteKind = (typeof NOTE_KINDS)[number];

export interface BookNote {
  /** The browser's own id for it (the basket's key); the server never reads it. */
  id: string;
  kind: NoteKind;
  text: string;
  /** The selected text, a heading's title or a picture's path; 300 characters at most. */
  quote: string;
  source: NoteSource;
  role: Role;
  /** A candidate's batch, for "Make a task from my picks". */
  batch?: string;
}

export const NOTE_LIMITS = { text: 4_000, quote: 300, notes: 60 } as const;

/** What a pick's note opens with; the producer reads the first of them as "place this picture". */
export const KIND_WORDS: Readonly<Record<Exclude<NoteKind, 'note'>, string>> = {
  pick: 'Pick this picture.',
  not: 'Not this picture.',
  none: 'None of these pictures is right.',
};

export const BOOK_NOTES_LINE = 'From the book:';
export const BOOK_TASK_LINE = 'Made from the Book tab';

/** `[[path → Heading → Sub:120-124]] at <commit>`: the chat's marker, with the commit. */
export function sourceMarker(s: NoteSource): string {
  const lines =
    s.from === null ? '' : s.to === null || s.to === s.from ? `:${s.from}` : `:${s.from}-${s.to}`;
  return `[[${[s.path, ...s.heading].join(' → ')}${lines}]] at ${s.sha}`;
}

export function cutQuote(text: string): string {
  const one = text.replace(/\s+/g, ' ').trim();
  return one.length > NOTE_LIMITS.quote ? `${one.slice(0, NOTE_LIMITS.quote - 1)}…` : one;
}

// --- what the server answers -------------------------------------------------------------------

export interface VersionView {
  /** `work`: the newest open session branch; `main`: taken in; `build`: one commit of main. */
  key: 'work' | 'main' | 'build';
  sha: string;
  label: string;
}

export interface OutlineEntry {
  slug: string;
  title: string;
  level: number;
  line: number;
  /** Its text differs from main's (only with Latest work selected and a session open). */
  changed: boolean;
}

export interface ShelfFile {
  path: string;
  title: string;
  /** Sections that differ from main. */
  changed: number;
}

export interface ShelfView {
  id: ShelfId;
  name: string;
  files: ShelfFile[];
}

export interface ShelvesResponse {
  version: VersionView;
  /** What the picker offers besides the builds: Latest work (when a session is open), Taken in. */
  versions: VersionView[];
  /** Latest work is being read and differs from main: the outline marks what changed. */
  compares: boolean;
  shelves: ShelfView[];
  batches: BatchSummary[];
  /** Pictures under docs/design-book/media/. */
  placed: number;
}

export interface OutlineResponse {
  path: string;
  outline: OutlineEntry[];
}

export interface CandidateView {
  path: string;
  /** The shot it was made for, or '' (a picture no shot names). */
  shot: string;
  /** The table's verdict (or the manifest's), in the art director's words; '' when none. */
  verdict: string;
  /** `placed`: the same picture stands in the book; `picked`: an open note of David's picks it. */
  state: 'placed' | 'picked' | null;
  batch: string;
}

export interface NoteLink {
  number: number;
  title: string;
  kind: 'remark' | 'task' | 'ticket';
  url: string;
}

export interface Swatch {
  name: string;
  value: string;
  usage: string;
}

export interface PageView {
  version: VersionView;
  path: string;
  shelf: ShelfId | null;
  /** The file's title. */
  title: string;
  /** The page's own heading ('' for a file's first page). */
  heading: string;
  slug: string;
  index: number;
  pages: number;
  from: number;
  to: number;
  html: string;
  prev: { slug: string; title: string } | null;
  next: { slug: string; title: string } | null;
  /** The address named a heading this file does not have: the first page is shown. */
  missing: boolean;
  /** A heading below the page's own that the address named: scroll to it. */
  anchor: number | null;
  /** Its text differs from main's (Latest work, a session open). */
  changed: boolean;
  /** Every heading on the page, for a note's source. */
  headings: { line: number; trail: string[] }[];
  role: Role;
  candidates: CandidateView[];
  notes: NoteLink[];
  swatches: Swatch[];
}

export interface SearchHit {
  path: string;
  slug: string;
  /** The heading trail, or [] for text before a file's first heading. */
  trail: string[];
  line: number;
  text: string;
}

export interface SearchGroup {
  shelf: ShelfId;
  path: string;
  title: string;
  hits: SearchHit[];
}

export interface PictureHit {
  path: string;
  caption: string;
  /** Where it opens: the page it stands on, or its batch. */
  href: string;
}

export interface SearchResponse {
  sha: string;
  terms: string[];
  groups: SearchGroup[];
  pictures: PictureHit[];
  /** Sections that matched in all; the groups hold the first of them. */
  total: number;
}

export interface BatchSummary {
  id: string;
  title: string;
  pictures: number;
}

export interface PlacedPicture {
  path: string;
  caption: string;
  /** The page it stands on, as an address; null when no page embeds it. */
  href: string | null;
  page: string;
}

export interface PicturesResponse {
  sha: string;
  placed: PlacedPicture[];
  batches: BatchSummary[];
}

export interface ShotView {
  /** The table's `#`, or ''. */
  n: string;
  name: string;
  /** The table's Source cell, as written. */
  source: string;
  /** The sections it illustrates, where the cell could be resolved. */
  sections: { path: string; trail: string[]; href: string }[];
  /** The row's verdict cell, as written; '' when the table has none. */
  verdict: string;
  candidates: CandidateView[];
}

export interface BatchView {
  sha: string;
  id: string;
  title: string;
  /** The shot table's file, or null (a batch without one). */
  job: string | null;
  /** `contact.png` first, then any further contact sheets. */
  contacts: string[];
  shots: ShotView[];
  /** Pictures no shot names. */
  other: CandidateView[];
  /** Table rows that did not parse. */
  skipped: number;
  role: Role;
}

export interface TaskRequest {
  notes: Omit<BookNote, 'id'>[];
  role?: Role;
}
