/**
 * A reply of the chat as safe HTML with its sources. The model marks a source as
 * `[[path → Heading → Sub:line]]`; each becomes a chip (a button the page wires to the source
 * sheet), checked against the library: the path must be a file it holds, the heading is the
 * file's own, and the chip says whether the chat read that file in this chat. A paragraph or
 * list item with a source is marked `said`, one without `own`: the chat's own suggestion.
 * The markdown goes through the app's sanitizing renderer (raw HTML off, links checked).
 */
import type Token from 'markdown-it/lib/token.mjs';
import type { SourceView } from '../shared/chat.js';
import { findHeading, headingAt, type Library } from './library.js';
import { makeRenderer } from './markdown.js';

const MARK_RE = /\[\[([^[\]\n]{1,400})\]\]/g;
/** Private-use characters around a source's index: they pass through markdown untouched. */
const OPEN = '';
const CLOSE = '';
const PLACE_RE = /(\d+)/g;

const escapeHtml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const baseName = (path: string): string => path.split('/').pop() ?? path;

export function sourceLabel(path: string, heading: readonly string[]): string {
  return [baseName(path), ...heading].join(' → ');
}

/** What a marker names, resolved against the library; null when it names no file it holds. */
export function resolveSource(
  raw: string,
  lib: Library,
  read: ReadonlySet<string>,
): SourceView | null {
  const parts = raw
    .split(/\s*(?:→|->)\s*/)
    .map((p) => p.replace(/`/g, '').trim())
    .filter((p) => p !== '');
  if (parts.length === 0) return null;
  let line: number | null = null;
  const last = parts.length - 1;
  const m = /^(.*?):\s*L?(\d{1,6})(?:\s*[-–]\s*\d{1,6})?$/.exec(parts[last] ?? '');
  if (m?.[1] !== undefined && m[2] !== undefined) {
    line = Number(m[2]);
    if (m[1].trim() === '') parts.pop();
    else parts[last] = m[1].trim();
  }
  let path = (parts[0] ?? '').replace(/^\.?\//, '');
  const names = parts.slice(1);
  const all = [...lib.docs.keys(), ...lib.pictures.keys()];
  if (!all.includes(path)) {
    // "game-design.md" for "docs/design-book/game-design.md", when only one file ends so.
    const ends = all.filter((p) => p === path || p.endsWith(`/${path}`));
    if (ends.length !== 1 || ends[0] === undefined) return null;
    path = ends[0];
  }
  if (lib.pictures.has(path)) {
    return {
      ref: lib.sha,
      path,
      heading: [],
      line: null,
      label: baseName(path),
      read: read.has(path),
      picture: true,
    };
  }
  const doc = lib.docs.get(path);
  if (doc === undefined) return null;
  const named = names.length === 0 ? null : findHeading(doc, names.join(' → '));
  const at = named ?? (line === null ? null : headingAt(doc, line));
  if (line !== null && line > doc.lines.length) line = null;
  const heading = at?.trail ?? [];
  return {
    ref: lib.sha,
    path,
    heading,
    line: line ?? at?.line ?? null,
    label: sourceLabel(path, heading),
    read: read.has(path),
    picture: false,
  };
}

const md = makeRenderer(false);
md.core.ruler.push('chat_sources', (state) => {
  const tokens = state.tokens;
  const sourced = new Map<Token, boolean>();
  tokens.forEach((tok, i) => {
    if (tok.type !== 'inline') return;
    const opener = tokens[i - 1];
    if (opener === undefined || opener.type !== 'paragraph_open') return;
    let target: Token = opener;
    if (opener.hidden) {
      // A tight list hides its paragraphs: the list item carries the mark.
      for (let j = i - 2; j >= 0; j--) {
        const t = tokens[j];
        if (t?.type === 'list_item_open' && t.level === opener.level - 1) {
          target = t;
          break;
        }
      }
      if (target === opener) return;
    }
    const has = tok.content.includes(OPEN);
    sourced.set(target, (sourced.get(target) ?? false) || has);
  });
  for (const [tok, has] of sourced) tok.attrJoin('class', has ? 'said' : 'own');
});

export interface Rendered {
  html: string;
  sources: SourceView[];
}

/**
 * Renders one stretch of a reply. `sources` is the message's list so far: new sources are added
 * to it and the chips carry their index in it.
 */
export function renderReply(
  text: string,
  lib: Library,
  read: ReadonlySet<string>,
  sources: SourceView[],
): string {
  const clean = text.replaceAll(OPEN, '').replaceAll(CLOSE, '');
  const marked = clean.replace(MARK_RE, (_whole, raw: string) => {
    const source = resolveSource(raw, lib, read);
    if (source === null) return `(${raw.trim()})`;
    let index = sources.findIndex(
      (s) => s.path === source.path && s.label === source.label && s.line === source.line,
    );
    if (index === -1) index = sources.push(source) - 1;
    return `${OPEN}${String(index)}${CLOSE}`;
  });
  md.inline.ruler.enable('issue_ref');
  return md.render(marked, {}).replace(PLACE_RE, (_all, n: string) => {
    const s = sources[Number(n)];
    if (s === undefined) return '';
    const title = `${s.path}${s.line === null ? '' : `, line ${String(s.line)}`}${s.read ? '' : ' (not read in this chat)'}`;
    return `<button type="button" class="src${s.read ? '' : ' unread'}" data-src="${n}" title="${escapeHtml(title)}">${escapeHtml(s.label)}</button>`;
  });
}

/** A reply as plain text: the record's draft carries no source markers. */
export function stripSources(text: string): string {
  return text
    .replace(MARK_RE, '')
    .replace(/[ \t]+([.,;:])/g, '$1')
    .replace(/[ \t]+$/gm, '')
    .trim();
}
