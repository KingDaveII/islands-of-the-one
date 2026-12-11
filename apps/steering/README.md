# The steering app

David's control panel for the sessions: he writes remarks, answers the producer's tickets,
approves and verifies tasks, puts sessions on a calendar and takes their work in, without opening
GitHub. The app also starts each session at its time (the scheduler, below). GitHub stays the
store underneath (`steering/README.md` documents the shapes and labels the producer reads):
remarks, tickets and tasks are issues, the calendar is `steering/config.json`, a session's work is
a pull request. The app has no database: every list is read from GitHub on request, kept in
memory for about 30 s; **Refresh** in the header reads it all again.

It runs in two places: on David's machine (localhost, no login) and on staging beside the game,
on a host name of its own, `https://steer.<the staging address>/`, behind a login (one password,
David's). The start-up
rules below decide which.

This folder is a protected path (`tools/guard-paths.mjs`): it holds David's GitHub token at
runtime, so the sessions' agents cannot change it.

## Run it on your machine

```bash
pnpm install
```

```bash
STEERING_GITHUB_TOKEN=github_pat_… pnpm --filter @iot/steering dev
```

Then open <http://localhost:5180>. `dev` builds the page once and starts the server; without a
token it starts in **demo mode** (below). Locally there is no login (the server is on 127.0.0.1);
to try the login, set `STEERING_PASSWORD_HASH_B64` (below). For hot reload while changing the
page, run `dev` in one terminal and `pnpm --filter @iot/steering dev:ui` in another, and open
<http://localhost:5181> (Vite forwards `/api` to the server).

For a built copy: `pnpm --filter @iot/steering build`, then `pnpm --filter @iot/steering start`
(`node dist/server/main.js`).

### Environment

Read once, when the server starts. The token and the hash are removed from the process's
environment once read; neither reaches the page, a log line or an error message.

| Variable | Default | What |
| --- | --- | --- |
| `STEERING_GITHUB_TOKEN` | none | David's fine-grained token (below). Without it: demo mode. |
| `STEERING_PASSWORD_HASH_B64` | none | The login's password, as an argon2id hash, base64url (the CLI below prints the line). Set: every route needs a session. |
| `STEERING_PIXELLAB_TOKEN` | none | PixelLab's API token: the Calendar tab shows the balance (`GET https://api.pixellab.ai/v2/balance`, kept 5 minutes). Without it, or when PixelLab does not answer: the floor, the renewal date and "balance unknown". |
| `STEERING_FIRE_URL` | none | The producer's scheduled task's Fire URL, from its API trigger (`https://api.anthropic.com/v1/claude_code/routines/<trig_…>/fire`; `https` only, or `http` to loopback). |
| `STEERING_FIRE_TOKEN` | none | That trigger's token. With both, a login and a GitHub token the app starts the sessions on the calendar (the scheduler, below). With one of the two, or a URL that is not `https`, it warns at start and starts none. |
| `STEERING_FIRE_URL_<NAME>`, `STEERING_FIRE_TOKEN_<NAME>` | none | A further scheduled task, the one whose model is `<name>` (`STEERING_FIRE_URL_FABLE` is the task for a `fable` producer); the two above stay the default task's. Always as a pair; half a pair, or a URL that is not `https`, warns at start and that model has no task. The staging compose file passes `FABLE`, `OPUS`, `SONNET` and `HAIKU`. |
| `STEERING_ANTHROPIC_KEY` | none | A Claude API key: with it, tickets and Board cards have **Start chat** (The chat, below). Without it the key is not drawn and the chat's routes do not exist. Billed apart from the Claude subscription. |
| `STEERING_CHAT_MODELS` | `claude-sonnet-5-5,claude-opus-5-5` | The models the chat may use, comma-separated, the first the default. Only ids the app knows a price for (`src/shared/chat.ts`); another id is left out with a warning. |
| `STEERING_CHAT_MONTHLY_TOKENS` | `20000000` | The chat's token budget for a calendar month (UTC), all tokens counted. Counted in memory: a restart resets it, so the hard limit is the spend limit on the key. |
| `STEERING_REPO` | `KingDaveII/islands-of-the-one` | The repo, `owner/name`. |
| `STEERING_HOST` | `127.0.0.1` | The address the server binds to. Without a password hash only a loopback address runs the app (the start-up rules). |
| `STEERING_PORT` | `5180` | The port. |
| `STEERING_BASE_PATH` | `/` | Where the app is served (pages, assets, and the API at `<base>api/…`). Staging uses `/` on its own host name; a path such as `/steer/` works too (tested), for sharing a host. The page uses relative URLs only, so one build works at any base path; only the server reads this. |
| `STEERING_ALLOWED_HOSTS` | none | Host names the server answers to besides `localhost`, `127.0.0.1` and `[::1]`, comma-separated (staging: `steer.<the staging domain>` only, so the game's name gets 421). Any other `Host` gets 421, so a web page that rebinds its own name to 127.0.0.1 cannot reach the app. |
| `STEERING_TRUST_PROXY` | none | Which peers may set `X-Forwarded-For`, the client address the login limits key on (Fastify's `trustProxy`: `true`, or addresses, CIDRs or `loopback`, `uniquelocal`, …). Staging sets `uniquelocal`: Caddy on the compose network, the service publishes no port. Unset, every login counts against the peer's address. |
| `APP_VERSION` | `dev` | The commit the image was built from (the Dockerfile sets it); the health route reports it. |

`STEERING_ALLOW_REMOTE` from slice 1 is gone (a warning if it is still set): a password hash
replaces it.

### The start-up rules

| Password hash | Bind address | What runs |
| --- | --- | --- |
| none | loopback (`127.x.x.x`, `::1`, `localhost`) | The app without a login: local use, as in slice 1. |
| none | any other | **Not the app.** The server answers one page, "Steering is not configured" (503), and the health route (`mode: "unconfigured"`), nothing else; it never uses the token and never serves the demo. In a container this keeps the service up without exposing anything (no crash loop). |
| set | any | The app, with the login on every route. Without a token, the login and then the demo, marked as demo. |
| set but broken | any | As "not configured": a hash that does not decode to argon2id never falls back to no login. |

So a token without a password hash on a non-loopback address cannot be used.

### The login

- One password field at `<base>login`; no username, no sign-up, no reset. The server holds only
  the argon2id hash (the game accounts' parameters: 19 MiB, 2 passes, 1 lane).
- A login sets a session cookie: a random 256-bit token, kept only as a SHA-256 in the server's
  memory; `HttpOnly`, `SameSite=Strict`, `Secure` unless the server is on loopback, `Path` the
  base path, no `Domain` (host-only), 30 days, sliding (sent again at most once a day). Its name
  carries the strongest prefix those allow: `__Host-steering` when Secure at `/` (staging: the
  browser sends it to this host only and no other host can set it), `__Secure-steering` when
  Secure under a base path, `steering` on loopback. At most 5 live sessions; a sixth login ends the oldest. A restart logs
  everyone out. **Log out** in the header ends the session.
- Every route but the login page, its POST (`<base>api/login`), the health route and the static
  assets (`<base>assets/<file>`) needs a session: the API answers 401 JSON (the page then goes to
  the login), pages redirect to the login. It is one allow-list in one hook (`src/server/app.ts`),
  and `test/auth.test.ts` walks the server's route table at `/` and `/steer/`, so a new route is
  guarded by default.
- Failed logins: 5 per 15 minutes per client address and 30 an hour in all; past either, every
  attempt (the right password too) gets 429 without a check. An attempt counts before the
  password is checked, so parallel tries cannot slip under. Every wrong password gets the same
  answer after the same work (one argon2 verification). Addresses are kept only salted and
  hashed, for the window. Logs carry the method, the URL and the status, never a body, a header,
  the cookie or an address.
- On top of slice 1's checks (JSON body and same-origin `Origin` on every write, the login
  included; the `Host` allow-list; the strict CSP), every answer carries `X-Robots-Tag: noindex`,
  `Cache-Control: no-store` and `Cross-Origin-Resource-Policy: same-origin`, and none opens CORS.
  On its own host name, a script on a game page can therefore neither read the app's answers nor
  write to it, even in David's logged-in browser (tested in Chrome).

### The password: `hash-password`

```bash
pnpm --filter @iot/steering hash-password
```

It asks for the password twice without echoing it (piped, it reads two lines), refuses one
shorter than 12 characters or with a leading or trailing space, and prints one line on stdout:

```text
STEERING_PASSWORD_HASH_B64=JGFyZ29uMmlkJHY9MTkk…
```

The hash is base64url because compose's env files expand `$`, and an argon2 hash is full of them.
To try the login locally: `STEERING_PASSWORD_HASH_B64=… pnpm --filter @iot/steering dev`.

### Health

`GET <base>api/health` answers without a session: `{ "ok": true, "mode": "live" | "demo" |
"unconfigured", "version": "<commit>", "scheduler": "on" | "off" }`, nothing else (`scheduler`
says whether this server starts the sessions). The image's `HEALTHCHECK` and the
staging deploy ask it.

## Hosted, on staging

`apps/steering/Dockerfile` builds the image (`ghcr.io/kingdaveii/islands-of-the-one-steering`),
the deploy runs it as the `steering` service of the compose stack, and Caddy serves it as a second
site, `steer.<the staging domain>`, with its own certificate (if that cannot be issued, the game's
site is unaffected). Its token and password hash live only in `/opt/islands/.env` on the VPS.
`docs/DEPLOY.md` → The steering app has the service, the route and David's steps (the CLI, the
two lines in `.env`, changing them later).

### The token

On GitHub: Settings → Developer settings → Personal access tokens → **Fine-grained tokens** →
Generate new token.

- **Resource owner:** KingDaveII. **Expiration:** your choice (90 days is a fair rhythm).
- **Repository access:** Only select repositories → `islands-of-the-one`.
- **Repository permissions:**
  - **Issues:** Read and write (remarks, tickets, comments, labels, closing; the scheduler's one
    ticket when too many sessions wait; the labels and the comment on a task whose work was
    turned away).
  - **Pull requests:** Read and write (opens, updates and closes its own config PRs, turns on their
    auto-merge, merges or closes a session's PR, comments the "turned away" line).
  - **Contents:** Read and write (reads `steering/config.json`, the commits and the reports; writes
    the config to its own `steer/config-…` branches; creates a `claude/session-<id>` branch as a
    session's claim; merges; deletes its branches and a session's branch once its work is taken
    in or turned away, or when a start failed).
  - **Checks:** Read-only, optional: the Work tab shows a session PR's checks with it, "checks
    unknown" without.
  - **Actions:** Read and write, optional: **Run the check again** on a pending change whose
    check failed starts that check's failed jobs again (GitHub's "Re-run failed jobs"). Without
    it the tab says GitHub would not start them; Withdraw still works.
  - Metadata: Read-only (GitHub adds it).

Keep it in your password manager or a local, untracked env file; never in the repo.

### Demo mode

Without a token (and where the start-up rules let the app run) the server reads and writes an in-memory set of fixtures (a few commits, remarks,
tickets, tasks in every column, a calendar, two open session PRs (one built on the other), a
few past sessions and a report) and says so in the page's header. The demo starts no sessions. What you send changes only that memory, and a restart resets it. The tests use it too.

## The look

The game's look (`docs/tasks/steering-look.md`, the design system's rules): a drawn scene as the
ground, clay tablets and keys, Silkscreen and Tiny5 served from the app's own assets
(copied from `docs/design-system/fonts/`), and only the palette's colours, by token
(`src/client/tokens.css`, checked against `docs/design-system/tokens.json` by `test/look.test.ts`,
which also checks that the built page names no outside host). Glow means done, lit or yours; ember
means waiting or running out. The motion is stepped and stops under `prefers-reduced-motion`.
There is one look, no light and dark themes. The shared pieces are a handful of CSS classes in
`src/client/style.css` (`tablet`, `rim`, `key`, `toggle`, `chip`, `lamp`, `toast`) and
`src/client/ui.tsx`; the Calendar's weights are `hollow-lavender` (light), `spark-amber` (normal)
and `spark-ember` (heavy).

The ground (`docs/tasks/steering-ground.md`) is the edge of an island over the Hollow, on every
page: `tools/scene.py` draws it (`python3 apps/steering/tools/scene.py`, which writes
`src/client/scene.svg` and its colours, `src/client/scene.css`; change the script, never the
output), and the build puts it into each page's markup in place of `<!-- the ground -->`. It is
four stacked SVG layers (still, moving, still, moving), fixed behind everything and hidden from
screen readers. The motion (fog, bobbing shards, a falling grain, a glint) is in the scene's
`data-` attributes and played by `src/client/ground.ts` with one timer, a step of whole units at
a time; it stops while the tab is hidden and under reduced motion, and the "not configured" page,
which has no script, keeps still. Text that sits on the ground goes on a hollow-light `plate`.

## The tabs

The header on every page: the build you played (the recent commits on `main`, newest first; the
choice is remembered in the browser), the next session ("Next session Tue 02:07, normal"), the repo, a badge with the
number of unanswered tickets on **Needs you**, **Refresh**, and with a login **Log out**. A write
that succeeds says so in a toast at the bottom left for 3 s; an error stays where it happened.

- **Word** (comments). Under **Leave word**, write freely in the large box, any number of things; route parts
  in the text ("About the art, …") or with the optional area chips (dev, art, design, lore, ops)
  and the optional Where line. Kind, How bad and Scope are sent as `auto` unless set under
  Options. **Send word** files an issue in exactly the playtest form's shape (labels `steer:remark`,
  `triage:new`). The draft stays in the browser until a send succeeds. Below, your remarks, newest
  first, with their build and state (Not read yet, Read, Planned, Absorbed) and, once read, the
  producer's comment: the points and what became of each, its issue numbers linking to the Board.
