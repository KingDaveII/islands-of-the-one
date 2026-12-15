/**
 * The Book tab's routes (docs/tasks/steering-book.md): the shelves, a page, the search, the
 * pictures, a note's check and "Make a task". Every route needs a session like any other (none
 * is on app.ts's allow-list). Only the library is ever read or served: a path is looked up in
 * the library at a commit this server chose, never resolved against anything else. The one
 * write is an issue; nothing is written to the repo.
 */
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  bookHash,
  cutQuote,
  NOTE_KINDS,
  NOTE_LIMITS,
  SHELF_NAMES,
  SHELVES,
  type BatchSummary,
  type BatchView,
  type CandidateView,
  type NoteKind,
  type NoteLink,
  type NoteSource,
  type OutlineResponse,
  type PageView,
  type PicturesResponse,
  type SearchGroup,
  type SearchResponse,
  type ShelfId,
  type ShelvesResponse,
} from '../shared/book.js';
import type { SourceSheet } from '../shared/chat.js';
import { ROLES, type CreatedResponse, type Role } from '../shared/types.js';
import {
  buildTaskBody,
  hasSignature,
  parseRemark,
  parseTaskBody,
  taskTitle,
  type NoteBody,
} from './bodies.js';
import { renderPage } from './book-render.js';
import type { GitHub, Issue } from './github.js';
import {
  CANDIDATES_ROOT,
  findHeading,
  findPictures,
  headingAt,
  isTextPath,
  pictureType,
  readFile,
  readSection,
  search,
  type Doc,
  type Library,
} from './library.js';
import { renderFile } from './markdown.js';
import { publicProblems, type PublicRules } from './record.js';
import { isTrusted, kindOf, LABEL, TRUSTED_AUTHOR } from './rules.js';
import {
  changedHeadings,
  findPage,
  MEDIA,
  NoMain,
  pageAt,
  pageChanged,
  pagesOf,
  placedPictures,
  roleFor,
  shelfFiles,
  shelfOf,
  swatchesOf,
  titleOf,
  type Libraries,
  type Page,
} from './shelf.js';
import { shotIndex, type Candidate, type ShotIndex } from './shots.js';
import type { Problem } from '../shared/chat.js';

export interface BookDeps {
  app: FastifyInstance;
  /** A route's full path under the base path. */
  r: (path: string) => string;
  github: GitHub;
  libraries: Libraries;
  repoUrl: string;
  publicRules: PublicRules;
  /** A refusal with words for David: thrown, never returned. */
  fail: (code: string, message: string, status?: number) => never;
  /** A text that may not go to the public repo. */
  notPublic: (problems: Problem[]) => never;
  body: (req: FastifyRequest) => Record<string, unknown>;
}

