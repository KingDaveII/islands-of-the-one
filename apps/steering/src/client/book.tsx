/**
 * The Book tab (docs/tasks/steering-book.md): the Game Design Book, the design system, the rules
 * and the reports as a book. Three columns on a wide window: the shelf (contents), the page (one
 * `##` section of a file), the margin (a note being written, the open notes on this page, the
 * candidate pictures for it, where a search hit came from). On a narrow window the shelf and the
 * margin are sheets over the page. Everything shown is the server's rendering of the library at
 * one commit; the only things written are notes, into the basket or as a task.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import {
  bookHash,
  cutQuote,
  markRanges,
  parseQuery,
  SHELF_NAMES,
  SHELVES,
  type BatchView,
  type BookAddress,
  type BookNote,
  type CandidateView,
  type NoteSource,
  type OutlineEntry,
  type PageView,
  type SearchResponse,
  type ShelfId,
  type ShelvesResponse,
  type ShotView,
} from '../shared/book';
import { ROLES, type Role } from '../shared/types';
import { api } from './api';
import type { Shared } from './app';
import { addNote, noteId, removeNotes, useBasket } from './basket';
import { pictureUrl, wholeScale } from './source';
import { Lamp, toast } from './ui';
import { message, readStore, Status, useLoad, when, writeStore } from './util';

const VERSION_KEY = 'steering.book.version';

/** A picture's size from its name (`…-384x216-a.png`, `…-pixen-64-b.png`), to hold its place. */
export function sizeHint(path: string): { w: number; h: number } | null {
  const name = path.split('/').pop() ?? '';
  const both = /(?:^|-)(\d{2,4})x(\d{2,4})(?=[-.])/.exec(name);
  if (both !== null) return { w: Number(both[1]), h: Number(both[2]) };
  const one = [...name.matchAll(/-(\d{2,3})(?=[-.])/g)].pop();
  return one === undefined ? null : { w: Number(one[1]), h: Number(one[1]) };
}

interface Large {
  sha: string;
  path: string;
  caption: string;
}

/** A picture of the library, drawn at a whole-number scale; a click opens it large. */
function PixelImg({
  sha,
  path,
  alt,
  maxW,
  maxH,
  onOpen,
}: {
  sha: string;
  path: string;
  alt: string;
  maxW: number;
  maxH: number;
  onOpen?: () => void;
}) {
  const [size, setSize] = useState(() => sizeHint(path));
  const scale = size === null ? 1 : wholeScale(size.w, size.h, maxW, maxH);
  const img = (
    <img
      src={pictureUrl(sha, path)}
      alt={alt}
      class="pixel"
      loading="lazy"
      decoding="async"
      width={size === null ? undefined : size.w * scale}
      height={size === null ? undefined : size.h * scale}
      onLoad={(e) => {
        const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
        if (w > 0 && (size === null || size.w !== w || size.h !== h)) setSize({ w, h });
      }}
    />
  );
  return (
    <div class="mat">
      {onOpen === undefined ? (
        img
      ) : (
        <button type="button" class="open" onClick={onOpen} title="Open it large">
          {img}
        </button>
      )}
    </div>
  );
}

function LargePicture({ large, onClose }: { large: Large; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    addEventListener('keydown', onKey);
    return () => {
      removeEventListener('keydown', onKey);
    };
  }, [onClose]);
  return (
    <div class="tablet rim sheet large stack" data-large>
      <div class="detail-head">
        <h2>{large.path.split('/').pop()}</h2>
        <button type="button" class="key" onClick={onClose}>
          Close
        </button>
      </div>
      <figure class="frame">
        <PixelImg
          sha={large.sha}
          path={large.path}
          alt={large.caption}
          maxW={innerWidth - 96}
          maxH={innerHeight - 220}
        />
        <figcaption>{large.caption}</figcaption>
      </figure>
      <p class="muted sheet-path">{large.path}</p>
    </div>
  );
}

// --- a note being written ----------------------------------------------------------------------

interface Draft {
  quote: string;
  source: NoteSource;
  role: Role;
}

