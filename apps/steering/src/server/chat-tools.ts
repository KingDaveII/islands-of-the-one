/**
 * The chat's tools: all read-only, all run by this server against the library and GitHub's
 * reads. There is no write tool, no web access and no shell (docs/tasks/steering-chat.md).
 * Every input is the model's output, so each is checked here before use.
 */
import type Anthropic from '@anthropic-ai/sdk';
import { hasSignature } from './bodies.js';
import type { GitHub } from './github.js';
import { GitHubError } from './github.js';
import {
  findPictures,
  listDir,
  pictureBytes,
  pictureRefusal,
  readFile,
  readSection,
  search,
  WHOLE_FILE_BYTES,
  type Library,
  type Passage,
} from './library.js';
import { TRUSTED_AUTHOR } from './rules.js';

type Tool = Anthropic.Beta.BetaTool;
type ResultContent = NonNullable<Anthropic.Beta.BetaToolResultBlockParam['content']>;

const text = (description: string) => ({ type: 'string' as const, description });

/** In a fixed order: the tools are part of the cached prefix. */
export const CHAT_TOOLS: Tool[] = [
  {
    name: 'search',
    description:
      'Search of the library, case and accents aside. Finds the sections that hold every word given, in any order; put an exact phrase in double quotes. Returns up to 40 sections, each with its path, its heading trail, the line that holds most of the words and three lines of context. Use it to find where a term is defined, then read that section.',
    input_schema: {
      type: 'object',
      properties: {
        query: text('The words; an exact phrase in double quotes.'),
        in: text('Optional path prefix, e.g. "docs/design-book/" or one file.'),
      },
      required: ['query'],
    },
  },
  {
    name: 'read_section',
    description:
      'The text of one section of a markdown file: from its heading to the next heading of the same level. Give the heading as a hit or a trail gave it ("Scratcher", or "The Unwritten → Scratcher").',
    input_schema: {
      type: 'object',
      properties: { path: text('The file.'), heading: text('The heading, or its trail.') },
      required: ['path', 'heading'],
    },
  },
  {
    name: 'read_file',
    description:
      'Lines of a file. A whole file only when it is under 60 KB; for a larger one give from_line and to_line, or use read_section.',
    input_schema: {
      type: 'object',
      properties: {
        path: text('The file.'),
        from_line: { type: 'integer', description: 'First line, from 1.' },
        to_line: { type: 'integer', description: 'Last line.' },
      },
      required: ['path'],
    },
  },
  {
    name: 'list_dir',
    description:
      'What the library holds directly in a folder: files and sub-folders ("" for the top).',
    input_schema: { type: 'object', properties: { path: text('The folder.') }, required: ['path'] },
  },
  {
    name: 'read_issue',
    description:
      'An issue or pull request opened by David’s account, with his comments and the producer’s. Other accounts’ issues and comments are not readable.',
    input_schema: {
      type: 'object',
      properties: { number: { type: 'integer', description: 'The issue or PR number.' } },
      required: ['number'],
    },
  },
  {
    name: 'find_pictures',
    description:
      'Picture files whose name or caption holds every word given (captions come from the markdown that embeds a picture). Returns paths and captions, not the pictures.',
    input_schema: {
      type: 'object',
      properties: { words: text('One or more words.') },
      required: ['words'],
    },
  },
  {
    name: 'look_at_picture',
    description:
      'Gives you the picture itself, so you can tell what it shows. PNG, GIF, JPEG or WebP under 4 MB, only from the library’s picture folders.',
    input_schema: {
      type: 'object',
      properties: { path: text('The picture.') },
      required: ['path'],
    },
  },
  {
    name: 'show_picture',
    description:
      'Puts a picture into the chat for David, with a caption. Only a picture you have looked at in this chat.',
    input_schema: {
      type: 'object',
      properties: { path: text('The picture.'), caption: text('One line: what it is.') },
      required: ['path', 'caption'],
    },
  },
];

export interface ToolContext {
  lib: Library;
  gh: Pick<GitHub, 'getIssue' | 'listComments' | 'getBlob'>;
  /** The files read in this chat, for the source chips. */
  read: Set<string>;
  /** The pictures looked at in this chat. */
  looked: Set<string>;
  /** `show_picture`: the picture goes into the reply. */
  show: (path: string, caption: string) => void;
}

export interface ToolOutcome {
  content: ResultContent;
  isError: boolean;
  /** What happened, for David: "Searched for “husk”". */
  step: string;
}

const fail = (message: string, step: string): ToolOutcome => ({
  content: message,
  isError: true,
  step,
});
const done = (content: ResultContent, step: string): ToolOutcome => ({
  content,
  isError: false,
  step,
});

