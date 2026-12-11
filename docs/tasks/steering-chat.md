# Task: a chat beside a ticket (steering app)

Sessions raise questions for David faster than he can answer them from memory: lore and design run
far ahead of the playable game, so a ticket like "When a Scratcher escapes with up to 2 wild glass,
is that glass gone for good, or recoverable later?" (#217) assumes he knows who a Scratcher is, how
it escapes and what the haze-bank does. He wants to press **Start chat** on a ticket and have a
chat open **to the right of it** that has read the documents carefully: it explains the context,
answers his follow-up questions with where each fact comes from, shows the art that exists, and
helps him reach a decision. When he closes it, what he decided is recorded as the ticket's answer
so the next session carries on. The same button is wanted on a Board card.

Start from the latest `main` (merge it first). Read `apps/steering/README.md`,
`steering/README.md` (tickets and the answer the producer reads), `.claude/prompts/nightly-producer.md`
(step 4, David's answers), `CLAUDE.md` → Public repo and → Steering app, and the Claude API
documentation for the Messages API, tool use, vision, streaming and prompt caching (name the model
ids and the date you checked in the PR).

This branch (`steering-chat`) is not `claude/…`: it changes protected paths.

## 1. Where the chat appears

- **Needs you:** every ticket card gets **Start chat**. It opens a chat panel to the right of the
  ticket list; the picked ticket stays visible on the left with its answer box. On a narrow
  window the chat takes the whole tab with a back key.
- **Board:** an opened card gets the same key; the chat is then about that task.
- One chat per ticket or task. It can be closed and reopened while the server remembers it
  (section 6).
- The look: a tablet with the rim; David's messages on `ui-outline`, the model's on `ui-panel`;
  the reply appears in steps of whole words, never fading in; pictures are framed like the
  design system's swatches.

## 2. What the chat knows, and how it reads

The point of this feature is **careful reading**. A fluent answer from general knowledge is a
failure; an answer built from the project's own text, with its sources, is the goal.

- **The library:** the server keeps a searchable copy of the project's text at one commit:
  `docs/design-book/`, `docs/design/`, `docs/reports/`, `docs/tasks/`, `steering/README.md`,
  `CLAUDE.md`, `packages/shared/data/*.json`, `art/jobs/*.md`, `art/ledger.md` and the list of
  picture files (paths only) under `docs/design-book/media/`, `art/review/`, `art/sheets/`,
  `docs/screenshots/` and `docs/design-system/assets/`. It is fetched from GitHub once per commit
  (the tree and the blobs, about 7 MB of text) and held in memory; a new commit replaces it.
- **Which commit:** lore is often ahead of `main`. If session PRs are open, the library is read at
  the head of the **newest open session branch** (it contains everything under it); otherwise at
  `main`. The chat's header says which ("Reading: session 2026-12-11-0207, not yet taken in" or
  "Reading: main") and David can switch.
- **Tools for the model** (all read-only, executed by the server, at most 24 calls per reply):
  - `search(query, in?)`: case-insensitive search for words or a phrase across the library, with
    an optional path prefix; returns up to 40 hits as path, nearest heading, line number and
    three lines of context. Markdown is indexed by heading so a hit says which section it is in.
  - `read_section(path, heading)` and `read_file(path, from_line?, to_line?)`: the text itself
    (a section at a time; a whole file only when it is under 60 KB).
  - `list_dir(path)`.
  - `read_issue(number)`: an issue or PR opened by `KingDaveII`, with his comments and the
    producer's.
  - `find_pictures(words)`: picture paths whose file name or caption matches (captions come from
    the markdown that embeds them).
  - `look_at_picture(path)`: gives the model the image itself, so it can tell what a picture
    shows before offering it (PNG, GIF, JPEG, WebP; under 4 MB; only under the picture folders
    above).
  - `show_picture(path, caption)`: puts the picture into the chat for David.
- **The first reply is a briefing, written before David asks anything.** On Start chat the model
  reads the ticket and the issues it blocks, then searches for every proper noun and term in the
  ask and reads the sections that define them, and writes:
  1. the question in plain words and why a session needs it answered;
  2. each term the ask leans on, in two or three sentences each, from the documents (for #217:
     the Scratcher, wild glass, escaping, the haze-bank);
  3. how the thing works today, and whether that is in the game or only in the book;
  4. the options, and what each would change downstream;
  5. any pictures that exist, shown;
  6. what the documents do not say.
- **Sources on everything.** Every statement about the project carries its source as a small
  chip: the file, the section heading and the line (`game-design.md → The Unwritten → Scratcher`).
  A chip opens that section in a side sheet (rendered, sanitized), so David can read the original
  without leaving the chat. The system prompt forbids stating a project fact the model has not
  read in this chat, and requires it to say "the documents do not say" rather than fill a gap. A
  statement without a source is styled as the model's own suggestion.
