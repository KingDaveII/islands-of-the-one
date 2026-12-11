# Deploying

Staging runs on a single VPS as a Docker Compose stack behind Caddy. Every push to `main` that passes
CI is built, pushed to GHCR and deployed automatically. Production is not set up yet.

```
            ┌──────────────────────── VPS: /opt/islands (compose project "islands") ────────────────────────┐
 browser ──▶│ caddy :80/:443(+udp)                                                                        │
            │   $STAGING_DOMAIN ──┬──▶ /api/*, /matchmake/*, /health, WebSockets ──▶ server :2567 ──▶ postgres │
            │                     └──▶ everything else ──────────────────────────▶ client :80 (nginx)        │
            │   steer.$STAGING_DOMAIN ──▶ everything ───────────────────────────────▶ steering :5180        │
            │ backup: nightly pg_dump 03:00 UTC, 7 days kept                                              │
            └──────────────────────────────────────────────────────────────────────────────────────────────┘
```

Client and server share one origin (`https://$STAGING_DOMAIN`), so the deployed client connects to
`wss://<same host>` and no CORS is involved. (The server only adds CORS headers when
`NODE_ENV` is not `production`, for local dev where Vite and the server are on different ports.)

The account API (`/api/*`, [`design/accounts.md`](design/accounts.md)) relies on that one origin:
its session cookie is same-origin, and mutating routes refuse an `Origin` that doesn't match the
`Host` Caddy passes through unchanged. With `NODE_ENV=production` the server marks the cookie
`Secure` and trusts `X-Forwarded-For` from private-range peers (Caddy on the compose network; the
server publishes no port) for the per-IP login/register rate limits; `TRUST_PROXY` overrides that.
Accounts need no secrets: sessions are random tokens stored hashed, passwords are argon2id hashes.

## Files

| File                                   | Purpose                                                                          |
| -------------------------------------- | -------------------------------------------------------------------------------- |
| `docker/compose.staging.yml`           | caddy, client, server, steering, postgres 16 (named volume), backup              |
| `docker/Caddyfile`                     | two sites, `{$STAGING_DOMAIN}` and `steer.{$STAGING_DOMAIN}`, with automatic HTTPS and the routing above |
| `docker/deploy.sh`                     | runs on the VPS: `pull` + `up -d` (`--login`, `--no-pull`, `--status`, `--logs`, `--steering-health`, `--restart-steering`) |
| `.github/workflows/deploy-staging.yml` | build + push images, upload the files above, deploy, wait for `/health`          |
| `.github/workflows/release.yml`        | on a published release, retag that commit's images as `vX.Y.Z` and `latest`      |

## Images