const str = (v: unknown, max = 300): string | null =>
  typeof v === 'string' && v.trim() !== '' && v.length <= max ? v.trim() : null;
const int = (v: unknown): number | null =>
  typeof v === 'number' && Number.isInteger(v) && v > 0 && v < 10_000_000 ? v : null;
const cleanPath = (v: unknown): string | null => str(v)?.replace(/^\.?\/+/, '') ?? null;
const short = (path: string): string => path.split('/').pop() ?? path;
const trail = (path: string, heading: readonly string[] | null): string =>
  [path, ...(heading ?? [])].join(' → ');

function passageText(p: Passage, lines: number): string {
  const more = p.cut
    ? `\n\n[Cut here for length: read on with read_file from line ${String(p.to + 1)}.]`
    : '';
  return `${trail(p.path, p.heading)} (lines ${String(p.from)}–${String(p.to)} of ${String(lines)})\n\n${p.text}${more}`;
}

function headingsOf(lib: Library, path: string, max = 80): string {
  const doc = lib.docs.get(path);
  if (doc === undefined || doc.headings.length === 0) return 'It has no headings.';
  const list = doc.headings
    .slice(0, max)
    .map((h) => `${'  '.repeat(h.level - 1)}${h.title} (line ${String(h.line)})`);
  return `Its headings:\n${list.join('\n')}${doc.headings.length > max ? '\n…' : ''}`;
}

const ISSUE_TEXT_MAX = 20_000;
const clipText = (s: string, max: number): string =>
  s.length > max ? `${s.slice(0, max)}\n[cut: ${String(s.length - max)} more characters]` : s;

async function readIssue(ctx: ToolContext, number: number): Promise<ToolOutcome> {
  const step = `Read #${String(number)}`;
  try {
    const issue = await ctx.gh.getIssue(number);
    if (issue.author !== TRUSTED_AUTHOR) {
      return fail(
        `#${String(number)} was not opened by ${TRUSTED_AUTHOR}: not readable here.`,
        step,
      );
    }
    const comments = issue.comments > 0 ? await ctx.gh.listComments(number) : [];
    const shown = comments.filter((c) => c.author === TRUSTED_AUTHOR);
    const said = shown.map(
      (c) =>
        `--- ${hasSignature(c.body) ? 'The producer' : 'David'}, ${c.createdAt.slice(0, 10)}\n${clipText(c.body, 6_000)}`,
    );
    return done(
      [
        `#${String(number)} (${issue.isPull ? 'pull request' : 'issue'}, ${issue.state}): ${issue.title}`,
        `Labels: ${issue.labels.join(', ') || 'none'}. Opened ${issue.createdAt.slice(0, 10)}.`,
        '',
        clipText(issue.body, ISSUE_TEXT_MAX),
        ...(said.length === 0 ? ['', 'No comments by David or the producer.'] : ['', ...said]),
        ...(comments.length > shown.length
          ? [
              `(${String(comments.length - shown.length)} comments by other accounts are not shown.)`,
            ]
          : []),
      ].join('\n'),
      `${step}: ${issue.title}`,
    );
  } catch (err) {
    if (err instanceof GitHubError) {
      return fail(
        err.status === 404
          ? `There is no #${String(number)}.`
          : 'GitHub did not answer; try again.',
        step,
      );
    }
    throw err;
  }
}

