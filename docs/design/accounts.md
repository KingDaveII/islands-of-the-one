# Accounts, sessions and the Kindled

Username + password accounts, one Kindled per account, self-hosted (no outside auth service, no
email). The holding talks to the server over the HTTP JSON API below; Colyseus rooms stay for shared
spaces.

## The API

Every route, request and response body, guard and error code lives in
[`packages/shared/src/api.ts`](../../packages/shared/src/api.ts); the rules in
[`accounts.ts`](../../packages/shared/src/accounts.ts) next to it. Apps never spell a route or error
code. Routes are under `/api` (Caddy routes it to the server in staging; Vite proxies it in dev).

| Route                      | Body                                                 | Answer                                                                                                       |
| -------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `POST /api/register`       | `{ username, password }`                             | `201` `MeResponse` + cookie · `400` invalid-username/-password · `409` taken                                 |
| `POST /api/login`          | `{ username, password }`                             | `200` `MeResponse` + cookie · `401` wrong-credentials                                                        |
| `POST /api/logout`         | `{}`                                                 | `204`, the session row deleted, the cookie cleared                                                           |
| `GET /api/me`              |                                                      | `200` `{ account, kindled \| null }` · `401` not-signed-in                                                   |
| `POST /api/kindled`        | `{ name, remembrance, clayTone? }` (needs a session) | `201` `{ kindled }` · `400` name-refused/bad-request · `409` kindled-exists                                  |
| `GET /api/inventory`       |                                                      | `200` `{ purse, pack, store, baskets }` · `401` not-signed-in · `404` no-kindled ([inventory](inventory.md)) |
| `POST /api/inventory/move` | `{ itemId, from, to, quantity }` (needs a session)   | `200` the new inventory · `400`/`409` ([inventory](inventory.md))                                            |
| `GET /api/holding` and `POST /api/holding/*` | ([holding](holding.md) §5)         | the holding, settled (the inventory routes settle it first too, §13)                                        |
| `POST /api/writ/name`      | `{ name }` (needs a session)                         | `200` the holding · `400` name-refused · `409` already-named ([holding](holding.md) §9)                     |
| `POST /api/writ/feed`      | `{ itemId, count }` or `{ fill: true }`              | `200` the holding · `400` not-sparkglass · `409` unnamed / insufficient / full / too-much ([holding](holding.md) §9) |
| `POST /api/kesh/sliver`    | `{}` (needs a session)                               | `200` the holding · `409` not-due / pack-full ([holding](holding.md) §10)                                   |
| `POST /api/kesh/word`      | `{}` (needs a session)                               | `200` the holding · `409` not-due ([holding](holding.md) §11)                                               |
| `POST /api/kesh/seeds`     | `{}` (needs a session)                               | `200` the holding · `409` not-due / pack-full ([holding](holding.md) §11)                                   |
| `POST /api/plots/name`     | `{ plotId, ground, virtue }` (needs a session)       | `200` the holding · `400` unknown-plot / unknown-word / wrong-slot / no-ground / sentence-refused · `409` unnamed / faded / unchanged / insufficient ([holding](holding.md) §11) |
| `POST /api/plots/sow`      | `{ plotId }` (needs a session)                       | `200` the holding · `400` unknown-plot · `409` unnamed-plot / faded / already-sown / insufficient ([holding](holding.md) §11) |
| `POST /api/plots/build`    | `{ plotId, pieceId, col, row, rotation }` (needs a session) | `200` the holding · `400` unknown-plot / unknown-piece / blocked · `409` unnamed-plot / faded / already-built / needs-line / needs-skill / limit / insufficient ([holding](holding.md) §12) |
| `POST /api/plots/move`     | `{ plotId, pieceId, col, row, rotation }` (needs a session) | `200` the holding · `400` unknown-plot / blocked · `409` unnamed-plot / faded / not-built ([holding](holding.md) §12) |
| `POST /api/plots/take-down` | `{ plotId, pieceId }` (needs a session)             | `200` the holding · `400` unknown-plot · `409` unnamed-plot / faded / not-built / store-full ([holding](holding.md) §12) |
| `POST /api/holding/away/seen` | `{ to }` (ISO 8601; needs a session)             | `204`, the away card dismissed while its `to` still matches ([holding](holding.md) §13)                                |
| `GET /api/pickups`, `POST /api/pickups/take` | `{ pickupId }` for the Take (needs a session) | `200` `{ gone }` · `200` `{ pickupId, itemId, quantity, gone, inventory }` · `404` no-pickup · `409` already-taken / pack-full / stack-limit ([inventory](inventory.md) "Pickups") |
| `POST /api/holding/rack/choose` | `{ weaponId }` (needs a session)               | `200` the holding · `409` not-owned / not-ready ([holding](holding.md) §14)                                            |