/** A note as David sent it, checked. */
export interface CheckedNote extends NoteBody {
  role: Role;
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Whether a path is one the library could hold: its text sources and picture roots only. */
export function isLibraryPath(path: string): boolean {
  if (path.length > 300 || path.includes('..') || path.includes('\\') || path.startsWith('/')) {
    return false;
  }
  return isTextPath(path) || pictureType(path) !== null;
}

/** A note from the page, or the reason it is refused. */
export function checkNote(raw: unknown): CheckedNote | string {
  if (!isObject(raw)) return 'A note must be an object.';
  const kind = raw.kind ?? 'note';
  if (typeof kind !== 'string' || !(NOTE_KINDS as readonly string[]).includes(kind)) {
    return 'A note’s kind is not one the Book makes.';
  }
  const text = typeof raw.text === 'string' ? raw.text.replace(/\r\n?/g, '\n').trim() : null;
  if (text === null || text.length > NOTE_LIMITS.text) {
    return `A note is text of at most ${String(NOTE_LIMITS.text)} characters.`;
  }
  if (text === '' && kind === 'note') return 'A note is empty.';
  if (hasSignature(text)) {
    return 'That line is the nightly producer’s signature; the app never posts it.';
  }
  if (typeof raw.quote !== 'string' || raw.quote.trim() === '') return 'A note needs its quote.';
  const s = raw.source;
  if (!isObject(s)) return 'A note needs its source.';
  if (typeof s.sha !== 'string' || !/^[0-9a-f]{40}$/.test(s.sha)) {
    return 'A note’s source needs the commit it was made on.';
  }
  if (typeof s.path !== 'string' || !isLibraryPath(s.path)) {
    return 'A note’s source must be a file or a picture of the library.';
  }
  const heading = s.heading ?? [];
  if (
    !Array.isArray(heading) ||
    heading.length > 8 ||
    !heading.every((h) => typeof h === 'string' && h.length <= 300)
  ) {
    return 'A note’s source has a heading trail that is not one.';
  }
  const line = (v: unknown): number | null | undefined =>
    v === null || v === undefined
      ? null
      : typeof v === 'number' && Number.isInteger(v) && v >= 1 && v < 10_000_000
        ? v
        : undefined;
  const from = line(s.from);
  const to = line(s.to);
  if (from === undefined || to === undefined || (from !== null && to !== null && to < from)) {
    return 'A note’s source has lines that are not lines.';
  }
  const role = raw.role;
  const trail = (heading as string[]).map((h) => h.replace(/[\n→[\]]/g, ' ').trim());
  if (role !== undefined && !(ROLES as readonly unknown[]).includes(role)) {
    return `A note’s role must be one of ${ROLES.join(', ')}.`;
  }
  return {
    kind: kind as NoteKind,
    text,
    quote: cutQuote(raw.quote),
    source: { sha: s.sha, path: s.path, heading: trail, from, to: from === null ? null : to },
    role: (role as Role | undefined) ?? roleFor(s.path, trail),
  };
}

/** The notes of a request, checked for shape and for what may not be public. */
export function checkNotes(
  raw: unknown,
  deps: Pick<BookDeps, 'fail' | 'notPublic' | 'publicRules'>,
) {
  if (!Array.isArray(raw) || raw.length > NOTE_LIMITS.notes) {
    return deps.fail('bad_body', `notes must be a list of at most ${String(NOTE_LIMITS.notes)}.`);
  }
  const notes: CheckedNote[] = [];
  for (const item of raw) {
    const note = checkNote(item);
    if (typeof note === 'string') return deps.fail('bad_body', note);
    // A note becomes public text: the record's check, on his words and on the quote.
    const problems = publicProblems(`${note.text}\n${note.quote}`, deps.publicRules);
    if (problems.length > 0) return deps.notPublic(problems);
    notes.push(note);
  }
  return notes;
}

/** David's open remarks, tasks and tickets with the notes from the Book each holds. */
async function openNotes(gh: GitHub): Promise<{ issue: Issue; notes: NoteBody[] }[]> {
  const issues = await gh.listIssues({ state: 'open', creator: TRUSTED_AUTHOR });
  const out: { issue: Issue; notes: NoteBody[] }[] = [];
  for (const issue of issues) {
    if (!isTrusted(issue)) continue;
    const notes =
      kindOf(issue) === 'remark'
        ? (parseRemark(issue.body).notes ?? [])
        : (parseTaskBody(issue.body) ?? []);
    if (notes.length > 0) out.push({ issue, notes });
  }
  return out;
}

const linkOf = (issue: Issue): NoteLink => {
  const kind = kindOf(issue);
  return {
    number: issue.number,
    title: issue.title,
    kind,
    url:
      kind === 'remark'
        ? '#/comments'
        : kind === 'ticket'
          ? `#/needs/${issue.number}`
          : `#/board/${issue.number}`,
  };
};

/** The page of a file a note's source stands on, as the file is now. */
function pageOfSource(doc: Doc, source: NoteSource, sha: string): Page {
  const named = source.heading.length === 0 ? null : findHeading(doc, source.heading.join(' → '));
  if (named !== null) return pageAt(doc, named.line);
  return pageAt(doc, source.sha === sha && source.from !== null ? source.from : 1);
}

function candidateViews(
  lib: Library,
  list: readonly Candidate[],
  picked: ReadonlySet<string>,
): CandidateView[] {
  const placed = new Set(
    [...lib.pictures.values()].filter((p) => p.path.startsWith(MEDIA)).map((p) => p.sha),
  );
  return list.map((c) => ({
    ...c,
    state: placed.has(lib.pictures.get(c.path)?.sha ?? '')
      ? 'placed'
      : picked.has(c.path)
        ? 'picked'
        : null,
  }));
}

const summaries = (index: ShotIndex): BatchSummary[] =>
  [...index.batches.values()].map((b) => ({ id: b.id, title: b.title, pictures: b.pictures }));

export function registerBook(deps: BookDeps): void {
  const { app, r, github: gh, libraries, fail } = deps;

  const query = (req: FastifyRequest): Record<string, unknown> =>
    req.query as Record<string, unknown>;

  /** The version the picker names: `work`, `main` or a build of main. An unknown one is refused. */
  async function versionOf(req: FastifyRequest) {
    const v = query(req).v ?? 'work';
    if (typeof v !== 'string' || !/^(work|main|[0-9a-f]{40})$/.test(v)) {
      return fail('bad_ref', 'v must be work, main or a build.');
    }
    let got: Awaited<ReturnType<Libraries['version']>>;
    try {
      got = await libraries.version(v);
    } catch (err) {
      if (err instanceof NoMain) return fail('no_main', err.message, 502);
      throw err;
    }
    return got ?? fail('bad_ref', 'That build is not one of main’s.', 404);
  }

  const shaOf = (q: Record<string, unknown>): string => {
    const ref = q.ref;
    if (typeof ref !== 'string' || !/^[0-9a-f]{40}$/.test(ref)) {
      return fail('bad_ref', 'ref must be a commit.');
    }
    return ref;
  };
  /** A path as asked for: never a `..`, a backslash or an absolute one. The library decides the rest. */
  const pathOf = (q: Record<string, unknown>): string => {
    const path = q.path;
    if (
      typeof path !== 'string' ||
      path === '' ||
      path.length > 300 ||
      path.includes('..') ||
      path.includes('\\') ||
      path.startsWith('/')
    ) {
      return fail('bad_path', 'path must be a file of the library.');
    }
    return path;
  };

  // --- pictures and sources: the chat's routes too (`api/chat/…` are the old names) -----------

  /** A picture of the library at a commit: its blob names the bytes, so it is cached for good. */
  const picture = async (req: FastifyRequest, reply: FastifyReply) => {
    const q = query(req);
    const found = await libraries.picture(shaOf(q), pathOf(q));
    if (found === null) return fail('not_found', 'No such picture.', 404);
    const etag = `"${found.blob}"`;
    reply.header('etag', etag).header('cache-control', 'private, max-age=31536000, immutable');
    if (req.headers['if-none-match'] === etag) return reply.code(304).send();
    return reply
      .type(found.type)
      .header('content-disposition', 'inline')
      .send(Buffer.from(found.bytes));
  };

  /** A source's section, rendered: the original, in a sheet beside what David reads. */
  const source = async (req: FastifyRequest): Promise<SourceSheet> => {
    const q = query(req);
    const path = pathOf(q);
    const lib = await libraries.known(shaOf(q));
    const doc = lib?.docs.get(path);
    if (lib === null || doc === undefined) {
      return fail('not_found', 'The library does not hold that file now.', 404);
    }
    const heading = typeof q.heading === 'string' ? q.heading.slice(0, 400) : '';
    const line = typeof q.line === 'string' && /^\d{1,7}$/.test(q.line) ? Number(q.line) : null;
    const at = line === null ? null : headingAt(doc, line);
    const passage =
      (heading === '' ? null : readSection(lib, path, heading)) ??
      (at === null ? null : readSection(lib, path, at.trail.join(' → '))) ??
      (line === null || doc.headings.length > 0
        ? readFile(lib, path)
        : readFile(lib, path, Math.max(1, line - 20), line + 40));
    if (passage === null) return fail('not_found', 'No such section.', 404);
    const code = !path.endsWith('.md');
    return {
      path,
      heading: passage.heading ?? [],
      from: passage.from,
      to: passage.to,
      html: renderFile(code ? `\`\`\`\`json\n${passage.text}\n\`\`\`\`` : passage.text, {
        issueLinks: false,
      }),
      cut: passage.cut,
    };
  };

  for (const name of ['book', 'chat']) {
    app.get(r(`api/${name}/picture`), picture);
    app.get(r(`api/${name}/source`), source);
  }

  // --- the shelves --------------------------------------------------------------------------

  app.get(r('api/book/shelves'), async (req): Promise<ShelvesResponse> => {
    const { version, lib, main } = await versionOf(req);
    const all = await libraries.readings();
    const index = shotIndex(lib);
    return {
      version,
      versions: [
        ...(all.session === null
          ? []
          : [
              {
                key: 'work' as const,
                sha: all.session.sha,
                label: `Latest work (${all.session.label})`,
              },
            ]),
        { key: 'main' as const, sha: all.main.sha, label: 'Taken in (main)' },
      ],
      compares: main !== null && main.sha !== lib.sha,
      shelves: SHELVES.filter((id) => id !== 'pictures').map((id) => ({
        id,
        name: SHELF_NAMES[id],
        files: shelfFiles(lib, id).map((path) => {
          const doc = lib.docs.get(path) as Doc;
          return {
            path,
            title: titleOf(doc),
            changed: main === null ? 0 : changedHeadings(doc, main.docs.get(path)).size,
          };
        }),
      })),
      batches: summaries(index),
      placed: [...lib.pictures.keys()].filter((p) => p.startsWith(MEDIA)).length,
    };
  });

  app.get(r('api/book/outline'), async (req): Promise<OutlineResponse> => {
    const { lib, main } = await versionOf(req);
    const path = pathOf(query(req));
    const doc = lib.docs.get(path);
    if (doc === undefined) return fail('not_found', 'The library does not hold that file.', 404);
    const changed = main === null ? new Set() : changedHeadings(doc, main.docs.get(path));
    const { slugs } = pagesOf(doc);
    return {
      path,
      outline: doc.headings
        .filter((h) => h.level >= 2)
        .map((h) => ({
          slug: slugs.get(h) ?? '',
          title: h.title,
          level: h.level,
          line: h.line,
          changed: changed.has(h),
        })),
    };
  });

  // --- a page -------------------------------------------------------------------------------

  app.get(r('api/book/page'), async (req): Promise<PageView> => {
    const { version, lib, main } = await versionOf(req);
    const q = query(req);
    const path = pathOf(q);
    const doc = lib.docs.get(path);
    if (doc === undefined) return fail('not_found', 'The library does not hold that file.', 404);
    const slug = typeof q.slug === 'string' && q.slug.length <= 300 ? q.slug : null;
    const { page, missing, anchor } = findPage(doc, slug);
    const { pages } = pagesOf(doc);
    const within = doc.headings.filter((h) => h.line >= page.from && h.line <= page.to);
    const index = shotIndex(lib);
    const noted = await openNotes(gh);
    const picked = new Set(
      noted.flatMap((n) => n.notes.filter((x) => x.kind === 'pick').map((x) => x.source.path)),
    );
    const candidates = new Map<string, Candidate>();
    for (const h of within) {
      for (const c of index.bySection.get(`${path}#${String(h.line)}`) ?? []) {
        if (!candidates.has(c.path)) candidates.set(c.path, c);
      }
    }
    // The pictures this page shows: a note on one of them is a note here.
    const shown = new Set(candidates.keys());
    for (const line of doc.lines.slice(page.from - 1, page.to)) {
      for (const m of line.matchAll(/!\[[^\]]*\]\((?:\.\/)?(media\/[^)\s]+)/g)) {
        shown.add(`${path.split('/').slice(0, -1).join('/')}/${m[1] ?? ''}`);
      }
    }
    const notes = noted
      .filter(({ notes: list }) =>
        list.some((n) =>
          n.source.path === path
            ? pageOfSource(doc, n.source, lib.sha) === page
            : shown.has(n.source.path),
        ),
      )
      .map(({ issue }) => linkOf(issue));
    const link = (p: Page | undefined) =>
      p === undefined ? null : { slug: p.slug, title: p.title === '' ? titleOf(doc) : p.title };
    const top = within[0];
    return {
      version,
      path,
      shelf: shelfOf(path),
      title: titleOf(doc),
      heading: page.title,
      slug: page.slug,
      index: page.index,
      pages: pages.length,
      from: page.from,
      to: page.to,
      html: renderPage(lib, doc, page, deps.repoUrl),
      prev: link(pages[page.index - 1]),
      next: link(pages[page.index + 1]),
      missing,
      anchor,
      changed: main !== null && pageChanged(doc, page, main.docs.get(path)),
      headings: within.map((h) => ({ line: h.line, trail: h.trail })),
      role: roleFor(path, top?.trail ?? []),
      candidates: candidateViews(lib, [...candidates.values()], picked),
      notes,
      swatches: path.endsWith('tokens.json') ? swatchesOf(doc.text) : [],
    };
  });