function NoteBox({
  draft,
  onClose,
  onMade,
}: {
  draft: Draft;
  onClose: () => void;
  onMade: () => void;
}) {
  const [text, setText] = useState('');
  const [task, setTask] = useState(false);
  const [role, setRole] = useState<Role>(draft.role);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    box.current?.focus();
  }, [draft]);

  async function submit(e: Event) {
    e.preventDefault();
    if (text.trim() === '') return;
    const note: BookNote = {
      id: noteId(),
      kind: 'note',
      text: text.trim(),
      quote: draft.quote,
      source: draft.source,
      role,
    };
    setBusy(true);
    setError(null);
    try {
      if (task) {
        const made = await api.bookTask([note], role);
        toast(`Task #${String(made.number)} is on the Board, ready.`);
        onMade();
      } else {
        // The same check as a send: a note becomes public text.
        await api.bookCheck([note]);
        addNote(note);
        toast('Added to your word. Send it from the Word tab.');
      }
      onClose();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form class="tablet rim stack note-box" data-note-box onSubmit={(e) => void submit(e)}>
      <h2>Your note</h2>
      <blockquote>{draft.quote}</blockquote>
      <p class="muted sheet-path">
        {[draft.source.path, ...draft.source.heading.slice(1)].join(' → ')}
        {draft.source.from !== null &&
          `, line${draft.source.to !== draft.source.from ? 's' : ''} ${String(draft.source.from)}${
            draft.source.to !== null && draft.source.to !== draft.source.from
              ? ` to ${String(draft.source.to)}`
              : ''
          }`}
      </p>
      <label class="field">
        <span class="label">What do you want to say?</span>
        <textarea
          ref={box}
          name="note"
          value={text}
          maxLength={4000}
          onInput={(e) => {
            setText(e.currentTarget.value);
          }}
        />
      </label>
      <div class="chips" role="group" aria-label="Where it goes">
        <button
          type="button"
          class="key toggle"
          aria-pressed={!task}
          onClick={() => {
            setTask(false);
          }}
        >
          With my word
        </button>
        <button
          type="button"
          class="key toggle"
          aria-pressed={task}
          onClick={() => {
            setTask(true);
          }}
        >
          Make a task
        </button>
      </div>
      {task && (
        <label class="field">
          <span class="label">For</span>
          <select
            name="role"
            value={role}
            onChange={(e) => {
              setRole(e.currentTarget.value as Role);
            }}
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
      )}
      {error !== null && (
        <p class="error" role="alert">
          {error}
        </p>
      )}
      <div class="actions">
        <button type="button" class="key" onClick={onClose}>
          Cancel
        </button>
        <span class="grow" />
        <button type="submit" class="key go" disabled={busy || text.trim() === ''}>
          {busy ? 'Sending' : task ? 'Make the task' : 'Add to my word'}
        </button>
      </div>
      <p class="foot">
        {task
          ? 'One task, opened as you and approved, for the role that owns this file.'
          : 'It waits in this browser and goes with your next word.'}
      </p>
    </form>
  );
}

// --- the page ----------------------------------------------------------------------------------

/** Marks the words of a search in the page's text; returns how to take the marks out again. */
function markWords(root: HTMLElement, terms: readonly string[]): () => void {
  const made: HTMLElement[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
    if (n.parentElement?.closest('.note-key') == null) texts.push(n as Text);
  }
  for (const node of texts) {
    const ranges = markRanges(node.data, terms);
    // From the end, so earlier offsets stay true.
    for (const [from, to] of ranges.reverse()) {
      const hit = node.splitText(from);
      hit.splitText(to - from);
      const mark = document.createElement('mark');
      mark.className = 'hit';
      hit.replaceWith(mark);
      mark.append(hit);
      made.push(mark);
    }
  }
  return () => {
    for (const mark of made) {
      const parent = mark.parentNode;
      mark.replaceWith(...mark.childNodes);
      parent?.normalize();
    }
  };
}

/** The block of the page a node is in: it knows which lines of the file it is. */
const blockOf = (node: Node | null): HTMLElement | null => {
  const el = node instanceof Element ? node : (node?.parentElement ?? null);
  return el?.closest<HTMLElement>('[data-l]') ?? null;
};