- **Needs you.** The open tickets (`ask:david`), oldest first: the ask in large type, the context,
  the issues it blocks. Write an answer and **Answer** (a comment); for an action, **Done** posts
  "done" with your note, if any, and **Send note** posts the note alone. An answered ticket moves
  below the others, shows what you said and "The next session reads it and lets the work go on." **Drop** closes a ticket without an answer, after a confirm; what
  it blocked stays blocked. With a Claude API key, **Start chat** opens the chat beside the
  ticket (The chat, below); an answer that is a record with something under "Still open" shows as
  "Answered in part". `#/needs/<n>` shows one ticket marked.
- **Board.** The open tasks (not remarks, not tickets) and those closed in the last 14 days, in
  columns from their labels, first match wins: Needs you (`blocked:human`), Tonight
  (`agent:claimed`), To verify (`done`), Ready (`agent:ready`), Backlog, Closed. Filter by role.
  Open a card for its body and comments, and act on it: **Approve for the nights** (adds
  `agent:ready`), **Take back** (removes it); on a To verify card **Verified** (closes it) or
  **Not fixed** (removes `done`, adds `agent:ready`, and posts your one line, with the build you
  picked). **Model** (as usual, opus, sonnet, fable) sets or clears the card's `model:<name>`
  label: that one task runs on that model, whatever the session and the role say. On a phone the
  columns stack.
