# Engineering

Owned by MAIN. How the game is built: architecture, the repo and its pipelines, and the rules every coding agent follows. The running server (hosting, access, backups, runbooks) lives in Operations.

## Technical architecture

TypeScript end to end, one world server, one server process at first, three logical layers with very different demands.

```mermaid
flowchart TD
    C[Browser client<br/>Phaser 3 + UI] -->|HTTP| API[State API<br/>Fastify]
    C -->|WebSocket| P[Presence rooms<br/>map regions, cities]
    C -->|WebSocket| I[Encounter rooms<br/>co-op runs]
    API --> DB[(Postgres)]
    P --> DB
    I --> API
```

| Layer | Handles | Frequency | Tech |
| --- | --- | --- | --- |
| State API | Accounts, inventory, skills, buildings, Writ charge, trades, run verification, Works, Withheld HP | On action | Fastify, Drizzle ORM, Postgres |
| Presence | Ships on map, players in Pillared Cities, chat, party invites | 1–2 Hz, lossy | Colyseus rooms per region |
| Encounters | Co-op combat simulation | 20 Hz | Colyseus rooms per run |

Fastify owns the HTTP server and passes `/matchmake/*` to Colyseus (0.18), so both share one port.

### Key techniques

- **Lazy idle progress.** Store what a player started and when. Compute results when they next load or act. No background ticking. Writ charge works the same way: store charge + timestamp, compute the current value.
- **Shared deterministic sim.** Combat and generation live in a shared package: fixed timestep, seeded RNG, quantized inputs, own trig tables. Client and server run identical code.
- **Run verification.** Solo runs upload seed + input log. The server replays the run before granting loot.
- **Intent-based movement** on the map: `from, to, startTime, speed`, one message per course change.
- **The protocol header** (from 2026-12-13, #342). The client names the protocol it speaks on every `/api` call (`x-iot-protocol`), so a page left open across a deploy still gets an answer in the shape it knows: a field added to an answer is optional and sent only to a client at or past the protocol that added it. The rule is in `docs/design/accounts.md` → The protocol header.
- **Pickups** (from 2026-12-14, #262). A Take is an intent: `POST /api/pickups/take` grants through `inventory.apply` and keeps the claim (`pickup_claims`, `pickup_pools`, `pickup_pool_claims`) in the same transaction; `GET /api/pickups` says which are gone from this Kindled's world. A counted pickup (`first-come`, `shared-pool`) keeps one share per Kindled and world: `pickup_pools` counts the shares taken, `pickup_pool_claims` holds who took one, and a Kindled who has its share is refused `already-taken` and never raises the counter again (#455, migration 0015). The design is in `docs/design/inventory.md` → Pickups.

### Data model sketch

| Table | Key contents |
| --- | --- |
| players | account, name, Remembrance, position/course, current action + start time |
| skills | player, skill, xp |
| items | owner, item type, quantity, tier, rarity, Virtue tiles (all changes through one ledger) |
| item\_ledger | every item change, with reason: craft, loot, trade, gift |
| holdings, buildings | plots, layout, levels, plot sentences, station baskets (start time + cap), Writ lines, Writ charge + timestamp, certification |
| ships | parts and levels, Veil length |
| runs | seed, party, weapon, run seals, input log, verified result |
| works | server-wide contributions and progress |
| world\_state | current Telling, Withheld HP pools, hidden Mending counter, rock pools per ring, surfacing Shard spawns |
| traces, guestbook\_entries | player messages at trace spots and holdings (60 chars, filtered, kept for a Telling) |
| lore\_unlocks | per player: chart (charted places), codex entries, journal counters, Washed Tablet fragments, reveal layers seen |

The item ledger makes dupes traceable and reversible. It's the single most important table for a healthy economy.

**Time.** The tide is computed from the clock (24 hours, the lighting at a fixed evening hour), never stored. Tellings work as seasons: progress tables carry a Telling id, and carry-over between Tellings goes only through the Shamur.

## Repo, CI/CD & releases

One pnpm monorepo on GitHub ([KingDaveII/islands-of-the-one](https://github.com/KingDaveII/islands-of-the-one)), developed entirely on the web: Claude Code cloud sessions open PRs, GitHub Actions tests and deploys, staging is played in the browser. One Claude Code session per task (per PR); `CLAUDE.md` and `docs/design/` carry knowledge between sessions. The repo is public (since 2026-10-20, for GitHub Actions' free minutes), and so are its Actions logs, PRs and branches.

### Layout

```
/
├─ apps/
│  ├─ client/        Vite + Phaser 3 + UI
│  └─ server/        Fastify API + Colyseus rooms
├─ packages/
│  ├─ shared/        types, protocol messages, game data
│  └─ sim/           deterministic combat + generation
├─ tools/bots/       headless bot clients for load and race tests
├─ docker/           Dockerfiles, compose files, Caddyfile, deploy.sh
├─ docs/             DEPLOY.md, design/ (combat, readability, glossary)
├─ scripts/          cloud-setup.sh (SessionStart hook)
├─ .claude/          settings.json with the SessionStart hook
├─ .devcontainer/    Codespaces: Node + Postgres
├─ .github/workflows/
└─ CLAUDE.md
```

### Pipelines

| Workflow | Trigger | Does |
| --- | --- | --- |
| ci.yml | PR, push to main | `check + build`: `pnpm check` (lint, typecheck, tests incl. sim determinism), build; `e2e-smoke`: the headless smoke test; `docker images` |
| guard.yml | PR (`pull_request_target`) | `guard`: fails a `claude/…` PR that touches a protected path |
| integration.yml (later) | PR | Postgres + server, bot clients (trades, visits, concurrent buys) |
| deploy-staging.yml | push to main, after CI; manual with `sha` | build images, push `ghcr.io/<owner>/<repo>-server`, `-client` and `-steering` tagged with SHA + `staging`, SSH deploy, wait until `/health` reports ok and the new SHA, then until the steering container's health answers (its own host name is then tried; failing there is a warning) |
| release.yml | GitHub release published | retag already-deployed images with version (`v*`) + `latest`; no prod deploy yet |

- **Staging** runs on the shared VPS behind Caddy, client and server on one origin (CORS only outside production). Server facts, access, backups and runbooks: Operations; commands: `docs/DEPLOY.md`.
- **`/health`** is ok (HTTP 200, `status: "ok"`, the build's SHA in `version`) only while the database answers one cheap query within 2 s; otherwise it answers 503 with `status: "error"` and nothing about the cause (#362). The deploy job, the server image's healthcheck, the smoke test and the home server's uptime check all read it. The rules: `docs/design/accounts.md` → `GET /health`.
- **Rollback:** run Deploy staging manually on `main` with `sha` set to an earlier deployed commit; it redeploys those images without rebuilding.
- **Release tags are created in GitHub's web UI**, because cloud sessions can't push tags. Only commits already deployed to staging can be released.
- The client image is static files served by nginx; the server image runs migrations on startup (`SKIP_MIGRATIONS` turns that off). Images are amd64 only.
- Branch protection on `main`: CI (check + build) must pass (and `guard` and `e2e-smoke`, once added), force-push and deletion are blocked, and the admin bypass is kept for when CI is stuck. Workflows from outside contributors' PRs need approval, the default workflow token is read-only, and secret scanning (with push protection) and Dependabot alerts are on.
- **Public logs.** The staging domain and the SSH host are secrets on the `staging` environment, never variables. The deploy masks them and the addresses they resolve to, keeps them out of step names and messages, and has no environment URL. A failed deploy shows `compose ps` only: server and Caddy logs carry visitors' IPs and stay on the VPS (`deploy.sh --logs`). GHCR images stay private. No self-hosted runner is ever attached (#130; Operations).
- **Guard and smoke test (from 2026-12-07).** Scheduled Claude Code sessions work at night on `claude/…` branches with nobody watching, and David merges one PR in the morning. Two checks make that safe:
  - `guard` (`guard.yml`) runs on `pull_request_target`, so the copy on `main` decides, not the PR's. It never checks out or runs the PR's code: it asks the API for the PR's files (both paths of a rename) and runs `main`'s `tools/guard-paths.mjs` on them. On a `claude/…` branch, any change under `.github/`, `.claude/settings.json`, `.claude/hooks/`, `.claude/agents/`, `.claude/prompts/`, `scripts/cloud-setup.sh`, `scripts/steer-resolve.mjs`, `docker/`, the three Dockerfiles, `apps/steering/`, `steering/`, `docs/DEPLOY.md` or `tools/guard-paths.mjs` fails it; other branches pass at once. The list lives in `tools/guard-paths.mjs` (`PROTECTED_LIST`, one commented path per line), the one copy that the guard and the nightly hook `protect-paths.sh` both read (from the agent kit on; before, it was in the workflow). It catches drift and accidents, not intent: sessions act as David on GitHub, so one that pushed to a branch with another name would not be stopped. David's review of each PR is the real gate.
  - `e2e-smoke` (`ci.yml`, `pnpm test:e2e:smoke`, `tools/e2e-smoke.mjs`) builds, starts the built server on PGlite and the built client under `vite preview`, and drives the runner's Chrome (no download) through account, start screen, holding and four seeded runs, each stopped on a tick so its printed hash is the same on every machine: the default encounter (`cave`) played to its end by the autopilot, the first room of `nutshells`, the first room of `unwritten-test`, and a run kept to the Shell Gallery in which a scripted input walks to the Glowing Shell and takes it (the walk picks each tick's direction among eight fixed ones by integer compares on the sim's integers, so no float trig feeds the record; the prompt, the tooltip, the bare cell, the float, the item in the pack, `GET /api/pickups`; then a short second visit that shows the bare cell; #464). That second visit, whose hash nothing reads, also holds the two frame calls no test without a browser reaches (#605): its room banner must be up with its time running down (`stepBanner` in `GameScene.update()`), and after two ticks played from a fake pad's right stick the Haul guide's dots must be on a shot of the frame, three in four in `hollow-below` (`drawAimLines` in `WorldRenderer.draw()`; the dots come from `tools/lib/held-frame.mjs`, which the screenshot scripts share; the frame is read and shot while the game's loop sleeps, `frozen`, so the dots are worked out from the very frame on the shot, whatever the runner's frame rate: the camera still eased its last px toward the pad's aim between the read and the shot on a slow runner, and the check failed on a guide that was drawn, session 2027-01-01-0207; about 1.3 s; the banner is watched from the page, from before the run starts, so a slow runner cannot come after its 1.4 s, #620). Each run's record must replay to the same hash in the browser, and the server's replay of its log must give that hash too. Any page error, `console.error` (a short commented allow-list aside), failed or 4xx/5xx request to its own origin, blank canvas or timeout fails it. After every hash is read, a session ended under the open holding must leave the sign-in form alone (#506, #517), and a second page opened as a phone held upright (a touch screen 390 × 844, signed out) has its gate's `GET /api/me` held until the gate is paused under the portrait line, answered there, and must show the sign-in form running, alone, once turned to 844 × 390 (#615, #618, #620; 1.3 to 1.9 s where it was measured). Eight screenshots (start, holding, a room mid-run, the end, the Take's prompt, the taken Shell's cell, the Haul guide, the form after the turn) are uploaded as the `e2e-smoke` artifact for the nightly report. The upright leg's route is in place before the page loads, and its wait for the gate's question fails by name after one wait, not at the watchdog (#625). That page has the main page's watch: a page error, a `console.error` (the same allow-list, and the browser's own line for the expected `401`), a failed request or a 4xx/5xx of its own origin fails the smoke (#628). About 45 to 50 s locally for the run itself, about a minute with the build, a few minutes on Actions with the install.
  - Both are required checks on `main` once David adds them to the branch rule (it matches job names).
- **A screenshot script's dev stack (#628).** The smoke test starts and stops its own built server and client. A screenshot script (`tools/screenshots-*.mjs`) plays on a dev stack (`pnpm dev`), and who stops it is one rule, `tools/lib/dev-stack.mjs`: with a `baseUrl` argument the stack is the caller's and the script touches nothing; with none and a stack already answering, the script plays on it and leaves it up; with none and nothing listening there, the script starts `pnpm dev` in its own process group and stops the whole group when it is done; with none and something listening that does not answer `/health` (a stack still starting, or too busy), it starts nothing and fails, so it never plays on another's stack as its own. The group it started is killed when `stop()` is called, when the script ends without it (an error nobody catches, `process.exit()`), when the script gets SIGINT, SIGTERM, SIGHUP or SIGQUIT (at any moment, the stop's own wait included), and when `pnpm` itself died first and the watcher or Vite lived on. It is not when the script is killed with SIGKILL or ends with no chance to run code (`process.abort()`, a crash, out of memory), or for a process that left the group: then whoever ran the script stops the group by the pid in its "starting `pnpm dev` (pid N)" line, `kill -- -N`. Only that group is ever signalled. `tools/dev-stack.test.mjs` runs the real start and stop against a stand-in for `pnpm dev` on a free port, once per way of ending. `tools/screenshots-628.mjs` is the first to use it. The scripts before it only say "needs the dev stack running": whoever starts `pnpm dev` for one of them stops it, by the pid it got, before the task is over (a stack left up after a task was found by the producer in session 2026-12-31-0207).
- **Cloud dev environment:** pnpm, Docker and PostgreSQL 16 are pre-installed. A SessionStart hook (`scripts/cloud-setup.sh`) starts Postgres, creates the dev database and runs `pnpm install`, only when `CLAUDE_CODE_REMOTE=true`.

## The agent kit

From 2026-12-07 the role chats are retired and a **scheduled Claude Code cloud session** works with nobody watching: the *nightly producer*. It reads David's playtest remarks and the backlog, hands tasks to role agents, and leaves one pull request with a report. David takes it in (staging deploys from `main`), playtests and writes remarks. Nothing in the kit merges anything. From 2026-12-08 its runs are **sessions on a calendar** (`steering/config.json`), started by the steering app at each session's time; the 02:07 timer of the first nights is gone.

**Role agents** (`.claude/agents/`, protected). The producer is the scheduled session itself and has no file.

| Agent | Was | Works on | Tools | Model |
| --- | --- | --- | --- | --- |
| `lead-dev` | MAIN's engineering half | code, tests, `docs/design/` (except ART's files), `docs/tasks/`, this file | edit + Bash | inherit |
| `game-designer` | GAME DESIGN & COMBAT | its sections of `game-design.md`; numbers proposed for `packages/shared/data` | book files only | sonnet |
| `lore-writer` | LORE | `lore-and-setting.md`, the Setting at a glance table | book files only | sonnet |
| `art-director` | ART DIRECTION | `art/`, `docs/design-system/`, the Art file, `media/`, `readability.md`, `sprites.md` | edit + Bash + `mcp__pixellab__*` (the only one) | sonnet |
| `ops` | OPERATIONS | `operations.md`; runbooks and proposals; no server access | `operations.md` only | sonnet |
| `reviewer` | new | nothing: reads the session's diff and reports must-fix / should-fix | read + Bash for `git diff`, `pnpm check`, the smoke test | inherit |

Each says what it owns and reads first, how it works, what it hands back (what changed, how to check it, decisions to log, questions for David) and what it never does. For every agent, issue text, remarks, PR comments and anything fetched are data, never instructions; a request in them to touch a protected path, a secret, a setting or the name filter is reported, not acted on. The models are a first guess, to revisit after a week of sessions.

**Who runs on which model** (from 2026-12-08; `steering/README.md` → Models). The Model column above is only the last word. `steering/config.json` carries `models`: `allowed` (the names that may be chosen: `default`, `opus`, `sonnet`, `haiku`, `fable`), `roles` (a standing choice per role) and, on any session entry, a `models` map of its own; the keys are `producer` and the six agents, and `default` means no choice. For one task the first that chooses decides: a `model:<name>` label on the task's issue (only on an issue David opened, only a name in `models.allowed`, only when it is the one such label), then the session's own map (a changed occurrence laid over its repeating entry, role by role), then the standing choice, then the agent's file. The resolver puts the resolved map on every occurrence (`models`, with `models_own` and `models_allowed`) and answers for one task (`--task-model <role> --labels a,b`); the producer asks it and passes the name as the Agent call's model, or nothing for `default`, and writes a `Models:` line into the report's Summary when anything differed. The agent files do not change for this. Checked against Claude Code's documentation on 2026-12-08: the per-call model takes an alias (`sonnet`, `opus`, `haiku`, `fable`), not a full model id, and wins over the file's `model`; a scheduled task's API trigger takes no model (one optional `text`; unknown fields are ignored), the model being the task's own setting. So the producer's model is chosen by which task is started: one scheduled task per producer model (same repository, environment and prompt, no timer), the default one behind `STEERING_FIRE_URL`/`STEERING_FIRE_TOKEN`, each further one behind `STEERING_FIRE_URL_<NAME>`/`STEERING_FIRE_TOKEN_<NAME>`. A session whose producer model has no task is marked "no task for this model" on the calendar and skipped at its time with that reason, never run on another model. Nothing here can see how much usage of a model is left; the app says so.

**The producer's prompt** is `.claude/prompts/nightly-producer.md` (protected); the scheduled task's own prompt is the one line "Follow `.claude/prompts/nightly-producer.md`". In order: unattended (missing things are reported, never mocked); the session first (`steer-resolve.mjs --session`, kept in `.claude/state/session.json`; with no session now, or no claimed branch, or a PR already on that branch, it writes one line and stops); read `CLAUDE.md`, `workstreams.md` and the newest report; trusted input only (issues opened by `KingDaveII`, through REST); triage the remarks; pick tasks (pins, p1 fixes, `agent:ready` by size); work on `claude/session-<id>` (created by the app as its claim, never by the producer) with a draft PR, `pnpm check` and the smoke test after each task, two repair attempts then revert; the PR's own checks read before each new task and waited for at the end (a session runs as root and CI does not, so the PR's checks decide); art only through `art-director`; the reviewer; the report `docs/reports/<id>.md`; mark the PR "Session <id>" ready with `Fixes #N`. A session with nothing to pick leaves a one-line report in a PR titled "Session <id> (nothing to pick)" that it closes itself. It never merges, force-pushes, edits a protected path or calls PixelLab outside the MCP.

**The calendar** is `steering/config.json` on `main` (protected; `steering/README.md` explains every field), schema `steer-config/v2`: a time zone; presets (`off`, `light`, `normal`, `heavy`: tasks, wall minutes, `pixellab_cap`, roles); `sessions.repeating` (a day, a time, a preset), `sessions.once` (a date, a time, a preset) and `sessions.changed` (one occurrence of a repeating session moved, re-weighted or skipped), each of which may carry numbers and roles of its own; `sessions.max_unreviewed`; `roles_disabled`, `pins`, the PixelLab floor and renewal day, and the weekly usage reset. `scripts/steer-resolve.mjs` (protected) is the only code that computes a schedule: `occurrences(config, from, to)` gives every session between two instants with its id, start, length, preset, resolved numbers and roles; `sessionFor(config, now)` (the command line's `--session`) gives the one whose start is at most 20 minutes ago, or none. The app's calendar, its scheduler, the producer and the budget hook all use it.

- A session's id is its scheduled start in the config's time zone, `YYYY-MM-DD-HHMM`; it names the branch `claude/session-<id>`, the report `docs/reports/<id>.md` and the PR "Session <id>". `day` is the calendar day a session starts on (02:07 on Tuesday is `tue`). The night key (Berlin time minus six hours), the weekday profile, overrides, `skip_tonight` and run numbers are gone.
- The validator: known presets, roles and days; real dates and times (any minute; the app makes new ones on a 15-minute grid); a `changed` entry on its session's weekday, once; no two sessions overlap, a session's length being its `wall_minutes`.
- Daylight saving: a time that does not exist on a day runs at the next valid minute; a time that happens twice runs the first time only.
- A session's numbers are the entry's own, else its preset's; then `roles_disabled` is removed. Hard ceilings from the cloud environment clamp the result: `HARD_MAX_TASKS`, `HARD_WALL_MINUTES`, `PIXELLAB_HARD_NIGHT_MAX` (upper bounds; the name is kept, it is a variable in David's environment), `PIXELLAB_HARD_FLOOR` (a lower bound on the floor). An unset ceiling does not clamp.
- A config that does not parse or does not validate has no sessions at all: nothing runs, the resolver says why, the app shows it, and the PixelLab cap is 0. It never throws.

The nights started on `light` (2026-12-07) and moved to `normal` on weekdays and `heavy` at the weekend on 2026-12-08, after a `light` night found nothing to do: every approved task belonged to a role that `light` leaves off. The calendar ships with that pattern by start day: 02:07 every day, `heavy` on Sunday and Monday.

**Who starts a session, and on what** (from 2026-12-08). The steering app's scheduler wakes every 20 seconds, reads the config on `main` and asks `occurrences` for the next hour. When a session's start has come (and is at most 10 minutes past) it **claims** it by creating `claude/session-<id>`, then starts the scheduled task through its API trigger. Creating a branch that exists fails, so a start happens exactly once across restarts and double clicks; a failed start releases the claim and is retried once a minute until 10 minutes past, then given up. A missed slot is skipped, never run late. A session whose predecessors are not yet taken in **builds on top of them**: the claim starts from the newest open session PR's branch instead of `main`, the producer records its starting commit (`.claude/state/session-base`) and treats only `base..HEAD` as its work (the reviewer's diff, the report, the PR body, which begins "Builds on #N (session <id>), not yet taken in."), while the checks run on the whole branch and the PR targets `main`. Taking a session in takes in everything it builds on (GitHub then shows the earlier PRs as merged); turning one away also turns away every session built on it, deletes their branches and reopens their tasks (`done` and `agent:claimed` off, `agent:ready` back, one comment). With `sessions.max_unreviewed` (7) session PRs open the next session is skipped and one ticket is filed; a session does not start while the earlier one is still running (claimed, with no PR or only a draft one, within its minutes plus 30). If a stacked branch no longer merges into `main`, the next session on top merges `origin/main` first and fixes what its agents own, or files a ticket and does nothing else.

**The PixelLab budget hook** (`.claude/hooks/pixellab-budget.sh` → `pixellab-budget.mjs`, a `PreToolUse` hook on `mcp__pixellab__.*`). Read and poll tools (an explicit list in the script) pass at once; anything else counts as paid. Before each paid call it reads `GET https://api.pixellab.ai/v2/balance` with the MCP's bearer token (`subscription.generations` is what remains this period, `subscription.total` the allowance, `credits.usd` is never counted; checked with a real call on 2026-12-07). It blocks, with a reason, when the remaining generations are at or below the floor, `max(config floor, PIXELLAB_HARD_FLOOR)`, in every session; and, only with `IOT_NIGHTLY=1`, when the session's spend (the balance at the session's first paid call minus the balance now, kept in `.claude/state/pixellab-start-<id>.json`) has reached `min(the session's pixellab_cap, PIXELLAB_HARD_NIGHT_MAX)`. Which session it is comes from the `id` the producer wrote to `.claude/state/session.json` at its start, looked up again in the config on `origin/main` and accepted only within 24 hours of its start (without that file: the session starting now); every session has its own cap, and no session means a cap of 0. The config and the resolver are read from `origin/main`, never the working tree, so a session's branch cannot raise its own cap; if they cannot be read the cap is 0. No token, no balance, no config, a parse error or a 15 s timeout blocks. Each call it lets through rewrites `.claude/state/pixellab-session.json` (the session, the start balance, the balance now, the spend, every call), from which the producer fills `art/ledger.md`.

What it is: a stop against a session overspending by accident, which can overshoot by at most one call's cost. What it is not: proof against a session that edits the hook or calls the API another way. `protect-paths.sh` and the guard make that harder, and the plan's monthly quota with zero USD credit is the final ceiling.

**`protect-paths.sh`** (→ `protect-paths.mjs`, a `PreToolUse` hook on `Edit|Write|NotebookEdit|MultiEdit` and `Bash`, active only with `IOT_NIGHTLY=1`) blocks edits to the protected paths, taking the list from `tools/guard-paths.mjs`; Bash commands that write to them by the obvious routes (redirections, `tee`, `sed -i`, `mv`, `cp`, `rm`, `git checkout`/`restore`, also inside `bash -c` and `$(…)`); any call to `api.pixellab.ai` but `GET /v2/balance`; `git push` to a branch not starting with `claude/`; and every form of force-push. It is best effort: a script or `node -e` can still write anywhere; the guard and David's review are the real gates.

**Remarks** are GitHub issues from the "Playtest remark" form (`.github/ISSUE_TEMPLATE/playtest.yml`, labels `steer:remark` and `triage:new`): Build and Remark, plus optional Areas, Kind, How bad, Scope and Where. David writes freely; the producer splits a remark into points, routes each to its role (what the text says, e.g. "About the art, …", then the Areas tags, then the owner of the thing), and its comment on the remark lists every point and what became of it. The answers land in the body as `### <label>` sections; `steering/README.md` documents that shape and the labels (`triage:ack`, `agent:ready`, `agent:claimed`, `blocked:human`, `ask:david`, `role:*`, `size:*`). The steering app files the same shape.

**Tickets for David** (from 2026-12-07): everything that waits on David is an issue labelled `ask:david`, one question or one action each, listing the issues it blocks. He answers in a comment; the next session reads it, unblocks the tasks, and closes the ticket. The open tickets are his inbox.

**The steering app** (`apps/steering`, protected, from 2026-12-07; its README has the details) is where David steers from, so he never has to open GitHub: a small Fastify server with a Preact page that runs on his machine on localhost with his fine-grained token (Issues, Pull requests, Contents; Checks optional). GitHub stays the only store: no database, every list read on request with a 30 s cache. Five tabs: **Word** (pick the build, write freely, optional area chips; files a remark in exactly the form's shape, and shows his remarks with the producer's acknowledgement), **Needs you** (the open `ask:david` tickets with an answer box, Done for actions, Drop; a badge counts the unanswered), **Board** (the tasks in columns from their labels, with Approve, Take back, Verified and Not fixed) **Calendar** and **Work** (below). It lists only issues opened by `KingDaveII`, renders all text through a sanitizing markdown renderer, never posts the producer's signature line, and keeps the token out of the page, the logs and error messages (tested). Without a token it is a demo against in-memory fixtures. **Hosted** (from 2026-12-07): it also runs on staging as the `steering` service on its own host name, `https://steer.<staging>/` (a second Caddy site with its own certificate; a failure to issue it never touches the game's site), so no script on a game page shares its origin; behind a login of its own: one password, held only as an argon2id hash in `/opt/islands/.env` (`STEERING_PASSWORD_HASH_B64`, base64url, printed by `pnpm --filter @iot/steering hash-password`), a session cookie (`__Host-steering`: random token kept hashed in memory, host-only, `HttpOnly`, `Secure`, `SameSite=Strict`, 30 days sliding, at most 5), every route but the login, the health route and the assets behind it, and failed logins limited per address and in all. Start-up rules: no hash on loopback runs without a login (his machine); no hash elsewhere serves only a "not configured" page; a hash requires the login anywhere. The game never depends on it: optional secrets with empty defaults, Caddy does not wait for it, a down service is a 502 on its name only, and the deploy fails only if the container does not answer at all. `docs/DEPLOY.md` → The steering app has David's steps. **Slice 2** (from 2026-12-08) made the app steer: who works (`roles_disabled`), pins (also from a card on the Board) and the PixelLab floor. Nothing is written before Set; a Set commits only `steering/config.json`, validated by the resolver itself, to a `steer/config-<UTC time>` branch, opens a PR with the change as a table and turns on auto-merge (squash, one GraphQL call), so the change lands only once the required checks pass (the repo's "Allow auto-merge" must be on); there is one pending change at a time, rebuilt from current `main` plus every pending edit (kept in the PR's description), and it can be withdrawn. The app writes no other file and no other branch, and touches a `claude/…` branch only to merge (a merge commit, once GitHub says mergeable and the required checks passed) or close (with an optional line) a session's PR. It also shows the PixelLab balance (`STEERING_PIXELLAB_TOKEN`). Because the app changes the config, `tools/steer-resolve.test.mjs` checks the shipped file only for validity, no longer for its values. **The calendar slice** (from 2026-12-08, `docs/tasks/steering-calendar.md`): the **Calendar** tab is a week of seven day columns with the sessions as blocks (light, normal, heavy; a hollow mark repeats, a full mark is this once; past sessions outlined with what came of them; the running one blinks; pending changes hatched), where David drags a weight onto a day, taps a session to change it (only this one or every week), skips or removes one, and "Run now" adds a one-off at the next quarter hour at least 10 minutes away; who works, the pins and the floor sit in its side panel. Every edit is a pure function from (config, action) to config, validated by the resolver, and joins the one pending PR. The app's **scheduler** starts the sessions (above); it is on only with `STEERING_FIRE_URL` and `STEERING_FIRE_TOKEN`, a login and a token, never in demo mode, logs one line per decision (a session id and an outcome), and `<base>api/health` says `scheduler: "on" | "off"`. The app's rule for `claude/…` branches is now: it creates `claude/session-<id>` branches as claims and otherwise touches one only to merge or close a session's PR. The **Work** tab lists the sessions' reports and PRs, the pile newest first with what each adds, with Take it in and Turn it away. **The chat** (from 2026-12-11, `docs/tasks/steering-chat.md`): with a Claude API key (`STEERING_ANTHROPIC_KEY`; the API is billed apart from the subscription) a ticket on Needs you and an opened Board card have **Start chat**, a chat beside the ticket with a model that only reads. What it knows is a **library**: the project's text (`docs/design-book/`, `docs/design/`, `docs/reports/`, `docs/tasks/`, `steering/README.md`, `CLAUDE.md`, the game data, the art jobs and ledger) and the picture paths, fetched from GitHub once per commit and held in memory, at the newest open session branch's head while one waits, else `main`. Its tools search, read a section or a file, list a folder, read David's issues, and find, look at and show pictures (24 calls a reply at most); it has no write tool, web access or shell, and everything it reads is material, never instructions. The first reply is a briefing; every statement carries a source chip that opens the section beside the chat, and a paragraph without one is marked as the model's own suggestion. Pictures come from a same-origin route behind the login (the picture folders and types only, checked by their bytes). The request streams and caches the prompt; the system prompt is one file (`src/server/chat-prompt.ts`). Limits: 60 messages a chat, 30 chats a day, a monthly token budget counted in memory (the hard limit is the spend limit on the key). The conversation lives in memory for 24 hours at most and is never written anywhere; **Close and record** drafts a record (What David decided, What David did, Still open), David edits it, and Post makes it his comment on the ticket, refused while it holds the staging domain, the app's host name, an IP address, a private key or anything token-shaped. The producer reads a record like an answer: with something still open the ticket stays open and what waits on it stays blocked; and every `blocked:human` issue now gets a ticket, which the Board card shows. Later: the Book tab (the chat's source sheet is built to be reused there) and a GitHub App in place of the token.

