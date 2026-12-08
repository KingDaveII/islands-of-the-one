# The steering app

David's control panel for the nightly development: he writes remarks, answers the producer's
tickets, approves and verifies tasks and sees what tonight will do, without opening GitHub. GitHub
stays the store underneath (`steering/README.md` documents the shapes and labels the nightly
producer reads): remarks, tickets and tasks are issues, the load dial is `steering/config.json`,
a night's work is a pull request. The app has no database: every list is read from GitHub on
request, kept in memory for about 30 s; **Refresh** in the header reads it all again.

It runs in two places: on David's machine (localhost, no login) and on staging beside the game,
on a host name of its own, `https://steer.<the staging address>/`, behind a login (one password,
David's). The start-up
rules below decide which.

This folder is a protected path (`tools/guard-paths.mjs`): it holds David's GitHub token at
runtime, so the nightly agents cannot change it.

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
| `STEERING_PIXELLAB_TOKEN` | none | PixelLab's API token: the Nights tab shows the balance (`GET https://api.pixellab.ai/v2/balance`, kept 5 minutes). Without it, or when PixelLab does not answer: the floor, the renewal date and "balance unknown". |
| `STEERING_FIRE_URL` | none | The nightly scheduled task's fire URL (`https://api.anthropic.com/v1/claude_code/routines/<trig_…>/fire`; `https` only, or `http` to loopback). |
| `STEERING_FIRE_TOKEN` | none | That task's fire token. With both fire variables the Nights tab draws **Run once more**; with one, it warns at start and draws nothing. |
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
"unconfigured", "version": "<commit>" }`, nothing else. The image's `HEALTHCHECK` and the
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
  - **Issues:** Read and write (remarks, tickets, comments, labels, closing).
  - **Pull requests:** Read and write (opens, updates and closes its own config PRs, turns on their
    auto-merge, merges or closes the nightly PR, comments the "turned away" line).
  - **Contents:** Read and write (reads `steering/config.json`, the commits and the reports; writes
    the config to its own `steer/config-…` branches; merges; deletes its branches and the nightly
    branch once it is merged).
  - **Checks:** Read-only, optional: the Nights tab shows the nightly PR's checks with it, "checks
    unknown" without.
  - Metadata: Read-only (GitHub adds it).

Keep it in your password manager or a local, untracked env file; never in the repo.

### Demo mode

Without a token (and where the start-up rules let the app run) the server reads and writes an in-memory set of fixtures (a few commits, remarks,
tickets, tasks in every column, a nightly PR, a config and a report) and says so in the page's
header. What you send changes only that memory, and a restart resets it. The tests use it too.

## The look

The game's look (`docs/tasks/steering-look.md`, the design system's rules): a drawn scene as the
ground, clay tablets and keys, Silkscreen and Tiny5 served from the app's own assets
(copied from `docs/design-system/fonts/`), and only the palette's colours, by token
(`src/client/tokens.css`, checked against `docs/design-system/tokens.json` by `test/look.test.ts`,
which also checks that the built page names no outside host). Glow means done, lit or yours; ember
means waiting or running out. The motion is stepped and stops under `prefers-reduced-motion`.
There is one look, no light and dark themes. The shared pieces are a handful of CSS classes in
`src/client/style.css` (`tablet`, `rim`, `key`, `toggle`, `chip`, `lamp`, `toast`) and
`src/client/ui.tsx`; slice 2's controls should use the same.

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
choice is remembered in the browser), the next night's time and preset, the repo, a badge with the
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
  below the others, shows what you said and "The next night reads it and lets the work go on." **Drop** closes a ticket without an answer, after a confirm; what
  it blocked stays blocked.
- **Board.** The open tasks (not remarks, not tickets) and those closed in the last 14 days, in
  columns from their labels, first match wins: Needs you (`blocked:human`), Tonight
  (`agent:claimed`), To verify (`done`), Ready (`agent:ready`), Backlog, Closed. Filter by role.
  Open a card for its body and comments, and act on it: **Approve for the nights** (adds
  `agent:ready`), **Take back** (removes it); on a To verify card **Verified** (closes it) or
  **Not fixed** (removes `done`, adds `agent:ready`, and posts your one line, with the build you
  picked). On a phone the columns stack.
- **Nights.** **Tonight:** what tonight resolves to on `main` (`scripts/steer-resolve.mjs` itself:
  preset, tasks, minutes, roles, the PixelLab cap and floor, pins; the cloud environment's hard
  ceilings may lower them further) and, beside it, with the pending change. **Who works**
  (`roles_disabled`: Pause, Bring back), **Pins** in order (Unpin; pin from a card on the Board,
  where a pinned card shows a small pin mark), **PixelLab** (the meter: one cell per 5 % of the
  month's generations, the floor as ember cells, "N of M left", the days until renewal; the floor
  is editable under **Change the floor**, after a confirm) and **Run once more** (when configured).
  **The change:** nothing is written before **Set**; until then it shows old → new and tonight with
  it. Set opens a PR (below) and shows it pending with its checks; **Withdraw** closes it. **The
  night's work:** every open nightly PR (`claude/nightly-…`) with its checks, its files counted by
  top-level folder, its report and a link to the diff; **Take it in** (a merge commit, only when
  GitHub says it is mergeable and the required checks passed, else disabled with the reason) and
  **Turn it away** (closes it after a confirm, with one optional line posted as a comment). Below,
  the newest report on `main`.

### How a Set lands

The server reads `steering/config.json` from `main`, applies the edits (pure functions in
`src/server/steer.ts`; expired one-night overrides are dropped whenever it writes), validates the
result with the resolver's own validation, and writes it, formatted as the repo's Prettier would,
to a branch `steer/config-<UTC time>` in one commit ("Steering: pause ops, pin #170"). It opens a
PR whose description is the change as a table, "Opened by the steering app for David." and the
edits themselves in a hidden comment, then turns on auto-merge (squash) with the one GraphQL call,
`enablePullRequestAutoMerge`. GitHub merges it once the required checks pass; the app then deletes
the branch.

- **One pending change at a time.** A second Set rebuilds the same branch from the current `main`
  plus every pending edit (read back from the PR's description) and the new ones, a later edit on
  the same thing replacing the earlier, so it never overwrites a change made on `main` meanwhile.
  An edit that undoes a pending one cancels it; when nothing is left the PR is withdrawn. If `main`
  changed the file underneath, **Rebuild** does the same with no new edit.
- **Checks failed:** the tab says so, links the checks and offers Withdraw. **Auto-merge refused**
  ("Allow auto-merge" off): "Allow auto-merge is off in the repository settings", the PR left open
  for a hand merge. With no required checks GitHub reports the PR ready at once, and the app merges
  it (squash) straight away.
- **After 01:30 Berlin** a pending change says "May not land before tonight's run".

### Run once more

One POST to the scheduled task's fire URL with the token as a bearer (the request is in
`src/server/fire.ts`, from the docs as read on 2026-12-08), at most one start per 30 minutes
(counted on the server, a start that fails not counted), after a confirm that explains a second
run: it uses tonight's settings again, starts only once the night's earlier PR is merged or closed,
and makes no paid PixelLab call.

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
  resolver accepts (`src/server/pending.ts`); it deletes only its own branches and a
  `claude/nightly-…` branch after merging it; it merges or closes only its own config PRs and the
  nightly PRs (checked against the PR as GitHub has it, the head commit included). The tests
  check each refusal.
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
| `src/server/steer.ts` | The Nights tab's edits as pure functions over the config, the resolver's validation, the Prettier-style formatter, the PR's title, table and stored edits, the branch name, Berlin time. |
| `src/server/pending.ts` | The write path: preview, Set (the one pending change, rebuilt from `main`), withdraw. |
| `src/server/nightly.ts` | The nightly PRs: why one cannot be taken in, files by folder, its report. |
| `src/server/pixellab.ts` | The PixelLab balance, cached 5 minutes. |
| `src/server/fire.ts` | Run once more: the request and the 30-minute limit. |
| `src/server/app.ts` | The Fastify server: the API, the checks on every request, the login's hook and routes, the built page; and the "not configured" stand-in. |
| `src/server/auth.ts` | The login: the argon2id hash, the sessions, the brute-force limits, the cookie. |
| `src/server/config.ts` | The environment and the start-up rules. |
| `src/server/hash-password.ts` | The `hash-password` CLI. |
| `src/server/fixtures.ts` | The in-memory GitHub of demo mode and the tests. |
| `src/client/` | The page (Preact, no other runtime dependency) and the login page (`login.html`, `login.ts`). |
| `Dockerfile` | The image staging runs (protected like the other two). |
| `test/` | Unit tests, API tests against the in-memory GitHub and a local fake of GitHub's REST API, the token-leak test (the GitHub, PixelLab and fire tokens), the login's tests (`auth.test.ts`, at `/` and `/steer/`, and the game's host name refused), and browser tests (`playwright-core`, demo mode, and the login on `steer.localhost` with a page on another origin trying to use the session; `CHROME_PATH` picks the browser). |

## Later slices

- **Slice 2** (done): the Nights tab's controls for who works and pins (and the PixelLab floor),
  through a PR the app merges; take in or turn away the nightly PR; the PixelLab meter; run once
  more; pin from the Board. The preset, one-night overrides, skip and the cap stay hand edits (a PR
  on `steering/config.json`) for now.
- **Slice 3:** the Book tab (`docs/design-book/` and `docs/design-system/` rendered at the picked
  build's commit, with "comment on this section"), and a GitHub App in place of the token.
- **Hosting** (done): the login and the staging service above replace the plan for WireGuard and
  Caddy basic auth.