| Image                                          | Tags                                               |
| ---------------------------------------------- | -------------------------------------------------- |
| `ghcr.io/kingdaveii/islands-of-the-one-server` | `<full commit sha>`, `staging`, `vX.Y.Z`, `latest` |
| `ghcr.io/kingdaveii/islands-of-the-one-client` | same                                               |
| `ghcr.io/kingdaveii/islands-of-the-one-steering` | `<full commit sha>`, `staging` (not released: it is David's tool, not part of the game) |

Staging always runs a pinned SHA (`IMAGE_TAG` in `/opt/islands/deploy.env`); `staging` is a moving
pointer for humans. `/health` returns `{"status":"ok","version":"<sha>",...}`, which the deploy job
checks before it reports success. Images are built for `linux/amd64`.

The client shows its build bottom right of the start and account screens, `build <sha7> · <UTC date>`
(`build dev` in `pnpm dev`), from the `APP_VERSION` and `BUILD_TIME` arguments the workflow passes to the
client image, plus ` · server <sha7>` when `/health` names another build: after a deploy the label
should show the new SHA alone, and a `server` part means the two images are out of step.

## Server prerequisites (one-time)

- Docker Engine with the Compose v2 plugin (≥ 2.17, for multiple `--env-file`s).
- A `deploy` user in the `docker` group. Its SSH key may be restricted (`restrict`/`no-pty`, …):
  the workflow only uses `scp` and non-interactive `ssh host 'command'`.
- SSH on a non-default port, reachable from GitHub-hosted runners.
- `/opt/islands` owned by `deploy`, containing `.env` with `POSTGRES_PASSWORD=...` (`chmod 600`),
  and, for the steering app, `STEERING_GITHUB_TOKEN`, `STEERING_PASSWORD_HASH_B64` and the three
  optional lines for PixelLab and the sessions' trigger ([The steering app](#the-steering-app)). The workflow never writes or reads this file; keep it out
  of git.
- Ports 80/tcp, 443/tcp and 443/udp free for Caddy (nothing else in this stack publishes ports;
  Postgres is only reachable on the compose network).
- `STAGING_DOMAIN` and `steer.$STAGING_DOMAIN` resolve to the VPS (an `<ip>.sslip.io` name does
  this automatically for both; with a domain of your own, add a DNS record for the `steer.` name).

The VPS also runs unrelated containers. This stack uses the compose project name `islands`, sets no
`container_name`s and only touches its own volumes (`islands_pgdata`, `islands_pgbackups`,
`islands_caddy_data`, `islands_caddy_config`). `deploy.sh` runs `docker image prune -f`, which only
removes dangling images.

## GitHub configuration

Environment **`staging`** (Settings → Environments):

| Kind     | Name                 | Value                                                                    |
| -------- | -------------------- | ------------------------------------------------------------------------ |
| secret   | `STAGING_DOMAIN`     | e.g. `203-0-113-7.sslip.io`                                              |
| secret   | `DEPLOY_HOST`        | SSH host (the staging domain, or the VPS address)                        |
| variable | `DEPLOY_USER`        | `deploy`                                                                 |
| secret   | `DEPLOY_PORT`        | SSH port                                                                 |
| secret   | `DEPLOY_SSH_KEY`     | private key (OpenSSH format) for `DEPLOY_USER`                           |
| secret   | `DEPLOY_KNOWN_HOSTS` | `ssh-keyscan -p <port> <host>` output; strict host checking is always on |

**Once the repo is public, so are its Actions logs.** The staging domain names the VPS address
(sslip.io), so `STAGING_DOMAIN` and `DEPLOY_HOST` are secrets: GitHub masks them wherever they show
up in a log, and the workflow keeps them out of step names, `echo`s and the environment URL. A secret masks only its exact text, so "Configure SSH" also masks the addresses both names resolve to: ssh prints the bare address when a connection drops. Never
add them as variables, which anyone can read. `deploy.env` carries the domain to the VPS for Caddy
but is never printed. On a failed deploy the Diagnostics step shows `compose ps` only: server and
Caddy logs contain visitors' IP addresses, so read them on the VPS (`deploy.sh --logs`).

`DEPLOY_USER` is a variable because a secret's value is masked everywhere in the logs, which turned
every "deploy" into `***`; a secret of the same name still works as a fallback. The "Configure SSH"
step logs whether the SSH host is the staging domain, without printing either.

No registry PAT is needed: workflows push with `GITHUB_TOKEN` (`packages: write`), and the deploy job
passes the same short-lived token to `deploy.sh --login` over stdin; `deploy.sh` logs the VPS into
`ghcr.io`, pulls, and logs out again when it exits. The packages stay private and are linked to this
repository.

## Deploy flow

1. `CI` passes on a push to `main` → `Deploy staging` starts (`workflow_run`).
2. Build the three images (server, client, steering), push `:<sha>` and `:staging`.
3. Write `deploy.env` (`SERVER_IMAGE`, `CLIENT_IMAGE`, `STEERING_IMAGE`, `IMAGE_TAG=<sha>`,
   `STEERING_TAG=<sha>`, `STAGING_DOMAIN`) and `scp` it with `compose.staging.yml`, `Caddyfile` and
   `deploy.sh` to `/opt/islands`.
4. `deploy.sh --login <actor>` in one SSH session, token on stdin: it takes `/opt/islands/.deploy.lock`,
   logs in to `ghcr.io`, runs `compose pull` and `compose up -d --remove-orphans`, and logs out on exit.
   The server applies pending migrations on start.
5. Poll `https://$STAGING_DOMAIN/health` for up to 5 minutes until it reports `ok` **and** the new
   SHA; otherwise the job fails and prints `compose ps`.
6. Ask the steering container's health route from inside it (`deploy.sh --steering-health` over
   SSH, up to a minute). The job fails only if it does not answer at all; any mode passes,
   `unconfigured` included (with a notice), and another build than the new SHA is a warning. Then
   poll `https://steer.$STAGING_DOMAIN/api/health` for up to 2 minutes; no answer there (the name's
   certificate or DNS) is a warning, not a failure. Nothing prints the name or a URL; "Configure
   SSH" also masks the addresses the `steer.` name resolves to.

Deploys are serialized (`concurrency: deploy-staging`).