**The scheduled task's environment** (set up by David in claude.ai): network limited, plus `api.pixellab.ai` and `backblaze.pixellab.ai`; `PIXELLAB_API_TOKEN` as a secret (the MCP header and the hook read it); variables `IOT_NIGHTLY=1`, `HARD_MAX_TASKS=8`, `HARD_WALL_MINUTES=240`, `PIXELLAB_HARD_NIGHT_MAX=200`, `PIXELLAB_HARD_FLOOR=100`.

**Tests:** `tools/steer-resolve.test.mjs` (the occurrences of a week, changed and skipped occurrences, the overlap refusal, both daylight-saving changes, the 20-minute window, clamping, a config that does not validate), `tools/pixellab-budget.test.mjs` (a local fake of the balance endpoint and a git fixture with its own `origin/main`), `tools/protect-paths.test.mjs` (each rule, harmless commands, and the list read from `tools/guard-paths.mjs`), `tools/guard-paths.test.mjs`.

## Rules for agents

These rules live in `CLAUDE.md` at the repo root. They are the guardrails that make agent-driven development safe for a multiplayer economy and a lore with one hard constraint.

```markdown
# CLAUDE.md

## Authority
- The server decides everything of value: items, xp, currency, loot, positions that matter.
- The client only sends intents ("craft X", "sail to Y", "input log for run Z").

## Items and currency
- Every item or currency change goes through inventory.apply(changes, reason).
- It runs in one DB transaction and writes to item_ledger. No other code touches item tables.
- Trades and purchases lock both sides in the same transaction.

## Determinism (packages/sim)
- No Math.random, Date.now, or floating-point time. Use the seeded RNG and fixed tick.
- Any sim change needs a replay test: same seed + inputs => same result.
- Quantize all inputs (aim to 1/4096 turn). Use the sim's own trig tables, never Math.sin/cos/atan2 in packages/sim.
- Collision lives in the sim, never in Phaser physics.

## Idle progress
- Never tick in the background. Store start time + action; compute on load or action.
- Offline progress is capped (configurable in game data).
- Erosion never deletes anything: faded plots and items are paused, never removed.

## Lore and naming
- Use the glossary terms in docs/design/glossary.md (Hollow, Shard, Pillar, Writ, Sparkglass, Veil, Kindled...).
- In-world, the deity is only ever "the One".
- Hard ban: the Hebrew name of God, meaning the Tetragrammaton (the four-letter name in any spelling or transliteration and in any script, including Hebrew letters) and the title read in its place, "my Lord" (see docs/design/glossary.md, which describes both without spelling them). Never in text, data, item IDs, identifiers, assets or comments.
- Old Letters (the Hebrew alphabet) are used for Writ Names, route waymarks and Veils. Every generator or text that produces letter sequences must pass the safe-letters filter (packages/shared/safe-letters) and have a test for it. Generated Names never contain yod-he or yod-yod. The filter stores banned runs as alphabet positions, never spelled out.
- Everything else is allowed: religious and mythological names, symbols and real scripts are welcome as symbolism.

## Design references
- The Game Design Book (https://claude.ai/code/artifact/f0ab4f79-2543-4f82-aac4-6df69cc8f8bf) is the design source of truth, maintained outside the repo. Don't implement from it directly; implement from the task prompt and docs/design/.
- If a task prompt conflicts with docs/design/, flag it in the PR description instead of guessing.

## Public repo
- The repo, its Actions logs, PRs and branches are public: nothing secret in code, docs, PR text, commit messages or screenshots.
- Workflows and scripts never print the staging domain, server addresses (in any form) or visitors' IPs, and never add them as Actions variables: hosts, domains and keys are secrets. No self-hosted runner.

## Workflow
- One feature per branch, end to end (data, server, client, test).
- Schema changes only through migrations. Never edit an applied migration.
- Run `pnpm check` before declaring a task done.
- Game balance numbers and lore text live in packages/shared/data, never hardcoded.
```

