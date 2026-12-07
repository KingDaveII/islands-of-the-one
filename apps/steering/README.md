# The steering app

David's control panel for the nightly development: he writes remarks, answers the producer's
tickets, approves and verifies tasks and sees what tonight will do, without opening GitHub. GitHub
stays the store underneath (`steering/README.md` documents the shapes and labels the nightly
producer reads): remarks, tickets and tasks are issues, the load dial is `steering/config.json`,
a night's work is a pull request. The app has no database: every list is read from GitHub on
request, kept in memory for about 30 s; **Refresh** in the header reads it all again.

This folder is a protected path (`tools/guard-paths.mjs`): it holds David's GitHub token at
runtime, so the nightly agents cannot change it.

## Run it

```bash
pnpm install
```

```bash
STEERING_GITHUB_TOKEN=github_pat_… pnpm --filter @iot/steering dev
```

Then open <http://localhost:5180>. `dev` builds the page once and starts the server; without a
token it starts in **demo mode** (below). For hot reload while changing the page, run `dev` in one
terminal and `pnpm --filter @iot/steering dev:ui` in another, and open <http://localhost:5181>
(Vite forwards `/api` to the server).

For a built copy: `pnpm --filter @iot/steering build`, then `pnpm --filter @iot/steering start`
(`node dist/server/main.js`).

### Environment

Read once, when the server starts.

| Variable | Default | What |
| --- | --- | --- |
| `STEERING_GITHUB_TOKEN` | none | David's fine-grained token (below). Without it: demo mode. It is read once and removed from the process's environment; it never reaches the page, a log line or an error message. |
| `STEERING_REPO` | `KingDaveII/islands-of-the-one` | The repo, `owner/name`. |
| `STEERING_HOST` | `127.0.0.1` | The address the server binds to. Keep it on localhost: slice 1 has no login. |
| `STEERING_ALLOW_REMOTE` | unset | The server has no login and holds a write token, so **with a token it refuses to start** when `STEERING_HOST` is not a loopback address (`127.x.x.x`, `::1`, `localhost`). Set it to `1` only when something in front guards it (slice 3: WireGuard and Caddy basic auth). The demo, which holds no token, binds anywhere. |
| `STEERING_PORT` | `5180` | The port. |
| `STEERING_ALLOWED_HOSTS` | none | Host names the server answers to besides `localhost`, `127.0.0.1` and `[::1]`, comma-separated (for slice 3's name behind WireGuard). Any other `Host` gets 421, so a web page that rebinds its own name to 127.0.0.1 cannot reach the app. |

### The token

On GitHub: Settings → Developer settings → Personal access tokens → **Fine-grained tokens** →
Generate new token.

- **Resource owner:** KingDaveII. **Expiration:** your choice (90 days is a fair rhythm).
- **Repository access:** Only select repositories → `islands-of-the-one`.
- **Repository permissions:**
  - **Issues:** Read and write (remarks, tickets, comments, labels, closing).
  - **Pull requests:** Read and write (slice 1 only reads the nightly PR; slice 2 merges it).
  - **Contents:** Read and write (slice 1 only reads `steering/config.json`, the commits and the
    reports; slice 2 writes the config).
  - **Checks:** Read-only, optional: the Nights tab shows the nightly PR's checks with it, "checks
    unknown" without.
  - Metadata: Read-only (GitHub adds it).

Keep it in your password manager or a local, untracked env file; never in the repo.

### Demo mode

Without a token the server reads and writes an in-memory set of fixtures (a few commits, remarks,
tickets, tasks in every column, a nightly PR, a config and a report) and says so in the page's
header. What you send changes only that memory, and a restart resets it. The tests use it too.

## The tabs

The header on every page: the repo, the build picked on the Comments tab, a badge with the number
of unanswered tickets on **Needs you**, and **Refresh**.

- **Comments.** Pick the build you played (the recent commits on `main`, newest first; the choice
  is remembered in the browser). Write freely in the large box, any number of things; route parts
  in the text ("About the art, …") or with the optional area chips (dev, art, design, lore, ops)
  and the optional Where line. Kind, How bad and Scope are sent as `auto` unless set under
  Options. **Send** files an issue in exactly the playtest form's shape (labels `steer:remark`,
  `triage:new`). The draft stays in the browser until a send succeeds. Below, your remarks, newest
  first, with their build and state (not read yet, read, planned, absorbed) and, once read, the
  producer's comment: the points and what became of each, its issue numbers linking to the Board.
- **Needs you.** The open tickets (`ask:david`), oldest first: the ask in large type, the context,
  the issues it blocks. Write an answer and **Send** (a comment); for an action, **Done** posts
  "done" with your note, if any. An answered ticket moves below the others, shows your answer and
  "waiting for the next night". **Drop** closes a ticket without an answer, after a confirm; what
  it blocked stays blocked.
- **Board.** The open tasks (not remarks, not tickets) and those closed in the last 14 days, in
  columns from their labels, first match wins: Needs you (`blocked:human`), Tonight
  (`agent:claimed`), To verify (`done`), Ready (`agent:ready`), Backlog, Closed. Filter by role.
  Open a card for its body and comments, and act on it: **Approve for the nights** (adds
  `agent:ready`), **Take back** (removes it); on a To verify card **Verified** (closes it) or
  **Not fixed** (removes `done`, adds `agent:ready`, and posts your one line, with the build you
  picked). On a phone the columns stack.
- **Nights** (read-only). Tonight's settings: `steering/config.json` on `main`, resolved by
  `scripts/steer-resolve.mjs` itself (preset, tasks, minutes, roles, the PixelLab cap and floor,
  pins); the cloud environment's hard ceilings may lower them further. The newest report in
  `docs/reports/`, and the open nightly PR with its checks and a link.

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

## The code

| File | What |
| --- | --- |
| `src/server/github.ts` | The only module that talks to GitHub: the `GitHub` interface and its REST implementation (`fetch`, a token *provider*, so a GitHub App can replace the token). |
| `src/server/bodies.ts` | The remark's and the ticket's bodies: builders, parsers, the signature line. Tested against the examples in `steering/README.md`. |
| `src/server/rules.ts` | Trust, the issue kinds, the board's column, the answered-ticket rule, the newest report. |
| `src/server/markdown.ts` | The sanitizing markdown renderer. |
| `src/server/views.ts` | What each tab shows, read from GitHub. |
| `src/server/app.ts` | The Fastify server: the API, the checks on every request, the built page. |
| `src/server/fixtures.ts` | The in-memory GitHub of demo mode and the tests. |
| `src/client/` | The page (Preact, no other runtime dependency). |
| `test/` | Unit tests, API tests against the in-memory GitHub and a local fake of GitHub's REST API, the token-leak test, and a browser test (`playwright-core`, demo mode; `CHROME_PATH` picks the browser). |

## Later slices

- **Slice 2:** the Nights tab's controls (preset, a one-night override, skip, roles, pins, the
  PixelLab cap and the live balance; writes `steering/config.json`), merge or close the nightly
  PR, "extra session now", pin from the Board.
- **Slice 3:** the Book tab (`docs/design-book/` and `docs/design-system/` rendered at the picked
  build's commit, with "comment on this section"); then the app runs on the VPS behind WireGuard
  and Caddy basic auth, and a GitHub App replaces the token.
