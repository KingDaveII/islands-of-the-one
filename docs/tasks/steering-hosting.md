# Task: the steering app gets a login and is hosted with the game

Slice 1 (`docs/tasks/steering-app.md`, PR #176) runs on David's machine. David wants it hosted
together with the game on staging, behind a login on the app's own page, so he can use it from any
device. This task adds the login and the hosting. Start from the latest `main` with #176 merged
(merge `main` into this branch first). Read `docs/DEPLOY.md`, `docker/compose.staging.yml`,
`docker/Caddyfile` and `.github/workflows/deploy-staging.yml` before changing anything.

This branch (`steering-hosting`) is not `claude/…`: it changes protected paths (`apps/steering/`,
`docker/`, `.github/`, `docs/DEPLOY.md`).

## 1. Login (one user: David)

- A login page with one password field. No username, no sign-up, no reset flow.
- The password is never stored: the server holds only an **argon2id hash** from the environment
  (use the same argon2 library and parameters as the game server's accounts). Compose's env files
  expand `$`, and an argon2 hash is full of them, so the variable carries the hash **base64url
  encoded**: `STEERING_PASSWORD_HASH_B64`.
- A small CLI, `pnpm --filter @iot/steering hash-password`, asks for the password twice without
  echoing it and prints the line to paste into the server's env file. It refuses passwords shorter
  than 12 characters.
- A successful login sets a session cookie: random 256-bit token, kept **hashed** in memory on the
  server, `HttpOnly`, `Secure` (always, except on a loopback host), `SameSite=Strict`, `Path` = the
  app's base path, 30 days, sliding. A restart logs David out; that is fine. "Log out" in the
  header clears it. At most 5 live sessions; the oldest is dropped.
- **Every** route except the login page, its POST and its static assets needs a valid session:
  API routes answer 401 JSON, pages redirect to the login. Test that no API route answers without
  one (walk the route table in the test, so a new route cannot be forgotten).
- **Brute force:** failed logins are limited per client address and globally (for example 5
  failures per 15 minutes per address, 30 per hour in all), with a constant-time compare and the
  same answer and timing for every failure. Behind Caddy the client address comes from the proxy
  header, trusted only from the proxy. Never log the password, the hash, the cookie or the address
  (the repo's rules forbid printing visitors' addresses).
- The existing checks stay: JSON body and same-origin `Origin` on every write, the `Host`
  allow-list, the strict Content-Security-Policy. Add `X-Robots-Tag: noindex` and
  `Cache-Control: no-store` on everything.
- **Start-up rules** (replace slice 1's `STEERING_ALLOW_REMOTE`):
  - no password hash, loopback host: as today (local use, no login);
  - no password hash, any other host: refuse to start;
  - password hash set: login required everywhere, any host allowed.
  - a token without a password hash on a non-loopback host must be impossible.

## 2. A base path

The app is served on the game's origin under **`/steer/`** (pages, assets and its API at
`/steer/api/…`; the game owns `/api/`). `STEERING_BASE_PATH` (default `/`) sets it for the server
and the client build. Nothing in the app may assume it sits at the root. Test both `/` and
`/steer/`.

## 3. The image and the stack

- `apps/steering/Dockerfile`, in the style of the two existing ones (multi-stage, non-root user,
  only the built output and production dependencies in the final image). Add it to
  `PROTECTED_LIST` beside the other two Dockerfiles; `apps/steering/` already covers it, so only
  the lists in the docs need the wording.
- `docker/compose.staging.yml`: a `steering` service from `${STEERING_IMAGE}:${IMAGE_TAG}`, no host
  port, the same logging block. Its environment: `STEERING_GITHUB_TOKEN`,
  `STEERING_PASSWORD_HASH_B64`, `STEERING_BASE_PATH=/steer/`, `STEERING_HOST=0.0.0.0`,
  `STEERING_ALLOWED_HOSTS=${STAGING_DOMAIN}`.
- **The game must never go down because of this service.** The two secrets are read from
  `/opt/islands/.env` with empty defaults (`${STEERING_GITHUB_TOKEN:-}`), never `:?`. With no
  password hash the container stays up and serves one page saying the app is not configured
  (it must not crash-loop and must not serve the demo publicly); with a hash but no token it
  serves the login and then the demo data, marked as demo. `caddy` does not `depends_on` it.
- `docker/Caddyfile`: route `/steer` and `/steer/*` to `steering:5180`, before the client's
  catch-all, keeping the Host header. If the service is down Caddy answers 502 for that path only.
- `.github/workflows/deploy-staging.yml`: build and push the third image with the other two (the
  matrix), write `STEERING_IMAGE` into `deploy.env`, include it in the rollback path's image
  checks. `ci.yml`'s `docker images` job builds it too. Keep every rule in CLAUDE.md → Public
  repo: nothing prints the domain or an address.
- `docker/deploy.sh`: whatever it does per service (pull, logs, health) covers the new one.

## 4. Health and the smoke test

- `GET /steer/api/health` answers without a session: `{ ok, mode: "live" | "demo" | "unconfigured" }`
  and nothing else (no repo name, no version details beyond the commit the image was built from).
- The deploy's health check also asks for it, and fails the deploy only if the container is not
  answering at all; `unconfigured` is a pass.
- The game's `pnpm test:e2e:smoke` is unaffected. Add a browser test for the login: wrong password,
  right password, a protected page without a session, log out.

## 5. Docs

- `docs/DEPLOY.md`: the new service, the route, and **David's steps on the VPS** (below), written
  as commands.
- `apps/steering/README.md`: local use, hosted use, the CLI, the start-up rules.
- `CLAUDE.md`, `docs/design-book/engineering.md`, one decision-log row in `workstreams.md`.
- In the PR description: what you could not test without the VPS, and David's steps.

## David's steps (put them in the PR description and DEPLOY.md)

1. On his machine: `pnpm --filter @iot/steering hash-password`, choose a long password from his
   password manager, copy the printed line.
2. On the VPS, add two lines to `/opt/islands/.env` (it is `chmod 600`, never committed):
   `STEERING_GITHUB_TOKEN=…` and the printed `STEERING_PASSWORD_HASH_B64=…` line.
3. Merge the PR; staging deploys. Open `https://<the staging address>/steer/` and log in.
4. To change the password or the token later: edit `.env` and restart only that service (give the
   exact command).

## Not in this task

The Nights controls, merging the nightly PR, "extra session now" (slice 2); the Book tab; the new
look (a separate task restyles the app to the design on the canvas); a GitHub App in place of the
token.