Errors are `{ error, message }`: `error` a code from `ApiErrorCode`, `message` the player-facing
line. Every body goes through a shared guard (unknown fields refused), then the validators; malformed
JSON, other content types and bodies over 4 KiB are refused. Answers carry `Cache-Control:
no-store`.

- **A new error code is a breaking wire change.** The client's guard, `isApiErrorBody`, checks `error`
  against the codes it was built with, so a page opened before a deploy reads an answer with a code it
  does not know as no answer at all (`unreachable`, "the server cannot be reached"), not as a refusal:
  its screen takes the path for a server that is away, which for a run's start means playing it
  uncounted ([combat.md](combat.md) §9, #483). So a new code comes with a `PROTOCOL_VERSION` bump, or
  only on a route that no older page calls; until one is worth that, a route answers with a code that
  already exists and the screen reads the case from the request it sent.

- **Same origin only.** Mutating routes (everything but `GET`) need `Content-Type:
application/json` (`415` otherwise) and an `Origin` whose host is the request's `Host` (`403`
  otherwise). A cross-site form or fetch can't log anyone in or out or create anything. Staging serves
  client and API from one origin; the Vite dev proxy keeps the page's `Host` (`changeOrigin: false`).
- **The protocol header.** The client names the protocol it speaks on every call: `x-iot-protocol:
  <PROTOCOL_VERSION>` (`PROTOCOL_HEADER` in `packages/shared/src/protocol.ts`; read with `clientProtocol`, where
  absent or malformed is 0, an older client). The client's guards refuse unknown fields, and a page stays open
  across a deploy, so a field added to an answer would make that page read a good answer as "can't reach the
  server" after the server already acted. A field added to an answer is therefore optional in its type and guard,
  and sent only to a client whose header is at or past the protocol that added it (first use: `lost` on a run
  end's items, `RUN_LOST_PROTOCOL` 10, #342; [inventory.md](inventory.md) "Runs"). The other way round (a new page,
  a server rolled back) the field is missing and the client reads it as its zero. One case is left open on
  purpose: a server rolled back to before #342 answers a repeated end of a run that the new server already
  settled with the stored result as it is, `lost` included, whatever the header says, and a protocol-9 page's
  guard refuses that answer; nothing of value moves (the run was settled once, and the retry changes nothing),
  the page only shows "can't reach the server" for that run. The header is not an identity
  and not trusted for anything else: it only picks which shape of the same answer is sent. Request bodies stay
  as they are: an added request field is still a breaking change.
- **Rate limits** (`@fastify/rate-limit`, per client IP, in memory): login 10 a minute, register 10
  an hour; `429` rate-limited. Behind Caddy the IP comes from `X-Forwarded-For` (see `trustProxy` in
  `apps/server/src/config.ts`).
- **Per-username login throttle** (`apps/server/src/auth/throttle.ts`, in memory): after 10 failed
  logins for one username within 15 minutes, its logins are refused for 15 minutes from any address,
  with the usual "Wrong username or password." (the password isn't even checked while locked, and the
  dummy argon2 verification keeps the timing). The per-IP limit can't stop one account being guessed
  at from many addresses; this can. Unknown usernames count the same way, so the throttle says
  nothing about which exist, and a flood of made-up names can't push a live lock out of memory. A
  success clears the count.

## `GET /health`