/** Runs one tool call. Never throws for a bad input: the model gets an error it can act on. */
export async function runTool(
  ctx: ToolContext,
  name: string,
  input: unknown,
): Promise<ToolOutcome> {
  const args = (typeof input === 'object' && input !== null ? input : {}) as Record<
    string,
    unknown
  >;
  const { lib } = ctx;
  switch (name) {
    case 'search': {
      const query = str(args.query);
      if (query === null) return fail('Give a query of at most 300 characters.', 'Searched');
      const prefix = args.in === undefined || args.in === null ? '' : (cleanPath(args.in) ?? '');
      const found = search(lib, query, prefix);
      const step = `Searched for “${query}”${prefix === '' ? '' : ` in ${prefix}`}`;
      if (found.hits.length === 0) {
        return done(
          `Nothing in the library matches "${query}"${prefix === '' ? '' : ` under ${prefix}`}.`,
          step,
        );
      }
      const head = `${String(found.total)} section${found.total === 1 ? ' holds' : 's hold'} every word of "${query}"${found.total > found.hits.length ? `; the first ${String(found.hits.length)}` : ''}:`;
      const body = found.hits.map(
        (h) =>
          `${trail(h.path, h.heading)}:${String(h.line)}\n${h.context.map((l) => `    ${l}`).join('\n')}`,
      );
      return done([head, ...body].join('\n\n'), step);
    }
    case 'read_section': {
      const path = cleanPath(args.path);
      const heading = str(args.heading);
      if (path === null || heading === null)
        return fail('Give a path and a heading.', 'Read a section');
      const step = `Read ${short(path)} → ${heading}`;
      const doc = lib.docs.get(path);
      if (doc === undefined)
        return fail(`The library holds no file ${path}. Use list_dir or search.`, step);
      const p = readSection(lib, path, heading);
      if (p === null)
        return fail(`${path} has no heading like "${heading}". ${headingsOf(lib, path)}`, step);
      ctx.read.add(path);
      return done(passageText(p, doc.lines.length), `Read ${trail(short(path), p.heading)}`);
    }
    case 'read_file': {
      const path = cleanPath(args.path);
      if (path === null) return fail('Give a path.', 'Read a file');
      const step = `Read ${short(path)}`;
      const doc = lib.docs.get(path);
      if (doc === undefined)
        return fail(`The library holds no file ${path}. Use list_dir or search.`, step);
      const from = args.from_line === undefined ? null : int(args.from_line);
      const to = args.to_line === undefined ? null : int(args.to_line);
      if (from === null && to === null && doc.text.length > WHOLE_FILE_BYTES) {
        return fail(
          `${path} is ${String(Math.round(doc.text.length / 1024))} KB (${String(doc.lines.length)} lines): give from_line and to_line, or use read_section. ${headingsOf(lib, path)}`,
          step,
        );
      }
      const p = readFile(lib, path, from ?? undefined, to ?? undefined);
      if (p === null) return fail(`The library holds no file ${path}.`, step);
      ctx.read.add(path);
      return done(
        passageText(p, doc.lines.length),
        `${step}, lines ${String(p.from)}–${String(p.to)}`,
      );
    }
    case 'list_dir': {
      const path = typeof args.path === 'string' ? args.path.trim().replace(/^\.?\/+/, '') : '';
      const names = listDir(lib, path);
      const step = `Listed ${path === '' ? 'the library' : path}`;
      return names.length === 0
        ? fail(
            `The library holds nothing under "${path}". The top: ${listDir(lib, '').join(', ')}`,
            step,
          )
        : done(names.join('\n'), step);
    }
    case 'read_issue': {
      const number = int(args.number);
      if (number === null) return fail('Give an issue number.', 'Read an issue');
      return readIssue(ctx, number);
    }
    case 'find_pictures': {
      const words = str(args.words);
      if (words === null) return fail('Give one or more words.', 'Looked for pictures');
      const found = findPictures(lib, words);
      const step = `Looked for pictures of “${words}”`;
      return done(
        found.length === 0
          ? `No picture's name or caption holds "${words}". Try fewer or other words, or list_dir a picture folder.`
          : found.map((p) => `${p.path}${p.caption === '' ? '' : `\n    ${p.caption}`}`).join('\n'),
        step,
      );
    }
    case 'look_at_picture': {
      const path = cleanPath(args.path);
      if (path === null) return fail('Give a path.', 'Looked at a picture');
      const step = `Looked at ${short(path)}`;
      const why = pictureRefusal(lib, path);
      if (why !== null) return fail(why, step);
      let pic: Awaited<ReturnType<typeof pictureBytes>>;
      try {
        pic = await pictureBytes(ctx.gh, lib, path);
      } catch (err) {
        if (err instanceof GitHubError)
          return fail('GitHub did not give the picture; try again.', step);
        throw err;
      }
      if (pic === null) return fail('That file is not a PNG, GIF, JPEG or WebP picture.', step);
      ctx.looked.add(path);
      ctx.read.add(path);
      const caption = lib.pictures.get(path)?.caption ?? '';
      return done(
        [
          {
            type: 'image',
            source: {
              type: 'base64',
              media_type: pic.type as 'image/png' | 'image/gif' | 'image/jpeg' | 'image/webp',
              data: Buffer.from(pic.bytes).toString('base64'),
            },
          },
          {
            type: 'text',
            text: `${path}${caption === '' ? '' : `\nIts caption in the book: ${caption}`}`,
          },
        ],
        step,
      );
    }
    case 'show_picture': {
      const path = cleanPath(args.path);
      const caption = str(args.caption, 400)?.replace(/\s+/g, ' ') ?? null;
      if (path === null || caption === null)
        return fail('Give a path and a caption.', 'Showed a picture');
      const step = `Showed ${short(path)}`;
      const why = pictureRefusal(lib, path);
      if (why !== null) return fail(why, step);
      if (!ctx.looked.has(path)) {
        return fail(
          'Look at it first (look_at_picture): a picture is shown only once you have seen it.',
          step,
        );
      }
      ctx.show(path, caption);
      return done('Shown to David, with your caption.', step);
    }
    default:
      return fail(`There is no tool "${name}".`, 'Tried an unknown tool');
  }
}