**Dropped connections.** The upload (step 3) and the start (step 4) are retried when `scp`/`ssh`
reports a connection failure (exit 255): up to 3 retries, 5, 10 and 20 s apart, each logged as a
warning on the run. Any other failure, such as a failed `compose pull`, fails the job at once. A
retried start waits on `.deploy.lock` (up to 10 minutes) if the dropped session's `deploy.sh` is
still running on the VPS, so two starts never overlap. The VPS needs `flock` (util-linux).

## Rolling back

**Preferred — re-deploy an earlier build:** Actions → **Deploy staging** → _Run workflow_ on `main`,
and set `sha` to the full commit SHA to roll back to (any commit on `main` that was deployed before;
see the workflow history or `git log`). This skips the build, checks the `:<sha>` images exist,
moves `:staging` to them, deploys and waits for `/health` to report that SHA. Compose/Caddy config
comes from current `main`; only the images change. The steering image is checked too, but a commit
from before the steering app has none: then the job warns, the steering service keeps the image
it runs (`STEERING_TAG=staging`), and the game still rolls back.

**From the VPS (GitHub unavailable):** images of recent deploys are still on the host.

```sh
cd /opt/islands
docker images 'ghcr.io/kingdaveii/islands-of-the-one-server'   # pick a SHA that is present
sed -i 's/^IMAGE_TAG=.*/IMAGE_TAG=<sha>/' deploy.env   # STEERING_TAG stays: the steering app keeps its image
./deploy.sh --no-pull
curl -fsS https://$(grep ^STAGING_DOMAIN= deploy.env | cut -d= -f2)/health
```

The next push to `main` deploys forward again.

**Database:** rolling back code does not roll back migrations. Migrations should stay backward
compatible with the previous release (expand → migrate → contract). If data must be restored, use a
backup.

## The steering app

David's control panel (`apps/steering`, [its README](../apps/steering/README.md)) runs as the
`steering` service on a host name of its own, **`steer.$STAGING_DOMAIN`**, at its root (the second
site in the Caddyfile). Its own origin is the point: a script on a game page (an XSS in the game)
cannot use David's session there. The browser treats it as another origin, so the page cannot read
the app's answers (no CORS headers, `Cross-Origin-Resource-Policy: same-origin`), every write needs
the app's own `Origin`, the app answers only to its own name (the game's gets 421), and the session
cookie is `__Host-steering`: host-only, `Secure`, `Path=/`, never sent to the game's name and not
settable from it. It has a login of its own: one password, David's. What it needs from the VPS is
these optional lines in `/opt/islands/.env`:

| Line                           | What                                                                                     |
| ------------------------------ | ---------------------------------------------------------------------------------------- |
| `STEERING_PASSWORD_HASH_B64=…` | The login's password as an argon2id hash, base64url (printed by the CLI below).          |
| `STEERING_GITHUB_TOKEN=…`      | David's fine-grained token ([the permissions](../apps/steering/README.md#the-token)).    |
| `STEERING_PIXELLAB_TOKEN=…`    | PixelLab's API token: the app shows the balance (without it, "balance unknown").         |
| `STEERING_FIRE_URL=…`          | The producer's scheduled task's fire URL (`https://api.anthropic.com/v1/claude_code/…`). |
| `STEERING_FIRE_TOKEN=…`        | That task's fire token. With both fire lines the app starts the sessions (below).        |
| `STEERING_FIRE_URL_FABLE=…`    | A second scheduled task's fire URL, the one set to Fable (see "A session on another model"). |
| `STEERING_FIRE_TOKEN_FABLE=…`  | That task's fire token. The same pair exists for `_OPUS`, `_SONNET` and `_HAIKU`.        |
| `STEERING_ANTHROPIC_KEY=…`     | A Claude API key: the chat beside a ticket (see "The chat"). Without it, no chat.        |
| `STEERING_CHAT_MODELS=…`       | Optional: the chat's models, the first the default (`claude-sonnet-5-5,claude-opus-5-5`). |
| `STEERING_CHAT_MONTHLY_TOKENS=…` | Optional: the chat's token budget for a month (default 20000000; a restart resets the count). |

**The game never goes down because of it.** Every line defaults to empty (never `:?`), Caddy does not
depend on the service, and it is capped at 256 MB and half a CPU. Without the password hash it serves
only a "Steering is not configured" page (and its health route): no demo, no token. With the hash but
no token it serves the login and then the demo data, marked as demo. If the container is down, Caddy
answers 502 on the `steer.` name only. Caddy obtains and renews each site's certificate on its own,
in the background: if the `steer.` name's certificate cannot be issued (DNS missing, a Let's Encrypt
rate limit), Caddy logs it and retries while the game's site keeps serving. That was checked with a
local ACME CA, including a Caddy restart. The deploy then only warns.