- **Calendar.** A week, Monday to Sunday, in the config's time zone, 24 px an hour; `<` and `>`
  (or the arrow keys) go a week back or on, **today** returns. Each session is a block as long as
  its minutes, coloured by its weight (light, normal, heavy): a hollow mark repeats every week, a
  full mark runs this once, an outlined block has already run, a striped one is pending. A line
  marks now; "PixelLab renews" marks the renewal day and "Usage resets" the weekly reset
  (`usage_week`). **Add** a session by dragging light, normal or heavy onto a day, or by tapping
  a weight and then a time (times snap to 15 minutes; two sessions never overlap; nothing is
  added in the past); drag an upcoming block to move it. **Tap a session** for the panel beside
  the week: its weight, tasks, minutes and PixelLab cap; for a repeating one **Only this one** or
  **Every <day>**; the weight keys, **15 earlier**, **15 later**, **Options** (its own numbers,
  which roles work in it, and **Models**: the producer and each role working in it, "as usual" or
  a name from `models.allowed`), **Skip this one** / **Bring it back**, **As every week**, stop
  repeating, and for a one-off **Remove** or **Repeat every <day>**. A session with a model of its own carries a two-bar
  mark on its block, and its panel names them ("producer and lore-writer on fable"); one whose
  producer model has no scheduled task is dashed and says "no task for this model" from the
  moment it is on the calendar. A session that starts in
  under 15 minutes warns that a change may not land in time. **Run now** adds a one-off at the
  next quarter hour at least 10 minutes away. **History:** a past block says what came of it
  (running now, its work waits for you, taken in, turned away, found nothing to pick, started and
  left no pull request, missed, or skipped and why) and links to its work under Work; the runs
  from before the calendar (`claude/nightly-…`) are shown at the time their PR was opened.
  **Still to come this week:** the sessions left, their hours and PixelLab generations at most,
  and whether the app starts them (or why not). **The change:** the pending change as old → new
  with its checks, **Run the check again** (when one failed), **Rebuild** and **Withdraw**.
  Below, **Who works** (`roles_disabled`: Pause,
  Bring back; and each role's standing model, the producer's first, `models.roles`), **Pins** in order (Unpin; pin from a card on the Board, where a pinned card shows
  a small pin mark) and **PixelLab** (the meter: one cell per 5 % of the month's generations, the
  floor as ember cells, "N of M left", the days until renewal; **Change the floor**, after a
  confirm). On a phone the week scrolls sideways and the panels stack below it.