  // --- search -------------------------------------------------------------------------------

  app.get(r('api/book/search'), async (req): Promise<SearchResponse> => {
    const { lib } = await versionOf(req);
    const q = query(req);
    const text = typeof q.q === 'string' ? q.q.slice(0, 300) : '';
    const asked =
      typeof q.shelves === 'string' && q.shelves !== ''
        ? q.shelves
            .split(',')
            .filter((s): s is ShelfId => (SHELVES as readonly string[]).includes(s))
        : [...SHELVES];
    const found = search(lib, text, {
      only: (path) => {
        const shelf = shelfOf(path);
        return shelf !== null && asked.includes(shelf);
      },
      limit: 80,
    });
    const groups = new Map<string, SearchGroup>();
    for (const hit of found.hits) {
      const doc = lib.docs.get(hit.path);
      const shelf = shelfOf(hit.path);
      if (doc === undefined || shelf === null) continue;
      const group = groups.get(hit.path) ?? {
        shelf,
        path: hit.path,
        title: titleOf(doc),
        hits: [],
      };
      groups.set(hit.path, group);
      const line = doc.lines[hit.line - 1] ?? '';
      group.hits.push({
        path: hit.path,
        slug: pageAt(doc, hit.line).slug,
        trail: hit.heading ?? [],
        line: hit.line,
        text: line.length > 300 ? `${line.slice(0, 300)}…` : line,
      });
    }
    const index = shotIndex(lib);
    const placed = new Map(placedPictures(lib).map((p) => [p.picture.path, p]));
    const pictures = !asked.includes('pictures')
      ? []
      : findPictures(lib, text, 400)
          .filter((p) => p.path.startsWith(MEDIA) || p.path.startsWith(CANDIDATES_ROOT))
          .slice(0, 24)
          .map((p) => {
            const at = placed.get(p.path);
            const batch = p.path.startsWith(CANDIDATES_ROOT)
              ? (p.path.slice(CANDIDATES_ROOT.length).split('/')[0] ?? '')
              : null;
            return {
              path: p.path,
              caption: p.caption,
              href:
                batch !== null && index.batches.has(batch)
                  ? bookHash({ pictures: batch })
                  : at?.doc != null
                    ? bookHash({
                        path: at.doc.path,
                        slug: pageAt(at.doc, at.line).slug,
                        line: at.line,
                      })
                    : bookHash({ pictures: '' }),
            };
          });
    return {
      sha: lib.sha,
      terms: found.terms,
      groups: [...groups.values()].sort(
        (a, b) => SHELVES.indexOf(a.shelf) - SHELVES.indexOf(b.shelf),
      ),
      pictures,
      total: found.total,
    };
  });

