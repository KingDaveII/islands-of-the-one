/**
 * Markdown to HTML for everything the app shows, all of it untrusted (David's text, the
 * producer's, the agents', anyone's): markdown-it with raw HTML off, so a tag in the text is
 * shown as text, never parsed. On top of that, every link is checked against an allow-list
 * (http, https, mailto, and the app's own `#/board/<n>` routes); anything else stays plain
 * text. External links open in a new tab with `rel="noopener noreferrer"`. Images are not
 * loaded (a picture in an issue could be a tracker): each becomes a link to it.
 */
import MarkdownIt from 'markdown-it';
import { bookHash, slugOf } from '../shared/book.js';
import type Token from 'markdown-it/lib/token.mjs';
import type StateInline from 'markdown-it/lib/rules_inline/state_inline.mjs';

/** How the Book resolves what a page points at (book-render.ts); every answer is the server's own. */
export interface BookLinks {
  /** A link's target: a page of the Book (`internal`), another address, or null (plain text). */
  link(href: string): { href: string; internal: boolean } | null;
  /** A picture the library holds: where it is served from and its path. Null: not shown. */
  picture(src: string): { src: string; path: string } | null;
  /** The file line of the page's first line: every block says which lines it came from. */
  firstLine: number;
}

export interface RenderOptions {
  /** A page of the Book: pictures of the library are shown, links between its files stay in it. */
  book?: BookLinks;
  /** Relative links resolve against this (e.g. the GitHub folder of a report); else they stay text. */
  linkBase?: string;
  /** `#123` links to the Board's card 123 (default true). */
  issueLinks?: boolean;
}

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);
const INTERNAL_RE = /^#\/board\/\d+$/;

const escapeAttr = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The key beside a heading or a picture that opens a note on it. */
const noteKey = (attr: string, value: string): string =>
  `<button type="button" class="note-key" ${attr}="${escapeAttr(value)}">Comment</button>`;

/** A link target the page may use, or null. Internal routes come back as they are. */
export function safeHref(href: string, base?: string): string | null {
  const h = href.trim();
  if (INTERNAL_RE.test(h)) return h;
  if (h.startsWith('#')) return null;
  let url: URL;
  try {
    url = base === undefined ? new URL(h) : new URL(h, base);
  } catch {
    return null;
  }
  if (!ALLOWED_PROTOCOLS.has(url.protocol)) return null;
  return url.href;
}

function issueRef(state: StateInline, silent: boolean): boolean {
  const { src, pos } = state;
  // Never a link inside a link (markdown-it counts the nesting; its types do not list it).
  const linkLevel = (state as StateInline & { linkLevel?: number }).linkLevel ?? 0;
  if (src.charCodeAt(pos) !== 0x23 /* # */ || linkLevel > 0) return false;
  if (pos > 0 && /[\w&/]/.test(src.charAt(pos - 1))) return false;
  const m = /^#(\d{1,9})(?![\w])/.exec(src.slice(pos));
  if (m?.[1] === undefined) return false;
  if (!silent) {
    const open = state.push('link_open', 'a', 1);
    open.attrs = [['href', `#/board/${m[1]}`]];
    open.markup = 'issue';
    const text = state.push('text', '', 0);
    text.content = m[0];
    state.push('link_close', 'a', -1);
  }
  state.pos += m[0].length;
  return true;
}

const BOOK_FILES =
  '(?:docs/(?:design-book|design-system|design|reports)/[A-Za-z0-9._/-]+\\.md|CLAUDE\\.md|steering/README\\.md|(?:game-design|lore-and-setting|art-direction-and-visual-briefs|engineering|operations|workstreams)\\.md)';
/** `[[path → Heading → Sub:12-14]]`, as a note's source and the chat's markers are written. */
const MARKER_RE = new RegExp(
  `^\\[\\[(${BOOK_FILES})((?:\\s*(?:→|->)\\s*[^\\[\\]\\n→]+?)*)(?::(\\d{1,7})(?:-\\d{1,7})?)?\\]\\]`,
);
/** A heading in a written reference: it ends at punctuation, but `2.1 The Raft` keeps its dot. */
const HEADINGS = '((?:\\s*(?:→|->)\\s*(?:[^\\n→.;,()`"“”*]|\\.(?=\\S))+)+)';
/** `docs/design-book/game-design.md → Combat → The room banner`, the path in backticks or not. */
const PLAIN_RE = new RegExp(`^(\`?)(${BOOK_FILES})\\1${HEADINGS}`);
/** The same anywhere in running text. */
const PLAIN_IN_TEXT_RE = new RegExp(`(?<![\\w/.-])(${BOOK_FILES})${HEADINGS}`, 'g');