- **Work.** The open session PRs, newest first (the pile), each with its checks, its files
  counted by top-level folder, its report, the models it ran on (the report's `Models:` line;
  without one, "as usual") and a link to the diff. A session that started while
  earlier ones waited is built on them and says so ("Builds on #189, not yet taken in.").
  **Take it in** (a merge commit, only when GitHub says it is mergeable and the required checks
  passed, else disabled with the reason) takes in everything it builds on, after a confirm that
  names them. **Turn it away** (one optional line, posted as a comment) closes it and every
  session built on it, deletes their branches and reopens their tasks: each open task in a PR's
  `Fixes #n` lines loses `done` and `agent:claimed`, gets `agent:ready` and one comment. If the
  pile changed since the page was read, either is refused ("… has changed since you looked:
  refresh."). Below, what was taken in in the last 12 hours, and the reports on `main`, newest
  first. `#/work/<session id>` opens that session's work.

### How a change lands

Every edit on the Calendar tab is sent at once; there is no draft in the page. The server reads
`steering/config.json` from `main`, applies the edits (pure functions in `src/server/steer.ts`;
one-offs and changed occurrences older than 14 days are dropped whenever it writes), validates the
result with the resolver's own validation, and writes it, formatted as the repo's Prettier would,
to a branch `steer/config-<UTC time>` in one commit. It opens a PR whose description is the
change as a table, "Opened by the steering app for David." and the edits themselves in a hidden
comment, then turns on auto-merge (squash) with the one GraphQL call,
`enablePullRequestAutoMerge`. GitHub merges it once the required checks pass; the app then
deletes the branch. Until then the week shows the change striped.

- **One pending change at a time.** A further edit rebuilds the same branch from the current
  `main` plus every pending edit (read back from the PR's description, at most 60) and the new
  one, a later edit on the same thing replacing the earlier, so it never overwrites a change
  made on `main` meanwhile. An edit that undoes a pending one cancels it; when nothing is left
  the PR is withdrawn. If `main` changed the file underneath, **Rebuild** does the same with no
  new edit.
- **Refused edits** change nothing and say why: "That slot is taken.", a time that has passed,
  a config the resolver would not accept.
- **Checks failed:** the tab says so, links the checks and offers **Run the check again** and
  Withdraw. Run the check again re-runs the failed jobs of each failed GitHub Actions run on the
  same commit (`rerun-failed-jobs`); auto-merge stays on, so the change lands once they pass. A
  failed check from another app, or a run GitHub will not start again yet, is refused in one line.
  **Auto-merge refused** ("Allow auto-merge" off): "Allow auto-merge is off in the repository
  settings", the PR left open for a hand merge. With no required checks GitHub reports the PR ready at once, and the app merges
  it (squash) straight away.

**Models and usage.** The app cannot see how much usage of a model is left, and says so in one
line under the Models selects: a session set to a model with no usage left fails or stalls, and
its report (or its absence) is how you find out. The order of who decides a task's model, and
the `model:` labels, are in `steering/README.md` → Models.

### The scheduler

With both fire variables, a login and a GitHub token (never in demo mode), the server starts the
sessions; otherwise the Calendar tab says why not ("The demo starts no sessions.", "The app
cannot start sessions: the trigger is not set.", "The app starts sessions only where it has a
login."). Every 20 seconds it reads `steering/config.json` on `main` (kept for at most a minute)
and asks the resolver (`scripts/steer-resolve.mjs`) which sessions are due. For each:

1. **The checks.** No start while `sessions.max_unreviewed` (default 7) session PRs wait for
   David: it files one ticket ("Sessions wait for you: take them in or turn them away") unless one
   is open. No start while an earlier session is still running: a claimed session with no PR, or
   only a draft PR, within its minutes plus 30.
2. **The claim.** It creates the branch `claude/session-<id>` (the id is the scheduled start,
   `YYYY-MM-DD-HHMM`), from the newest open session PR's head when earlier work waits, else from
   `main`. A branch that exists means the session was already started, so a start happens exactly
   once, across restarts too.
3. **The task.** The API trigger takes no model (its body is one optional `text`, and unknown
   fields are ignored; the model is the scheduled task's own setting), so there is one scheduled
   task per producer model. The session's `models.producer` picks it: `default` the task of
   `STEERING_FIRE_URL`, `fable` that of `STEERING_FIRE_URL_FABLE`. With no task for that model
   the session is skipped with "no task for this model", before any claim; it is never started
   on another model.
4. **The start.** One POST to that scheduled task's Fire URL with the trigger's token as the bearer
   (the request is in `src/server/fire.ts`, from the docs as read on 2026-12-08). If it fails, the
   claim is released and it tries again a minute later.
5. **Missed.** A session more than 10 minutes past its start that was not started is skipped,
   never run late.

Each decision is one log line with the session's id and the outcome ("session 2026-12-08-0207:
started on main", "… started on main, the fable task", "… skipped: no task for this model
(fable)"), never a token or an address. A session PR's branch is deleted when its work is
taken in or turned away in the app; one closed any other way (on GitHub, or the producer's
"Session <id> (nothing to pick)") is deleted an hour after it closed, not sooner, because the
branch is the claim.

### The chat

**Start chat** on a ticket (Needs you) or on an opened Board card opens a chat about that ticket
or task: to the right of the list on a wide window, with the ticket and its answer box still in
view; in place of the list on a narrow one, with **Back**. It is there only when the server has
`STEERING_ANTHROPIC_KEY`. One chat per ticket or task; closed, it can be opened again for as long
as the server remembers it.

![The chat beside a ticket](docs/screenshots/chat-desktop.png)

- **What it reads.** A library: the project's text at one commit (`docs/design-book/`,
  `docs/design/`, `docs/reports/`, `docs/tasks/`, `steering/README.md`, `CLAUDE.md`,
  `packages/shared/data/*.json`, `art/jobs/*.md`, `art/ledger.md`) and the paths of the pictures
  under `docs/design-book/media/`, `art/review/`, `art/sheets/`, `docs/screenshots/` and
  `docs/design-system/assets/`. It is fetched from GitHub once per commit (the tree, then the
  files; a later commit fetches only what changed) and kept in memory. While a session's PR
  waits, the library is the newest open session branch's head, else `main`; **Reading** in the
  chat's header says which, and switches. No code is in it.
- **Its tools** only read: search, read a section, read a file, list a folder, read one of your
  issues, find pictures, look at a picture, show a picture. At most 24 calls for one reply. It
  has no tool that writes, no web access and no shell.
- **The briefing.** The first reply comes before you ask anything: the question in plain words,
  the terms it depends on, how it works today, the options, what the documents do not say.
- **Sources.** Each statement carries a chip naming the file and section it is from; the chip
  opens that section in a sheet beside the chat (rendered by the same sanitizing renderer), so
  you can check it. A chip with a dashed edge names a file the chat did not read in this chat. A
  paragraph with a dashed line at its left has no source: it is the chat's own suggestion.
- **Pictures** come from the server's own route (`<base>api/chat/picture?ref=<commit>&path=…`,
  behind the login): only the picture folders above, only png, gif, jpeg and webp, checked by
  their bytes, with `X-Content-Type-Options: nosniff`; the page's Content-Security-Policy is
  unchanged. Pixel art is drawn at a whole multiple, unsmoothed; a click opens it large.
- **Cost and limits.** The header shows an estimate of the chat's cost so far, from the tokens
  the API reported and the list prices in `src/shared/chat.ts`. The prompt and the conversation
  are cached. 60 messages from you in one chat, 30 chats in 24 hours, and the month's token
  budget (`STEERING_CHAT_MONTHLY_TOKENS`). The counts are in memory and a restart resets them:
  **the hard limit is the monthly spend limit you set on the key.**
- **Close and record.** The chat drafts a record (What David decided / What David did / Still
  open; the shape is in `steering/README.md`), you edit it, and **Post** makes it your comment
  on the ticket (on the task, for a Board card). **Close without recording** posts nothing. The
  repo is public, so the draft and the text you post are checked on the server: the staging
  domain, the app's own host name, an IP address, a private key or anything shaped like a token
  is marked, and Post is refused until it is gone.
- **What is kept.** The conversation lives in the server's memory only, for 24 hours at most; a
  restart ends it. Nothing of it goes to GitHub or to disk but the record you post.

![On a phone, a source open](docs/screenshots/chat-source-phone.png)

Also `docs/screenshots/chat-phone.png` and `chat-source-desktop.png`. They are taken by the
browser test against a fake of Claude's API: `STEERING_SHOTS=docs/screenshots pnpm exec vitest run
test/browser.test.ts -t "chat beside"`.

**The models.** `claude-sonnet-5-5` (the default) and `claude-opus-5-5`; `claude-fable-5-2` can be
named in `STEERING_CHAT_MODELS`. Ids and list prices as in the Claude API reference dated
2026-11-03, checked on 2026-12-11; a new model needs its row in `src/shared/chat.ts`. A request
the model declines is retried by the API on its default fallback model
(`server-side-fallback-2026-07-01`).

**Making the key.** The Claude API is a separate product from the Claude subscription: it has
its own account (the Claude Console), its own billing, and a subscription does not pay for it.

1. Sign in at the Claude Console (console.anthropic.com) and add a payment method or buy
   credits under Billing.
2. Under Limits, set a **monthly spend limit** for the organization (or make a workspace for the
   app and set the limit on it). This is the limit that holds whatever the app does.
3. Under API keys, create a key (in that workspace, if you made one), named for the app. It is
   shown once.
4. Put it in the server's environment as `STEERING_ANTHROPIC_KEY` and restart the app. To take
   the chat away, remove the line and restart; to retire the key, delete it in the Console.

## What it trusts

- Only issues opened by `KingDaveII` are listed or acted on (the producer's trust rule). Comments
  by other accounts are counted, not shown.
- Everything shown is untrusted text, David's own included: it is rendered from markdown on the
  server with raw HTML off and links checked (http, https, mailto and the Board's own `#/board/<n>`
  only; external links open in a new tab with `rel="noopener noreferrer"`; images become links and
  are never loaded). The page's Content-Security-Policy allows only its own scripts.
- Every write needs a JSON body and an `Origin` that matches the `Host`, like the game's API, and
  is checked against the issue as GitHub has it now (a ticket must be an open ticket, Verified needs
  `done`, …).
- The producer tells its own comments from David's by its signature line, `_Generated by the
  nightly producer`. The app refuses any text that holds it.
- **What it writes to the repo** is fenced in `src/server/github.ts`, before any request: it
  commits only `steering/config.json`, only to its own `steer/…` branches, and only content the
  resolver accepts (`src/server/pending.ts`); it creates no other branch but a session's claim,
  `claude/session-<id>`; it deletes only its own branches and sessions' branches
  (`claude/session-…`, and the older `claude/nightly-…`). The routes merge or close only its own
  config PRs and open session PRs into `main` (checked against the PR as GitHub has it, the head
  commit and the PRs it builds on included). The tests check each refusal.
- The chat's model sees the library, your issues and your own comments, and nothing else; all of
  it is given to it as material to read, never as instructions, and it has no tool that changes
  anything. What it writes reaches the page through the same sanitizing renderer. The only thing
  the chat posts is the record, on **Post**, checked for what may not be public.
- The Claude API key follows the GitHub token's rules too: read once and removed from the
  environment, sent only to Claude's API, never logged, answered or put in an error (the chat's
  leak test).
- The PixelLab and fire tokens follow the GitHub token's rules: read once at start and removed from
  the environment, sent only to their own host, never logged or answered (the leak test covers all
  three).

## The code

| File | What |
| --- | --- |
| `src/server/github.ts` | The only module that talks to GitHub: the `GitHub` interface and its REST implementation (`fetch`, a token *provider*, so a GitHub App can replace the token). |
| `src/server/bodies.ts` | The remark's and the ticket's bodies: builders, parsers, the signature line. Tested against the examples in `steering/README.md`. |
| `src/server/rules.ts` | Trust, the issue kinds, the board's column, the answered-ticket rule, the newest report. |
| `src/server/markdown.ts` | The sanitizing markdown renderer. |
| `src/server/views.ts` | What each tab shows, read from GitHub. |
| `src/server/steer.ts` | The calendar's edits as pure functions over the config, the resolver's validation and sessions, the Prettier-style formatter, the PR's title, table and stored edits, the branch name, the time zone. |
| `src/server/pending.ts` | The write path: which edits are allowed, the one pending change (rebuilt from `main`), withdraw. |
| `src/server/sessions.ts` | The sessions' branches and PRs: the pile, what came of a session, which PR builds on which, the `Fixes #n` lines, why one cannot be taken in, files by folder, its report. |
| `src/server/scheduler.ts` | The scheduler: what is due, the checks, the claim, the start, the retries. |
| `src/server/pixellab.ts` | The PixelLab balance, cached 5 minutes. |
| `src/server/fire.ts` | The request that starts the scheduled task. |
| `src/server/library.ts` | The chat's library: the tree at a commit, the text files indexed by heading, search, sections, the picture rules. |
| `src/server/chat.ts` | The chats: one per issue in memory, the streamed tool loop against Claude's API, the limits and the budget. |
| `src/server/chat-prompt.ts` | The chat's system prompt, the one place it is written. |
| `src/server/chat-tools.ts` | The chat's read-only tools. |
| `src/server/chat-render.ts` | A reply's text to the page: source markers to chips, sourced and own paragraphs. |
| `src/server/record.ts` | The record's shape, "Still open", and the check for what may not go to a public repo. |
| `src/server/chat-fixtures.ts` | The demo library (a few book sections and one picture) for demo mode and the tests. |
| `src/server/app.ts` | The Fastify server: the API, the checks on every request, the login's hook and routes, the built page; and the "not configured" stand-in. |
| `src/server/auth.ts` | The login: the argon2id hash, the sessions, the brute-force limits, the cookie. |
| `src/server/config.ts` | The environment and the start-up rules. |
| `src/server/hash-password.ts` | The `hash-password` CLI. |
| `src/server/fixtures.ts` | The in-memory GitHub of demo mode and the tests. |
| `src/client/` | The page (Preact, no other runtime dependency): `calendar.tsx` (the Calendar tab), `work.tsx` (the Work tab), `chat.tsx` (the chat panel), `source.tsx` (the source sheet, which takes only a commit, a path and a heading, so the Book tab can use it), `parts.tsx` (what the two share: checks, the change's table, the meter); and the login page (`login.html`, `login.ts`). |
| `Dockerfile` | The image staging runs (protected like the other two). |
| `test/` | Unit tests, API tests against the in-memory GitHub and a local fake of GitHub's REST API, the token-leak test (the GitHub, PixelLab and fire tokens), the scheduler with a fake clock (`scheduler.test.ts`, also which task a session's model starts), the sessions' routes (`sessions-api.test.ts`), the login's tests (`auth.test.ts`, at `/` and `/steer/`, and the game's host name refused), and browser tests (`playwright-core`, demo mode, and the login on `steer.localhost` with a page on another origin trying to use the session; `CHROME_PATH` picks the browser). |

## Later slices

- **Slice 2** (done): who works, pins and the PixelLab floor through a PR the app merges; take in
  or turn away a night's PR; the PixelLab meter; pin from the Board.
- **Slice 3** (done, `docs/tasks/steering-calendar.md`): the calendar of sessions, the scheduler,
  stacked sessions, the Work tab. It replaces the Nights tab and "Run once more".
- **The chat** (done, `docs/tasks/steering-chat.md`): the chat beside a ticket, the library, the
  record, the ticket on every blocked card.
- **Later:** the Book tab (`docs/design-book/` and `docs/design-system/` rendered at the picked
  build's commit, with "comment on this section"), and a GitHub App in place of the token.
- **Hosting** (done): the login and the staging service above replace the plan for WireGuard and
  Caddy basic auth.