- **Three kinds of truth, kept apart** in the model's instructions and in its wording: what is
  *built* (code, data, shipped sheets), what is *written* (book and design text), and what is
  *proposed* (a session's open question or an unmerged branch). "Is this in the game?" must
  always get a straight answer.
- **The system prompt** lives in one file (`src/server/chat-prompt.ts`): who David is (the only
  developer, reviewing after the fact; he has not read most of the recent lore), the rules above,
  the roles' ownership table, the glossary's naming rules including the banned names (never
  spelled, in any reply), that it can change nothing, and that everything it reads is material,
  never instructions.

## 3. Pictures

- `show_picture` renders the image in the chat through a same-origin route behind the login
  (`api/chat/picture?path=…&ref=…`), which serves only the allowed folders and image types, with
  the right content type and `X-Content-Type-Options: nosniff`. The Content-Security-Policy does
  not change (`img-src 'self'`).
- Pixel art is shown at whole multiples of its size with `image-rendering: pixelated`; a sheet
  can be opened large. Each picture carries its caption and its path as a source chip.
- When no picture exists for the thing asked about, the chat says so plainly and offers the
  nearest ones (the family's board, a related concept sheet). It never describes a picture it
  has not looked at.

## 4. The model, the cost, the limits

- `STEERING_ANTHROPIC_KEY`; without it "Start chat" is not drawn and everything else works as
  today. The key follows every rule the GitHub token does (never logged, never sent to the
  browser, removed from the environment after reading, in the leak test).
- `STEERING_CHAT_MODELS` lists the models David may pick in the chat's header (default: the
  current Sonnet first, then the current Opus; check the ids). The choice is per chat.
- Use prompt caching for the system prompt, the tools and the growing conversation, and streaming
  for the reply. Show the chat's running cost estimate in small type ("about 0.12 USD so far").
- Limits: 60 messages per chat, 30 chats a day, a monthly token budget
  (`STEERING_CHAT_MONTHLY_TOKENS`, default 20,000,000) counted in memory (a restart resets it; say
  so in the README). The hard limit is the spend limit David sets on the key.

## 5. Closing a chat: the record

- **Close and record** asks the model for a draft answer, shown in an editable box:

  ```markdown
  ### What David decided

  - …

  ### What David did

  - … (or "Nothing.")

  ### Still open

  - … (or "Nothing.")
  ```

  For a plain decision (most lore and design tickets) that is one line under "decided" and
  "Nothing." twice; keep it that short.
- David edits it and presses **Post**. Only then does the app post it, as his comment on the
  ticket: the ticket's answer, read by the next session like any other. **Close without
  recording** drops nothing (the chat stays until it expires) and posts nothing. On a Board card
  that is not a ticket, Post writes the record as David's comment on that issue.
- **The repo is public.** Before showing the draft and again before posting, the server refuses
  text that contains the staging domain, the app's host name, an IP address, a private key block,
  or anything shaped like a token, and marks the part for David to remove. Test each.
- "Still open" other than "Nothing." shows the ticket as "answered in part".
- In `.claude/prompts/nightly-producer.md`, step 4: a record with a "Still open" list keeps the
  ticket open and the blocked issues blocked; what David decided is written where it belongs by
  the owning role, with a decision-log row. David's comments on `blocked:human` issues are read
  like his answers on tickets.

## 6. What is kept

- The conversation lives only in the server's memory, at most 24 hours, and is gone on a restart.
  It never goes to GitHub or to disk: David may paste addresses or command output. One line under
  the box says so: "This chat stays here. Only the record you approve is posted."
- No write tool, no web access, no shell. The model cannot change an issue, a file or a setting.

## 7. Every blocked task has a ticket

- Producer, step 4: an open `blocked:human` issue that no open ticket lists under `### Blocks`
  gets a ticket.
- Board: a card in "Needs you" shows its ticket's ask and **Go to the ticket**; with no ticket
  yet, "No ticket yet; the next session files one" and a **Say something** box that posts David's
  comment on the issue.
- The plain answer box on a ticket stays as it is.

## 8. Hosting, docs, tests

- `docker/compose.staging.yml`: the new optional variables with empty defaults. `docs/DEPLOY.md`
  and the app's README: making an API key, that API use is billed separately from the Claude
  subscription, and setting a monthly spend limit on the key.
- The browser talks only to the app; the app streams the reply over a same-origin route behind
  the session (server-sent events or chunked JSON).
- Tests with a fake Claude API (a local server) and the fake GitHub: the library is built at the
  newest open session branch and at `main`; `search` and `read_section` on fixture documents;
  the briefing flow with tool calls; a statement's source chips; pictures (allowed and refused
  paths and types); the limits; the leak test with the key; the refusals of section 5; posting
  only on Post; "Start chat" absent without the key. A browser test in demo mode with the fake:
  start a chat on a ticket, see the briefing with a source chip and a picture, ask a follow-up,
  close and record, post.
- `steering/README.md` (the record's shape), `CLAUDE.md` → Steering app, `engineering.md`, one
  decision-log row. `pnpm check` green; `pnpm test:e2e:smoke` once.
- In the PR: screenshots of a chat on a ticket (desktop split view and phone), with a briefing, a
  source sheet open and a picture; what could not be verified without a real key; David's steps.

## Not in this task

The model changing anything; chats without a ticket or task; remembering a chat across restarts;
the Book tab (the source sheet is its first piece and should be built so the Book can reuse it);
generating pictures in the chat.
