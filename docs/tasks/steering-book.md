# Task: the Book tab (steering app)

The Game Design Book, the design system and the rules are a megabyte of markdown that only the
agents read. David steers the game from it and cannot read it comfortably: GitHub shows one long
file at a time, with no search across files and nowhere to say "this is wrong" beside the line.
The lore runs far ahead of the playable game and is "mostly on paper, with a lot of names without
portraits". On 2026-12-14 the sessions generated about 1,500 candidate pictures for it
(`art/raw/book/`), none placed yet.

He wants a **Book** tab in the steering app where he can:

- read everything (lore, game design, art direction, engineering, operations, the design system,
  the rules, the reports) as a book, with its pictures;
- search all of it;
- comment on **any passage or picture**, and send that comment either with his next word or
  straight onto the Board as a task;
- see the candidate pictures beside the text they illustrate, and pick the ones he wants.

Start from the latest `main` (merge it first). Read `apps/steering/README.md`, `steering/README.md`
(the remark's shape), `docs/tasks/steering-chat.md` (the library and the source sheet this builds
on), `.claude/prompts/nightly-producer.md` (step 5, triage) and `CLAUDE.md` → Public repo and →
Steering app.

This branch (`steering-book`) is not `claude/…`: it changes protected paths.

## 1. The library no longer belongs to the chat

`src/server/library.ts` is built only when the chat has a key. The Book needs it always.

- Build and cache the library per commit whether or not `STEERING_ANTHROPIC_KEY` is set. The chat
  keeps using the same instance. Nothing about the chat's behaviour changes.
- Add to the text sources: every `.md` under `docs/design-system/` (deep). Add to the picture
  roots: `art/raw/book/` (only that folder, not the rest of `art/raw/`).
- The picture and source routes move to `api/book/picture` and `api/book/source`; the old
  `api/chat/…` paths keep working (same handlers). Both exist without a chat key.
- A picture is served with its blob sha as `ETag` and `cache-control: private, immutable` when the
  URL carries a commit sha, so a page of sixty thumbnails is fetched once.

## 2. The tab

A sixth tab, **Book**, after Work. Three columns on a wide window: the shelf (contents), the page,
the margin (notes, pictures for this section, the source of a search hit). On a narrow window the
shelf and the margin are sheets over the page.

**The shelf**, in this order:

| Shelf | Files |
| --- | --- |
| The book | `docs/design-book/`: `README.md`, `game-design.md`, `lore-and-setting.md`, `art-direction-and-visual-briefs.md`, `engineering.md`, `operations.md`, `workstreams.md` |
| Design system | `docs/design-system/**/*.md` (the brand book, tokens, each component's README), with `tokens.json` drawn as swatches |
| Rules | `docs/design/*.md`, `CLAUDE.md`, `steering/README.md` |
| Reports | `docs/reports/*.md`, newest first |
| Pictures | section 5 |

Under each file, its headings as an outline (two levels; deeper ones open on click).

**A page is one `##` section of a file**, not the file: `lore-and-setting.md` is 326 KB and must
not render at once. The file's text before its first `##` is its first page. Previous and next
keys walk the file. The address is `#book/<path>/<heading slug>` and survives a reload; a slug
that no longer exists opens the file's first page with one line saying so.

**Rendering** uses the server's sanitizing renderer (`renderFile`): headings, tables, lists, code,
block quotes, pictures. A relative picture (`media/x.png`) resolves through the picture route; a
link to another file in the library opens it in the Book; any other link opens in a new tab with
`rel="noopener noreferrer"`. No raw HTML, no scripts, no remote pictures.

**Which version.** A picker beside the title: **Latest work** (the newest open session branch,
as the chat reads; the default), **Taken in** (`main`), or one build from the builds list. With
Latest work selected and a session open, the outline marks each section whose text differs from
`main` (compare the section's text in the two libraries) and the page says "Changed in work you
have not taken in" with a key that shows the section as it is on `main`. This is how David sees
what the lore writer changed last night.

**Reading.** Long text in the app's body face at 60 to 75 characters a line; headings in the
display face; tables scroll sideways inside their own box. Pictures are drawn with
`image-rendering: pixelated` at whole-number scales only; a click opens one large with its caption
and path. Nothing fades: sheets and marks step in, as elsewhere in the app.

## 3. Search

- A search box at the top of the tab; `/` focuses it, `Esc` clears it.
- It searches the selected version's whole library on the server: every word must occur in the
  section (any order), `"…"` is an exact phrase, case and accents are ignored. Extend
  `search()` for this; keep the chat's tool on the same function.
- Results are grouped by shelf and file. Each hit shows the heading trail and the line with the
  words marked. Picture file names and captions are searched too and shown as thumbnails.
- Opening a hit opens that page, scrolled to the line, with the words marked until the next key
  press.
- The box filters by shelf with chips (The book, Design system, Rules, Reports, Pictures).

## 4. Comments

David can comment on anything he can see in a page.

**Making one.** Selecting text shows a small **Comment** key at the selection; every heading and
every picture has the same key in the margin. It opens a note box in the margin, tied to:

- the **quote** (the selected text, cut at 300 characters; for a heading, its title; for a
  picture, its path),
- the **source**: commit sha, path, heading trail and line range (the same `Source` the chat's
  chips use, so it always resolves, also after the file changes),
- his **note**.

**Two places a note can go**, chosen per note:

1. **With my word** (the default). The note joins a basket that the Word tab shows above its text
   box as "From the book (n)", each with its quote, removable. Sending a word sends the basket
   with it in one remark. The basket lives in the browser (`localStorage`), so it survives a
   reload and never touches the repo until sent. A word may consist of basket notes only.
2. **Make a task.** One issue, opened as David, titled from the note's first words, with the
   quote and source in its body, labelled with the role that owns the file and `agent:ready`
   (he made it himself, so it is approved). The role comes from one table in the server (book
   files by the ownership table in `CLAUDE.md`; `docs/design-system/` and `art/` → `role:art`;
   `docs/design/` → `role:dev` except ART's two files; reports → `role:producer`) and can be
   changed in the note box before creating. It appears on the Board at once.

**The shapes** are defined in `steering/README.md` and built in `src/server/bodies.ts`; change
both together and test against the README's examples, as for remarks and tickets:

- In a remark, basket notes follow David's free text under a line `From the book:`; each note is
  its text, then `> ` the quote, then the source as `[[path → Heading:line]]` with the commit sha.
  The remark's build is the commit the notes were made on; its areas are the notes' roles.
- A task's body: the note, the quote, the source, and the line "Made from the Book tab".

**The producer** (step 5 of its prompt): a point with a source is read at that source first (that
file, that section, that commit), and its area is the file's owner unless the note says otherwise.
A note that picks a picture (section 5) is an instruction to place it.

**Seeing notes again.** Nothing is stored as an annotation. Instead, each page lists in its margin
David's open remarks and tasks whose body cites a source in this section ("2 open notes here",
each a link to its card), found by scanning the issues the app already caches for the source
marker. A note he just sent shows there on the next refresh.

**Public repo.** A note becomes public text. Before a note is sent either way, run the record's
check (`src/server/record.ts`: the staging domain, the app's host name, an address, a private key,
anything token-shaped) and refuse with the reason.

## 5. Pictures

**In a page:** pictures already placed in the book render where they stand.

**Candidates beside the text.** Each batch of 2026-12-14 has a shot table `art/jobs/book-<batch>.md`
that names, per shot, its source (`file` → heading) and its files under `art/raw/book/<batch>/`.
Parse those tables (tolerantly: a row that does not parse is skipped and counted, never an error)
into an index from section to candidate pictures. A page whose section has candidates shows them
in the margin under "Pictures for this section", so the text can be read with its pictures before
anyone has placed one.

**The Pictures shelf:**

- **In the book:** every picture under `docs/design-book/media/` with its caption and the page it
  stands on.
- **Candidates:** one page per batch, shot by shot, every candidate of a shot side by side with
  the table's verdict for it. Per candidate: **Pick** and **Not this**. Per shot: **None is
  right**, with a note. Each is a note of section 4 with the picture's path as its quote, so picks
  travel with his word (or become one task per batch with **Make a task from my picks**) and the
  art director places them. A candidate already picked or placed is marked.
- The batch's `contact.png` is shown first as the overview.

## 6. Small connections

- The chat's source sheet and every source chip get **Open in Book**.
- A ticket's and a Board card's `path → Heading` references open in the Book.
- The Work tab's report links open the report in the Book.

## 7. Hosting, docs, tests

- No new variable. Every Book route needs a session; none joins the allow-list.
- Only library paths are ever read or served: a path outside the text sources or the picture
  roots, a `..`, an absolute path or an unknown ref is refused (test each).
- The app still writes nothing to the repo but `steering/config.json` through its PR; a task is
  an issue. Keep the fence in `src/server/github.ts` and its test.
- Tests against fixtures only, never the live book: the renderer (a script tag, raw HTML, a
  `javascript:` link and a remote picture all come out inert); pages by `##` section and their
  addresses; changed-since-`main` marks; search (words, phrase, accents, shelf chips, a hit's
  line); a note's source for a text selection, a heading and a picture; the remark and task
  bodies against `steering/README.md`'s examples, and `parseRemark` reading them back; the role
  table; the redaction refusal; the shot-table parser on a good table and a broken one; and
  browser tests for select → comment → basket → send, search → open at the line, and pick → task.
- Performance, measured in the PR on a throttled phone profile: the largest lore page opens in
  under a second after the library is warm, and scrolling a candidates page of sixty pictures
  does not drop below the app's current frame rate.
- Update `apps/steering/README.md` (the tab, the routes), `steering/README.md` (the two shapes),
  `CLAUDE.md` → Steering app (one paragraph), `.claude/prompts/nightly-producer.md` (step 5) and
  add a decision-log row.

## Not in this task

- Editing the book in the app. The Book is read-only; changes go through notes.
- Showing the design system's HTML component previews live (they are pages with scripts). Their
  READMEs and pictures are shown; the previews are a later task behind a sandboxed frame.
- A chat about a passage (the chat stays tied to a ticket or a task).
- Choosing and placing the 2026-12-14 pictures: that is the art director's work, driven by the
  picks this tab sends.
- The server control panel.
