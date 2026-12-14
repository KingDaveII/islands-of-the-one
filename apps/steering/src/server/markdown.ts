/**
 * Markdown to HTML for everything the app shows, all of it untrusted (David's text, the
 * producer's, the agents', anyone's): markdown-it with raw HTML off, so a tag in the text is
 * shown as text, never parsed. On top of that, every link is checked against an allow-list
 * (http, https, mailto, and the app's own `#/board/<n>` routes); anything else stays plain
 * text. External links open in a new tab with `rel="noopener noreferrer"`. Images are not
 * loaded (a picture in an issue could be a tracker): each becomes a link to it.
 */
import MarkdownIt from 'markdown-it';
import type Token from 'markdown-it/lib/token.mjs';
import type StateInline from 'markdown-it/lib/rules_inline/state_inline.mjs';

export interface RenderOptions {
  /** Relative links resolve against this (e.g. the GitHub folder of a report); else they stay text. */
  linkBase?: string;
  /** `#123` links to the Board's card 123 (default true). */
  issueLinks?: boolean;
}

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);
const INTERNAL_RE = /^#\/board\/\d+$/;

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

/** Checks each link, turns images into links, marks external links. */
function secureLinks(
  children: Token[],
  base: string | undefined,
  TokenCtor: typeof Token,
): Token[] {
  const out: Token[] = [];
  const dropped: boolean[] = [];
  for (const tok of children) {
    if (tok.type === 'link_open') {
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
  md.core.ruler.push('secure_links', (state) => {
    const env = state.env as { linkBase?: string };
    for (const block of state.tokens) {
      if (block.type === 'inline' && block.children) {
        block.children = secureLinks(block.children, env.linkBase, state.Token);
      }
    }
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
  const env: { linkBase?: string } = {};
  if (options.linkBase !== undefined) env.linkBase = options.linkBase;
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