The one route outside `/api` (`HEALTH_ROUTE`; Caddy and the dev proxy send it to the server too). No
session, no body, no rate limit. It asks the database one cheap query (`select 1`) on every request
and is ok only while that answers (#362):

| Answer | Body                                                                     | When                                                                    |
| ------ | ------------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| `200`  | `HealthResponse`: `status: "ok"`, `version`, `encounterPicker`, plus `db` and `protocolVersion` | the query answered                               |
| `503`  | `HealthDownResponse`: `{ "status": "error", "db": "postgres" \| "pglite" }`, `cache-control: no-store` | the query failed, or did not answer within 2 s |

- **Nothing leaks.** The 503's body is those two fields and nothing else: no error text, host,
  address or connection string. The reason goes to the server's log only.
- **The timeout** is `HEALTH_DB_TIMEOUT_MS` (2 s, `apps/server/src/health.ts`), below every
  caller's own: the server image's `HEALTHCHECK` (3 s), the deploy job's `curl` (5 s) and the home
  server's uptime check (10 s). A database that hangs reads as a 503 to each, not as their timeout.
- **One query at a time.** While a health query has not settled, later requests wait on that same
  query (each for its own 2 s) and start no other, however often the route is asked.
- **A query that never settles is abandoned.** The pool's timeouts (below) end a health query that
  cannot get a connection (5 s) and one the database is slow to answer (15 s), but not one stuck on
  a half-open connection, which can stay unsettled until the socket's own error. So once a health
  query is three timeouts old (`HEALTH_DB_ABANDON_TIMEOUTS`, 6 s) the next request stops
  waiting on it and starts a fresh one. An abandoned query cannot be cancelled and keeps its
  connection until it settles, so at most three are unsettled at once (`HEALTH_DB_MAX_PINGS`: the
  one waited on and two abandoned). The worst case: a database that hangs costs the route three
  pooled connections (of the pool's 10), one more per 6 s at the fastest; and if three queries in a
  row never settle, `/health` stays 503 until one of them does (the socket's own error).
- **Callers read "HTTP 200 and `status` is `ok`"** and nothing else of a failure: the deploy job
  (`curl -f`, then `status == "ok"` and its SHA in `version`), the image's `HEALTHCHECK` and the
  smoke test (a 2xx), the uptime check (200 and `"status":"ok"` in the body), the client (the
  `isHealthResponse` guard; a 503 reads as "no answer": no server build in the label, no encounter
  picker).
- **Start-up.** The server listens only after its migrations ran (`apps/server/src/main.ts`), so
  until then `/health` gives no answer at all rather than a 503.
- **A dropped connection does not end the server.** The pool (`apps/server/src/db/client.ts`)
  listens for its `error` event, so when Postgres restarts and drops the idle connections the
  process stays up, `/health` answers 503 while Postgres is away and 200 on the first query that
  gets through; no restart of the server is needed. Each lost connection is one line of the
  server's log at level error (`db: an idle connection was lost (<code>)`: the error's code, never
  its text or an address; `DbHandle.logTo`, which `createApp` points at its logger). Where a health query was left stuck when the
  database came back, that first query is the one started after it is abandoned: up to 6 s of 503
  after the stuck query began, then 200 on the next request.

## While the database is away

What a request does when Postgres does not answer (#382). The numbers are constants in
`apps/server/src/db/client.ts`; PGlite (dev, the tests, the smoke) is in the process and has none.

| The database…                                         | A request's query…                                          | After                                  |
| ----------------------------------------------------- | ----------------------------------------------------------- | -------------------------------------- |
| refuses connections (stopped)                         | fails at once                                               | milliseconds                           |
| accepts no connection (hung, starting, unreachable)   | fails with the pool's connect timeout                       | 5 s (`DB_CONNECT_TIMEOUT_MS`)          |
| has every pooled connection busy (10)                 | waits for a free one, then fails the same way               | 5 s                                    |
| runs a statement too long, or leaves it on a lock     | is cancelled by Postgres (`statement_timeout`, SQLSTATE 57014) | 15 s (`DB_STATEMENT_TIMEOUT_MS`)    |
| is gone without closing (a half-open connection)      | fails with the socket's error once TCP keepalive finds out  | about 20 s (`DB_KEEPALIVE_IDLE_MS` 10 s, then 10 probes a second apart) |
| gives a query no answer at all, whatever the reason   | fails at the query deadline, and its connection is closed   | 20 s (`DB_QUERY_DEADLINE_MS`)          |

- **What the client gets.** Every one of these is an ordinary thrown error: the API answers `500`
  `internal`, "Something went wrong." (the error handler in `apps/server/src/api/routes.ts`), which
  the client already shows like any other refusal. The body never carries the error's text, a
  host or an address; the error goes to the server's log. `/health` answers its 503 as above.
  Nothing is retried by the server; the player's next press is the retry.
- **Nothing is half done.** A statement that fails or is cancelled inside a transaction rolls the
  whole transaction back, as after any error, so `inventory.apply` either wrote everything or
  nothing.
- **Why `statement_timeout` and not pg's `query_timeout`.** The client-side `query_timeout` rejects
  the query but leaves it running on its connection; under Drizzle's `transaction` the `rollback`
  that follows times out the same way and is never sent, and the connection goes back to the pool
  inside the open transaction, where the next request's `commit` would also commit the half that
  was reported as failed. `statement_timeout` is the database's own: the statement really ends and
  the rollback goes through (both held by `apps/server/test/db-timeouts.postgres.test.ts`).
  It is sent as a start-up parameter of each connection: fine for the compose Postgres, which the
  server reaches directly, but a transaction-pooling proxy such as PgBouncer refuses a start-up
  parameter it does not know, so putting one in front means setting the timeout there or on the
  database role instead.
- **The query deadline (#468).** Every query on a pooled connection has 20 s for its answer,
  counted in the server (`withQueryDeadline` in `client.ts`). When it passes, the connection is
  closed, never returned: the query fails ("Connection terminated"), Drizzle's `rollback` after it
  is refused without being sent, the pool discards the connection, and the log gets one line at
  level error (`db: a query got no answer in time; its connection was closed`). That is the
  difference from `query_timeout`: a connection that timed out inside a transaction never serves
  another request, so nobody's `commit` can carry its half. Postgres rolls the transaction back
  when it sees the connection close. It is the one timeout that asks nothing of the other side, so
  it covers what the two above cannot: a query whose bytes were never acknowledged (the network
  dropped under it), which keepalive does not see and which otherwise ended minutes later at the
  system's TCP retransmission limit. It is over the statement timeout on purpose (`createDb`
  refuses one that is not): a database that still answers cancels the statement itself and the
  connection lives on. Held by `apps/server/test/db-deadline.postgres.test.ts`, through a relay
  that goes silent without closing.
- **What is left.**
  - A `commit` whose answer never comes fails like any other query, and the server cannot know
    which way it went: the transaction is whole either way (all of it or none), but the request
    that was told `500` may have been done. True of any lost connection; the player's next read
    shows which.
  - The other end of a dropped connection: Postgres keeps that session, and the row locks of its
    open transaction, until its own system notices the peer is gone (it rolls back then, never
    commits). A request that needs one of those rows meanwhile is cancelled at the statement
    timeout. Shortening it is a Postgres setting (`tcp_keepalives_*`,
    `idle_in_transaction_session_timeout`), which is OPERATIONS's to set.
  - The keepalive row above rests on Node's documented behaviour and has no test: a faithful one
    needs packets dropped under an open socket, which takes privileges a CI machine does not
    give. The deadline bounds the same case at 20 s without it, and that is tested.
  - `migrate()`'s own connection has no deadline, like it has no statement timeout.
  - A query object that reports through its own events (a cursor, a stream) gets no deadline:
    `withQueryDeadline` sees the end of a promise or a callback, not of such an object, and a
    deadline it cannot end would close a connection in use. Nothing in the server sends one today
    (Drizzle and `pool.query` use promises and callbacks); whoever adds a cursor gives it a deadline
    of its own, with a test (#483: left as it is, on purpose).
- **Migrations** run on a connection of their own with the connect timeout and no statement timeout
  (`migrate()`), so a long migration is not cancelled, and a server started against a database
  that accepts no connections exits with an error after 5 s instead of waiting.
- **Rooms.** No room reads the database today (the test room has no account); one that does will
  fail the same way and with the same timeouts.

## The session cookie

- `iot_session` (`SESSION_COOKIE`): 32 random bytes, base64url. `HttpOnly`, `SameSite=Lax`,
  `Path=/`, `Max-Age` 30 days, `Secure` when `NODE_ENV=production`.
- The database keeps only its SHA-256 (`sessions.token_hash`), never the token.
- Expiry slides: each use more than a minute after the last pushes `expires_at` (and the cookie's
  `Max-Age`) 30 days out. An expired row is deleted when it is next presented; logging in drops the
  account's expired rows. Logout deletes the row.
- `accountFromCookieHeader(db, header)` (`apps/server/src/auth/sessions.ts`) resolves a raw `Cookie`
  header, for Colyseus `onAuth` (`context.headers.get('cookie')`) when shared spaces need an account.

## Rules

- **Usernames**: 3–20 of `[a-z0-9_-]`, typed in any case, stored lowercase, unique in any case (a
  unique index on `lower(username)`), through the safe-letters filter.
- **Passwords**: 8–128 characters (code points) after NFC normalization; anything else goes.
  Hashed with argon2id (`@node-rs/argon2`, prebuilt binaries; OWASP's baseline: 19 MiB, 2 passes, 1
  lane), the parameters stored in the PHC string so they can be raised without a migration.
- **Logging in** says only "Wrong username or password." whichever part was wrong, and always runs
  one argon2 verification (a dummy hash for an unknown username), so the answer and its timing are
  the same. argon2's comparison is constant-time; sessions are looked up by the token's hash.
- **Typed names** (`validateTypedName`; a Kindled's name, `validateKindledName`, and the island's
  Name, [holding.md](holding.md) §9): NFC, trimmed, every run of whitespace (tabs and line breaks too) collapsed to
  one space; no control, format (bidi overrides and isolates, zero-width space, soft hyphen),
  surrogate or private-use characters; through the safe-letters filter (not strict: a typed name
  may contain yod-he or yod-yod; the island's letters are checked strict); **only characters the game can draw**; 2–24 grapheme clusters; at least one
  letter. A refused Kindled name gets LORE's line, "That name won't hold. Try another." (`KINDLED_NAME_REFUSED`, from
  `creation.json`'s `refused`; there is no Writ in creation yet), and the island's Name keeps the Writ's
  `NAME_REFUSED`, "The Writ won't take that name. Try another."; undrawable ones get their own line (below), and
  `POST /api/kindled` answers `name-refused` with the same line the client shows. "Both filters" (GAME DESIGN) are
  the safe-letters filter and its offensive-word list, both in `isSafe` (the list is empty for now). Names are not
  unique.
- **Names the game can draw.** The book asks for names in any language; until the pixel fonts have
  more scripts, that is narrowed to the characters both atlases contain (`DRAWABLE_CHARS` in
  `packages/shared/src/fonts.ts`, read from the atlas contracts, so server and client agree):
  printable ASCII and the Latin-1 Supplement, i.e. A–Z and accented Latin letters (`tools/
bitmap-fonts.py` builds both). Anything else (other scripts, Latin letters outside Latin-1, a mark
  with no precomposed letter, emoji) is refused with "Use letters the game can draw for now: A–Z and
  accented Latin letters." Usernames are ASCII already. The rules that only matter beyond Latin-1
  (at most 4 combining marks per cluster, the zero-width joiner and non-joiner allowed for the scripts
  that need them) stay in the validator for when the atlases grow.
- **Remembrance** (`clay | ash | tide | wing`) and **clay tone** (palette.json's `clay.tones`,
  default grey-ochre) come from
  [`packages/shared/data/creation.json`](../../packages/shared/data/creation.json), with their
  display names and each Remembrance's image line and starting clothing (LORE's, Lore §14.0). One Kindled per
  account, created once (`409` after); hair and build are not chosen yet (they wait for their sprites).

## Tables

`accounts` (id, username, password_hash, created_at, last_login_at), `sessions` (token_hash,
account_id, created_at, expires_at, last_seen_at), `kindled` (id, account_id unique, name,
remembrance, clay_tone, created_at). Accounts cascade to their sessions and Kindled.

The old `players` table is retired expand-safely: nothing reads or writes it any more, but it stays
in `schema.ts` (marked retired) so `db:generate` doesn't emit a `DROP`, since staging can roll code
back but not migrations. Once no deployable release references it, a contract migration removes it
from `schema.ts` and drops it.

## The client

On load the gate scene asks `GET /api/me`: no session → the account scene (log in / create account),
a session without a Kindled → the creation scene, otherwise the start screen, which shows the Kindled
and a log-out button (Esc, Circle; those two presses are dropped for `ui.startGuardMs` after the screen opens, a
click or tap on the button never is: #343, [controls.md](controls.md) §6 "The start screen's guard").
A session can end while the page stays open (a log-out in another tab, the session's expiry): the open screen
still shows the Kindled until the server says otherwise. When any request the client makes while signed in is
answered `401` `not-signed-in` (START RUN, the holding's load or heartbeat, a station, the Writ, a plot, the rack,
the inventory's load, a move, a slot, the creation screen's CONFIRM, a run's requests), the client forgets the
account, stops the screens that run and goes to the account scene with the server's line, "Not signed in.", on the
form, as the log-out button would; after signing in the player is on the start screen (#488, #506,
[controls.md](controls.md) §5 "A start the server refuses"). One place does it, `watched` in
`apps/client/src/api.ts`, the typed API client: not for the account scene's own requests (log in, register, log
out), not for a request sent with nobody signed in (the gate's first `GET /api/me`, which opens the form with no
line), and not for a late answer to a request of an earlier sign-in. Such a late answer reaches no screen either:
Phaser reuses a scene's object, so every screen that asks the server (the holding, the inventory, the account
form, the start screen, the gate, the creation screen, the sleep screen) asks through `SceneLife`
(`apps/client/src/game/sceneLife.ts`), which hands an answer only to the opening of the screen that asked; what
comes back after that opening was stopped is dropped, also when the same screen is open again by then (#517,
#535, #620). "Is the scene up?" is not that question: a screen's "a request is out" flag is cleared when it opens
again, so a START RUN still on its way when the start screen was left for the inventory and opened again started
its run there, with the earlier press's seed, until #620 (`scenes/openings.test.ts` holds each screen, on the real
scene's `create()`; `tools/screenshots-620.mjs` plays the start screen's in a browser, `docs/screenshots/620/`).
One answer is not bound to its opening, on purpose: the start screen's LOG OUT. It says the session is over, which
is as true for the start screen opened again as for the opening that pressed, so it still goes to the form there;
it is dropped only when somebody has signed in again since (then it is an earlier sign-in's answer). The sleep
screen's log-out is bound: lying down again takes a new sign-in. In a run, the Take's answer is recorded whatever
the scene does and only its float is dropped ([inventory.md](inventory.md) → Pickups).
A screen another screen had just asked Phaser for (`this.scene.start`, which
Phaser queues for the next frame and cannot take back) is not up when the session ends, so the client looks once
more at the end of that frame's step and stops whatever came up beside the form, before it is drawn
(`leaveForAccount` in `apps/client/src/game/sessionEndScenes.ts`; `pnpm test:e2e:smoke` ends a session under the
open holding in exactly that frame, #517). Every other failure keeps the screen's own handling. The creation scene's and the gate's own `not-signed-in` branches: the creation scene's is gone (it went
to the form without the line and kept the account in the store); the gate's stays, for the signed-out start.

### A request that is never answered (#530)

`request()` in `apps/client/src/api.ts` answers every request once. If the server has said nothing after
`requestTimeoutMs` (25 s; `packages/shared/data/api.json`, validated by `validateApiData`; the wait covers the
answer's body), the client gives up: it aborts the request and answers it as it answers a network error, `ok:
false`, status 0, `unreachable`, "Can't reach the server. Try again in a moment.". So no screen waits for ever on a
connection that stalled: the gate's "..." becomes its line with the retry, the account form and the creation
screen take CONFIRM again, the sleep screen and LOG OUT reach the form, the holding's and the inventory's "a request
is out" flags are cleared, and a run's start plays uncounted as for any server that is away.

- **A late real answer reaches nobody.** The caller has had its one answer; the request is aborted, and whatever
  the server still says to it is dropped inside `request()`, before `watched` and before any screen (the same rule
  as #506 and #517: an answer goes only to the opening that asked, and only once).
- **The number.** Over the server's query deadline (`DB_QUERY_DEADLINE_MS`, 20 s, "While the database is away"), so
  a server that is up but stuck on its database says its own failure first, and that one is certain (rolled back);
  under the holding's `heartbeatMs` (30 s), so unanswered heartbeats never pile up; over `feedSleepWaitMs` (5 s,
  [holding.md](holding.md) §13). Each is held by a test (`packages/shared/test/api-data.test.ts`,
  `apps/server/test/db-timeouts.test.ts`). Its owner is MAIN.
- **No answer is not "it failed".** A request that changes something may have been applied by the server although
  nobody answered it (`unanswered(res)`: a network error, the timeout, an answer that is not the API's JSON, such as
  a proxy's page). The screens that can read the state again do: the holding ([holding.md](holding.md) §5, "A
  request nobody answers") and the inventory (a move or a slot: `GET /api/inventory` again, under the line). The
  others say only "can't reach the server", and the next request tells the truth:
  - register: the account may exist; CONFIRM again answers `username-taken`, and logging in works;
  - log in: the session may exist; reloading the page signs in. The same holds for a log-in or a register
    answered after the form was left and opened again: the form asks through its opening's `SceneLife`
    (`life.bind(api)`, #535), so that answer reaches nobody and the new form signs nobody in by itself;
  - the creation screen's CONFIRM: the Kindled may exist; CONFIRM again answers `kindled-exists`, which goes to the
    gate and on to the start screen;
  - log out and SLEEP: the client has forgotten the account either way; if the server never heard it, the session
    cookie still works on the next load;
  - a run's start: the run plays uncounted; the server may hold an open run, which the next start closes as
    `abandoned` ([inventory.md](inventory.md) → Runs). The same holds for a start answered after the start screen
    was left and opened again (#620): no run plays from that answer, and the run the server opened for it is
    closed as `abandoned` by the next start;
  - a run's end: sent once more, at once, in the same turn of the run queue (`endAnswer` in
    `apps/client/src/game/serverRun.ts`, #535), and the second answer stands: the settle, or the server's refusal.
    It is safe because the server settles a run once and answers every later end of it with the stored result,
    also while the first is still with it ([inventory.md](inventory.md) → Runs, "An end sent twice"). Only when
    the second is not answered either does the results screen say "Not counted" with the line, though the server
    may have settled it; the inventory shows what it did. A refusal in the server's words is never sent again.
    The other outcome: an end the server has not yet received (still in transit when the client gave up on it, both
    sends) can be overtaken by the next run's start, which closes the open run as `abandoned`, and the run's finds
    are lost. That is inherent while the routes take no idempotency key (open, #540);
  - a pickup's Take: the thing stands; the next press is answered `already-taken` and it goes.
- Tested in `apps/client/src/api.test.ts` ("a request that is never answered": the timeout to the millisecond with
  the abort, every kind of request, a body that never arrives, the late answer, no timer left behind).

### Saying that it is waiting (#544)

GAME DESIGN's rule (Holding & village, "A server that does not answer" → "Saying that it is waiting", #539): if
something the player did is still unanswered after `waitingLineMs` (5 s; `packages/shared/data/api.json`, validated
by `validateApiData`: a positive integer under `requestTimeoutMs`, or the line could never show), one line, "Still
waiting for the server." (`STILL_WAITING` in `apps/client/src/api.ts`, beside `UNREACHABLE`; Lore §14.3), shows
where that request's refusal would show, and goes when the answer comes or the client gives the request up. Under
5 s nothing is said. No button is redrawn or dimmed, and nothing is locked. How it is drawn (`uiInkMuted`, a Tiny5
`body` line, in one frame and out in one frame, no blink) is ART's: [readability.md](readability.md) §4, "The
waiting line".

- **The rule is one pure function**, `waitingLineShows(sentAt, now, waitMs)` in
  `apps/client/src/game/waitingLine.ts`, and `WaitingLine`, one request's wait for a screen that has one request
  out at a time (`begin` at the sending, `tick` every frame, `end` at the answer). No clock of its own: the caller
  passes `now`.
- **Who has the row** (#552). The request's own answer always takes the row from the waiting line: the wait ends
  first, then the refusal is written. A line the screen puts in that row by itself while the request is still out
  (not an answer; none does today: build mode's "Tap again to build" did until #557 ruled that it is not written
  while a request is out, built in #554) keeps the row for its own life (`REFUSAL_LIFE_MS`),
  whether the waiting line was showing yet or not; when that life ends and the request is still out, the waiting
  line is back in the same frame, and the answer still takes the row at any time. The screen says so with
  `WaitingLine.yieldRow(now, lifeMs)` right after writing its line (nothing when no request is out); the rule is
  `waitingLineHasRow(sentAt, now, localUntil, waitMs)`. Without it the place is called with `true` on the next
  frame and the local line lasts one frame. A new place that writes a line of its own while its request can be out
  must call it (neither the holding nor the inventory writes one today, so `yieldRow` has no caller; it and its
  tests in `waitingLine.test.ts` are kept as the rule for the next such line).
- **What is covered:** the holding's requests ([holding.md](holding.md) §5, "Saying that it is waiting", with the
  place of each); the inventory's move and slot; START RUN; a run's end.
  - **The inventory** (both ways in): the line sits where that request's refusal would go (a move: the pane it
    went to; a slot: the pack's), in the refusal's own text object. The store's is in its header row,
    right-aligned, and hides the page counter as a refusal does. The pack's (the waiting line, a refusal, "Can't
    reach the server…") is on the ITEMS row under the panes, left-aligned at UI x 130, y 197: 12 px right of the
    second item slot, level with the word ITEMS, same inks and blink (ART, [readability.md](readability.md) §4,
    #560; `refusalRow` in `game/inventoryView.ts`, tested; built in #564, `docs/screenshots/564/01-` to `03-`).
    The pack's header holds only "PACK n/20".
  - **START RUN:** the start screen's note line under the weapon's name, counted from the press, so the time the
    start spends queued behind a run's end counts. What the note said before (LORE's rack line, an earlier refusal)
    returns in the frame the line goes; the answer then starts the run or puts its refusal there.
  - **LOG OUT on the start screen** (GAME DESIGN #623; built in #625): the same note line, counted from the LOG
    OUT press. It takes the line over from a START RUN that was waiting (that start is given up,
    [controls.md](controls.md) §5 "While a request is out"), and it goes with the screen when the sign-in form
    opens: on the answer, or when the client gives the request up.
  - **A run's end:** on the results screen, under the panel where "Not counted: …" and the Rations row go, counted
    from the first send and through the second (`endAnswer`: both sends are one wait, so the line does not go and
    come back between them; `serverRuns.endWaiting`). An end still queued behind another has not been sent and is
    not waiting yet. The answer puts the Rations row, "Not counted: …" or nothing in its place. The screen is left
    as always, before the answer too.
- **What is not:** heartbeats and other reads the player did not ask for (one exception, the read after an
  unanswered feed, holding.md §5); the account form and the creation screen; SLEEP and LOG OUT themselves; a run's
  pickup Take; and a request whose refusal shows nowhere (the holding's STOP).
- Tested in `apps/client/src/game/waitingLine.test.ts` (nothing before the wait, the line at it, gone on the answer
  and on the give-up, a second wait counted from its own sending; a local line set while a request is over 5 s out
  keeps its row for its life against a row built as the panels build theirs, #552), `apps/client/src/game/serverRun.test.ts` ("a
  run's end still unanswered": both sends one wait, on the test's own clock) and
  `packages/shared/test/api-data.test.ts` (the number and its check). The places themselves are scene code: they
  are played in a browser by `tools/screenshots-544.mjs` (`docs/screenshots/544/`), which fails if a line shows
  before 5 s, does not show at 5 s, or stays after the answer, in every covered place (#551): the holding's
  (holding.md §5), the inventory (a move into a store with pages: the page counter hidden under the line and back
  with the answer; a slot key: the pack's header), the start screen and the results screen, the last also with
  neither send of the run's end answered (the line from 5 s through the second send at 25 s, then "Not counted: …"
  in its place at 50 s, and no third send).
- **Ruled and built (#551, #560, #564):** the pack pane's header has no room for its title and a line side by
  side (the pane is five cells wide, the waiting line 92 UI px and "Can't reach the server…" 156; on
  `docs/screenshots/544/18-` the line lies over the last 15 UI px of "PACK 2/20"). ART ruled the pack's lines onto
  the ITEMS row (above); `tools/screenshots-564.mjs` checks the place, that the title and the item slots are not
  covered and that the 156 px line shows whole.

### Creation (M2 Task 9)

LORE's scene (Lore §14.0), every line word for word in `creation.json` (`CREATION_TEXT` in
`packages/shared/src/creation.ts`, checked on load: each line present and drawable; a test holds them to LORE's
text and the banned names). The logic is `apps/client/src/game/creationView.ts`, drawn by `CreationScene`.

1. **The opening** on black: the Narrator's opening line for `openingMs` (3 s), or until any key, click, tap or
   pad button.
2. **Remembrance**: the step's line at the top, four cards (the name, the image line muted, the starting
   clothing), and one figure under them for the chosen card.
3. **Appearance**: the four clay-tone swatches with their names and the tooltip line under them; the figure,
   twice the size, turning through the 8 facings (`idle` S, SE, E, NE, N, NW, W, SW, each held `turnMs`, 600 ms).
   The step has two focus rows, the tones and the figure: on the figure row Left/Right (the D-pad) turn it one
   facing, and a drag across it (mouse or touch) turns it one facing per 24 UI px; either pauses the turning
   until the player leaves the step. Left/Right on the tones row choose the tone. **RANDOM** (#246), a button under
   the tooltip and a focus row between the tones and the figure, picks a tone at random among the offered ones
   (`CREATION_CLAY_TONES`), never the one already chosen, so every press shows a change (`randomTone`); it changes
   only the tone. A click or a tap, R on the keyboard, Square on the pad, or Enter / Cross while it has the focus;
   off the Appearance step it does nothing (R types into the name on the Name step). The pick is the client's like a
   swatch's, and the server checks the tone as it checks any (`isClayTone`).
4. **Name**: the step's line, the DOM name field and the figure standing south. CONFIRM checks the name here
   (the same validator the server runs) and then `POST /api/kindled`; a refusal shows under the field in the
   error token until the next CONFIRM, and the step stays.
5. **The closing** on black: the closing line for `closingMs` (2 s), then the start screen.

Each step has BACK and NEXT (the Name step's NEXT reads CONFIRM); BACK is greyed on the first step and takes no
focus. The choices (the Remembrance, the tone, the typed name) are kept across BACK and NEXT. The figure wears the
Remembrance's sheathed sheet once it is on disk, else Ash's (`sheathedSheetFor`, [sprites](sprites.md) §4), in the
chosen tone. Keyboard: Left/Right step through the choices (or turn the figure, or move between BACK and NEXT),
Up/Down and Tab/Shift+Tab move the focus between the rows and the buttons, Enter is NEXT (BACK or RANDOM when that
has the focus), R is RANDOM on the Appearance step, Esc is BACK, typing goes to the name field on the Name step. Pad (`MENU_BUTTONS`): the D-pad the same,
Cross NEXT, Circle BACK, Square RANDOM on the Appearance step; the name still needs the keyboard. Mouse and touch: a click or tap on a card or swatch
chooses it, the buttons move. The Narrator's line ([readability](readability.md) §4) is the moment's: the opening
and closing lines on black, the Remembrance line while a card is hovered or the cards have the focus, the clay
line while a swatch is hovered or the tones have the focus, the empty-field line while the name is empty,
nothing otherwise.

The username, password and Kindled name fields are real HTML inputs in a real `<form>` laid over the
canvas (`apps/client/src/ui/formFields.ts`): phones open their on-screen keyboard, password managers
save and fill (`autocomplete` `username`, and `current-password` when logging in or `new-password`
when creating an account; the form's submit event is what they watch), IME works for every
language, and paste works. They are the one exception to "all text is BitmapText": the canvas still
draws each field's panel and focus rim (`render/field.ts`), and the input inside it is transparent,
in Tiny5 at 8 game px (8 × zoom CSS px, whole device pixels like the canvas), coloured from
`palette.ts`. The scenes keep the row model: Tab and Up/Down (D-pad) move between rows and focus or
blur the input, Left/Right (D-pad) change the choices, Enter (Cross) submits through the form.
Characters the fonts can't draw show as `?` on the canvas (`game/drawable.ts`).