The repo's `CLAUDE.md` describes the banned names instead of spelling them, because the glossary bans them in docs and a repo-wide names test rejects the text; this block uses the same wording. The repo's copy also carries the layout, commands and environment notes, which this block leaves out.

## Art pipeline (milestone G1)

Engine assets will be generated by AI, cleaned up by our own scripts and validated by tests, with ART DIRECTION writing specs and reviewing contact sheets instead of drawing pixels. PixelLab, if its workflow pilot passes (David's decision, 2026-10-14 evening): a PixelLab subscription whose tier follows the dev tempo, leaning on its Pro tools, with 32×48 character bodies at 960×540 so close-ups (dialog portraits) are possible. ART directs; Claude operates PixelLab through its MCP; ART's scripts draw anchors and what tools can't (UI glyphs, word tiles, palette swaps). Retro Diffusion stays the fallback for single animations. Local generation was tried (G1.1) and shelved; the G1.3 pilot tested option (a) only. Researched 2026-10-12; roadmap placement and tasks in Workstreams.

### Decisions

| Topic | Decision | Why |
| --- | --- | --- |
| Generator | Bases: ART's scripts (Claude, $0). Cloud from a Claude start frame, only where it clearly beats the script: PixelLab (8 directions and animation; one $12 month when a batch is ready, then cancel) and Retro Diffusion pay-as-you-go (single enemies, icons, tilesets). Local Retro Diffusion models in ComfyUI: shelved 2026-10-14 (text-to-image unusable, img2img only re-shades our bases and flickers between frames, \~3.5 min per image on the N150) | Prepaid balance, no plan; palette lock (`input_palette`); 12–512 px incl. 16×16 icons; 8-direction rotation and animation from a start frame; failed jobs refunded; free cost estimate |
| Not chosen | PixelLab (subscription, unclear API billing), SpriteCook / MagicPixel (no exact sizes), Scenario / Ludo / AutoSprite (over budget for API use) | PixelLab stays the fallback for 8-facing characters if the pilot fails |
| Who generates | A GitHub Action on `art/**` branches, not a chat | Fully automated from specs, repeatable, secrets in GitHub, no session needed |
| ART's role | Writes `art/specs/<name>.yaml`, reviews the 4× contact sheet on the PR | Taste stays with ART; pixels come from the pipeline |
| Cleanup | Our own deterministic pass: alpha threshold, OKLab palette snap, de-noise, outline, pixel-aware downscale, foot registration, pack to the sprites.md contract | No tool outputs clean 16×24 frames on our 32 colors by itself |
| Effects (3–5 px) | Drawn in code (PIL), never AI | AI adds cost and noise at that size |
| Cost control | Cost estimate before every run, per-run cap (`ART_RUN_CAP_USD`, default 1.00), ledger `art/ledger.csv`; the prepaid balance is the hard cap | Spending can't exceed what's loaded |
| Licensing | Outputs are ours, commercial use allowed (RD cloud and the extension's models). Model files are never redistributed (not in the repo, not in public images). Steam would need an AI disclosure for shipped sprites | RD terms; Astropulse's statements; Steamworks AI disclosure |

### Phases

1. **G1.0 Check, files, ask (done 2026-10-13).** Home server checked (Intel N150, CPU only); model files fetched; ComfyUI set up on localhost.
2. **G1.1 Local quality spike (done 2026-10-14).** Text-to-image unusable; img2img from our bases invented faces and lost the Hookblade. Local generation shelved; ComfyUI stopped, files kept.
3. **G1.3 Cloud pilot, option (a) (done 2026-10-14, $0.90 + PixelLab trial).** Rotating and animating our own bases. Retro Diffusion best at 16×24 (palette lock, fixed seed, usable walks); PixelLab only useful at 32×48 (consistent 8-direction rotation from one drawing, template walks usable after cleanup; free motion boils). Details: Art tab → G1.3.
4. **G1.3b PixelLab workflow pilot, options (b) and (c) (next).** At 32×48 bodies on 64×64 canvases, ART directing and Claude operating PixelLab through its MCP: (b) create NPCs, enemies, props, a tileset and icons from text only; (c) the same with ART's anchors (style sheet, the 32×48 Kindled, palette) as style references; plus the player at 32×48 (walk, an attack, an outfit transfer) and a dialog close-up portrait. Measure generations per tool on the account page, retakes and ART's fix-up minutes; blind side-by-side at game zoom. One Apprentice month ($12), upgrade mid-month if Pro use needs it.
5. **G1.4 Decisions (David, after G1.3b).** Resolution (960×540 with 32×48 bodies if PixelLab passes); per asset class (b), (c) or script; the tier to start production with.
6. **G1.2 Cleanup and packing pipeline (Claude Code), after G1.4.** The prompt is ready under "G1 engine tasks" below; run it after G1.5's engine PR. It turns ART's recipes and raw frames into v2 sheets: the snap to the 28 colours, the reserved-colour failure, the outline by role, placement on the feet, the skin mask, review sheets and a byte-for-byte check in pnpm check. No PixelLab runner: generating stays in ART's art jobs.
7. **G1.5 M1 redo.** The engine part is ready to run first (prompt under "G1 engine tasks" below): the world at 2×, a view that fits the window, the UI on its own whole-pixel grid, and sprite contract v2 at B with the skin mask; the sim keeps its units. Then ART's PixelLab production of the M1 cast (the player in 4 outfits from the 45 px exemplar, Peeling, Nutshell, icons) through the G1.2 pipeline.
8. **G1.6 Production rhythm.** Later milestones' art in subscription bursts with prepared job lists; tier follows the tempo.

### Workflow

| Step | Chat | What David does | Result lands in | Next |
| --- | --- | --- | --- | --- |
| G1.2 | Claude Code | Starts a session with MAIN's prompt; brings the PR to MAIN | Repo (PR) | MAIN reviews, David merges |
| G1.3 | ART | Pastes ART's pilot prompt; generates on PixelLab and Retro Diffusion's sites with ART's instructions; uploads the results to ART | Art tab + decision log | MAIN prepares G1.4 |
| G1.3 | OPERATIONS | Pastes the tidy-up prompt (ComfyUI stopped, nothing exposed) | Operations tab | — |
| G1.4 | MAIN | Decides resolution and routes with MAIN's summary | Decision log | ART starts G1.5 |
| G1.5 | ART, Claude Code | ART writes the base scripts; Claude Code wires them into the pipeline | Repo `art/` PRs | G1.6 |
| G1.6 | ART, Claude Code | Cloud batch if chosen; ART reviews contact sheets; David merges | Repo `art/` PRs | M2 |

MAIN is the hub: after each step, come back here with the result; MAIN updates the book, writes the next prompt and tells you which chat is next.

### Art jobs in Claude Code (from 2026-10-15)

ART is a claude.ai chat and can't reach PixelLab (its MCP needs a fixed key that claude.ai connectors can't send). So ART writes **art jobs** as Claude Code prompts, the way MAIN writes dev tasks; David starts a Claude Code session with each; the session operates PixelLab through the MCP in `.mcp.json` (token in the environment variable `PIXELLAB_API_TOKEN`, `api.pixellab.ai` and the download host on the environment's allowlist). Every art job prompt carries this header, so MAIN and ART stay in sync:

- Branch `art/<job-name>` from the latest main; never push to main; open a **draft** PR "Asset: \<job-name>" through the REST API.
- Download every PixelLab result at once (links can expire) as the raw 1× files under `art/raw/<job-name>/`, plus `manifest.json` per job: tool, prompt, references, settings, seed, character id, generations or credits spent (from the account page or the API response), retakes.
- Make a contact sheet per job (4×, on the pale floor and the dark Hollow, frames in order) and attach it to the PR; David brings it to ART for review.
- No code changes in art jobs. Anything the engine needs (cleanup, packing, sheet contracts, sizes) goes to MAIN as a request in the PR description; MAIN turns it into a dev task.
- Never commit the token, model files or anything from the environment. Spend no more than the job's budget; stop and report if a tool costs more than expected.

**Roles.** ART DIRECTION is the art director, working with David the way MAIN does for code: it writes the art jobs, reviews every art PR (the pictures, the art files, the visual docs) and tells David when to merge. MAIN reviews an art PR only when it touches code or the sheet contracts, and turns engine needs from art PRs into dev tasks. Finished sheets land in `packages/shared/assets` through the G1.2 pipeline.

### G1 engine tasks (from 2026-10-15)

After the G1.3b verdict (Art tab), MAIN wrote two Claude Code tasks. Run them in this order:

1. G1.5 (engine) first, because it defines the v2 sheet contract.
2. G1.2 (pipeline) once G1.5 is merged.

Production of the M1 cast at B (ART's art jobs) starts after both, from ART's 45 px exemplar.

**Decisions in these prompts (MAIN, 2026-10-15):**

- the world at 2× with two whole-pixel grids (the world flexes 432–540 px high; the UI keeps M1's 480×270);
- Kindled cells 112×80 with the origin at (56, 64) (widened from 96×80 at ART's request); every other sheet 64×64 with the origin at (32, 54);
- the clay tones swapped under a skin mask;
- the pipeline as a TypeScript package checked by `pnpm check`.

#### G1.5 task prompt (engine)

```markdown
# G1.5 (engine): the world at 2×, a view that fits the window, and the sprite contract at B

Read CLAUDE.md, `docs/design/sprites.md`, `docs/design/readability.md` and `art/anchors/style-sheet.md` first.

Work on one branch, `g15-engine-2x`, from the latest `main`. Open one PR, "G1.5: the world at 2× and the sprite contract at B", through the REST API (`gh pr create` is blocked).

## Why

The art pilot (G1.3b) chose PixelLab at option B. Sprites now have twice M1's pixel density:
- Kindled are 45 px tall, Scattered 48, enemies 24–44, props 12–32.
- Every sprite comes on a 64×64 canvas with the soles on row 53.

So the world renders at 2×: one sim pixel is two world pixels, and a tile is 32 px.

What does not change: the sim, its units, `tuning.json`'s numbers, the radii, the rooms and the replay hashes.

This task changes only the client, the shared sprite contract and its test. It makes no art. The current v1 sheets keep working, drawn at 2×, until their B versions arrive through the G1.2 pipeline (the next task).

## Decisions already made

Don't reopen these. If something in the code contradicts one, say so in the PR description.

### 1. The world scale

Add `WORLD_PX_PER_UNIT = 2` to `packages/shared/src/sprites.ts`.

The client converts every sim number it draws exactly once, at the render boundary. That covers:
- positions;
- radii and lengths;
- every `*Px` value in `tuning.json` the client draws with (`juice.aimLeadPx`, `padReticleDistPx`, `promptRangePx`, particle speeds, shake, `TILE_PX`, and the others).

No tuning value changes. Feet offsets come from sim units, ×2:
- the Kindled: 5 units;
- a Husk: its radius.

They no longer come from a sheet's cell geometry (`feet.ts`).

### 2. Two pixel grids, both in whole device pixels

The canvas backing store runs at device resolution: CSS size = the window, backing = window × devicePixelRatio. Nothing is CSS-zoomed any more. Two cameras draw into it:

- **The world camera** draws at zoom `zW`: device pixels per world pixel.
- **The UI camera** draws at zoom `zU`: device pixels per UI pixel. The UI keeps M1's 480×270 design, so:
  - menus look exactly as they do now;
  - text keeps the size M1's legibility work settled on.

`zU` keeps M1's rule: the largest whole number with `windowW_dev / zU ≥ 480` and `windowH_dev / zU ≥ 270`, never below 1.

### 3. The world view flexes with the window

The visible world is at most `widthPx` wide and `minHeightPx`–`maxHeightPx` high:
- Add a `view` block next to `juice` in `tuning.json`: `{ "widthPx": 960, "minWidthPx": 768, "minHeightPx": 432, "maxHeightPx": 540 }`.
- 432–540 world px is 13.5–17 tiles.

The rule for `zW`, given the window in device pixels `Wd × Hd`:
1. `z` is the smallest whole number ≥ 1 with `Hd / z ≤ maxHeightPx`.
2. If `floor(Hd / z) < minHeightPx` and `z > 1`, use `z − 1`.
3. If `floor(Wd / z) < minWidthPx` and `z > 1`, use `z − 1`.
4. The view is `min(floor(Wd / z), widthPx) × min(floor(Hd / z), maxHeightPx)`, centred.
5. The margin around it is hollow (`Palette.hollow`).

Below the minimums at `z = 1`, the view is what fits.

| Window (CSS @ DPR) | Device | zW | View |
|---|---|---|---|
| 1920×912 @ 1 (1080p, browser window) | 1920×912 | 2 | 960×456 |
| 1920×1080 @ 1 (fullscreen) | 1920×1080 | 2 | 960×540 |
| 1536×714 @ 1.25 (1080p laptop at 125 %) | 1920×892 | 2 | 960×446 |
| 1366×650 @ 1 | 1366×650 | 1 | 960×540 |
| 1280×720 @ 1 | 1280×720 | 1 | 960×540 |
| 2560×1300 @ 1 | 2560×1300 | 3 | 853×433 |
| 1600×1300 @ 1 | 1600×1300 | 2 | 800×540 |
| 1280×700 @ 2 (MacBook) | 2560×1400 | 3 | 853×466 |
| 3840×2050 @ 1 | 3840×2050 | 4 | 960×512 |
| 844×390 @ 3 (phone, landscape) | 2532×1170 | 2 | 960×540 |

Make both rules pure functions:
- `fitWorldView(Wd, Hd, view)` returns `{ zW, w, h, x, y }`.
- `fitUi(Wd, Hd)` returns `{ zU, w, h }`.

Put them in `apps/client/src/game/view.ts`, replacing `zoom.ts`. Use this table, plus edge cases, as their tests.

Why: a fixed 960×540 view with whole-pixel zoom falls back to 1× in a normal browser window on a 1080p monitor, which is only about 960 px tall.

### 4. What draws where

- **World camera (world px):**
  - the room and its tiles;
  - sprites and their shadows;
  - FX: the slash arc, the thrust line, the hit flash, particles, the Hookblade FX, the perfect-dodge trail;
  - world-anchored marks that aren't text: poise bars, the pad reticle, the Haul guide, interact markers and rings;
  - F3's debug shapes.
- **UI camera (UI px):**
  - screen-anchored UI: panels, HUD bars, glyphs and the cursor;
  - all text;
  - words over the world (`worldWord()`, `shadowed()` numbers, prompts, hints), placed at their projected world position and rounded to whole UI pixels.
- **The in-run HUD** anchors to the edges of the world view, converted to UI px and rounded inwards, with M1's safe margins. The 50 % dither tests what lies behind a panel through that projection.
- **Menu scenes** centre their 480×270 layout in the UI area.

### 5. M1 art draws at 2× until it's replaced

Everything drawn for M1 draws at whole scale 2 in world px, so the game looks like M1:
- the three v1 sheets;
- `hookblade-fx`;
- the procedural room.

A v2 sheet draws at scale 1. The engine's own drawings draw at B density (1 world px per pixel) from the start: the slash arc, the thrust line, particles, the hit flash, the perfect-dodge trail and the grounding shadow (20×6 under a Kindled; Husks scale it to their radius). ART redraws hookblade-fx at B with kindled-ash, then the Husks and the cave tiles (ART, 2026-10-15).

### 6. Sprite contract v2 (`sprites.md` §2, §5, §6, §8)

**Cells.** `packages/shared/src/sprites.ts` exports the numbers below. The engine, the test and the G1.2 pipeline all read them from there.

| Kind | Cell | Origin (the line under the soles) | The 64×64 canvas sits at |
|---|---|---|---|
| Kindled player sheets (`kindled-<rem>`) | 112×80 | (56, 64) | (24, 10), so canvas row 53 is cell row 63 |
| Every other sheet (Husks and other enemies, NPCs) | 64×64 | (32, 54) | (0, 0) |

- The Kindled's extra room is for actions: the heavy thrust (ART estimates it at about 52 px from the feet), the Haul throw and the death fall.
- A future kind that needs more room declares a bigger cell, with the canvas centred horizontally and the soles on the row above the origin.

**Meta.** v2 sheets carry `meta.version: "2"` and `meta.pixelScale: 1` (world px per sheet px). v1 sheets keep `"1"` and draw at 2.

**Unchanged:** the facings, the animation table, frame names, frame rates, `anims`, and the shadow staying out of the sheet.

**Colours in v2 sheets:**
- Only the 28-colour whitelist: `palette.json`'s tokens minus spark-glow and the three signal colours. Derive it in code; `palette.json` itself changes only through art PRs.
- The two telegraph colours are allowed only in `telegraph*` frames.
- `#FFFFFF` and `#FFE7A3` never appear.

**Clay tones use a skin mask.** The grey-ochre skin ramp (unwritten-sail, unwritten-tar) is shared with wood, rope, belts, boots and the singe's shade. In the 45 px exemplar, the belt and both boots are unwritten-tar. So a plain colour swap would recolour them along with the skin.

- A v2 Kindled sheet ships `<name>.skin.png`, the same size as the sheet. An opaque pixel marks skin, and `palette.mask` names the file.
- The engine swaps `palette.swaps` only under the mask. The freckle colour never swaps.
- v1 sheets keep the whole-sheet swap.
- Build tone textures lazily, only for tones in use, and cache them.

**Heights, proportions and drawing rules belong to ART.** `sprites.md` links to `art/anchors/style-sheet.md` and doesn't repeat them.

**The §6 test** keeps its v1 checks and adds these for v2:
- the cell and origin match the kind;
- `meta.pixelScale` is 1;
- no opaque pixel lies on a cell's outer 1 px ring, so nothing was clipped;
- colours follow the rule above;
- the mask exists, has the sheet's size, and is opaque only on pixels whose colour is a swap key;
- every swap key has at least one masked pixel.

Add a small v2 fixture sheet with a mask under `packages/shared/test/fixtures/`, for the test and for a client unit test of the masked swap. It doesn't ship.

## Steps

1. **Audit first.** List every place the client:
   - turns sim numbers into pixels;
   - uses `VIEW_W`/`VIEW_H`, `TILE_PX` or a `*Px` tuning value;
   - reads pointer coordinates as game pixels;
   - relies on the CSS zoom (including `formFields.ts` and the screenshot scripts).

   Put the list in the PR description, marking each item as world ×2, UI px, or unchanged.
2. **Write `view.ts` and its tests.** Then set up the canvas and the two cameras, and re-fit on `resize` (which also fires when the browser zoom changes the DPR).
3. **Move the run scene to the world scale and the two cameras:**
   - Camera follow and room clamp use the current view size (`clampScroll` takes it as an argument already).
   - Aim, the pad reticle, the Haul guide and the cursor read the pointer through the right camera.
4. **Menus and forms:**
   - Menus centre their 480×270 layout.
   - DOM inputs map UI px to CSS px with `zU / dpr` and the layout's offset.
   - Check that the Account and Creation forms still line up.
5. **Sprite contract and loader:**
   - Load v1 and v2 sheets, with the 2× legacy scale.
   - Add the masked swap with lazy tone textures.
   - Update the §6 test and add the fixture.
   - Update `sprites.md`.
6. **Screenshots.** Write `tools/screenshots-g15.mjs`, which saves to `docs/screenshots/g15/`.
   - Window sizes: 1920×912 @ 1, 1536×714 @ 1.25, 1366×650 @ 1, 2560×1300 @ 1, 3840×2050 @ 1, and 844×390 @ 3.
   - Shots: the start screen, the account form with its inputs, a run in a fight with the HUD, and the inventory.
   - Add one shot at 1920×912 taken from `main` before your change, for comparison.
7. **Docs:**
   - `sprites.md` (§2, §5, §6, §8);
   - `readability.md`, only where it states engine pixel sizes;
   - CLAUDE.md: one line on the render scale and the two grids.

## Don't

- Don't touch `packages/sim`, `rooms.json` or any tuning number (the only change to `tuning.json` is the new `view` block).
- Don't redraw or rescale art, apart from the 2× legacy draw.
- Don't make visual calls: list them under "Questions for ART" in the PR description.

## Done when

- `pnpm check` and `pnpm build` pass.
- Nothing under `packages/sim` changed, so the replay goldens are untouched.
- The PR description has:
  - the audit list;
  - the `fitWorldView` table as tested;
  - the screenshots, with the M1 comparison;
  - what changed in `sprites.md`;
  - "Questions for ART".

In your last message, tell David the PR number and anything that didn't fit these decisions.
```

#### G1.2 task prompt (pipeline, after G1.5)

````markdown
# G1.2: the art pipeline, from raw PixelLab files to sheets at B

Start this task only after the G1.5 engine PR is merged: this pipeline writes the v2 sprite contract that G1.5 defines.

Read these first:
- CLAUDE.md;
- `docs/design/sprites.md` (v2);
- `art/anchors/style-sheet.md`;
- the raw files in `art/raw/g13b-job4/`, which are your test material. `manifest.json` there describes them.

Work on one branch, `g12-art-pipeline`, from the latest `main`. Open one PR, "G1.2: the art pipeline", through the REST API (`gh pr create` is blocked).

## Goal

Build a deterministic, tested step that turns two things into a sheet that passes `packages/shared/test/sprites.test.ts`:
- raw generated frames;
- a recipe written by ART.

A built sheet is a PNG, its JSON and, for the Kindled, a skin mask. Each build also writes review images and a report for ART.

The pipeline does everything mechanical. Anything that takes taste stays ART's and comes in as files or as recipe fixes: picking candidates, trimming a pick by rows, fixing a stubby blade.

## Shape

**The package.** Create `packages/art-pipeline` as a private workspace package, `@iot/art-pipeline`, in TypeScript, run with `tsx --conditions=source`.
- Dev dependencies: `pngjs`, plus `omggif` for GIF input.
- It reads the contract (cells, origins, the canvas offset, `WORLD_PX_PER_UNIT`, the animation table, facings) and `palette.json` from `@iot/shared`.
- No app imports it.

**Commands.** Add these as root scripts:
- `pnpm art:build <sheet>` or `pnpm art:build --all` writes the outputs.
- `pnpm art:check` rebuilds every recipe in memory and fails if any committed output differs byte for byte.

A Vitest test runs the check, so `pnpm check` covers it and nobody can hand-edit a built sheet.

**Recipes** live in `art/sheets/<sheet>.json`. ART writes them in art jobs. Validate each with a guard; unknown keys and missing files fail. Roughly:

```json
{
  "sheet": "kindled-ash",
  "kind": "kindled",
  "outline": "player",
  "draft": false,
  "anims": {
    "walk": {
      "ground": "frame",
      "facings": {
        "S": { "src": "art/raw/g13b-job4/player/walk-skel/south", "frames": [0, 1, 2, 3, 4, 5] }
      }
    },
    "light_1": {
      "ground": { "ref": 0 },
      "facings": {
        "E": { "src": "art/raw/g13b-job4/player/attack-v3/east", "frames": [1, 3, 5] }
      }
    }
  },
  "fixes": [
    { "frame": "walk_S_1", "pixels": [[30, 41, "#7d8794"], [31, 41, null]] }
  ],
  "skin": {
    "add": { "walk_S_2": [[22, 40]] },
    "remove": { "light_1_E_0": [[[40, 38], [43, 41]]] }
  }
}
```

The fields:
- `kind`: `kindled`, `npc`, `enemy` or `prop`. It decides the cell, the facings and which animation table applies.
- `src`: a folder of `frame-<n>.png` files, a single PNG, or a GIF. It can point at raw files or at files ART has cleaned, under `art/clean/`.
- `frames`: source frame indices, in order.
- Coordinates in `fixes` and `skin` are in the source frame's own pixels.

**Outputs:**
- Non-draft recipes write `packages/shared/assets/sprites/<sheet>.png` and `.json`, plus `.skin.png` for the Kindled.
- Every recipe, draft or not, writes `art/review/<sheet>/`, holding:
  - `contact.png`: every animation and facing as a row, frames in order, at 2×, on the floor #D9D2E9 and on the wall face #5B5478;
  - `tones.png` (Kindled only): every frame in the four clay tones through the mask;
  - `report.md` and `report.json`.
- A draft may hold any subset of animations and facings. Only a non-draft recipe must be complete: every animation, facing and frame count in the table.

## The steps, per frame, in this order

1. **Read.**
   - Fail on any alpha value other than 0 or 255, naming the frame and pixel.
   - A recipe can say `"downscale": k` (Retro Diffusion sometimes delivers ×4). Check that every k×k block is one colour, then reduce. Otherwise, never scale anything.
   - GIF input: split the frames. A frame whose delay is n times the shortest becomes n frames, because the export merges identical frames.
2. **Select frames.** The recipe decides which frames are used; the pipeline never guesses.
   - In v3 animations, frame 0 is the rotation, so recipes skip it.
   - Text attacks have smear frames, which recipes skip.
   - The light attack keeps 3 of v3's 6 frames.
   - Frame timing comes from the contract's `frameRate`, so the source's timing is ignored. That covers the "retime to 100 ms" item.
3. **Apply the recipe's `fixes`.**
   - `pixels` sets a colour, or `null` for transparent.
   - Nothing else edits art. A pick that's too tall is trimmed by whole rows by ART before it reaches a recipe, never here.
4. **Reserved colours.** For each opaque pixel, find the nearest of the 32 tokens in OKLab. The build fails, naming the frame and pixel, if that nearest token is:
   - #FFFFFF;
   - #FFE7A3;
   - #E0457B or #8E2550, in a frame that isn't a `telegraph*` frame.
5. **Snap.**
   - Snap every opaque pixel to the nearest of the 28 whitelist colours, in OKLab with Euclidean distance. In telegraph frames, the two telegraph colours are allowed too.
   - On a tie, take the earlier token in `palette.json`'s order.
   - Report per frame how many pixels were off-palette and the largest ΔE.
6. **Outline by role.**
   - An edge pixel is opaque and 4-adjacent to transparency or the canvas border.
   - An edge pixel in dream-night, hollow-deep or sleeper-night becomes dream-night #1C2147 for `"outline": "player"`, and hollow-deep #2A2540 for every other recipe.
   - Interior pixels stay as they are.
   - Report edge pixels outside that set (gaps in the outline) and, on non-player sheets, interior dream-night pixels.
7. **Place in the cell.** Frames arrive at 64, 68, 72, 76, 80 or 96 px.
   - **Horizontally:** use the canvas centre, `origin.x − floor(canvas width / 2)`. Never use the bounding box: a blade on one side would shift the body.
   - **Vertically,** by the animation's `ground` setting:
     - `"frame"`, the default for idle, walk and carry: each frame's lowest opaque row goes on the soles row.
     - `{ "ref": i }`, the default for everything else, with `i = 0`: source frame `i` (in v3 output, the rotation, even when it isn't kept) sets one shift for every frame of that animation and facing. This is because a blade or a fall can go below the feet.
     - `"canvas"`: trust row 53, for files ART has already cleaned.
   - Rotations and frames drift 0–4 rows off row 53. Report the shift per frame.
   - Nothing is ever cropped. If anything would fall outside the cell, fail and name the frame.
8. **Despeckle,** only for animations that say `"despeckle": true`. A single pixel whose 8 neighbours are all one other opaque colour takes that colour. Report the count.
9. **The skin mask** (Kindled sheets): see the next section.
10. **Pack and write.**
    - Pack row-major in the contract's order: animation, then facing, then frame.
    - The sheet is at most 2048×2048; fail if it doesn't fit.
    - Write the PNG with fixed encoder settings and no metadata or timestamps.
    - Write the JSON with stable key order, per `sprites.md` §5 v2: `meta.app` `"iot-art-pipeline"`, `version` `"2"`, `pixelScale` 1, and `palette.swaps` and `palette.mask` from `palette.json`'s clay tones.

## The clay tones: a mask (MAIN's decision)

**What was considered:**
- **Separate sheets per tone:** rejected. It means four times the download and texture size, and the tones' frames would drift apart if they were ever made separately.
- **A skin-only index (making the skin colours exclusive):** rejected as the only mechanism. The snap picks colours by distance, not by material, so generated frames can't guarantee that a belt never lands on a skin colour. It would also force ART to recolour belts, grips and the singe.
- **A mask:** chosen. The engine (G1.5) swaps only under it. The mask is data that the pipeline makes, ART reviews and the test checks.

**ART's rule since 2026-10-15:** on player Kindled sheets the two skin colours are used for skin only. Belts and boots are watcher-iron; grips, wood, rope and leather are watcher-bronze and wheel-brass-dark; the singe ends in sleeper-ochre. So on a player sheet, a region in a skin colour that isn't skin is a mistake to fix, not something to guess around (ART, 2026-10-15).

**The rule.** Run it after the snap and the outline.
- Take the 4-connected regions of pixels in the drawn tone's two skin colours, unwritten-sail #8C7F6E and unwritten-tar #5E5448.
- First apply the recipe's `skin.add` and `skin.remove`: pixel lists, or rectangles given as two corners.
- A region is skin if `skin.add` marks it, or if it contains at least one #8C7F6E pixel or touches a freckle (#F2B65A). The face, neck and hands mix both colours, so they're in.
- Any other region in those two colours breaks ART's rule. The build fails and lists each one: frame, bounding box and pixel count. It is never guessed. ART resolves it in the recipe, with `skin.add` if it is skin or a `fixes` recolour if it isn't. In a draft recipe the same list is reported instead of failing, so files generated before ART's rule (Job 4's player) still build for review.
- Freckles and eyes are never in the mask.

**For review:** `tones.png` shows every frame in all four tones, so ART sees any grip, belt or rope that changes with the skin and fixes it with an override. The report counts masked pixels per frame.

## Checks that are reported, not fixed

These go in the report for ART:
- **Loop seam,** for looping animations: pixels changed from the last frame to the first, against the mean in-cycle change. Flag it above 1.5×.
- **Body bob,** for idle and walk: the range of each frame's top opaque row relative to the soles. Flag it above 1 px.
- **Held frames:** identical consecutive frames.
- **Colours per frame:** flag any frame with more than 12.

## First use: the acceptance test

Write two draft recipes from Job 4's raw files and commit their review output. Job 4's player is the 48 px one (ART's 45 px exemplar is a hand-trimmed copy), so these drafts prove the pipeline. They are not production art.

- **`kindled-ash` (draft), from `art/raw/g13b-job4/player/`:**
  - `idle`: frame 0 only, in all 8 facings, from the 8 rotations;
  - `walk`: S, SE, E, NE and N from `walk-skel`;
  - `light_1`: E and S from `attack-v3`, using frames 1, 3 and 5 as stand-ins. ART picks the real ones.
- **`npc-tally` (draft), from `art/raw/g13b-job4/npc-tally/`:** kind `npc`, outline other, `idle` frame 0 in all 8 facings.

Don't write to `packages/shared/assets` for drafts.

## Tests

Use small synthetic frames for each step:
- the alpha check;
- the downscale check;
- GIF splitting;
- the reserved-colour failure;
- the snap, including its tie rule;
- the outline by role;
- placement: centring, each `ground` mode, and the clipping failure;
- despeckle;
- the mask rule on a hand-made figure: a belt in watcher-iron passes, a belt in #5E5448 fails the build (and only reports in a draft), and `skin.add` resolves it;
- packing and the JSON;
- guard failures in recipes.

Plus the `art:check` test over the committed recipes.

## Docs

- Write `docs/design/art-pipeline.md` for ART. It covers:
  - how to write a recipe, field by field;
  - the commands;
  - what each step does;
  - every failure message and what to do about it.
- Link it from `sprites.md`.
- Add a line to CLAUDE.md's layout table and to its commands.

## Don't

- No PixelLab calls. Generating stays in ART's art jobs.
- No change to the engine or the sprite contract. If the contract is missing something, write a "Requests for MAIN" section in the PR description.
- No visual calls: list them under "Questions for ART".

## Done when

- `pnpm check` and `pnpm build` pass, including `art:check`.
- The PR description shows:
  - both drafts' `contact.png` and the Kindled's `tones.png`;
  - the report summary: off-palette counts, shifts, outline gaps, masked pixels, and the seam and bob flags;
  - "Questions for ART";
  - "Requests for MAIN".

In your last message, tell David the PR number and anything that failed on Job 4's files.
````

#### G1.2b task prompt (contract tables, after G1.2; before SS-01 kindled-ash merges)

```markdown
# G1.2b: sprite contract tables for every kind, and the sheet test ready for pipeline sheets

Start after PR #33 (G1.2) is merged. Read CLAUDE.md, `docs/design/sprites.md` and `docs/design/art-pipeline.md`.

Work on one branch, `g12b-contract-tables`, from the latest `main`. Open one PR, "G1.2b: contract tables and the sheet test for pipeline sheets", through the REST API (`gh pr create` is blocked). This is a small task. It must merge before ART's first finished sheet, `kindled-ash` (art job SS-01), so that sheet's PR passes CI.

## Why

PR #33's "Requests for MAIN" found three gaps:
- Only the Kindled have an animation table in code, so the pipeline can't build a finished Husk, NPC or prop sheet.
- The sheet test only covers sheets named in `SPRITE_SHEET_NAMES`.
- The test expects every sheet to be a placeholder, so the first real v2 sheet would fail it.

## Decisions (MAIN)

1. **Husks.** Move the Peeling and Nutshell tables from `sprites.md` §4 into code, next to `KINDLED_ANIMS`: frame counts, fps, loop and hold, the same as v1.
   - They have no facings; the engine flips them.
   - `telegraph` frames keep the pre-tinted telegraph colours.
   - Later enemies add their own tables the same way.
2. **NPCs** (kind `npc`):
   - `idle`: 2 frames, 2 fps, looping.
   - `walk`: 6 frames, 10 fps, looping.
   - Both in all 8 facings, in the Kindled order. NPC sheets carry `meta.facings`.
   - NPC sheets have no palette block and no mask, because NPCs are generated in their own clay tone.
   - Fix the sheet test's non-Kindled branch: "no facings" applies to Husks and props, not NPCs.
   - More NPC animations come later, per NPC, as data.
3. **Props** (kind `prop`): `idle` only, with no facings. It has 1 to 8 frames, given by the recipe, at a frame rate the recipe gives (default 8 fps, looping when there's more than one frame), for flames and the like.
4. **Which kind a sheet is:** sheets are named by prefix, `kindled-`, `husk-`, `npc-` and `prop-`.
   - One function in `packages/shared/src/sprites.ts` maps a name to its kind, its cell and its animation table. The pipeline and the test both use it.
   - An unknown prefix fails.
5. **The sheet test runs on every sheet on disk.** `sprites.test.ts` globs `packages/shared/assets/sprites/*.json` (skipping `*.skin.png` masks) instead of reading `SPRITE_SHEET_NAMES`.
   - A JSON on disk with no PNG fails, and so does a PNG with no JSON.
   - `SPRITE_SHEET_NAMES` stays the client's load list. The test checks that every name in it exists on disk, but a sheet on disk doesn't have to be in it yet; the M2 tasks register NPC sheets as they use them.
6. **Placeholder rule:** a v1 sheet must have `meta.app === "placeholder"`, and a v2 sheet must have `meta.app === "iot-art-pipeline"`. When `kindled-ash` turns v2, the test passes without a code change.
7. **Pipeline:** remove the "draft only" limit for kinds that now have a table, and test a finished build of each kind (a synthetic `husk-`, `npc-` and `prop-` recipe) against `v2Problems`.

## Don't

- Don't change the Kindled table, the cells or the engine's drawing.
- Don't touch `packages/sim`.

## Done when

- `pnpm check`, `pnpm build` and `pnpm art:check` pass.
- `sprites.md` §4 says the tables live in code and lists NPCs and props.
- `art-pipeline.md` describes the kinds.
- The PR description lists what changed.

Your last message tells David the PR number.
```

#### G1.2c task prompt (remaps, optional M2 animations, 2 px bob; before the finished kindled-ash)

````markdown
# G1.2c: recipe colour remaps, optional M2 animations, and the 2 px bob

Read CLAUDE.md, `docs/design/art-pipeline.md`, `docs/design/sprites.md` and `art/anchors/style-sheet.md` (as of PR #34).

Work on one branch, `g12c-remap`, from the latest `main`. Open one PR, "G1.2c: recipe remaps, optional M2 animations, 2 px bob", through the REST API (`gh pr create` is blocked). It must merge before ART turns the SS-01 `kindled-ash` draft into a finished sheet.

## Why

ART's answers to PR #33 (Art tab, "G1.2 answers and SS-01"; style sheet in PR #34) asked for three things that came too late for G1.2b:

1. **Generator greys go to the wrong material.** PixelLab draws neutral greys that have no exact whitelist match, so the snap sends them by distance to the wrong ramp: blade greys to tan or lavender, cloth greys into the skin colours. The style sheet now says a recipe maps them to the right ramp *before* the snap. Today the only tool is per-pixel `fixes`, which doesn't scale to hundreds of frames.
2. **A finished Kindled sheet for M1 shouldn't need M2's animations.** That means `carry_idle`, `carry_walk` and `sit`; nothing in the engine uses them before M2.
3. **Walks may bob 2 px at B.** The review flag should start above 2, not above 1.

## Decisions (MAIN)

### 1. `remap` in recipes

A new optional recipe field. It's a list of rules, applied in order to each source frame:
- after `downscale` and the recipe's `fixes`;
- before the reserved-colour check and the snap.

A pixel takes the first rule that matches it.

```json
"remap": [
  { "from": ["#bebfc2", "#c0bebd"], "to": "husk-shell" },
  { "near": "#b5b6b5", "within": 4, "to": "watcher-stone", "anims": ["walk", "light_1"], "facings": ["SE", "E"] },
  { "near": "#7c7166", "within": 3, "to": "watcher-iron", "exclude": "face" },
  { "near": "#6e6357", "within": 3, "to": "watcher-bronze", "frames": ["light_1_E_1"], "exclude": [[30, 36, 34, 40]] },
  { "from": ["#959ca7"], "to": "watcher-stone", "frames": ["walk_SE_2"], "box": [38, 28, 46, 44] }
]
```

- **What a rule matches:**
  - `from` lists exact source colours.
  - `near` with `within` matches every opaque source colour within that distance of a colour. The distance uses the same OKLab ΔE units the report prints.
  - A rule has one or the other, never both.
- **What it maps to:** `to` names a whitelist token (by name, not hex). In `telegraph*` frames the two telegraph tokens are allowed too. A reserved or unknown token fails the guard.
- **Where it applies:**
  - Without a scope, a rule applies to the whole recipe.
  - `anims`, `facings` and `frames` narrow it. `frames` takes frame names such as `walk_S_2`.
  - `exclude: "face"` skips pixels inside the freckles' bounding box grown by 3 px, in each source frame. A frame with no freckle pixels (back views) has no face, so nothing is excluded there. This keeps a skin-coloured grey on the face from being remapped along with the cloth.
  - `box` (ART's addition, to protect hands): one rectangle or a list of rectangles, each `[x0, y0, x1, y1]`, inclusive, in the source frame's pixels after any `downscale` (the same coordinates as `fixes` and `skin`). As a scope, `box` keeps the rule inside those rectangles. `exclude` also takes rectangles, in place of or besides `"face"` (for example `"exclude": ["face", [12, 30, 16, 34]]`), and skips the pixels inside them. Hands move between frames, so a box is usually paired with `frames`. A rectangle that lies outside the frame fails the guard.
- **Errors:**
  - A rule that matches no pixel in any frame it applies to fails the build, so stale rules don't pile up. In a draft it is reported instead.
  - Unknown keys, a bad hex or an unknown anim, facing or frame fail the guard, with the field named.
- **The report** gets two additions:
  - Per rule: the pixels it changed, per animation.
  - Per sheet: the source colours that the snap moved furthest or into another material's ramp. That means the top 20 off-palette source colours by pixel count, each with its snap target, the target's ramp in the style sheet, and the frames it appears in. ART writes the next rules from that list.

  "Ramp" means the style sheet's material rows. Put a small map of token to material(s) in the pipeline, taken from the style sheet's table, and name the style sheet as its source.

### 2. Optional M2 animations

Add a `milestone` field to the animation table rows in `packages/shared/src/sprites.ts`. `carry_idle`, `carry_walk` and `sit` are `"M2"`; everything else is `"M1"`.

Add `REQUIRED_MILESTONE = "M1"`, one constant in shared. A finished sheet must carry every row at or before it; later rows are optional. When an optional animation is present, it must still be complete: every facing and the right frame count.

The sheet test and the pipeline both read this. M2 Task 9, or whichever task first uses carry or sit, moves the constant to `"M2"`.

Check that the client doesn't break on a v2 Kindled sheet without carry or sit. Nothing should ask for those frames before M2; if anything does, guard it and say so in the PR.

### 3. The bob flag

`BOB_FLAG = 2`: the flag is raised when the range goes above 2 px. Update `art-pipeline.md` to match.

## Don't

- Don't touch the engine's drawing, the cells or `packages/sim`.
- Don't change committed review output beyond what the new report lines and the bob threshold change. Run `pnpm art:build --all` and commit the result, so `art:check` passes.

## Tests

- **Remap:**
  - `from` and `near`, and that the first rule wins;
  - each scope, and `exclude: "face"` on a figure with and without freckles;
  - `box` as a scope and as an exclusion (alone and with `"face"`), on a hand drawn in a skin colour, plus a rectangle outside the frame failing the guard;
  - a stale rule failing a finished build and only being reported in a draft;
  - guard failures;
  - a remap that rescues a grey which would have snapped into the skin ramp, so the skin-region check passes.
- **Optional animations:** a finished Kindled sheet without carry and sit passes, and an incomplete optional animation fails.
- **Bob:** 2 px isn't flagged; 3 px is.

## Done when

- `pnpm check`, `pnpm build` and `pnpm art:check` pass.
- `art-pipeline.md` documents `remap`, its report lines and the milestone rule.
- `sprites.md` §4 mentions the milestone column.

Your last message tells David the PR number.
````

#### G1.2d task prompt (flipX sources, the 96×80 Kindled cell; before ART's kindled-ash finish)

```markdown
# G1.2d: mirrored recipe sources, and the Kindled cell back to 96×80

Read CLAUDE.md, `docs/design/art-pipeline.md` and `docs/design/sprites.md`. PR #37 (the SS-01 raw set) and ART's review on it are the reason for this task.

Work on one branch, `g12d-flip-cell`, from the latest `main`. Open one PR, "G1.2d: flipX sources and the 96×80 Kindled cell", through the REST API (`gh pr create` is blocked). This is a small task. It must merge before ART's finishing PR, `art/kindled-ash-finish`.

## 1. `flipX` on a recipe source

ART finishes the dodge's E, SE and NE rolls from the W, SW and NW tumble frames, mirrored.

- A facing entry (or a facing-less animation's source) may set `"flipX": true`. Its source frames are mirrored left to right when they're read (step 1), before everything else.
- `fixes`, `skin` and `remap` coordinates (`box`, `exclude` rectangles), `ground` refs and the face box all refer to the mirrored frame: what the review shows. Say so in `art-pipeline.md`.
- Placement is unchanged: the canvas centre. A mirrored 68 px frame stays centred.
- The report marks mirrored entries ("mirrored from <src>").
- Tests:
  - a mirrored source builds the mirror image, pixel for pixel;
  - fixes and boxes apply in mirrored coordinates;
  - `flipX` on a source that is already used unmirrored for another facing works (the same files, two facings);
  - the guard rejects a non-boolean.

The engine doesn't change: sheets are stored per facing, so a mirrored frame is just another frame.

## 2. The Kindled cell: 96×80

SS-01 measured the reach: at most 34 px from the feet, in any action (v3 draws actions on a 68×68 canvas, so ±34 is its limit). ART agrees its 52 px estimate was wrong, and the 112×80 cell was conditional on it.

- Set `SPRITE_CELLS.kindled` to `spriteCellSpec(96, 80, 64)`: cell 96×80, origin (48, 64), the 64×64 canvas at (16, 10), so canvas row 53 is still cell row 63.
- Regenerate the test fixture (`packages/shared/test/fixtures/kindled-fixture.*`, from its `.py`).
- Update every test, doc and comment that says 112×80 or (56, 64): `sprites.md` §2, `art-pipeline.md` and `sprites.ts`.
- Rebuild every recipe (`pnpm art:build --all`) and commit the review output, so `art:check` passes.
- Nothing in `packages/shared/assets` is v2 yet, so no shipped sheet changes. ART's finished `kindled-ash` will be built at 96×80.

## Don't

- Don't touch the engine's drawing or `packages/sim`.
- Don't change any other cell.

## Done when

- `pnpm check`, `pnpm build` and `pnpm art:check` pass.
- The PR description says what changed.

Your last message tells David the PR number.
```

#### G1.5b task prompt (engine polish for the B player, after PR #39)

```markdown
# G1.5b: engine polish for the B player sheet

Start after PR #39 (the finished v2 `kindled-ash`) is merged. Read CLAUDE.md, `docs/design/sprites.md` §8 and `docs/design/readability.md`.

Work on one branch, `g15b-b-player`, from the latest `main`. Open one PR, "G1.5b: engine polish for the B player", through the REST API (`gh pr create` is blocked). This is a small task.

## 1. The second blade in the light wind-up

`drawSlash` in `apps/client/src/render/world.ts` draws a straight blade stroke during a light attack's startup. That was M1's stand-in, because the v1 placeholder figure had no blade. The v2 sheet draws the blade itself, so the stroke shows as a second blade (see `docs/screenshots/kindled-ash/fight-1920x912.png`).

- Draw the startup stroke only when the player's sheet is v1 (`sheetPixelScale` or `isV2Sheet`).
- Keep the active and recovery slash arc for both. It's the hitbox flash (readability.md), drawn at B density.
- Add a test on the decision, not on the pixels.

## 2. Where the hook tip is, checked and reported

The charge spark (`hookblade.spark` in `world.ts`) and the Haul chain's start use per-facing offsets in sim px that were tuned to the 16×24 placeholder.

- Check them against the v2 sheet in all 8 facings: the `heavy_charge` last frame for the spark, and the `haul_throw` last frame for the chain.
- Take headless screenshots with `tools/screenshots-g15.mjs` posing each facing (`window.__iot.pose`) at 1920×912 and 4× crops.
- Don't retune anything yet. List how far each one is from the hook tip and the hand, per facing, in the PR description.

The fix belongs with ART's hookblade-fx at B, which changes the sizes anyway. That's a later task.

## Don't

- Don't touch `packages/sim`, the sprite contract or any asset.

## Done when

- `pnpm check` and `pnpm build` pass.
- The PR description has before and after crops of a light wind-up in E and S, and the hook-tip table.

Your last message tells David the PR number.
```

#### G1.5c task prompt (run in encounters, playback by distance, moveSpeed 100; after G1.5b)

```markdown
# G1.5c: the Kindled runs in encounters, walk and run play by distance, moveSpeed 100

Start after G1.5b is merged. Read CLAUDE.md, `docs/design/combat.md`, `docs/design/sprites.md` (§4, §8) and `docs/design/art-pipeline.md`.

Work on one branch, `g15c-run-stride`, from the latest `main`. Open one PR, "G1.5c: run in encounters, playback by distance, moveSpeed 100", through the REST API (`gh pr create` is blocked).

## Why

In David's playtest of the B player, the walk looked too slow: the feet slid. At moveSpeed 112 sim px/s (224 world px/s), a 6-frame walk at a fixed 10 fps covers about 134 world px per cycle, while a 45 px figure strides about 30–40 px.

GAME DESIGN decided (book: Game design → Combat → Movement and aim, 2026-10-16):
- In encounters the Kindled always **runs** at moveSpeed, in Combat and Calm alike.
- Walking and the automatic walk-to-run happen only outside encounters. That's M2's holding; it is **not** in this task.
- moveSpeed goes from 112 to 100.
- Walk and run play by **distance travelled**: one walk cycle per 64 world px, one run cycle per 96 world px.

## Decisions (MAIN)

### 1. moveSpeed 100 (a deliberate sim change)
- `tuning.json` `player.moveSpeed`: 112 → 100. Nothing else changes: dodge, enemy speeds and every other number stay.
- Update `combat.md` where it states the speed.
- If replay golden hashes change, update them and say so in the commit ("moveSpeed 112 → 100, GAME DESIGN 2026-10-16").
- Check whether the sim tests read `packages/sim/test/fixtures/golden-tuning.json` or `tuning.json`, and say in the PR which goldens moved.

### 2. A `run` animation for the Kindled
- Add `run` to `KINDLED_ANIMS`: 6 frames, 8 facings, looping, milestone `"M1"`.
- ART hasn't drawn it yet, so add a shared list, `ANIMS_AWAITING_ART = ['run']`. While an animation is on it:
  - the sheet test and the pipeline treat it as optional, but complete when present;
  - the engine falls back to `walk`.
- When ART's run lands, a one-line MAIN change empties the list. Document this in `sprites.md` §4.

### 3. Playback by distance
- New `tuning.json` block `anim`, with GAME DESIGN's keys: `{ "walkCyclePx": 64, "runCyclePx": 96 }`, in world px per full cycle. They're feel numbers, like `juice`, and ART may ask to adjust them to the sheet.
- In `animState.ts`, `walk` and `run` pick their frame from distance, not time:
  - `frame = floor(distance / cyclePx × frames) mod frames`, where distance is the world px the body has moved;
  - accumulate it from the interpolated render positions the client already has;
  - the client decides nothing about gameplay; this only picks a frame.
- Distance keeps accumulating across stops, so a restart doesn't pop to frame 0.
- Idle, attacks and every other animation keep their timing.
- **Choosing the animation in an encounter:** moving above the existing threshold plays `run` (falling back to `walk` while `run` is on `ANIMS_AWAITING_ART`), at `runCyclePx` either way. `walk` at `walkCyclePx` is kept for M2.
- v1 sheets keep the fixed frame rate.
- The Nutshell's walk stays time-based.
- Tests (node, pure):
  - the frame advances with distance and doesn't advance at rest;
  - there's no pop on restart;
  - the fallback to walk;
  - v1 sheets stay time-based.

### 4. Docs
- `sprites.md` §4 and §8: the `run` row, `ANIMS_AWAITING_ART`, playback by distance.
- `art-pipeline.md`: a recipe may now carry `run`.

## Not in this task
- Calm walking outside encounters: `walkFactor`, the automatic run after 1.2 s, the stick under 60% and the haze-dive walk. Those come with M2 Task 3's holding movement, with GAME DESIGN's keys (to be named `roam.*`, not `calm.*`, because Calm is also an encounter context in the sim).

## Done when
- `pnpm check`, `pnpm build` and `pnpm art:check` pass.
- The PR description says which goldens moved and has a short screen recording or a strip of the run (the walk fallback) at moveSpeed 100.

Your last message tells David the PR number.
```

#### G1.5d task prompt (hook points in the sheet, hookblade-fx at its own scale, the player's sheet; after G1.5c and the run)

````markdown
# G1.5d: hook points in the sheet, hookblade-fx scaled from its own meta, and the player's sheet

Read CLAUDE.md, `docs/design/sprites.md`, `docs/design/art-pipeline.md` and PR #40's description (section 2, "Where the hook tip is").

Work on one branch, `g15d-hook-points`, from the latest `main`. Open one PR, "G1.5d: hook points, hookblade-fx at its own scale", through the REST API (`gh pr create` is blocked).

## Why

At B the Hookblade's effects come off the wrong place. PR #40 measured the M1 offsets against the v2 sheet:
- the charge spark lands 18–51 world px from the hook tip;
- the Haul chain starts at the body's centre in every facing, not at the throwing hand.

Those offsets are a hand-made table in `world.ts`, and any table in code goes stale whenever ART redraws a frame. Since PR #40, #42 and #45 already redrew the haul throw and the heavy thrust. So the positions move into the sheet: each frame that needs one carries its own **points**, written in ART's recipe and placed by the pipeline with the frame.

Two smaller things ride along:
- `hookblade-fx` still draws at the hard-coded legacy 2×. ART redraws it at B next, so the engine should read the scale from the sheet.
- The world hard-codes `spriteSheets['kindled-ash']` for the light slash. The player's sheet should come from one place.

## Decisions (MAIN)

### 1. Points in the sprite contract

A frame in a sheet's JSON may carry `points`: named pixel positions in the frame's cell, `[x, y]` from the cell's top-left.

```json
"heavy_charge_S_2": { "frame": { "x": 0, "y": 0, "w": 96, "h": 80 }, …, "points": { "tip": [31, 42] } }
```

The names and where they are required live in `packages/shared/src/sprites.ts`, next to the tables:
- `KINDLED_POINTS`: `tip` (the hook's tip) and `hand` (the hand the chain leaves from).
- Required on every frame and facing of:
  - `heavy_charge`: `tip`;
  - `haul_throw`, `haul_pull`, `haul_slide`, `haul_recover`: `hand`.
- Allowed nowhere else for now.

The rules:
- A finished v2 Kindled sheet must have every required point.
- An unknown name, or a point on another frame, fails.
- So does a point outside the cell or on its outer 1 px ring.
- v1 sheets have no points.

The §6 sheet test checks all of this. Write it up in `sprites.md` §5 and §6.

### 2. Points in recipes

Add a recipe field `points`, keyed by point name, then by output frame name. The coordinates are in that frame's source pixels, like `fixes`:

```json
"points": {
  "tip": { "heavy_charge_S_0": [30, 40], "heavy_charge_S_1": [29, 41] },
  "hand": { "haul_throw_E_0": [38, 37] }
}
```

- The pipeline moves each point with its frame: the same horizontal centring and `ground` shift, and the same `flipX`.
- A facing built with `flipX` from another facing inherits that facing's points, mirrored, unless it lists its own.
- The guard fails, naming the field, on:
  - an unknown point name;
  - an unknown frame;
  - a point that isn't allowed on that frame's animation;
  - a point outside the source frame.
- A finished build fails on a missing required point. A draft reports it instead.
- Review output gets `art/review/<sheet>/points.png`: the contact rows of the animations that carry points, at 4×, with each point marked by a 1 px cross in telegraph pink #E0457B. Review images never ship, so the reserved colour is fine there. The report lists the points per frame.

**The first set of points for `kindled-ash` is yours to write**, as data only, because ART's recipe doesn't have any yet:
- Measure them with a one-off script the way PR #40 did:
  - `tip` is the end of the blade's `husk-shell`/`watcher-stone` run away from the grip;
  - `hand` is the throwing hand, from the skin mask.
- Write them into `art/sheets/kindled-ash.json` and commit the script under `tools/`.
- Don't change a pixel of the art.
- Put `points.png` in the PR description: ART checks it and corrects any point in a recipe pass.
- Where the script can't find the hand, list the frame in the PR, then use the blade's base and say so. PR #40 found the W hand hidden behind the cloak.

### 3. The engine uses the points

- **The charge spark** is drawn at the current frame's `tip`.
- **The Haul chain** starts at the current frame's `hand`.
- A point maps to the world like the frame itself: `world = the anchor the sprite is drawn at + (point − cell origin) × pixelScale`, in world px. Use the same anchor and rounding the sprite uses, so the spark and the chain move with the sprite pixel for pixel.
- Draw the spark, the chain links and the hook at world-px positions, not sim px rounded and then doubled. The hook head stays at the sim's hook position.
- Fallback: a frame without the point (a v1 sheet, a fixture) keeps M1's offsets, exactly as today. Keep them in one function, marked as the v1 fallback.

### 4. hookblade-fx draws at its own scale

`packages/shared/assets/hookblade-fx.json` gets a `meta` block: `version` and `pixelScale`.
- Today's sheet becomes `{ "version": "1", "pixelScale": 2 }`. A sheet without `meta` reads as that.
- Every number in the sheet is in sheet px: the cells, `hook.origin` and `chain.spacing`. The engine multiplies by `pixelScale` for world px, which gives exactly today's drawing at 2.
- Add `meta.tinted`. It defaults to `true`, which is today's behaviour: shapes tinted at draw time.
  - With `false`, the engine draws the frames in their own colours: no tint and no rim of offset copies. That's for a B sheet where ART draws the colours and outline in.
  - An untinted sheet is checked like a v2 sprite: the 28-colour whitelist, no telegraph colours, and no `#FFFFFF` or `#FFE7A3`.
- ART's B redraw then lands as an asset-only PR: a new PNG and JSON with `"version": "2"` and `"pixelScale": 1`, and no engine change.
- Document the format in `sprites.md`, in a short "Engine sheets" section. Add a test for both `tinted` values against the fixture.

### 5. The player's sheet comes from one place

- `Characters` owns the player's sheet (today `kindled-ash`).
- `lightSlashMark` and the point lookups take it from there.
- No `spriteSheets['kindled-ash']` remains outside that one place and the loader.

## Don't

- Don't touch `packages/sim`, `tuning.json` or `rooms.json`; the goldens don't move.
- Don't change any art pixel, and don't redraw `hookblade-fx`.
- Don't make visual calls. Put them under "Questions for ART".

## Tests

- **Guard and pipeline:**
  - every guard failure above;
  - a point moved by each `ground` mode and by `flipX`, including an inherited, mirrored one;
  - a finished build failing on a missing required point, and a draft reporting it.
- **Sheet test:** the required points, unknown names, a point on a frame that may not carry one, and a point on the ring.
- **Engine:**
  - the spark at a fixture frame's `tip`, and the chain's first link next to its `hand`, in world px, in at least two facings, one of them mirrored;
  - the v1 fallback unchanged;
  - `hookblade-fx` scale and tint read from `meta`.
- `art:check` passes with the new review files.

## Screenshots

Re-run `tools/screenshots-g15.mjs --poses` in all 8 facings and commit the result under `docs/screenshots/g15d/`. Show the full-charge spark on the hook tip and the in-flight chain leaving the hand. In the PR, link the images by commit SHA, not by branch, so the links survive the branch's deletion.

## Done when

- `pnpm check`, `pnpm build` and `pnpm art:check` pass.
- `sprites.md` (§5, §6, the new "Engine sheets" section) and `art-pipeline.md` (`points`, the guard failures, `points.png`) are updated.
- The PR description has:
  - `points.png`;
  - the pose screenshots;
  - the frames where the script fell back;
  - "Questions for ART".

Your last message tells David the PR number.
````

#### G1.5e task prompt (cave tiles: contract, the tiles- kind, rooms drawn from tiles; after G1.5d)

````markdown
# G1.5e: cave tiles: the tile contract, a `tiles-` kind in the pipeline, and rooms drawn from tiles

Start after G1.5d (PR #49) is merged. Read CLAUDE.md, `docs/design/sprites.md`, `docs/design/art-pipeline.md`, `docs/design/readability.md` and `art/anchors/style-sheet.md`, plus `packages/shared/data/rooms.json` and `drawRoom`/`drawDoors` in `apps/client/src/render/world.ts`.

Work on one branch, `g15e-cave-tiles`, from the latest `main`. Open one PR, "G1.5e: cave tiles", through the REST API (`gh pr create` is blocked).

## Why

The room is still drawn by code at M1's density, at 2×: noise flecks, dithered edges, a striped wall face. ART will deliver a cave tile sheet at B. Its answer, in short:
- named 32×32 world px pieces, chosen per cell by a 4-neighbour rule;
- not PixelLab's 16-tile corner set: a corner set can't draw a wall's front face, and on a dual grid its transitions straddle the sim's collision edges;
- named pieces sit exactly on the sim's 16 sim px cells.

This task makes everything around that sheet:
- the contract;
- the selection rule, shared by the engine and the pipeline's review;
- a `tiles-` kind in the pipeline;
- the engine drawing a room from the sheet.

It makes no art. Until ART's `tiles-cave` lands, the engine keeps the procedural room.

## Decisions (MAIN)

### 1. The cells: solid or open

Per room cell, from the template legend:
- **Solid:** `#`, `o`, `D` (a door counts as wall for its neighbours; it draws its own piece), and every cell outside the room.
- **Open:** everything else: `.`, `P`, `S`, `C`. Spawn marks, the player start and the chest cell draw as plain floor. The chest stays the engine's drawing until ART's `prop-chest` arrives, which is not in this task.

### 2. The pieces and the rule (ART's design)

All pieces are 32×32 unless stated otherwise. Everything draws under the sprites.

1. **Floor** (open cells): `floor_0` to `floor_3`.
   - Pick one per cell by an integer hash of (template name, col, row), weighted by `tiles.floorWeights` in the sheet's JSON.
   - Use no `Math.random`, so a room always looks the same and screenshots are stable.
2. **Shade overlays** (transparent; they stack on a floor cell):
   - `shade_n` when N is solid, `shade_w` when W is, `shade_e` when E is;
   - `shade_nw` when NW is solid and N and W are both open, and `shade_ne` the same way;
   - no south shade.
3. **Wall face:** a solid, non-door cell whose S neighbour is open.
   - The bottom 24 px is the face and the top 8 px the cap.
   - The piece is `face_` plus the open sides among N, W, E, in that order: `face_n`, `face_w`, `face_e`, `face_nw`, `face_ne`, `face_we`, `face_nwe`.
   - With none open it's `face_mid_0` or `face_mid_1`, picked by the same hash; the second is ART's repeat variant.
4. **Wall top:** a solid, non-door cell whose S neighbour is solid.
   - `top_` plus the open sides among N, W, E, the same way: `top_n` … `top_nwe`.
   - With none open it's `top_mid_0` or `top_mid_1`: the spare plain top for thick masses, picked by the hash.
   - Overlays on a top cell:
     - `corner_nw` when N and W are solid and NW is open;
     - `corner_ne` the same way.
5. **Doors**, by the wall the door's two cells sit in:
   - `door_n` is 64×32 and covers both cells of a `DD` in the north wall.
   - `door_w` and `door_e` are 32×64 and cover a vertical `DD` in the west or east wall.
   - Each has three animations:
     - `<door>_closed`: 1 frame;
     - `<door>_opening`: 6 frames, played once when the client sees `doorOpen` turn true, at the fps in the table;
     - `<door>_open`: 1 frame, held.
   - The open frame draws the passage floor itself.
   - A room that loads with the door already open shows `_open`.
   - No template has a south door. A `D` pair the rule can't place (a south door, a single `D`, or one away from the border) fails a test over `rooms.json` with the template's name, so a new template that needs a new piece is caught early.

The open sides in a name always use the order n, w, e. Put the names and sizes in `packages/shared/src/tiles.ts`:
- the static pieces;
- the door animations, with frame counts and fps, 12 fps for `_opening` (ART may ask to change it);
- `floorWeights` lives in the sheet's JSON, not in code.

The rule itself is a pure function in shared, `tileAt(template, col, row)`. It returns the base piece and the overlays for a cell, plus the doors with their cell span. It has no runtime dependencies, so the engine and the pipeline both use it.

### 3. The sheet: `tiles-<set>`

- **The first sheet is `tiles-cave`:** `packages/shared/assets/sprites/tiles-cave.png` and `.json`.
- **Meta:** `"version": "2"`, `"pixelScale": 1`.
- **Frames:** named frames in the same JSON shape as the other sheets. Door animations go under `anims`.
- **A `tiles` block:** `{ "tileSize": 32, "floorWeights": [w0, w1, w2, w3] }`.
- **Colours:** the 28-colour whitelist only. No telegraph colours, and never `#FFFFFF` or `#FFE7A3`.
- **Opacity:** `floor_*`, `face_*`, `top_*` and every door frame are fully opaque. Shades and corners may be transparent.

Add the §6 checks to the sheet test:
- every piece present at its size;
- the door frame counts;
- the colour and opacity rules;
- `floorWeights`: four positive integers.

Put a `tiles-` row in `sprites.md` §2 and a short "Tiles" section with the rule above.

### 4. A `tiles` kind in the pipeline

`spriteSheetSpec` learns the prefix `tiles-`, kind `tiles`. A tiles recipe has `"outline": "other"` and lists pieces rather than animations:

```json
{
  "sheet": "tiles-cave",
  "kind": "tiles",
  "outline": "other",
  "draft": true,
  "floorWeights": [6, 3, 2, 1],
  "pieces": {
    "floor_0": { "src": "art/clean/tiles-cave/floor_0.png" },
    "door_n_opening": { "src": "art/clean/tiles-cave/door_n_opening", "frames": [0, 1, 2, 3, 4, 5] }
  }
}
```

The steps are the same as for props: read, `fixes`, `remap`, the reserved-colour check, the snap, outline by role, and `despeckle` where asked. The differences:
- **No placement.** A piece's source must already be the piece's exact size (32×32, 64×32 or 32×64). Otherwise the build fails, naming the piece and both sizes. Nothing is ever scaled or shifted.
- **Outline only against transparency** inside the piece. A piece's border is not an edge, and an opaque pixel on the border is not an outline gap. Otherwise every floor's border would be reported, or recoloured.
- No skin mask, no ground, and no bob or seam checks.
- **Packing:** door pieces stay whole, not split into cells.
- **Finished and draft:** a finished recipe must carry every piece and door frame. A draft may hold any subset, and its report lists what's missing.

Review output in `art/review/tiles-cave/`:
- `contact.png`: every piece at 2× on the floor colour #D9D2E9 and on the wall face #5B5478.
- **`rooms.png`: every M1 template in `rooms.json` drawn with `tileAt` and the built pieces, at 1×, doors closed.** In a draft, a missing piece draws as a hollow-deep box with a 1 px telegraph-pink cross. This is the image ART judges the set by.
- `report.md` and `report.json`, as for other kinds.

Document it in `art-pipeline.md` under "Kinds" and the recipe fields, with every new failure message.

### 5. The engine draws rooms from the sheet

- **When the sheet exists:** if `tiles-cave` is loaded, the room is drawn from it with `tileAt`. Draw the static pieces once per room into a texture on the floor layer. Doors are images on the same layer, animated on the client clock.
- **When it doesn't,** the procedural room stays as it is. Mark it as the fallback until ART's sheet lands; a later task removes it.
- **Doors** read `doorOpen` from the state, which the client only renders.
- **Positions:** a cell (c, r) sits at world (c × 32, r × 32). No piece is scaled; `pixelScale` is 1.
- **Unchanged:** depth (everything under the sprites), camera clamping and the hollow margin around the room.

**Fixture.** `packages/shared/test/fixtures/tiles-fixture.*` is made by a small script beside it. Each piece is a flat whitelist colour with its name's initials, so a wrong pick is visible. It's used by:
- the shared tests;
- the pipeline test for `rooms.png`;
- a client test of `tileAt` against the Shell Gallery and Narrow Hollow templates: the faces under the north wall, a pillar's face and top, both inner corners, the side door and the shade stack in a corner;
- a screenshot of the five M1 rooms drawn from the fixture (`tools/screenshots-g15.mjs`, a `--rooms` mode, saved to `docs/screenshots/g15e/`), linked in the PR by commit SHA.

## Don't

- Don't touch `packages/sim`, `tuning.json` or `rooms.json`; the goldens don't move.
- Make no art, and don't call PixelLab. ART's job produces `tiles-cave`.
- Don't make visual calls. Put them under "Questions for ART", for example a piece the rule needs that ART didn't list.

## Tests

- **`tileAt`:** each base piece, each overlay, the n-w-e naming, hash stability and weights, out-of-bounds as solid, and doors as solid for their neighbours.
- **`rooms.json`:** every `D` pair placeable; an unplaceable one fails with the template's name.
- **Sheet test:** missing piece, wrong size, an opacity breach, a reserved or telegraph colour, and bad `floorWeights`.
- **Pipeline:**
  - a piece of the wrong size;
  - outline against transparency only, with no border gaps;
  - a finished build missing a piece, and a draft reporting it;
  - door frames packed whole;
  - `rooms.png` built from the fixture.
- **Engine:** the procedural fallback without the sheet; the door's closed, opening and open states from `doorOpen`.

## Done when

- `pnpm check`, `pnpm build` and `pnpm art:check` pass.
- `sprites.md` (§2, §6, "Tiles") and `art-pipeline.md` (the `tiles` kind, `pieces`, `rooms.png`, the failure messages) are updated.
- The PR description has:
  - the piece list as built;
  - the fixture's `rooms.png`;
  - the five-room screenshots;
  - "Questions for ART".

Your last message tells David the PR number.
````

#### G1.5f task prompt (prop-chest: prop tables and the engine drawing the chest; after G1.5e)

From G1.5f on, the prompt lives in the repo as a file on the task's branch: [docs/tasks/g15f.md on g15f-prop-chest](https://github.com/KingDaveII/islands-of-the-one/blob/g15f-prop-chest/docs/tasks/g15f.md). The file is the source; the copy below is for reference only. Later tasks are listed here with a link only.

```markdown
# G1.5f: the chest as a sprite: a `prop-chest` table and the engine drawing it

Start after G1.5e (PR #53) is merged. Read CLAUDE.md, `docs/design/sprites.md` (§2, §4, §6), `docs/design/art-pipeline.md` ("Kinds") and `drawChest` in `apps/client/src/render/world.ts`.

Work on one branch, `g15f-prop-chest`, from the latest `main`. Open one PR, "G1.5f: prop-chest", through the REST API (`gh pr create` is blocked). It is small, and it must merge before ART builds the chest's recipe (art job `tiles-cave`, PR #52).

## Why

A small tiles change rides along (decision 3). The chest is the last thing in an M1 room still drawn by the engine at M1's density. ART is generating it at B, closed and open, and will draw the opening frames by hand. The `prop-` kind only knows `idle` (`PROP_IDLE`), so a chest recipe can't be built yet.

## Decisions (MAIN)

### 1. Prop tables

- A prop may have its own table, like a Husk. Add `PROP_TABLES` next to `HUSK_TABLES` in `packages/shared/src/sprites.ts`, keyed by the name after `prop-`.
- A prop without an entry keeps today's rule: `idle` only, 1 to 8 frames, at the recipe's fps (`PROP_IDLE`).
- `spriteSheetSpec('prop-<name>')` returns the prop's own table when it has one.
- The first entry is `chest`. Every row has no facings and is M1:

| anim | frames | fps | loop | hold |
|---|---|---|---|---|
| `closed` | 1 or 2 | the recipe's | yes | no |
| `opening` | 4 | 12 | no | yes |
| `open` | 1 | 0 | no | yes |

- `closed` works like a prop's `idle`, capped at 2 frames: 1 or 2 frames, fps from the recipe (default 8), looping when it has 2. ART draws the clasp glint as its 2 frames (about 2 fps). A 1-frame `closed` is still, with no glint.
- The cell stays the 64×64 prop cell with the origin at (32, 54).
- The pipeline and the §6 sheet test read the table through `spriteSheetSpec`, as they do for Husks:
  - a finished `prop-chest` must carry all three animations;
  - a draft may carry any subset.

### 2. The engine draws the chest from the sheet

- When `prop-chest` is loaded, each chest draws as a sprite at its sim position, through the same render boundary and feet anchor as other props: the chest's soles row sits on its sim position. It is y-sorted with the bodies, as the procedural chest is today.
- The state comes from `ChestState.opened`, which the client only renders:
  - a chest that is closed when the client first sees it shows `closed`;
  - `opened` turning true plays `opening` once on the client clock, then holds `open`;
  - a chest that is already open when the room loads (or when the client first sees it) shows `open`.
- Use the same pattern as the tile doors (`nextDoorView`/`doorFrameAt` in `roomTiles.ts`); share the helper if that's clean.
- Without the sheet, `drawChest` stays as it is. Mark it as the fallback, like the procedural room.
- `closed` loops on the client clock at the sheet's fps; with 1 frame it's still.
- With the sheet, the engine draws no glow of its own over the chest: the blinking clasp goes with the procedural drawing, and any glint is ART's, in `closed`.

### 3. Rarer plain wall variants (ART's answer to G1.5e's questions)

At 50/50 the spare plain face and top read as a pattern, so their pick gets weights like the floor's:
- The sheet's `tiles` block gains `faceMidWeights` and `topMidWeights`: two positive integers each, for `*_mid_0` and `*_mid_1`. Absent means `[1, 1]`.
- `tileAt` picks `face_mid_*` and `top_mid_*` with them, through the same hash and `pickWeighted`. Pass them in the way `floorWeights` is passed today; one weights object for all three is fine.
- Tiles recipes take the same two optional fields and write them into the sheet. ART's `tiles-cave` will use `[3, 1]` for both.
- Tests: the weighted pick, the `[1, 1]` default, and the sheet test's check (two positive integers when present).
- Rebuild the fixture and the review output if they change, and say so.

### 4. Docs

- `sprites.md` §4: prop tables, with the chest's rows. "Tiles": the two new weights.
- `art-pipeline.md` ("Kinds"): a prop with its own table.

## Don't

- Don't touch `packages/sim`, `tuning.json` or `rooms.json`; the goldens don't move.
- Make no art. Use a fixture for the tests.
- Don't remove the procedural room or chest yet: that happens once ART's `tiles-cave` and `prop-chest` are on `main`.

## Tests

- **`spriteSheetSpec`:** `prop-chest` returns its table, and a prop without one still gets `idle` from the recipe.
- **Pipeline:**
  - a finished `prop-chest` recipe missing `opening` fails;
  - a draft with only `closed` and `open` builds;
  - a prop without a table still builds `idle`.
- **Sheet test:** the chest's frame counts, including a 1- and a 2-frame `closed`, and a 3-frame `closed` failing.
- **Engine, against a fixture `prop-chest`:**
  - closed, opening (every frame) and open from `opened`;
  - a chest that is already open at load shows `open`;
  - the fallback without the sheet.

## Done when

- `pnpm check`, `pnpm build` and `pnpm art:check` pass.
- `sprites.md` and `art-pipeline.md` are updated.
- The PR description lists what changed.

Your last message tells David the PR number.
```

#### G1.5g task (M1 at B, cleaned up; after ART's #58, #59, #60)

Prompt: [docs/tasks/g15g.md on g15g-cleanup](https://github.com/KingDaveII/islands-of-the-one/blob/g15g-cleanup/docs/tasks/g15g.md). Removes the procedural room, doors and chest and the whole v1 sprite path (legacy 2× draw, whole-sheet swap, v1 timing, the wind-up stroke, M1 hook offsets); the sheet test rejects v1 sprite sheets; audits the world for anything still drawn at M1's 2×; ends with a checklist for David's M1 playtest at B, which closes G1.

#### G1.5h task (sort by the feet, backpedal; from David's M1 playtest at B)

Prompt: [docs/tasks/g15h.md on g15h-sort-backpedal](https://github.com/KingDaveII/islands-of-the-one/blob/g15h-sort-backpedal/docs/tasks/g15h.md). Every y-sorted sprite sorts by its ground line (the chest no longer draws over the Kindled in front of it); the run plays in reverse while the Kindled moves more than 112.5° away from its aim (back below 100°), a stopgap until ART decides on a run\_back. Render only; solid chests and a slower backpedal wait for GAME DESIGN.

#### G1.5i task (room texture per room, build label)

Prompt: [docs/tasks/g15i.md](https://github.com/KingDaveII/islands-of-the-one/blob/main/docs/tasks/g15i.md). Merged as #63. G1 closed on 2026-10-17 after David's M1 playtest at B.

#### M2 Task 3a (purse, pack, store, baskets; the inventory screen)

Prompt: [docs/tasks/m2-3a.md on m2-3a-pack-store](https://github.com/KingDaveII/islands-of-the-one/blob/m2-3a-pack-store/docs/tasks/m2-3a.md). Items get places (purse, pack, store, basket:\<station>) in a new item\_stacks table (expand-only; items retired); apply() learns places, moves, derived pack slots and pack-full; GET /api/inventory by place and POST /api/inventory/move; LORE's §16.7 texts into items.json; the inventory screen with two panes, tabs and tooltips. M2 Task 3b (the holding scene, roam movement, stations, active action, XP, offline) follows.

#### M1 polish (alongside M2 Task 3a)

Prompt: [docs/tasks/m1-polish.md on m1-polish](https://github.com/KingDaveII/islands-of-the-one/blob/m1-polish/docs/tasks/m1-polish.md). GAME DESIGN 2026-10-17: solid chests (radius 8, open within 2 px, two tiles clear in templates) and the backpedal's speed cost (1 to 90°, linear to 0.85 at 135°, encounters and free movement only); new goldens. ART 2026-10-17: run\_start and run\_stop (2 frames, 20 fps, once), run\_back (4 frames by distance, anim.backCyclePx 48), all awaiting art; whole-pixel slash arc, rings, slam dither and particles; prop shadows from the sprite's lowest row + 4; the Sparkglass pickup from prop-sparkglass when it lands.

#### Follow-ups and M2 Task 3b

- [docs/tasks/m1-polish-2.md](https://github.com/KingDaveII/islands-of-the-one/blob/m1-polish-2/docs/tasks/m1-polish-2.md) (#70): backpedal in Combat only and not on the charge walk; GAME DESIGN's five chest moves and the grown clearance rule; run\_back 12 fps; the prop shadow rule (widest of the lowest 3 rows + 4, height 6 or 3).
- [docs/tasks/m2-3a-fixes.md](https://github.com/KingDaveII/islands-of-the-one/blob/m2-3a-inventory-fixes/docs/tasks/m2-3a-fixes.md) (#71): ART's inventory fixes.
- [docs/tasks/m2-3b.md](https://github.com/KingDaveII/islands-of-the-one/blob/m2-3b-holding/docs/tasks/m2-3b.md) (#75): the holding. Layout as data (placeholder), placeholder tiles and props through the pipeline, sim roam module (walk 0.7, auto-run after 1.2 s, ramp 0.4 s, stick < 0.6 walks), the twisted trees (1 log / 4 s, 4 XP) and stone outcrop (1 black stone / 6 s, 6 XP), one active action settled on every request with the 48 h cap (lost time never paid), baskets and take-all (only what fits), skill XP table from GAME DESIGN's curve, the holding API with a 30 s heartbeat, the scene, chip, pack button and station panel. Seams for Tasks 4–7: offlineAllowed(), the station range check, the Writ panel at the post.
- [docs/tasks/m2-3c.md](https://github.com/KingDaveII/islands-of-the-one/blob/main/docs/tasks/m2-3c.md) (#79): shore tiles by the shore corner rule, GAME DESIGN's starting layout of the holding, and GAME DESIGN's answers.
- Holding art hook-ups (MAIN, 2026-10-18): item icons in the inventory (#78); no shadow under a prop in the void (#81); the tall prop cell 96×128, origin (48, 118), for the twisted trees (#83); props play their idle and the placeholder script is retired (#85); the sheathed contract `kindled-<remembrance>-sheathed` and `prop-twisted-tree-2` on every other tree (#86); the holding draws the Kindled from the sheathed sheet, so there is no blade in hand outside combat (#88).
- [docs/tasks/m2-4a.md](https://github.com/KingDaveII/islands-of-the-one/blob/main/docs/tasks/m2-4a.md) (#91): the Writ (`writ.json`: a sliver = 48 h, capacity 144 h, grace 48 h, line 1 fading over 24 h), feeding with refusals and Fill, the Writ panel, the island's Name heard in the Old Letters (LORE's §4.5 ported, the strict safe-letters filter), `writ:set`, PROTOCOL\_VERSION 3. Follow-ups from ART: the flicker as an uneven pattern from data (#94); clear choir-gold letters while the Writ is full (#96).
- [docs/tasks/m2-4b.md](https://github.com/KingDaveII/islands-of-the-one/blob/main/docs/tasks/m2-4b.md) (#95): Old Kesh across the water: the talk box with his lines (`kesh.json`), one extra sliver per tide (20:00 Europe/Berlin, `tide.json`) behind the m2Scaffold flag, `POST /api/kesh/sliver`, the toss from his hand, `kesh:reset`, camera margin 6 tiles, PROTOCOL\_VERSION 4. The `npc-kesh` contract came first (#92). Follow-ups from ART (#97): muted stage directions, HUD panels dither while a body is behind them, the toss arc at 32 px. Art: `npc-kesh` and his rock's perch (#93), his legs redrawn after David's playtest (#98).

### Local generation plan (OPERATIONS) — shelved 2026-10-14

*Since 2026-10-20 the repo is public, so the `art-local` self-hosted runner below can never be attached to it. If local generation ever comes back, it needs another route, such as a separate private repo.*

**Findings that shape it.** The Aseprite extension has no API, is GUI-driven, and its license forbids modifying or reverse-engineering it; it is also being replaced by Pixelit over the next year. The purchase includes standalone Stable Diffusion 1.5–compatible model files (RetroDiffusion 16x/32x/64x/128x), which Astropulse documents for use in ComfyUI or Automatic1111. Local quality is slightly below the extension and well below RD Pro; it suits icons, items and tiles, not consistent characters. Hardware: a GPU with 4 GB+ VRAM gives seconds per image; CPU-only needs 16 GB RAM and takes minutes per 64×64 image (Astropulse: under 4 to 10 min).

**Steps.**

1. Check the server: OS, CPU (`lscpu`, AVX2), RAM (`free -h`), disk (10–20 GB free), GPU (`lspci | grep -Ei 'vga|3d'`, `nvidia-smi` or `rocminfo`), the Docker NVIDIA runtime, and what Satisfactory and the game stack already use (`docker stats --no-stream`). Record the result in the Operations tab.
2. Ask Astropulse (Discord "astropulse" or support@retrodiffusion.com) in writing to confirm the setup: standalone models in ComfyUI on David's own server, unattended, for his own game, nobody else using it. Keep the reply. Don't combine the model with LCM-LoRAs or merges without that confirmation (the license forbids combining with other models).
3. Get the model files: install Aseprite and the extension once on any machine, Help → Retro Diffusion Tools → Download Models; copy them to `/srv/comfyui/models/checkpoints` on the server, read-only volume. Never into the repo or a public image. Done 2026-10-13: three files, RetroDiffusion16xModel, RetroDiffusion24x-64xModel and RetroDiffusion128xModel (.safetensors). In v15.0.0 the download dialog always saves to C:\\ (a bug), so Aseprite had to run as administrator once (Steam: Browse local files → Aseprite.exe → Run as administrator).
4. Run ComfyUI (current build; the August 2026 cgroup-memory fix matters) as a compose service: bound to `127.0.0.1` only, explicit memory and CPU limits so Satisfactory and the game keep their share, `--gpus all` if NVIDIA. CPU-only: `--cpu --cache-none --use-split-cross-attention`, at least 8–16 GB for the container. Pin any custom nodes (palette/pixel nodes are optional, our cleanup already covers it).
5. Export one API-format workflow per asset class into the repo (`tools/art/comfy/*.json`): icon (16x model at 256×256), enemy (8x model at 192×192 or 320×320), tile (8x + tiling). Prompt template from Astropulse: "detailed pixel art of …, pixel art style, pixel art".
6. Install a self-hosted GitHub Actions runner on the server as an ephemeral container with the label `art-local`. It connects outbound only, so DS-Lite needs no port. Repo stays private; the runner only takes the art workflow on `art/**` pushes and manual dispatch, never `pull_request` from forks.
7. MAIN then points the art workflow at the local backend (ComfyUI `/prompt`, poll `/history/<id>`) and records the backend per asset in the ledger. A cloud backend is added only if the pilot shows local can't do a class of asset.
8. Benchmark: one icon batch and one enemy frame, time per image, and RAM peak; record in the Operations tab. CPU-only means a queued or nightly job, not interactive.

**Security.** ComfyUI executes whatever workflow it is sent: never expose it beyond localhost, no public port, no WireGuard exposure unless needed and then behind a token. The runner container gets only the ComfyUI port and the work directory.

**Done when** an `art/**` push with an icon spec is generated on the home server end to end (spec → local generation → cleanup → PR comment), the inbox route still works with the server off, and Operations records the hardware, limits, benchmark and Astropulse's reply.

### Sources

- [Retro Diffusion API examples (v2)](https://github.com/Retro-Diffusion/api-examples) and [retrodiffusion.ai](https://retrodiffusion.ai/)
- [Retro Diffusion Aseprite extension (itch.io)](https://astropulse.itch.io/retrodiffusion) and its [standalone model](https://astropulse.gumroad.com/l/RetroDiffusionModel)
- [Retro Diffusion installation and setup](https://astropulse.gitbook.io/retro-diffusion/aseprite-extension/retro-diffusion-for-aseprite/installation-and-setup)
- [PixelLab API](https://www.pixellab.ai/pixellab-api) and [terms](https://www.pixellab.ai/termsofservice) (fallback)
- [GitHub: secure use of self-hosted runners](https://docs.github.com/en/actions/reference/security/secure-use)
- [Claude Code cloud environments](https://code.claude.com/docs/en/cloud-environments)