/** Where a reference to a file and a heading opens in the Book. */
export function bookRefHref(file: string, headings: string, line: string | undefined): string {
  const path = file.includes('/') || file === 'CLAUDE.md' ? file : `docs/design-book/${file}`;
  const last = headings
    .split(/\s*(?:→|->)\s*/)
    .map((h) => h.replace(/[`*_]/g, '').trim())
    .filter((h) => h !== '')
    .pop();
  return bookHash({
    path,
    slug: last === undefined ? null : slugOf(last),
    line: line === undefined ? null : Number(line),
  });
}

/**
 * A `path → Heading` reference to a file the Book shows becomes a link into the Book. The href
 * is built here from the path and the heading's slug, never taken from the text.
 */
function bookRef(state: StateInline, silent: boolean): boolean {
  const { src, pos } = state;
  const linkLevel = (state as StateInline & { linkLevel?: number }).linkLevel ?? 0;
  if (linkLevel > 0) return false;
  const code = src.charCodeAt(pos);
  // `[`, a backtick, or the first letter of one of the paths.
  if (code !== 0x5b && code !== 0x60 && !/[dCsglaeow]/.test(src.charAt(pos))) return false;
  if (pos > 0 && /[\w/.-]/.test(src.charAt(pos - 1))) return false;
  const rest = src.slice(pos, pos + 600);
  const marker = MARKER_RE.exec(rest);
  const plain = marker === null ? PLAIN_RE.exec(rest) : null;
  const m = marker ?? plain;
  if (m === null) return false;
  const file = (marker === null ? m[2] : m[1]) ?? '';
  const headings = (marker === null ? m[3] : m[2]) ?? '';
  if (!silent) {
    const open = state.push('link_open', 'a', 1);
    open.attrs = [['href', bookRefHref(file, headings, marker?.[3])]];
    open.markup = 'book';
    const text = state.push('text', '', 0);
    text.content = m[0].replace(/`/g, '').trimEnd();
    state.push('link_close', 'a', -1);
  }
  state.pos += m[0].trimEnd().length;
  return true;
}

/**
 * References in running text, which the inline rule never sees (it is asked only where the
 * text rule stops): each text token outside a link is split around them. Runs before linkify,
 * which would read `game-design.md` as a host name.
 */
function plainBookRefs(children: Token[], TokenCtor: typeof Token): Token[] {
  const out: Token[] = [];
  let depth = 0;
  for (const tok of children) {
    if (tok.type === 'link_open') depth += 1;
    if (tok.type === 'link_close') depth -= 1;
    if (tok.type !== 'text' || depth > 0 || !tok.content.includes('.md')) {
      out.push(tok);
      continue;
    }
    let last = 0;
    const text = (content: string): void => {
      if (content === '') return;
      const t = new TokenCtor('text', '', 0);
      t.content = content;
      out.push(t);
    };
    for (const m of tok.content.matchAll(PLAIN_IN_TEXT_RE)) {
      const whole = m[0].trimEnd();
      text(tok.content.slice(last, m.index));
      const open = new TokenCtor('link_open', 'a', 1);
      open.attrs = [['href', bookRefHref(m[1] ?? '', m[2] ?? '', undefined)]];
      open.markup = 'book';
      out.push(open);
      text(whole);
      out.push(new TokenCtor('link_close', 'a', -1));
      last = m.index + whole.length;
    }
    if (last === 0) out.push(tok);
    else text(tok.content.slice(last));
  }
  return out;
}

/** Checks each link, turns images into links, marks external links. */
function secureLinks(
  children: Token[],
  base: string | undefined,
  TokenCtor: typeof Token,
  book?: BookLinks,
): Token[] {
  const out: Token[] = [];
  const dropped: boolean[] = [];
  for (const tok of children) {
    if (tok.type === 'link_open' && (tok.markup === 'issue' || tok.markup === 'book')) {
      // Written by this file's own rules: an address inside the app.
      dropped.push(false);
      out.push(tok);
    } else if (tok.type === 'link_open' && book !== undefined) {
      const to = book.link(tok.attrGet('href') ?? '');
      dropped.push(to === null);
      if (to === null) continue;
      tok.attrs = [['href', to.href]];
      if (!to.internal) {
        tok.attrSet('target', '_blank');
        tok.attrSet('rel', 'noopener noreferrer');
      }
      out.push(tok);
    } else if (tok.type === 'image' && book?.picture(tok.attrGet('src') ?? '') != null) {
      const pic = book.picture(tok.attrGet('src') ?? '');
      if (pic === null) continue;
      // The library's own picture, from this server: shown where it stands.
      tok.attrs = [
        ['src', pic.src],
        ['alt', ''],
        ['class', 'pixel'],
        ['loading', 'lazy'],
        ['data-picture', pic.path],
      ];
      const key = new TokenCtor('html_inline', '', 0);
      key.content = noteKey('data-note-picture', pic.path);
      out.push(tok, key);
    } else if (tok.type === 'link_open') {
      const href = safeHref(tok.attrGet('href') ?? '', base);
      dropped.push(href === null);
      if (href === null) continue;
      tok.attrs = [['href', href]];
      if (!INTERNAL_RE.test(href)) {
        tok.attrSet('target', '_blank');
        tok.attrSet('rel', 'noopener noreferrer');
      }
      out.push(tok);
    } else if (tok.type === 'link_close') {
      if (dropped.pop() !== true) out.push(tok);
    } else if (tok.type === 'image') {
      const href = safeHref(tok.attrGet('src') ?? '', base);
      const alt = tok.children?.map((c) => c.content).join('') ?? '';
      const text = new TokenCtor('text', '', 0);
      text.content = `[image${alt === '' ? '' : `: ${alt}`}]`;
      if (href === null) {
        out.push(text);
        continue;
      }
      const open = new TokenCtor('link_open', 'a', 1);
      open.attrs = [
        ['href', href],
        ['target', '_blank'],
        ['rel', 'noopener noreferrer'],
      ];
      out.push(open, text, new TokenCtor('link_close', 'a', -1));
    } else {
      out.push(tok);
    }
  }
  return out;
}

/** The app's one way to make a renderer: raw HTML off, every link checked (the chat reuses it). */
export function makeRenderer(breaks: boolean): MarkdownIt {
  const md = new MarkdownIt({ html: false, linkify: true, typographer: false, breaks });
  md.linkify.set({ fuzzyEmail: false });
  md.inline.ruler.before('emphasis', 'issue_ref', issueRef);
  md.inline.ruler.before('backticks', 'book_ref', bookRef);
  md.core.ruler.after('inline', 'book_plain_refs', (state) => {
    for (const block of state.tokens) {
      if (block.type === 'inline' && block.children) {
        block.children = plainBookRefs(block.children, state.Token);
      }
    }
  });
  md.core.ruler.push('secure_links', (state) => {
    const env = state.env as { linkBase?: string; book?: BookLinks };
    state.tokens.forEach((block, i) => {
      if (block.type === 'inline' && block.children) {
        block.children = secureLinks(block.children, env.linkBase, state.Token, env.book);
      }
      const book = env.book;
      if (book === undefined) return;
      // Each block says which lines of the file it is, so a note and a search hit find them.
      if (block.map !== null && block.nesting >= 0) {
        block.attrSet('data-l', String(book.firstLine + block.map[0]));
        block.attrSet('data-e', String(book.firstLine + block.map[1] - 1));
      }
      const opener = state.tokens[i - 1];
      if (block.type === 'inline' && opener?.type === 'heading_open' && opener.map !== null) {
        const key = new state.Token('html_inline', '', 0);
        key.content = noteKey('data-note-heading', String(book.firstLine + opener.map[0]));
        (block.children ??= []).push(key);
      }
    });
  });
  return md;
}

/** Issue bodies and comments: single line breaks count, as on GitHub. */
const commentMd = makeRenderer(true);
/** Files (the nightly report): ordinary markdown. */
const fileMd = makeRenderer(false);

function render(md: MarkdownIt, text: string, options: RenderOptions): string {
  if (options.issueLinks === false) md.inline.ruler.disable('issue_ref');
  else md.inline.ruler.enable('issue_ref');
  const env: { linkBase?: string; book?: BookLinks } = {};
  if (options.linkBase !== undefined) env.linkBase = options.linkBase;
  if (options.book !== undefined) env.book = options.book;
  return md.render(text, env);
}

/** An issue's body or a comment, as safe HTML. */
export function renderComment(text: string, options: RenderOptions = {}): string {
  return render(commentMd, text, options);
}

/** A markdown file (a report), as safe HTML. */
export function renderFile(text: string, options: RenderOptions = {}): string {
  return render(fileMd, text, options);
}
