# CLAUDE.md

Browser multiplayer game (idle / co-op / action MMORPG). pnpm monorepo, TypeScript everywhere.

## Layout

| Path                   | What                                                                           |
| ---------------------- | ------------------------------------------------------------------------------ |
| `apps/client`          | Vite + Phaser 3. Renders the sim, reads input, juice/HUD. No gameplay logic.   |
| `apps/server`          | Fastify (HTTP, `/health`) + Colyseus 0.18 (rooms, WebSocket) sharing one port. |
| `apps/steering`        | David's control panel for the sessions (Fastify + Preact; localhost, or `steer.<staging>` behind a login). Protected. |
| `packages/shared`      | Wire protocol (types/guards) and game data. No runtime deps.                   |
| `packages/shared/data` | `tuning.json` (every balance/feel number), `rooms.json` (room templates),      |
|                        | `economy.json` (prices, rates), `holding.json` and `stations.json` (the        |
|                        | holding), `items.json`, `api.json` (the client's request timeout) and the rest: |
|                        | `docs/design/content.md` lists every file with its validator and its owner.    |
| `packages/sim`         | Deterministic combat sim: 60 Hz integer ticks, seeded RNG, replayable runs.    |
| `packages/art-pipeline` | Raw generated frames + an ART recipe (`art/sheets/`) → v2 sheets and reviews. |
| `docs/design`          | Design rules: `combat.md`, `readability.md` (how it's drawn), `glossary.md`,   |
|                        | `accounts.md` (the `/api` routes, session cookie, account and name rules).     |
|                        | `inventory.md` (items, `inventory.apply`, the ledger, the `inv:grant` CLI).    |
|                        | `art-pipeline.md` (recipes, the build steps, every failure message).           |
|                        | `holding.md` (the layout, stations, the active action, settling, XP, `roam`).  |
|                        | `content.md` (the content registry, `pnpm content:check`, the message format,  |
|                        | script lines with slots, the room template rules).                             |
| `docs/design-book`     | The Game Design Book: game design, lore, art direction, engineering notes,     |
|                        | operations, and `workstreams.md` (rules, roadmap, open tasks, decision log).   |
| `docs/design-system`   | ART's design system: brand book, tokens, UI components, icons, scripts, fonts. |

Workspace packages are consumed from source via the custom `source` export condition
(tsconfig `customConditions`, Vite `resolve.conditions`, `tsx --conditions=source`), so
dev/test/typecheck never need a prior build. Production builds compile each package to `dist/`.

## Commands

- `pnpm check` — lint + typecheck + tests. **Must pass before every commit/PR.**
- `pnpm build` — build all packages.
- `pnpm test:e2e:smoke` — build, then start the built server (PGlite) and client, play four seeded
  runs in headless Chrome (the cave, two encounters' first rooms, the Take of the Glowing Shell, then
  a short second visit to its bare cell) and check the four runs' replay hashes
  (`tools/e2e-smoke.mjs`, CI job `e2e-smoke`; ~50 s after the build). The second visit, whose hash
  nothing reads, also checks that the room banner is up with its time running down and that the Haul
  guide is drawn along a pad's aim (#605). Last come a session ended under the open holding and the
  upright leg: a second page as a phone held upright, its gate answered under the portrait line,
  then turned (#618, #620). Run it after any client or
  server change, before declaring a task done.
  Screenshots land in `test-results/e2e-smoke/`; `CHROME_PATH` picks the browser.
- `pnpm dev` — server on :2567, client on :5173.
- `pnpm --filter @iot/server db:generate` — generate a migration after editing `src/db/schema.ts`.
- `pnpm --filter @iot/server db:migrate` — apply migrations to `DATABASE_URL` (or PGlite).
- `pnpm content:check [file…]` — validate the content files in `packages/shared/data` against the registry
  (`docs/design/content.md`): one line per problem, with the role that fixes it where the validator names one; exits 1
  on any. Not a step of `pnpm check`: the same validators run when each module loads and in the tests.
- `pnpm art:build <sheet>` / `pnpm art:build --all` — build sprite sheets and `art/review/` from recipes.
- `pnpm art:check` — rebuild every recipe in memory and check the hand-drawn sheets' lock; fails if a committed output
  differs or a drawing script, its inputs or its outputs changed without a new pin (also run by `pnpm check`). The lock
  covers every `.py` under `art/clean/` and under the `roots` it names; a JSON input listed in its `jsonFields` is
  pinned by the part named there, not the whole file.
- `pnpm art:pin <script|folder>` / `--all` — rerun ART's Python drawing scripts under `art/clean/` and the generators
  under the lock's `roots` (python3 + Pillow) and pin their inputs (a `jsonFields` file by its named part) and outputs
  in `packages/art-pipeline/hand-drawn.lock.json`; commit the lock with the outputs.

## Design references

- The Game Design Book is `docs/design-book/` (one file per tab, pictures in `media/`) and the
  design system is `docs/design-system/`. These are the design source of truth. The claude.ai docs
  they were copied from are frozen; never edit or cite those.
- Start with `docs/design-book/workstreams.md`: the working rules, the roadmap, each role's open
  tasks and the decision log. Where the book says "this tab", "the book" or "a doc comment", read
  "this file", "`docs/design-book/`" and "a note in the PR description".
- Edit only the files your role owns, and log every decision in the decision log in
  `workstreams.md` (date, decision, area, role). For a file another role owns, say what should
  change in the PR description instead of changing it. One exception: ART DIRECTION may add
  pictures and captions to any book file without changing its text.

  | Role                 | Owns                                                                      |
  | -------------------- | ------------------------------------------------------------------------- |
  | MAIN                 | `workstreams.md`, `engineering.md`; in `game-design.md`: Vision & pillars |
  |                      | and Open questions; `CLAUDE.md`, `docs/design/` (except ART's files),     |
  |                      | `docs/tasks/`                                                             |
  | LORE                 | `lore-and-setting.md`; the Setting at a glance table in `game-design.md`  |
  | GAME DESIGN & COMBAT | the rest of `game-design.md`                                              |
  | ART DIRECTION        | `art-direction-and-visual-briefs.md`, `media/`, `docs/design-system/`,    |
  |                      | `art/`, `docs/design/readability.md` and `sprites.md`                     |
  | OPERATIONS           | `operations.md`; workflow and Docker changes go through MAIN              |

  The role chats are retired; the book's role names now mean these agents in `.claude/agents/`:
  MAIN → the nightly producer (coordination, `workstreams.md`) and `lead-dev` (engineering), GAME
  DESIGN & COMBAT → `game-designer`, LORE → `lore-writer`, ART DIRECTION → `art-director`,
  OPERATIONS → `ops`; `reviewer` is new and owns nothing.

- The book says what the game should be; it is not a task. Don't implement from it directly:
  implement from the task prompt and `docs/design/`.
- If a task prompt conflicts with `docs/design/`, flag it in the PR description instead of guessing.
- Names in code, data and player-facing text use the terms in `docs/design/glossary.md`, including
  its banned names (checked by `packages/shared/test/names.test.ts`). The book and the design
  system follow the same rule: they describe the banned names and never spell them.

## Lore and naming

- Use the glossary terms in docs/design/glossary.md (Hollow, Shard, Pillar, Writ, Sparkglass, Veil, Kindled...).
- In-world, the deity is only ever "the One".
- Hard ban: the Hebrew name of God, meaning the Tetragrammaton (the four-letter name in any spelling or
  transliteration and in any script, including Hebrew letters) and the title read in its place, "my
  Lord" (see docs/design/glossary.md, which describes both without spelling them). Never in text,
  data, item IDs, identifiers, assets or comments.
- Old Letters (the Hebrew alphabet) are used for Writ Names, route waymarks and Veils. Every generator or text that produces letter sequences must pass the safe-letters filter (packages/shared/safe-letters) and have a test for it. Generated Names never contain yod-he or yod-yod. The filter stores banned runs as alphabet positions, never spelled out.
- Everything else is allowed: religious and mythological names, symbols and real scripts are welcome as symbolism.

## Rules

### Authority

- The server decides everything of value: items, xp, currency, loot, positions that matter.
- The client only sends intents ("craft X", "sail to Y", "input log for run Z"). Treat every client
  message as untrusted: validate it with a guard from `packages/shared`, clamp/limit values, and ignore
  malformed input.
- The protocol lives in `packages/shared`. Every client↔server message type, payload and room name is
  defined there and used by both sides; never hard-code message strings in apps. Bump
  `PROTOCOL_VERSION` on any breaking wire change.
- The holding talks over the HTTP JSON API under `/api` (`docs/design/accounts.md`): routes, bodies,
  guards and error codes in `packages/shared/src/api.ts`. Mutating routes need a JSON body and a
  same-origin `Origin` (enforced for every route in `apps/server/src/api/routes.ts`). Who is asking
  comes only from the session cookie (`resolveSession`, or `accountFromCookieHeader` in a room's
  `onAuth`), never from the body. Store hashes, never session tokens or passwords.

### Items and currency

- Every item or currency change goes through one function, `inventory.apply(changes, reason)`.
- It runs in one DB transaction and writes to an `item_ledger` table. No other code touches item tables.
- Trades and purchases lock both sides in the same transaction.

### Determinism (`packages/sim`)

- No `Math.random`, `Date.now`, `performance.now`, timers, I/O or floating-point time. Use the seeded
  `Rng` and a fixed tick. Don't let iteration order of unordered data affect results.
- Any sim change needs a replay test: same seed + inputs => same result. Update golden hashes only for
  intentional behavior changes, and say so in the commit.
- No `Math.sin/cos/atan2/sqrt` either (they differ between browsers): use `trig.ts` / `isqrt` in
  `fixed.ts`. All sim state is integers (sub-pixel units, 1/4096-turn angles, permille). ESLint
  enforces these bans in `packages/sim/src`.
- `packages/sim` stays dependency-free at runtime (its tests use `@iot/shared` data as a dev dep).
- The client never decides gameplay: it sends quantized inputs and renders state/events.

### Idle progress

- Never tick in the background. Store start time + action; compute progress on load or on the next
  action.
- Offline progress is capped (configurable in game data).

### Data and balance

- Game balance numbers live in `packages/shared/data`, never hardcoded in apps or the sim. The sim
  takes the tuning as part of each run's config (live F2 edits are recorded in the run).
- Combat rules: `docs/design/combat.md`. Keep it in sync when the rules change.
- Render scale: the world draws at 2× (`WORLD_PX_PER_UNIT`, one sim px = 2 world px, a tile 32) on a
  world camera, the UI (text, HUD, menus) on M1's 480×270 grid on a UI camera, each at whole device
  px per pixel (`apps/client/src/game/view.ts`); convert sim numbers once, at the render boundary.
- Visuals: every client color is a token from `apps/client/src/palette.ts`. The signal colors (hit
  white, telegraph pink, perfect-dodge glow) are reserved; see `docs/design/readability.md`.
- Text: every piece of text is a BitmapText from the pixel atlases in `packages/shared/assets/fonts`
  (generated by `tools/bitmap-fonts.py` from Silkscreen and Tiny5), made by `label()`/`body()` in
  `apps/client/src/render/text.ts`; never Phaser Text (ESLint bans it). Words over the world are
  dark ink (`worldWord()`), coloured numbers get a 1 px drop shadow (`shadowed()`); never a chip or
  a rim, and never an alpha fade (`blinkOut()`).
- DOM inputs for typed text (`apps/client/src/ui/formFields.ts`: usernames, passwords, names) are the
  one exception to "all text is BitmapText": real inputs in a real form over the canvas, so phones,
  password managers, IME and paste work. Text the game draws itself only uses characters the atlases
  contain (`DRAWABLE_CHARS`).

### Database

- Schema changes only through Drizzle migrations: edit `apps/server/src/db/schema.ts`, run
  `db:generate`, commit the generated SQL + `meta/`. Never edit an applied migration.
- Migrations are expand-only: staging rolls code back but not migrations. Retire a table or column by
  removing its code first and keeping it in `schema.ts` (marked retired); drop it in a later
  contract migration once no deployable release uses it.
- Tests use in-memory PGlite (`createDb()` with no URL); production uses Postgres via `DATABASE_URL`.

### Code quality

- Strict TypeScript. No `any`, and no `@ts-ignore`/`@ts-expect-error` without a comment saying why. No
  non-null `!` on values that can really be missing. Use `import type` for type-only imports.
- New server behavior gets a Vitest test. Rooms can be tested over a real WebSocket; see
  `apps/server/test/room.test.ts`.
- Add dependencies to the package that uses them (`pnpm --filter <pkg> add`) and commit the lockfile.
  Keep `packages/shared` free of runtime dependencies.

### Workflow

- One feature per branch, end to end (data, server, client, test).
- Run `pnpm check` (lint + typecheck + tests) before declaring a task done. Never skip, disable or
  `.only` a test to get it green; fix the cause.
- Small, focused commits with a message saying what changed and why.
- A `claude/…` branch cannot change the protected paths: `.github/`, `.claude/settings.json`,
  `.claude/hooks/`, `.claude/agents/`, `.claude/prompts/`, `scripts/cloud-setup.sh`,
  `scripts/steer-resolve.mjs`, `docker/`, the three Dockerfiles, `apps/steering/` (David's control
  panel), `steering/`, `docs/DEPLOY.md` and `tools/guard-paths.mjs` (the one copy of the list is `PROTECTED_LIST` in `tools/guard-paths.mjs`;
  the `guard` check fails the PR, and in the producer's sessions a hook blocks the edit). If a task needs one of them, leave it out of the `claude/…` PR, say
  in the PR description what should change, and David makes it on a branch with another name.

### Public repo

- The repo is public, and so are its Actions logs, PRs and every branch. Nothing secret goes in
  code, docs, PR text, commit messages or screenshots.
- Workflows and scripts never print the staging domain, server addresses (in any form, the sslip.io
  name included) or visitors' IPs: not in step names, `echo`s, error messages or an environment
  `url:`. Server and Caddy logs stay on the VPS (`deploy.sh --logs`).
- Hosts, domains and keys are Actions **secrets**, never variables (anyone can read a variable).
  `docs/DEPLOY.md` lists them. Never attach a self-hosted runner to this repo.

## Sessions (the nightly producer)

- The **nightly producer** is a scheduled Claude Code cloud session that follows
  `.claude/prompts/nightly-producer.md`. It has no timer: the steering app starts it at each
  session's time on the calendar in `steering/config.json` (repeating sessions, one-offs and
  changed or skipped occurrences, each with a weight). It triages David's playtest remarks (issues
  from the "Playtest remark" form; free text, split into points and routed to the roles), hands
  tasks to the role agents in `.claude/agents/`, and leaves one PR "Session <id>" from
  `claude/session-<id>` with a report in `docs/reports/<id>.md`. It never merges. What waits on
  David is a ticket (an issue labelled `ask:david`); he answers in a comment on it and the next
  session reads that.
- A session's id is its scheduled start in the config's time zone, `YYYY-MM-DD-HHMM`. The calendar
  is read from `origin/main` only and by one function, `occurrences()` in
  `scripts/steer-resolve.mjs` (`--session` prints the one starting now, or none; then the producer
  writes one line and stops). `steering/README.md` explains the file, who starts a session, the
  remark's and the ticket's body shape and the labels.
- The app claims a session by creating its branch before it starts the run; the producer checks
  that branch out and never creates one. While earlier sessions' PRs are still open the branch
  starts from the newest of them, so a session builds on work David has not taken in yet; its own
  work is `$(cat .claude/state/session-base)..HEAD`, and its PR still targets `main`.
- `IOT_NIGHTLY=1` is set only in the scheduled task's cloud environment. It turns on
  `.claude/hooks/protect-paths.sh` (blocks edits to protected paths, pushes to branches not starting
  with `claude/`, force-pushes, PixelLab API calls from Bash) and the session's cap (its
  `pixellab_cap`; no session, cap 0) in `.claude/hooks/pixellab-budget.sh`. The budget hook's floor
  applies in every session: paid PixelLab calls are blocked when the remaining generations are at
  or below it, and when the balance or the config on `origin/main` cannot be read. Its state is in
  `.claude/state/` (git-ignored).
- Details: `docs/design-book/engineering.md` → The agent kit.

## Steering app

- `apps/steering` (`@iot/steering`) is David's control panel: remarks, his tickets, the board, the
  calendar of sessions and their work, and the Book (tabs Word, Needs you, Board, Calendar, Work,
  Book), with GitHub as the only store (no database). It runs on his machine
  (`pnpm --filter @iot/steering dev`, http://localhost:5180, no login) and on staging as the
  `steering` service on its own host name, `steer.<STAGING_DOMAIN>` (a second Caddy site, so no
  game page shares its origin), behind a login (one password; the server holds only an argon2id
  hash, `STEERING_PASSWORD_HASH_B64`, from `pnpm --filter @iot/steering hash-password`). His
  fine-grained token is `STEERING_GITHUB_TOKEN`; without it, a demo against in-memory fixtures
  (what the tests use). Without a password hash it runs only on loopback; elsewhere it serves a
  "not configured" page. Its README has the variables, the start-up rules, the token's permissions
  and the tabs; `docs/DEPLOY.md` → The steering app has the hosting and David's steps.
- Every route but the login page, its POST, `<base>api/health` and the assets needs a session (one
  allow-list in `src/server/app.ts`, tested by walking the route table). A new route is guarded by
  default; never add one to that list without a reason in the PR.
- It is a protected path: the sessions' agents never change it. What a session needs from it goes
  in the report or a ticket.
- It files remarks in exactly the shape of `steering/README.md` (`src/server/bodies.ts`, tested
  against that file's examples): change the shape there and in the app together. Its comments never
  carry the producer's signature line. The game's palette and bitmap-font rules do not apply to it.
- Its Calendar tab changes `steering/config.json` (sessions, who works, pins, the PixelLab floor)
  only through a PR on a `steer/config-<UTC time>` branch with auto-merge on, so a change lands only
  once the required checks pass ("Allow auto-merge" must be on). It writes no other file (fenced in
  `src/server/github.ts`, tested). Its own branches are `steer/…`; it creates
  `claude/session-<id>` branches as claims and otherwise touches a `claude/…` branch only to merge
  or close a session's PR (taking one in takes in what it builds on; turning one away also turns
  away what was built on it and reopens their tasks). No test may depend on the values in
  `steering/config.json`, since David changes it through the app and those PRs must pass CI: tests
  that pin values use a fixed fixture, and the live file is only round-tripped and validated
  (`apps/steering/test/steer.test.ts`, `tools/steer-resolve.test.mjs`).
- Its scheduler starts the sessions: every 20 seconds it asks `occurrences()` for what is due,
  claims a due session (the branch; exactly once) and starts the scheduled task through its API
  trigger. It is on only with `STEERING_FIRE_URL` + `STEERING_FIRE_TOKEN`, a login and a GitHub
  token, never in demo mode; `<base>api/health` says `scheduler: "on" | "off"`. A slot missed by
  more than 10 minutes is skipped, never run late. "Run now" adds a one-off session to the calendar.
- Models (`steering/README.md` → Models): `models` in the config names a model per role (standing)
  and per session, for `producer` and the six agents; a `model:<name>` label on David's issue
  names one for that task. Label over session over role over the agent's own file; only names in
  `models.allowed`; `default` means no choice. The producer passes a role's model with each Agent
  call and never changes an agent file for it. Its own model is its scheduled task's: one task per
  producer model, `STEERING_FIRE_URL_<NAME>` + `STEERING_FIRE_TOKEN_<NAME>` beside the default
  pair, and a session whose producer model has no task is skipped, never run on another.
  Optional: `STEERING_PIXELLAB_TOKEN` (the balance meter).
- The chat beside a ticket (`docs/tasks/steering-chat.md`; its README → The chat): with
  `STEERING_ANTHROPIC_KEY` (a Claude API key, billed apart from the subscription; without it no
  "Start chat" and no chat routes), a ticket or a Board card opens a chat with a model that only
  reads: a library of the project's text and picture paths at one commit (the newest open session
  branch, else `main`), your issues and comments, through read-only tools; no write tool, web
  access or shell. Its system prompt is one file, `src/server/chat-prompt.ts`. The conversation
  stays in the server's memory (24 hours at most); the only thing posted is the record David
  approves (shape in `steering/README.md`), refused while it holds the staging domain, the app's
  host name, an IP address, a private key or anything token-shaped (`src/server/record.ts`).
  `STEERING_CHAT_MODELS` and `STEERING_CHAT_MONTHLY_TOKENS` (counted in memory; the hard limit is
  the key's spend limit). A record with something under "Still open" keeps its ticket open, and
  every `blocked:human` issue gets a ticket (the producer's step 4).
- The Book tab (`docs/tasks/steering-book.md`; its README → The Book) reads the chat's library
  (built with or without a Claude API key; `docs/design-system/` and the candidate pictures under
  `art/raw/book/` are part of it): the book, the design system, the rules and the reports as
  shelves and pages, one `##` section a page at `#book/<path>/<heading>`, at the newest open
  session branch by default with what differs from `main` marked, and a search over sections.
  David comments on a selection, a heading or a picture: a note goes with his next word or
  becomes a task at once (`role:` of the file's owner, `agent:ready`); both shapes are in
  `steering/README.md` and `src/server/bodies.ts`, and a note passes the record's public-repo
  check. Candidates come from the shot tables in `art/jobs/book-<batch>.md`, parsed leniently
  (a row it cannot read is counted, never an error). Every Book route needs a session; a path
  with `..`, an absolute one, one outside the library or a commit the server did not read is
  refused. It adds no variable and writes nothing to the repo.

## Environment notes

- Claude Code on the web: `.claude/settings.json` runs `scripts/cloud-setup.sh` on startup/resume. It
  starts local Postgres, ensures role/db `game`, and runs `pnpm install` only when the lockfile changed.
- Without `DATABASE_URL` the server uses PGlite (`PGLITE_DIR` to persist, else in-memory).
- In dev, Vite proxies `/api` to the server (same origin, like staging); open the client on :5173.
- The server applies pending migrations on start unless `SKIP_MIGRATIONS` is set.
- `ENCOUNTER_PICKER` (`1`/`0`) turns the encounter picker on or off; unset it is off in production and on
  elsewhere (`docs/design/combat.md` §9).
- Deployment: `docs/DEPLOY.md`. Staging is a compose stack behind Caddy on one origin; pushes to
  `main` deploy automatically once CI passes. Never commit `.env`/`deploy.env` or put secrets in
  `docker/`. The deployed client connects to its own origin; server CORS is local-dev only.
- Playtesting: `window.__iot` in the client exposes `startRun(seed)`, `setAutopilot({})` (the sim's
  deterministic bot), `record()`, `hash()` and `replayHash(record)` for headless browser runs;
  `setHold(fn)` stops a run on an exact tick. `startRun(seed, weapon, rooms, encounter, playtest)`
  takes `playtest: { autopilot, speed, hold }` and sets them on the run's session as it is made, so
  before its first step; `setAutopilot`/`setHold` after `startRun` resolves may land a few ticks in.
  A script that needs a stable hash passes `playtest` instead of calling them after the start (#346).
- Screenshot scripts (`tools/screenshots*.mjs [outDir]`) save to `test-results/<script name>` unless a folder is
  named (`tools/lib/shots-dir.mjs`): the shots under `docs/screenshots/` and `docs/reports/media/` are each task's
  record and a plain rerun never overwrites them. A script that plays on an account takes it from
  `tools/lib/account.mjs`: a new one each run (the dev server takes ten an hour), or with `ACCOUNT=<username>` the
  one an earlier run of the same script made. A script that uses `tools/lib/dev-stack.mjs` starts its own `pnpm dev`
  when nothing listens on the dev address and kills that process group when it ends: on `stop()`, an uncaught error,
  `process.exit()`, and SIGINT, SIGTERM, SIGHUP or SIGQUIT. Not when the script is killed with SIGKILL (or aborts or
  crashes): then stop the group by the pid in its "starting `pnpm dev` (pid N)" line, `kill -- -N`. It leaves a stack
  already up alone, and fails rather than start a second one beside a stack that listens but does not answer
  `/health`. An older script ("needs the dev stack running") gets it from the caller, who starts `pnpm dev` and stops
  it by the pid it got, before the task ends.
- Colyseus 0.18 is embedded in Fastify manually (see `apps/server/src/app.ts`); don't call
  `gameServer.listen()`, which would install its own catch-all HTTP handler.