  // --- the Pictures shelf --------------------------------------------------------------------

  app.get(r('api/book/pictures'), async (req): Promise<PicturesResponse> => {
    const { lib } = await versionOf(req);
    return {
      sha: lib.sha,
      placed: placedPictures(lib).map(({ picture: p, doc, line }) => ({
        path: p.path,
        caption: p.caption,
        href:
          doc === null ? null : bookHash({ path: doc.path, slug: pageAt(doc, line).slug, line }),
        page:
          doc === null
            ? ''
            : `${titleOf(doc)}${pageAt(doc, line).title === '' ? '' : ` → ${pageAt(doc, line).title}`}`,
      })),
      batches: summaries(shotIndex(lib)),
    };
  });

  app.get(r('api/book/batch'), async (req): Promise<BatchView> => {
    const { lib } = await versionOf(req);
    const id = query(req).id;
    const batch = typeof id === 'string' ? shotIndex(lib).batches.get(id) : undefined;
    if (batch === undefined) return fail('not_found', 'There is no such batch of pictures.', 404);
    const noted = await openNotes(gh);
    const picked = new Set(
      noted.flatMap((n) => n.notes.filter((x) => x.kind === 'pick').map((x) => x.source.path)),
    );
    return {
      sha: lib.sha,
      id: batch.id,
      title: batch.title,
      job: batch.job,
      contacts: batch.contacts,
      shots: batch.shots.map((s) => ({
        n: s.n,
        name: s.name,
        source: s.source,
        verdict: s.verdict,
        sections: s.sections.map(({ path, heading }) => {
          const doc = lib.docs.get(path) as Doc;
          return {
            path,
            trail: heading.trail,
            href: bookHash({ path, slug: pagesOf(doc).slugs.get(heading) ?? null }),
          };
        }),
        candidates: candidateViews(lib, s.candidates, picked),
      })),
      other: candidateViews(lib, batch.other, picked),
      skipped: batch.skipped,
      role: roleFor(`${CANDIDATES_ROOT}${batch.id}/`),
    };
  });