The compose service sets the rest: `STEERING_BASE_PATH=/`, `STEERING_HOST=0.0.0.0`,
`STEERING_ALLOWED_HOSTS=steer.$STAGING_DOMAIN` (any other `Host`, the game's included, gets 421)
and `STEERING_TRUST_PROXY=uniquelocal` (the login limits take the visitor's address from Caddy's
`X-Forwarded-For`, trusted only from the compose network; the service publishes no port). Its logs
carry no address, cookie, password, hash or token. Like the game's, the name is never printed by a
workflow: it contains the masked domain.

**The app starts the sessions.** With both fire lines (and the hash and the token: never in demo
mode) the app's scheduler is on: at each session's time on the calendar in `steering/config.json`
it claims the session by creating the branch `claude/session-<id>` and starts the scheduled task
through that trigger (`steering/README.md` → Who starts a session). Without them the scheduler is
off, nothing starts, and the Calendar tab carries the line "The app cannot start sessions: the
trigger is not set." The health route says which: `"scheduler": "on"` or `"off"`
(`deploy.sh --steering-health`). The scheduler runs inside the one steering container, so a
session is started only while that container is up: a slot missed by more than ten minutes is
skipped, never run late. Its log lines carry a session's id and what was decided, never a token or
an address.

**Allow auto-merge must be on** (Settings → General → Pull Requests → "Allow auto-merge"). The
Calendar tab changes `steering/config.json` through a PR on a `steer/config-…` branch and turns on
auto-merge, so it lands once the required checks on `main` pass. With the setting off the tab says
"Allow auto-merge is off in the repository settings" and leaves the PR open for a hand merge. The
change waits only for the checks the branch rule requires: with none required GitHub reports the PR
as ready at once and the app merges it straight away. "Automatically delete head branches" is not
needed: the app deletes its own branches after the merge.

### David's steps

1. On your machine, in the repo, make the password line. Choose a long password from your password
   manager (12 characters at least); the CLI asks twice without echoing and prints one line:

   ```bash
   pnpm --filter @iot/steering hash-password
   ```

2. On the VPS, add the printed line and your token to `/opt/islands/.env` (it is `chmod 600` and
   never committed):

   ```bash
   cd /opt/islands
   ```

   ```bash
   nano .env
   ```

   ```text
   STEERING_PASSWORD_HASH_B64=<the printed value>
   STEERING_GITHUB_TOKEN=github_pat_…
   ```

   For the PixelLab meter, and so that the app starts the sessions, also (the fire URL and token
   are shown once, when you add an API trigger to the producer's scheduled task at
   claude.ai/code/routines):

   ```text
   STEERING_PIXELLAB_TOKEN=…
   STEERING_FIRE_URL=https://api.anthropic.com/v1/claude_code/routines/trig_…/fire
   STEERING_FIRE_TOKEN=sk-ant-oat01-…
   ```

   ```bash
   chmod 600 .env
   ```

3. On GitHub, turn on Settings → General → Pull Requests → **Allow auto-merge** (the Calendar tab's
   changes land through it). Merge the PR; staging deploys. Open `https://steer.<the staging address>/` and log in. (If you
   added the lines after the deploy, restart the service first, as in step 4. On the first deploy
   Caddy needs a moment for the new name's certificate.)

4. To change the password or a token later: edit `.env` as in step 2, then recreate only that
   service (it re-reads `.env`; the game is not touched). As the `deploy` user:

   ```bash
   bash /opt/islands/deploy.sh --restart-steering
   ```

   which runs `docker compose -f compose.staging.yml --env-file .env --env-file deploy.env up -d
   --no-deps --force-recreate steering`. A restart logs you out everywhere.

### Switching over to the calendar (once, with the calendar slice)

Until this slice the scheduled task started itself at 02:07. From it on, the app starts every
session. In this order:

1. On the VPS, add the two trigger lines (`STEERING_FIRE_URL`, `STEERING_FIRE_TOKEN`) to
   `/opt/islands/.env` if they are not there yet (step 2 above), and restart the service (step 4).
2. Merge the calendar slice's PR; staging deploys.
3. Open the app's Calendar tab and check that it does **not** carry the line "The app cannot start
   sessions: the trigger is not set." (or run `bash /opt/islands/deploy.sh --steering-health` and
   look for `"scheduler":"on"`).
4. **Then** switch off the 02:07 timer of the scheduled task in Claude Code
   (claude.ai/code/routines: remove its schedule). Keep the task itself and its API trigger: the
   app starts it through that.

Do step 4 soon after step 3, and before the next 02:07. A timer run that finds no claimed branch
writes one line and stops, so most of the time the two are harmless together. But if the timer
fires just after the app claimed a session at the same minute, both runs can find the branch
without a PR and work on it at once. The scheduled task's own prompt does not change.

### A session on another model

The task's API trigger cannot choose a model: the model is a setting of the scheduled task. So a
session whose **producer** should run on another model needs a scheduled task of its own for that
model. (A role agent's model needs nothing here: the producer passes it along.) Once per model,
for Fable:

1. In Claude Code (claude.ai/code/routines) create a second scheduled task: the same repository,
   the same environment and the same one-line prompt as the producer's task, **no schedule**, and
   the model set to Fable in the prompt box's model selector. Give it a name that says so.
2. Add an **API trigger** to it. Its fire URL and token are shown once.
3. On the VPS, add the two lines to `/opt/islands/.env` (as in step 2 above; never anywhere else):

   ```text
   STEERING_FIRE_URL_FABLE=https://api.anthropic.com/v1/claude_code/routines/trig_…/fire
   STEERING_FIRE_TOKEN_FABLE=sk-ant-oat01-…
   ```

4. Restart the service: `bash /opt/islands/deploy.sh --restart-steering`.
5. In the app, Calendar → a session → Options → Models, set the producer to fable. The session
   must not say "no task for this model".

The first pair (`STEERING_FIRE_URL`, `STEERING_FIRE_TOKEN`) stays the task for every session that
names no producer model. For another model use its name in capitals (`_OPUS`, `_SONNET`,
`_HAIKU`; the compose file passes these four). A session that asks for a model with no task is
never started on another one: the calendar marks it at once and skips it at its time. The app
cannot see how much usage a model has left; some plans need usage credits for Fable.

To check it: `bash /opt/islands/deploy.sh --status` (the `steering` row),
`bash /opt/islands/deploy.sh --steering-health` (its health, asked inside the container) and
`bash /opt/islands/deploy.sh --logs` (its log says "not configured" with the reason, or "login
required"; Caddy's says whether the `steer.` certificate was obtained). To take it offline without touching the game: remove the hash line and restart it.

### The chat

The steering app can open a chat beside a ticket (its README → The chat). The chat calls the
Claude API with a key of its own. **The API is billed apart from the Claude subscription**: it has
its own account (the Claude Console), and what the chat uses is paid there, per token.

1. Sign in at the Claude Console (console.anthropic.com). Under Billing, add a payment method or
   buy credits.
2. Under Limits, set a **monthly spend limit** (on the organization, or on a workspace made for
   the app). The app counts its own tokens against `STEERING_CHAT_MONTHLY_TOKENS`, but only in
   memory: a restart (every deploy is one) resets the count, so the limit in the Console is the
   one that holds.
3. Under API keys, create a key named for the app. It is shown once.
4. On the VPS, add the line to `/opt/islands/.env` and restart the service:

   ```text
   STEERING_ANTHROPIC_KEY=sk-ant-…
   ```

   ```bash
   bash /opt/islands/deploy.sh --restart-steering
   ```

5. Open the app: a ticket on Needs you now has **Start chat**. The service's log says "the chat:
   on" at start, and never the key.

To take the chat away, remove the line and restart the service. A deploy or a restart ends every
open chat (they live in memory only); a record that was posted stays on its ticket.

## Backups

The `backup` service writes `game-<UTC timestamp>.dump` (`pg_dump --format=custom`) to the
`islands_pgbackups` volume every night at 03:00 UTC and deletes dumps older than 7 days.

```sh
cd /opt/islands
c() { docker compose -f compose.staging.yml --env-file .env --env-file deploy.env "$@"; }
c exec backup ls -l /backups                                   # list
c exec backup sh -c 'pg_dump -Fc -f /backups/game-manual.dump'  # take one now
c stop server                                                   # restore:
c exec backup pg_restore --clean --if-exists --no-owner -d game /backups/<file>.dump
c start server
# copy off the host:
c cp backup:/backups/<file>.dump ./
```

## Releases

Publishing a GitHub release with tag `vX.Y.Z` on a commit from `main` retags that commit's images as
`vX.Y.Z` and `latest` (no rebuild). The release fails if the commit was never built by
`Deploy staging`. Nothing is deployed to production yet.