function PageText({
  page,
  address,
  onNote,
  onLarge,
}: {
  page: PageView;
  address: BookAddress;
  onNote: (d: Draft) => void;
  onLarge: (l: Large) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [key, setKey] = useState<{ top: string; left: string } | null>(null);
  const sha = page.version.sha;

  const trailAt = (line: number): string[] => {
    let trail: string[] = [];
    for (const h of page.headings) if (h.line <= line) trail = h.trail;
    return trail;
  };

  // Pictures: whole-number scales only, as large as the column allows (4× at most).
  useEffect(() => {
    const el = root.current;
    if (el === null) return undefined;
    const fit = (img: HTMLImageElement) => {
      if (img.naturalWidth === 0) return;
      const scale = Math.min(
        4,
        wholeScale(img.naturalWidth, img.naturalHeight, el.clientWidth - 16, innerHeight * 0.7),
      );
      img.width = img.naturalWidth * scale;
      img.height = img.naturalHeight * scale;
    };
    const onLoad = (e: Event) => {
      if (e.target instanceof HTMLImageElement) fit(e.target);
    };
    el.addEventListener('load', onLoad, true);
    for (const img of el.querySelectorAll('img')) if (img.complete) fit(img);
    return () => {
      el.removeEventListener('load', onLoad, true);
    };
  }, [page.html]);

  // A search hit or a named heading: scrolled to its line, the words marked until a key is pressed.
  useEffect(() => {
    const el = root.current;
    if (el === null) return undefined;
    const line = address.line ?? page.anchor;
    if (line !== null) {
      const blocks = [...el.querySelectorAll<HTMLElement>('[data-l]')].filter(
        (b) => Number(b.dataset.l) <= line && line <= Number(b.dataset.e),
      );
      const target = blocks[blocks.length - 1];
      target?.scrollIntoView({ block: 'center' });
      target?.setAttribute('data-at', '');
    } else {
      el.closest('.book-page')?.scrollIntoView({ block: 'start' });
    }
    const terms = parseQuery(address.query);
    if (terms.length === 0) return undefined;
    const unmark = markWords(el, terms);
    const onKey = () => {
      unmark();
      removeEventListener('keydown', onKey);
    };
    addEventListener('keydown', onKey);
    return () => {
      unmark();
      removeEventListener('keydown', onKey);
    };
  }, [page.html, address.line, address.query]);

  // Selecting text shows a Comment key at the selection.
  useEffect(() => {
    const onSelect = () => {
      const el = root.current;
      const sel = getSelection();
      if (el === null || sel === null || sel.isCollapsed || sel.rangeCount === 0) {
        setKey(null);
        return;
      }
      const range = sel.getRangeAt(0);
      if (!el.contains(range.commonAncestorContainer) || sel.toString().trim() === '') {
        setKey(null);
        return;
      }
      const rects = range.getClientRects();
      const last = rects[rects.length - 1] ?? range.getBoundingClientRect();
      const box = el.getBoundingClientRect();
      setKey({
        top: `${String(Math.round(last.bottom - box.top + 4))}px`,
        left: `${String(Math.round(Math.max(0, Math.min(last.right - box.left, box.width - 120))))}px`,
      });
    };
    document.addEventListener('selectionchange', onSelect);
    return () => {
      document.removeEventListener('selectionchange', onSelect);
    };
  }, []);

  function noteOnSelection() {
    const sel = getSelection();
    if (sel === null || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    const first = blockOf(range.startContainer);
    const last = blockOf(range.endContainer) ?? first;
    const from = first === null ? page.from : Number(first.dataset.l);
    const to = last === null ? from : Math.max(from, Number(last.dataset.e));
    onNote({
      quote: cutQuote(sel.toString()),
      source: { sha, path: page.path, heading: trailAt(from), from, to },
      role: page.role,
    });
    sel.removeAllRanges();
    setKey(null);
  }

  function onClick(e: MouseEvent) {
    const target = e.target as HTMLElement;
    const noteKey = target.closest<HTMLElement>('.note-key');
    if (noteKey !== null) {
      const line = Number(noteKey.dataset.noteHeading);
      const picture = noteKey.dataset.notePicture;
      if (picture !== undefined) {
        onNote({
          quote: picture,
          source: { sha, path: picture, heading: [], from: null, to: null },
          role: 'art',
        });
      } else if (line > 0) {
        const trail = trailAt(line);
        onNote({
          quote: trail[trail.length - 1] ?? page.title,
          source: { sha, path: page.path, heading: trail, from: line, to: line },
          role: page.role,
        });
      }
      return;
    }
    if (target instanceof HTMLImageElement && target.dataset.picture !== undefined) {
      onLarge({ sha, path: target.dataset.picture, caption: target.alt });
    }
  }

  return (
    <div class="book-text" ref={root} onClick={onClick}>
      <div class="md" data-page={page.slug} dangerouslySetInnerHTML={{ __html: page.html }} />
      {key !== null && (
        <button
          type="button"
          class="key go select-key"
          style={{ top: key.top, left: key.left }}
          data-select-key
          // The selection must outlive the press.
          onMouseDown={(e) => {
            e.preventDefault();
          }}
          onClick={noteOnSelection}
        >
          Comment
        </button>
      )}
    </div>
  );
}

/** A candidate picture beside the text, or on its batch's page. */
function CandidateFigure({
  c,
  sha,
  onLarge,
  children,
  maxW = 384,
}: {
  c: CandidateView;
  sha: string;
  onLarge: (l: Large) => void;
  children?: preact.ComponentChildren;
  maxW?: number;
}) {
  const name = c.path.split('/').pop() ?? c.path;
  return (
    <figure class="frame candidate" data-candidate={c.path} data-state={c.state ?? ''}>
      <PixelImg
        sha={sha}
        path={c.path}
        alt={`${c.shot === '' ? 'A candidate' : `Candidate for ${c.shot}`}: ${name}`}
        maxW={maxW}
        maxH={256}
        onOpen={() => {
          onLarge({
            sha,
            path: c.path,
            caption: c.verdict === '' ? name : `${name}: ${c.verdict}`,
          });
        }}
      />
      <figcaption>
        {name}
        {c.state !== null && (
          <span class="state lit">
            <Lamp kind="glow" />
            {c.state === 'placed' ? 'In the book' : 'Picked'}
          </span>
        )}
        {c.verdict !== '' && <span class="muted verdict"> {c.verdict}</span>}
      </figcaption>
      {children}
    </figure>
  );
}

// --- the shelf ---------------------------------------------------------------------------------

function Outline({ path, entries, slug }: { path: string; entries: OutlineEntry[]; slug: string }) {
  // Two levels show; what is below a `###` opens on a click of it.
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const rows: preact.ComponentChildren[] = [];
  let parent: OutlineEntry | null = null;
  for (const e of entries) {
    if (e.level <= 3) parent = e.level === 3 ? e : null;
    const deep = e.level > 3;
    if (deep && (parent === null || !open.has(parent.slug))) continue;
    const next = entries[entries.indexOf(e) + 1];
    const hasMore = e.level === 3 && next !== undefined && next.level > 3;
    rows.push(
      <li key={e.slug} class={`lv${String(Math.min(e.level, 5))}`}>
        <a
          href={bookHash({ path, slug: e.slug })}
          aria-current={e.slug === slug ? 'true' : undefined}
          data-changed={e.changed ? '' : undefined}
        >
          {e.changed && <Lamp kind="ember" />}
          {e.title}
          {e.changed && <span class="sr"> (changed)</span>}
        </a>
        {hasMore && (
          <button
            type="button"
            class="more"
            aria-expanded={open.has(e.slug)}
            aria-label={`${open.has(e.slug) ? 'Close' : 'Open'} what is under ${e.title}`}
            onClick={() => {
              const set = new Set(open);
              if (set.has(e.slug)) set.delete(e.slug);
              else set.add(e.slug);
              setOpen(set);
            }}
          >
            {open.has(e.slug) ? '−' : '+'}
          </button>
        )}
      </li>,
    );
  }
  return <ul class="outline">{rows}</ul>;
}

function Shelf({
  shelves,
  address,
  outline,
  slug,
}: {
  shelves: ShelvesResponse;
  address: BookAddress;
  outline: OutlineEntry[] | null;
  slug: string;
}) {
  return (
    <>
      {shelves.shelves.map((s) => (
        <section key={s.id} class="shelf" data-shelf={s.id}>
          <h2>{s.name}</h2>
          <ul class="files">
            {s.files.map((f) => (
              <li key={f.path}>
                <a
                  href={bookHash({ path: f.path })}
                  aria-current={f.path === address.path ? 'page' : undefined}
                  title={f.path}
                >
                  {f.changed > 0 && <Lamp kind="ember" />}
                  {f.title}
                  {f.changed > 0 && <span class="sr"> (changed in work not taken in)</span>}
                </a>
                {f.path === address.path && outline !== null && outline.length > 0 && (
                  <Outline path={f.path} entries={outline} slug={slug} />
                )}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <section class="shelf" data-shelf="pictures">
        <h2>{SHELF_NAMES.pictures}</h2>
        <ul class="files">
          <li>
            <a
              href={bookHash({ pictures: '' })}
              aria-current={address.pictures === '' ? 'page' : undefined}
            >
              In the book ({shelves.placed})
            </a>
          </li>
          {shelves.batches.map((b) => (
            <li key={b.id}>
              <a
                href={bookHash({ pictures: b.id })}
                aria-current={address.pictures === b.id ? 'page' : undefined}
                title={b.title}
              >
                Candidates: {b.id} ({b.pictures})
              </a>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

// --- search ------------------------------------------------------------------------------------

function Marked({ text, terms }: { text: string; terms: readonly string[] }) {
  const out: preact.ComponentChildren[] = [];
  let at = 0;
  markRanges(text, terms).forEach(([from, to], i) => {
    out.push(text.slice(at, from), <mark key={i}>{text.slice(from, to)}</mark>);
    at = to;
  });
  out.push(text.slice(at));
  return <>{out}</>;
}

function Results({ found, query }: { found: SearchResponse; query: string }) {
  let shelf: ShelfId | null = null;
  return (
    <section class="tablet rim stack results" aria-label="Search results" data-results>
      <h1>
        {found.total === 0 && found.pictures.length === 0
          ? 'Nothing holds every word'
          : `${String(found.total)} section${found.total === 1 ? '' : 's'}`}
      </h1>
      {found.groups.map((g) => {
        const head = g.shelf !== shelf;
        shelf = g.shelf;
        return (
          <div key={g.path} class="stack">
            {head && <p class="label muted">{SHELF_NAMES[g.shelf]}</p>}
            <h2>{g.title}</h2>
            <ul class="list">
              {g.hits.map((h) => (
                <li key={`${h.path}:${String(h.line)}`}>
                  <a
                    class="hit-link"
                    href={bookHash({ path: h.path, slug: h.slug, line: h.line, query })}
                    data-hit={h.line}
                  >
                    <span class="muted">{h.trail.slice(1).join(' → ') || g.title}</span>
                    <span class="hit-line">
                      <Marked text={h.text} terms={found.terms} />
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      {found.pictures.length > 0 && (
        <div class="stack">
          <p class="label muted">{SHELF_NAMES.pictures}</p>
          <div class="thumbs">
            {found.pictures.map((p) => (
              <a key={p.path} class="frame thumb" href={p.href} title={p.path}>
                <PixelImg sha={found.sha} path={p.path} alt={p.caption} maxW={128} maxH={128} />
                <span class="thumb-name">
                  <Marked text={p.caption || (p.path.split('/').pop() ?? '')} terms={found.terms} />
                </span>
              </a>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

// --- the Pictures shelf --------------------------------------------------------------------------

function PicturesFront({ v, onLarge }: { v: string; onLarge: (l: Large) => void }) {
  const pictures = useLoad(() => api.bookPictures(v), v);
  const d = pictures.data;
  return (
    <section class="tablet rim stack" data-pictures>
      <h1>Pictures in the book</h1>
      <Status loaded={pictures} />
      {d?.placed.length === 0 && <p class="muted">No picture is placed yet.</p>}
      <div class="thumbs">
        {d?.placed.map((p) => (
          <figure key={p.path} class="frame" data-placed={p.path}>
            <PixelImg
              sha={d.sha}
              path={p.path}
              alt={p.caption}
              maxW={256}
              maxH={192}
              onOpen={() => {
                onLarge({ sha: d.sha, path: p.path, caption: p.caption });
              }}
            />
            <figcaption>
              {p.caption || p.path.split('/').pop()}
              {p.href !== null && (
                <>
                  {' '}
                  <a href={p.href}>{p.page}</a>
                </>
              )}
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}

function BatchPage({
  v,
  id,
  shared,
  onLarge,
}: {
  v: string;
  id: string;
  shared: Shared;
  onLarge: (l: Large) => void;
}) {
  const batch = useLoad(() => api.bookBatch(v, id), `${v}:${id}:${String(shared.version)}`);
  const basket = useBasket();
  const [none, setNone] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const d = batch.data?.id === id ? batch.data : null;
  const mine = basket.filter((n) => n.batch === id);

  const picture = (path: string, sha: string): NoteSource => ({
    sha,
    path,
    heading: [],
    from: null,
    to: null,
  });
  const noteOn = (path: string): BookNote | undefined =>
    mine.find((n) => n.source.path === path && n.kind !== 'none');

  /** Pick and Not this: one note per picture, pressed again it is taken back. */
  function choose(b: BatchView, shot: ShotView | null, c: CandidateView, kind: 'pick' | 'not') {
    const had = noteOn(c.path);
    if (had !== undefined) removeNotes([had.id]);
    if (had?.kind === kind) return;
    const where = shot?.sections.map((s) =>
      [s.path.split('/').pop(), ...s.trail.slice(1)].join(' → '),
    );
    addNote({
      id: noteId(),
      kind,
      text:
        kind === 'pick' && shot !== null
          ? `For ${shot.name}${where === undefined || where.length === 0 ? '' : ` (${where.join('; ')})`}.`
          : '',
      quote: c.path,
      source: picture(c.path, b.sha),
      role: b.role,
      batch: b.id,
    });
  }

  function noneRight(b: BatchView, shot: ShotView) {
    const text = (none[shot.name] ?? '').trim();
    if (text === '') return;
    const first = shot.candidates[0]?.path ?? b.contacts[0];
    addNote({
      id: noteId(),
      kind: 'none',
      text: `For ${shot.name}: ${text}`,
      quote: first ?? `${b.id}: ${shot.name}`,
      source:
        b.job !== null
          ? { sha: b.sha, path: b.job, heading: [], from: null, to: null }
          : picture(first ?? '', b.sha),
      role: b.role,
      batch: b.id,
    });
    setNone({ ...none, [shot.name]: '' });
    toast('Noted. It goes with your word, or into the task from your picks.');
  }

  async function makeTask(b: BatchView) {
    setBusy(true);
    setError(null);
    try {
      const made = await api.bookTask(mine, b.role, b.id);
      removeNotes(mine.map((n) => n.id));
      toast(`Task #${String(made.number)} is on the Board: the art director places your picks.`);
      shared.changed();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  const keys = (b: BatchView, shot: ShotView | null, c: CandidateView) => (
    <div class="chips">
      <button
        type="button"
        class="key toggle"
        aria-pressed={noteOn(c.path)?.kind === 'pick'}
        data-pick={c.path}
        onClick={() => {
          choose(b, shot, c, 'pick');
        }}
      >
        Pick
      </button>
      <button
        type="button"
        class="key toggle"
        aria-pressed={noteOn(c.path)?.kind === 'not'}
        onClick={() => {
          choose(b, shot, c, 'not');
        }}
      >
        Not this
      </button>
    </div>
  );

  return (
    <section class="tablet rim stack batch" data-batch={id}>
      <h1>Candidates: {d?.title ?? id}</h1>
      <Status loaded={batch} />
      {d !== null && (
        <>
          <p class="muted">
            {d.job === null ? (
              'This batch has no shot table.'
            ) : (
              <a href={bookHash({ path: d.job })}>The shot table, {d.job}</a>
            )}
            {d.skipped > 0 &&
              ` ${String(d.skipped)} row${d.skipped === 1 ? '' : 's'} of it could not be read.`}
          </p>
          {d.contacts.map((path) => (
            <figure key={path} class="frame contact">
              <PixelImg
                sha={d.sha}
                path={path}
                alt={`The overview of ${d.id}`}
                maxW={720}
                maxH={2000}
                onOpen={() => {
                  onLarge({ sha: d.sha, path, caption: `The overview of ${d.id}` });
                }}
              />
              <figcaption>The overview, {path.split('/').pop()}</figcaption>
            </figure>
          ))}
          {d.shots.map((s) => (
            <article key={`${s.n}:${s.name}`} class="shot stack" data-shot={s.name}>
              <h2>
                {s.n !== '' && `${s.n}. `}
                {s.name}
              </h2>
              <p class="muted">
                {s.sections.length === 0
                  ? s.source
                  : s.sections.map((sec, i) => (
                      <>
                        {i > 0 && '; '}
                        <a href={sec.href}>
                          {[sec.path.split('/').pop(), ...sec.trail.slice(1)].join(' → ')}
                        </a>
                      </>
                    ))}
                {s.verdict !== '' && ` Verdict: ${s.verdict}`}
              </p>
              {s.candidates.length === 0 && <p class="muted">No picture was made for it.</p>}
              <div class="side-by-side">
                {s.candidates.map((c) => (
                  <CandidateFigure key={c.path} c={c} sha={d.sha} onLarge={onLarge}>
                    {keys(d, s, c)}
                  </CandidateFigure>
                ))}
              </div>
              <form
                class="row none-right"
                onSubmit={(e) => {
                  e.preventDefault();
                  noneRight(d, s);
                }}
              >
                <label class="field">
                  <span class="label">None is right, because</span>
                  <input
                    name="none"
                    value={none[s.name] ?? ''}
                    maxLength={500}
                    onInput={(e) => {
                      setNone({ ...none, [s.name]: e.currentTarget.value });
                    }}
                  />
                </label>
                <button type="submit" class="key" disabled={(none[s.name] ?? '').trim() === ''}>
                  None is right
                </button>
              </form>
            </article>
          ))}
          {d.other.length > 0 && (
            <article class="shot stack" data-shot="">
              <h2>Pictures no shot names</h2>
              <div class="side-by-side">
                {d.other.map((c) => (
                  <CandidateFigure key={c.path} c={c} sha={d.sha} onLarge={onLarge}>
                    {keys(d, null, c)}
                  </CandidateFigure>
                ))}
              </div>
            </article>
          )}
          <div class="actions picks">
            {error !== null && (
              <p class="error" role="alert">
                {error}
              </p>
            )}
            <span>
              {mine.length === 0
                ? 'Nothing picked here yet.'
                : `${String(mine.length)} note${mine.length === 1 ? '' : 's'} from this batch travel with your word.`}
            </span>
            <span class="grow" />
            <button
              type="button"
              class="key go"
              disabled={busy || mine.length === 0}
              data-task-from-picks
              onClick={() => void makeTask(d)}
            >
              {busy ? 'Making it' : 'Make a task from my picks'}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

// --- the tab -------------------------------------------------------------------------------------

/** The pages read in this visit, newest last: going back to one does not wait for the server. */
const heldPages = new Map<string, PageView>();
function holdPage(key: string, page: PageView): void {
  heldPages.delete(key);
  heldPages.set(key, page);
  const oldest = heldPages.keys().next().value;
  if (heldPages.size > 40 && oldest !== undefined) heldPages.delete(oldest);
}

export function BookTab({ shared, address }: { shared: Shared; address: BookAddress }) {
  const [v, setV] = useState<string>(() => readStore(VERSION_KEY) ?? 'work');
  const [query, setQuery] = useState(address.query);
  const [chips, setChips] = useState<readonly ShelfId[]>(SHELVES);
  const [found, setFound] = useState<SearchResponse | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'shelf' | 'margin' | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [large, setLarge] = useState<Large | null>(null);
  const [asMain, setAsMain] = useState(false);
  const box = useRef<HTMLInputElement>(null);

  const path = address.path;
  const shelves = useLoad(() => api.bookShelves(v), `${v}:${String(shared.version)}`);
  const outline = useLoad(
    () => (path === null ? Promise.resolve(null) : api.bookOutline(v, path)),
    `${v}:${path ?? ''}:${String(shared.version)}`,
  );
  const reading = asMain ? 'main' : v;
  const pageKey = `${reading}:${path ?? ''}:${address.slug ?? ''}`;
  const page = useLoad(
    () =>
      path === null
        ? Promise.resolve(null)
        : api.bookPage(reading, path, address.slug).then((d) => {
            holdPage(pageKey, d);
            return d;
          }),
    `${pageKey}:${String(shared.version)}`,
  );
  // A page read before in this visit shows at once, and is read again behind it.
  const p =
    (page.loading ? heldPages.get(pageKey) : undefined) ??
    (page.data !== null && page.data.path === path ? page.data : null);

  // A build that is no longer one of main's: back to the latest work.
  useEffect(() => {
    if (shelves.error !== null && v !== 'work') {
      setV('work');
      writeStore(VERSION_KEY, null);
    }
  }, [shelves.error]);

  // The Book's front: its first file.
  useEffect(() => {
    const first = shelves.data?.shelves[0]?.files[0]?.path;
    if (path === null && address.pictures === null && first !== undefined) {
      location.replace(bookHash({ path: first }));
    }
  }, [shelves.data, path, address.pictures]);

  // A new address: the page, not the results or a sheet; the note in the making is kept.
  useEffect(() => {
    setSearching(false);
    setSheet(null);
    setAsMain(false);
  }, [address.path, address.slug, address.pictures, address.line]);

  // `/` focuses the search box.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (t !== null && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable))
        return;
      e.preventDefault();
      box.current?.focus();
    };
    addEventListener('keydown', onKey);
    return () => {
      removeEventListener('keydown', onKey);
    };
  }, []);

  // The search runs on the server, a moment after the last key.
  useEffect(() => {
    if (query.trim() === '' || !searching) return undefined;
    let live = true;
    const timer = setTimeout(() => {
      api.bookSearch(v, query, chips).then(
        (r) => {
          if (!live) return;
          setFound(r);
          setSearchError(null);
        },
        (e: unknown) => {
          if (live) setSearchError(message(e));
        },
      );
    }, 200);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query, chips, v, searching]);

  const pick = (next: string) => {
    setV(next);
    writeStore(VERSION_KEY, next === 'work' ? null : next);
  };
  const s = shelves.data;
  const hit = address.query !== '' && address.line !== null;
  const openNote = (d: Draft) => {
    setDraft(d);
    setSheet('margin');
  };
  const showResults = searching && query.trim() !== '';
  const builds = shared.builds ?? [];

  return (
    <div class="book" data-book data-version={s?.version.key ?? ''}>
      <div class="tablet bar book-bar">
        <label class="label muted" for="book-search">
          Search
        </label>
        <input
          id="book-search"
          ref={box}
          type="search"
          name="q"
          value={query}
          placeholder="Words, or “an exact phrase”. Press / to come here."
          autocomplete="off"
          onInput={(e) => {
            setQuery(e.currentTarget.value);
            setSearching(true);
          }}
          onFocus={() => {
            if (query.trim() !== '') setSearching(true);
          }}
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return;
            setQuery('');
            setFound(null);
            setSearching(false);
            e.currentTarget.blur();
          }}
        />
        <div class="chips" role="group" aria-label="Search in">
          {SHELVES.map((id) => (
            <button
              type="button"
              key={id}
              class="key toggle"
              aria-pressed={chips.includes(id)}
              data-chip={id}
              onClick={() => {
                setChips(chips.includes(id) ? chips.filter((c) => c !== id) : [...chips, id]);
                setSearching(true);
              }}
            >
              {SHELF_NAMES[id]}
            </button>
          ))}
        </div>
        <label class="label muted" for="book-version">
          Reading
        </label>
        <select
          id="book-version"
          name="version"
          value={v}
          onChange={(e) => {
            pick(e.currentTarget.value);
          }}
        >
          {s === null ? (
            <option value={v}>
              {v === 'work' ? 'Latest work' : v === 'main' ? 'Taken in' : v.slice(0, 7)}
            </option>
          ) : (
            <>
              {/* With no session open, Latest work is main. */}
              {s.versions.every((x) => x.key !== 'work') && (
                <option value="work">Latest work (nothing waits: main)</option>
              )}
              {s.versions.map((x) => (
                <option key={x.key} value={x.key}>
                  {x.label}
                </option>
              ))}
            </>
          )}
          {builds.map((b) => (
            <option key={b.sha} value={b.sha}>
              Build {b.short} {when(b.date)} {b.title}
            </option>
          ))}
        </select>
        <button
          type="button"
          class="key narrow-only"
          aria-expanded={sheet === 'shelf'}
          onClick={() => {
            setSheet(sheet === 'shelf' ? null : 'shelf');
          }}
        >
          Contents
        </button>
        <button
          type="button"
          class="key narrow-only"
          aria-expanded={sheet === 'margin'}
          onClick={() => {
            setSheet(sheet === 'margin' ? null : 'margin');
          }}
        >
          Margin
          {p !== null && p.notes.length + p.candidates.length > 0 && (
            <span class="badge">{p.notes.length + p.candidates.length}</span>
          )}
        </button>
      </div>
      <Status loaded={shelves} />
      <div class="book-cols">
        <nav
          class={`tablet book-shelf${sheet === 'shelf' ? ' open' : ''}`}
          aria-label="Contents"
          data-shelves
        >
          <button
            type="button"
            class="key narrow-only"
            onClick={() => {
              setSheet(null);
            }}
          >
            Close
          </button>
          {s !== null && (
            <Shelf
              shelves={s}
              address={address}
              outline={outline.data?.path === path ? outline.data.outline : null}
              slug={p?.slug ?? address.slug ?? ''}
            />
          )}
        </nav>

        <div class="book-page">
          {searchError !== null && showResults && (
            <p class="tablet note error" role="alert">
              {searchError}
            </p>
          )}
          {showResults && found !== null && <Results found={found} query={query} />}
          {!showResults && address.pictures === '' && <PicturesFront v={v} onLarge={setLarge} />}
          {!showResults && address.pictures !== null && address.pictures !== '' && (
            <BatchPage v={v} id={address.pictures} shared={shared} onLarge={setLarge} />
          )}
          {!showResults && path !== null && (
            <article class="tablet rim stack" data-page-of={path}>
              <Status loaded={page} />
              {p !== null && (
                <>
                  <div class="page-head">
                    <p class="label muted">
                      {p.title}
                      {p.pages > 1 && `, page ${String(p.index + 1)} of ${String(p.pages)}`}
                    </p>
                    <span class="grow" />
                    {p.prev !== null && (
                      <a
                        class="key"
                        href={bookHash({ path, slug: p.prev.slug })}
                        title={p.prev.title}
                        data-prev
                      >
                        Previous
                      </a>
                    )}
                    {p.next !== null && (
                      <a
                        class="key"
                        href={bookHash({ path, slug: p.next.slug })}
                        title={p.next.title}
                        data-next
                      >
                        Next
                      </a>
                    )}
                  </div>
                  {p.missing && (
                    <p class="muted" role="status" data-missing>
                      This file has no section “{address.slug}” in this version: here is its first
                      page.
                    </p>
                  )}
                  {(p.changed || asMain) && (
                    <p class="changed-line" role="status" data-changed-page>
                      <Lamp kind="ember" />
                      {asMain
                        ? 'This is the section as it is on main.'
                        : 'Changed in work you have not taken in.'}
                      <button
                        type="button"
                        class="key"
                        onClick={() => {
                          setAsMain(!asMain);
                        }}
                      >
                        {asMain ? 'Back to the latest work' : 'Show it as it is on main'}
                      </button>
                    </p>
                  )}
                  {p.swatches.length > 0 && (
                    <ul class="swatches" aria-label="The palette">
                      {p.swatches.map((w) => (
                        <li key={w.name} title={w.usage}>
                          <svg viewBox="0 0 8 8" aria-hidden="true" shape-rendering="crispEdges">
                            <rect width="8" height="8" fill={w.value} />
                          </svg>
                          <span>{w.name}</span>
                          <span class="muted">{w.value}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <PageText page={p} address={address} onNote={openNote} onLarge={setLarge} />
                </>
              )}
            </article>
          )}
        </div>

        <aside
          class={`book-margin stack${sheet === 'margin' ? ' open' : ''}`}
          aria-label="Margin"
          data-margin
        >
          <button
            type="button"
            class="key narrow-only"
            onClick={() => {
              setSheet(null);
            }}
          >
            Close
          </button>
          {draft !== null && (
            <NoteBox
              key={`${draft.source.path}:${String(draft.source.from)}:${draft.quote}`}
              draft={draft}
              onClose={() => {
                setDraft(null);
                setSheet(null);
              }}
              onMade={shared.changed}
            />
          )}
          {hit && p !== null && !showResults && (
            <section class="tablet stack" data-hit-source>
              <h2>From your search</h2>
              <p>
                “{address.query}”, line {address.line} of {p.path.split('/').pop()}
                {p.heading !== '' && ` → ${p.heading}`}.
              </p>
              <button
                type="button"
                class="key"
                onClick={() => {
                  setQuery(address.query);
                  setSearching(true);
                }}
              >
                Back to the results
              </button>
            </section>
          )}
          {p !== null && !showResults && path !== null && (
            <>
              <section class="tablet stack" data-open-notes={p.notes.length}>
                <h2>
                  {p.notes.length === 0
                    ? 'No open notes here'
                    : `${String(p.notes.length)} open note${p.notes.length === 1 ? '' : 's'} here`}
                </h2>
                <ul class="list">
                  {p.notes.map((n) => (
                    <li key={n.number}>
                      <a href={n.url}>
                        #{n.number} {n.title}
                      </a>{' '}
                      <span class="muted">
                        ({n.kind === 'remark' ? 'your word' : `a ${n.kind}`})
                      </span>
                    </li>
                  ))}
                </ul>
                <p class="foot">
                  Select text, or press Comment beside a heading or a picture, to leave one.
                </p>
              </section>
              {p.candidates.length > 0 && (
                <section class="tablet stack" data-candidates={p.candidates.length}>
                  <h2>Pictures for this section</h2>
                  <p class="muted">
                    Candidates, not placed yet. Pick them on{' '}
                    {[...new Set(p.candidates.map((c) => c.batch))].map((b, i) => (
                      <>
                        {i > 0 && ', '}
                        <a href={bookHash({ pictures: b })}>{b}</a>
                      </>
                    ))}
                    .
                  </p>
                  {p.candidates.map((c) => (
                    <CandidateFigure key={c.path} c={c} sha={p.version.sha} onLarge={setLarge} />
                  ))}
                </section>
              )}
            </>
          )}
        </aside>
      </div>
      {large !== null && (
        <LargePicture
          large={large}
          onClose={() => {
            setLarge(null);
          }}
        />
      )}
    </div>
  );
}