  // --- notes --------------------------------------------------------------------------------

  /** The check alone, as a note joins the basket: refused with the reason, like a send. */
  app.post(r('api/book/check'), (req) => {
    checkNotes(deps.body(req).notes, deps);
    return Promise.resolve({ ok: true as const });
  });

  /**
   * Make a task: one issue, opened as David, with the note, its quote and its source, labelled
   * with the role that owns the file and `agent:ready` (he made it himself, so it is approved).
   */
  app.post(r('api/book/task'), async (req, reply): Promise<CreatedResponse> => {
    const b = deps.body(req);
    const notes = checkNotes(b.notes, deps);
    const first = notes[0];
    if (first === undefined) return fail('bad_body', 'A task needs a note.');
    const role = b.role ?? first.role;
    if (!(ROLES as readonly unknown[]).includes(role)) {
      return fail('bad_body', `role must be one of ${ROLES.join(', ')}.`);
    }
    const batch =
      typeof b.batch === 'string' && /^[A-Za-z0-9._-]{1,80}$/.test(b.batch) ? b.batch : null;
    const issue = await gh.createIssue({
      title: taskTitle(notes, batch),
      body: buildTaskBody(notes),
      labels: [`role:${role as Role}`, LABEL.ready],
    });
    reply.code(201);
    return { number: issue.number, url: issue.url };
  });
}
