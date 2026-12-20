# Operations

Owned by OPERATIONS. The server as it stands: hosting, access, network, backups, runbooks and open ops work. Exact commands live with the code in [docs/DEPLOY.md](https://github.com/KingDaveII/islands-of-the-one/blob/main/docs/DEPLOY.md); this tab says what exists, why, and what is still missing. Never put secrets, passwords, private keys or IP addresses here.

## Status

| Area | State |
| --- | --- |
| Staging | Live since 2026-10-08 (M0), on an sslip.io hostname |
| Deploys | Automatic on every push to main after CI; a manual run with a commit SHA rolls back. Since 2026-10-17 (#65) the upload and the start retry a dropped SSH connection up to 3 times, and only one deploy runs on the VPS at a time. The start screen shows the deployed build (`build <sha> · <date>`, plus the server's build when it differs) |
| Backups | Nightly on-host dumps, 7 days kept. Off-site pull to the home server decided 2026-12-11 (#163) and designed (see Backups): prepared, not installed; needs a Compose proposal merged first. Restore never tested |
| Monitoring | None beyond the deploy job's `/health` check (which now also covers the database: `/health` is ok only while Postgres answers a query, #362). An uptime check for the home server is designed (see Monitoring, #164, decided 2026-12-11): scripts in the repo and tested; not installed, alert channel not chosen |
| Domain | sslip.io until the friends alpha, then an own domain |
| Production | Not set up |
| Art generation | PixelLab (Apprentice subscription, David's account, renews on the 15th of each month), run from ART's art jobs in Claude Code. The token exists only as PIXELLAB\_API\_TOKEN in the Claude Code environment; the repo's .mcp.json only references it. Nothing runs on the VPS or the home server for art |
| Repository | Public since 2026-10-20, with main protected and secret scanning on (Access → Repository). First deploy after the switch green on 2026-10-20 (09d54a6) |

## The VPS

A small VPS with Docker and the Compose v2 plugin. It is shared, so every change must leave the other tenants alone.

| Tenant | What it is | Ports on the VPS |
| --- | --- | --- |
| Islands staging | Compose project `islands` in `/opt/islands`: caddy, client, server, postgres 16, backup | 80/tcp, 443/tcp, 443/udp (Caddy only) |
| Telegram bot | Separate compose stack with its own Postgres | None published |
| Satisfactory relay | WireGuard tunnel to the home server; the VPS forwards the game ports to it | 7777/tcp+udp, 8888/tcp |

- **Memory:** the game stack was estimated at 300–500 MB. Free memory with both stacks running has not been measured yet.
- **Home server:** sits behind DS-Lite (no public IPv4) and is reachable from outside only through the VPS tunnel. It is the fallback if the VPS runs out of room, per the hosting decision.
- **Isolation rules:** no `container_name` in our compose file, only Caddy publishes host ports, our volumes are the four `islands_*` ones. `deploy.sh` only prunes dangling images.

## Home server

David's own machine at home, behind DS-Lite (no public IPv4). It runs the Satisfactory dedicated server (players reach it through the VPS relay) and a set of home services. It hosted the G1.1 local art-generation spike; since local generation was shelved (2026-10-14), nothing from the game project runs here, except the staging uptime check (see Monitoring) and the backup pull (see Backups) once David installs them. Hardware checked on 2026-10-13 (G1.0, read-only).

| Item | Value |
| --- | --- |
| OS | Ubuntu 24.04.3 LTS, kernel 6.17 |
| CPU | Intel N150: 4 cores, 4 threads, low-power; AVX2 yes |
| RAM | 15 GiB, plus 4 GiB swap |
| Disk | Root volume 98 GB, 50 GB free on 2026-10-14 (holds `/srv`); separate Docker volume 30 GB, almost empty. Docker images land on the root volume instead, probably because Docker 29 keeps them in containerd's store under `/var/lib/containerd` |
| GPU | Intel Alder Lake-N integrated graphics only. No CUDA or ROCm, so ComfyUI runs on the CPU |
| Docker | Engine 29.1.3, Compose v5.0.0, cgroup v2, runc runtime only |

**Usage at the check** (no Satisfactory players online): Satisfactory 3.8 GiB of its 8 GiB container limit; the other home services about 1.7 GiB together; 9.4 GiB available; load average about 0.2.

**Memory budget, if ComfyUI ever runs again.** With players online Satisfactory can grow to its 8 GiB limit, which leaves about 5 GiB for everything else. ComfyUI is therefore set to 6 GiB and 3 CPUs, a low CPU weight and the highest OOM priority, so under memory pressure the kernel kills ComfyUI, never Satisfactory, and it runs only while nobody is playing.

**ComfyUI: stopped, kept on disk (since 2026-10-14).** The container and its network are removed; port 8188 is closed (checked 2026-10-14). Nothing starts it again: the compose file says `restart: "no"`, there is no container left to restart, and no systemd unit or cron job exists. It runs again only by an explicit decision in the decision log, by hand with `docker compose up -d` in `/srv/comfyui`, reached from the laptop through an SSH tunnel only.

Kept in case Retro Diffusion's future local models make it useful again:

- the image `local/comfyui:v0.39.2-cpu` (4.0 GB on disk), built on this machine from the official ComfyUI release v0.39.2, CPU wheels, never pushed to a registry;
- `compose.yml`, `Dockerfile` and `.env` in `/srv/comfyui`: published on 127.0.0.1:8188 only, no custom nodes, no ComfyUI-Manager, `--offline`, non-root, no capabilities;
- the three Retro Diffusion checkpoints (6.0 GB), read-only (root-owned, mode 444) in `/srv/comfyui/models/checkpoints`, never in an image or the repo; licensed to David, not to be shared;
- the spike's outputs in `/srv/comfyui/data` (about 1 MB).

If the root volume gets tight, the checkpoints go first; record that here.

**Listening check (2026-10-14).** Nothing from the game project listens on the home server. The remaining listeners belong to SSH, Satisfactory and the home services.

**Smoke test (2026-10-13).** One prompt (a clay bowl), 256×256, 20 steps, CFG 7, euler, one image per checkpoint. All three load and decode with the VAE built into the checkpoint; colours are correct, not washed out, so no separate VAE is needed. The 24x-64x model gave a clean, readable bowl on a regular grid; the 16x model kept a clean 16-pixel grid but the subject barely read as a bowl; the 128x model drew an irregular grid at this size and is meant for larger sprites. Generation time on the N150: about 3.5 minutes per 256×256 image at 20 steps (211–216 s, three runs), so 4 variants of one brief take about 15 minutes; a 512×512 canvas would take roughly four times as long. The checkpoints' SHA-256 matched between laptop and server after copying. Local generation was shelved after the G1.1 spike (decision log, 2026-10-14).

## Access

- **Admin login:** David's own user, over hardened SSH on a non-default port, with one key per device (phone and a desktop machine).
- **No console fallback:** the provider's web console cannot log in because of the SSH hardening. A broken sshd or firewall rule means recovery through the provider's rescue system. Rule: test every SSH or firewall change from a second session before closing the first.
- **`deploy` user:** used only by GitHub Actions. It is in the `docker` group, which is effectively root on this host. Its key is restricted (no PTY, no port, agent or X11 forwarding), so only `scp` and non-interactive commands work. The private key exists only in GitHub; no copy is kept on any machine.
- **GitHub environment `staging`:** secrets `STAGING_DOMAIN`, `DEPLOY_HOST` (the same staging domain), `DEPLOY_PORT`, `DEPLOY_SSH_KEY` and `DEPLOY_KNOWN_HOSTS` (strict host-key checking, always on); one variable, `DEPLOY_USER`. The domain names the VPS address (sslip.io), so since the repo went public (#130) it is a secret: GitHub masks it in every log, and Configure SSH also masks the addresses it resolves to. Never add the domain or an address as a variable; variables are public.
- **Repository (public since 2026-10-20):** Actions logs are public, so nothing may print the domain, server addresses or visitors' IPs. On a failed deploy, Diagnostics shows service status only; the server and Caddy logs stay on the VPS (`deploy.sh --logs`). `main` is protected: `check + build` must pass, no force-push, no deletion; David can bypass as admin when CI is stuck. Workflows from outside contributors' PRs need approval, the default workflow token is read-only, secret scanning with push protection and Dependabot alerts are on, and no self-hosted runner is attached. The GHCR images stay private; the VPS pulls them with the deploy job's token. Old workflow runs and deployment records were deleted before the switch.
- **Registry:** the VPS logs into ghcr.io with the deploy job's short-lived `GITHUB_TOKEN` and logs out after pulling. There is no personal access token.
- **Rotating the deploy key:** generate a new pair, add the public key (with the same restrictions) to the deploy user's `authorized_keys`, replace `DEPLOY_SSH_KEY`, run a deploy, then remove the old public key.

## Network and TLS

- **Open ports:** SSH, 80/tcp (certificate challenge and redirect), 443/tcp, 443/udp (HTTP/3), plus the Satisfactory ports. 80 and 443 were confirmed reachable from outside on 2026-10-08.
- **Docker bypasses ufw:** a published port is open no matter what ufw says. That is why Postgres must never get a `ports:` entry.
- **Provider firewall:** its state is not recorded yet; see the TODOs.
- **TLS:** Caddy gets Let's Encrypt certificates automatically and keeps them in the `islands_caddy_data` volume. Keep that volume, or repeated redeploys can hit Let's Encrypt rate limits.

## What lives on the server

| Path or volume | Contents | Who writes it |
| --- | --- | --- |
| `/opt/islands/.env` | `POSTGRES_PASSWORD`, mode 600, owner deploy | David, once. Postgres reads it only when the data volume is first created; changing it later also needs a password change inside Postgres |
| `/opt/islands/deploy.env` | Image names, the deployed SHA, `STAGING_DOMAIN` | Every deploy |
| `/opt/islands/compose.staging.yml`, `Caddyfile`, `deploy.sh` | Stack definition, routing, deploy script | Every deploy, copied from `docker/` in the repo. Never edit on the server |
| `/opt/islands/.deploy.lock` | Empty lock file, held while deploy.sh runs (flock) | deploy.sh; safe to leave in place |
| `islands_pgdata` | The game database | Postgres |
| `islands_pgbackups` | Nightly dumps | The backup service |
| `/opt/islands/offsite` | Proposed: a copy of each dump for the home server's read-only pull; group `offsite`, mode 2750 | The backup service (after the Compose proposal), read through the `offsite` user's restricted key |
| `islands_caddy_data`, `islands_caddy_config` | Certificates and Caddy state | Caddy |

## Backups

- **Now (on the VPS):** the `backup` service (`postgres:16-alpine`, as root) runs `pg_dump --format=custom` every night at 03:00 UTC into `islands_pgbackups`, as `game-<UTC timestamp>Z.dump` (written as `.partial`, renamed when pg_dump succeeds), and deletes dumps older than 7 days. A failed dump only logs "pg_dump failed"; nothing alerts on it. Read from `docker/compose.staging.yml` and DEPLOY.md; the dump size and the real file list are not known from the repo (command for David below).
- **What that covers:** a bad migration, a bug that corrupts data, a mistaken delete.
- **What it does not cover:** losing the VPS or its disk, because the dumps sit on the same machine. Hence the off-site copy.
- **Restore:** DEPLOY.md, Backups, for the live database. The scratch restore below is the test.
- **Done means:** an off-site copy exists and a successful test restore is recorded in the table below. Neither exists yet (2026-12-13: designed, prepared, not installed).

### Off-site copy (decided 2026-12-11, ticket #185: self-hosted, on the home server, no object storage)

**Design.** The home server pulls; the VPS never pushes. Why: the home server has no public address (DS-Lite) and already dials the VPS over the WireGuard tunnel that carries the Satisfactory relay; a pull needs no inbound port at home and no credential for the home server on the VPS. A push would put a key to the home server on the machine most likely to be attacked, and a hacked VPS could then delete or overwrite the copies. With a read-only pull the VPS cannot reach the home server or change a copy already stored, and the script never deletes anything on the VPS; a dead VPS leaves every copy intact. One limit: retention goes by file name, so a hacked VPS that offers 14 or more dumps that `pg_restore` can read, with newer names than the stored ones, pushes the older daily copies out of the newest 14 (the first dump of each of the last 6 months stays). Dumps dated more than an hour ahead are skipped, so it cannot invent months that have not begun, but it can make the newest copies worthless and the alarm would not notice. Whether to cap this at one copy per day is open (Questions for David).

**Transport.** SSH inside the tunnel, using the VPS's tunnel address (a private address, never in the repo). The tunnel exists for the relay (Network, VPS table); not recorded here: its addresses, which side is the endpoint, and whether sshd and ufw accept SSH on the tunnel interface. David checks that first (step 1 below). The public SSH port is the fallback, not the plan.

**Read-only access.** A dedicated VPS user `offsite` (no `docker` group, no sudo) with one key on the home server, whose line in `authorized_keys` is `restrict,from="<home server tunnel address>",command="/usr/bin/rrsync -ro /opt/islands/offsite" <public key>`. The key can only read that one folder, from that one address. The dumps live in a Docker volume only root can read, so the backup service also drops a copy into `/opt/islands/offsite` (a setgid folder of group `offsite`, mode 2750, files 640). That is a Compose change, so it is a proposal for David (below); until it is made, nothing can be pulled.

**On the home server** (script `tools/islands-backup-pull/islands-backup-pull.sh`, service and timer beside it, tested in `pnpm check`; same conventions as the uptime check):

| What | Where |
| --- | --- |
| Script | `/usr/local/bin/islands-backup-pull`, copied from the repo |
| Settings | `/etc/islands-backup/env`, owner `islands-backup`; the script refuses unless the file is mode 600 (or 400) and owned by the user running it. Required: `SRC` (shape `offsite@<tunnel address>`, user@host), `NOTIFY_CHANNEL` with its keys (the same names as the uptime check's). Optional, default in brackets: `SSH_PORT` (22), `DEST` (`/var/backups/islands`), `STATE_DIR` (`/var/lib/islands-backup`), `KEY` and `KNOWN_HOSTS` (the two paths below; absolute, no spaces), `KEEP_RECENT` (14), `KEEP_MONTHS` (6), `MAX_AGE_HOURS` (27), `MIN_BYTES` (1024), `REMIND_SECS` (43200, at least 60), `HEARTBEAT_HOUR` (9, or `off`). **Where settings come from:** the file. `SRC`, `NOTIFY_CHANNEL` and the channel's keys are read from the file only; a variable of that name in the environment is ignored (the script unsets them before it reads the file). The other settings can be overridden by the environment for one run, which is how the tests below change a value without editing the file. `SRC` shows in `ps` while a run lasts; it is a private tunnel address on David's own machine, accepted, and no secret may ever be part of it. Wrong settings (a missing or malformed value, a non-number, `REMIND_SECS` under 60, a relative path, a missing channel key) stop the run with exit 2 before anything is fetched or sent. If `DEST` is changed, the unit's `ReadWritePaths` must change with it |
| The key and the host key | `/etc/islands-backup/id_ed25519` (mode 600, no passphrase, used only for this) and `known_hosts` (strict checking) |
| Copies | `/var/backups/islands/` (must exist before the first start), owner `islands-backup`, mode 700, files 600; a `SHA256SUMS` beside them (the `sha256sum` format, so `sha256sum -c SHA256SUMS` works by hand), and `incoming/` and `rejected/` |
| State | `/var/lib/islands-backup/` |
| Runs as | system user `islands-backup`, no login shell; a systemd timer every hour at :25 with up to 2 minutes of random delay, `Persistent=true` (a failed night is retried within the hour); service `Type=oneshot` after `network-online.target` with `TimeoutStartSec=2h`, `StateDirectory=islands-backup` with `StateDirectoryMode=0700`, `NoNewPrivileges`, `ProtectSystem=strict`, `ProtectHome`, `PrivateTmp`, `ReadWritePaths=/var/backups/islands` |
| Needs | bash 4.4+, `rsync`, `ssh`, `pg_restore` (PostgreSQL client 16), `curl`, `flock`, `timeout` and GNU coreutils; a missing `rsync`, `ssh` or `pg_restore` is reported as a problem, not a crash |

**What a run does.** (1) Lists the remote folder (read-only) and fetches each `game-*Z.dump` it does not have into `incoming/` (never the `.partial`, never the manual dump). It skips a dump dated more than an hour in the future, and one older than the newest `KEEP_RECENT` once that many are stored (it would be pruned at once). A dump that was rejected earlier is not fetched again once a newer good copy exists. (2) Verifies each: not smaller than `MIN_BYTES` and `pg_restore --file=/dev/null` reads the whole dump (PostgreSQL client 16, the server's major version; `--list` reads only the table of contents and accepts a dump whose data is cut off). Only then is it moved into the copy folder and its SHA-256 recorded. A failed one goes to `rejected/` (which keeps its newest 3) and is reported. (3) Re-checks the stored copies against `SHA256SUMS`, so silent damage on the home disk shows up. **The rule:** every run (hourly) looks that each recorded copy still exists (a cheap check) and re-hashes the copies that have no checksum line yet (put there by hand) or are on the damaged list (a new copy is hashed once, when it is stored; the check does not read it a second time in the same run); a full re-hash of every stored copy happens once per UTC day, at the first run of the day, and the day is recorded in the state folder only when that recheck completed (an interrupted one is repeated at the next run). Why: reading 20 copies every hour is wasted disk and CPU once dumps reach hundreds of MB, while bit rot is slow and a day's delay in finding it costs nothing, as long as the other copies are intact and nothing is pruned in between. A copy found damaged or gone goes on a damaged list in the state folder and stays a problem on every run until it is fixed, not only on the day of the full recheck (otherwise the alarm would say "recovered" an hour later). **The script never forgets a copy by itself**: a damaged file that vanished on a dying disk must not read as "recovered". A copy that is gone stays a problem until David removes its line from `SHA256SUMS`. A damaged one stays a problem until its hash matches its line again (the good file was put back) or he removes its line from `SHA256SUMS`: if the file is gone too, that ends it; if the file is still there, it gets a new line only when `pg_restore` can read all of it, otherwise it stays a problem (`was damaged and has no checksum on record`). Deleting a damaged file without removing its line turns it into "the stored copy <name> is gone". While any stored copy is damaged or gone, nothing is pruned. `--recheck` forces the full re-hash by hand. (4) Retention: the newest 14 copies plus the first copy of each of the last 6 months that have one (the VPS keeps 7 days; the home server keeps more, which is the point). Nothing is deleted on the VPS. (5) Freshness and the alarm.

**The alarm** (one `notify` function, one message per change, like Monitoring). Title and text are two parts; Telegram shows them as "title: text". A problem is any of:

- the newest stored copy is older than `MAX_AGE_HOURS` (27 h: a night is 24 h, plus the hour of retries): `newest copy is 31 h old`; none stored: `no verified copy at all`;
- a fetched dump failed verification and no good newer copy exists: `the fetched dump <name> failed verification`;
- a stored copy no longer matches its checksum, or is gone: `the stored copy <name> no longer matches its checksum`, `the stored copy <name> is gone`, `the stored copy <name> was damaged and has no checksum on record` (its line was removed but `pg_restore` cannot read the file);
- the run cannot do its job: `<tool> is not installed on the home server`, `could not store <name>` or `could not record the checksum of <name>` (disk full?), `could not write SHA256SUMS`, `could not write the damaged list` or `could not record the day of the recheck` (after either of these two the next run repeats the full pass).

A failed pull alone does not alert (the home internet may be down); the age does. Several problems go into one message, joined by `;`.

| Event | Title | Text |
| --- | --- | --- |
| First problem, or a new kind of problem | `Backup problem` | the problems, e.g. `newest copy is 31 h old` (no address) |
| Same problem still there | `Backup problem (reminder)` every 12 h (`REMIND_SECS`) | the same |
| Fine again | `Backup recovered` once | `Newest copy: <name>` |
| Heartbeat | `Backups OK` | `newest <name>, <n> copies, <size>`; at the first run from `HEARTBEAT_HOUR` in each ISO week, only while there is no problem |

A new kind of problem is sent at once, not at the next reminder. A week without the heartbeat means the timer or the machine is dead. The state is recorded only after the message was delivered, so an undelivered one is retried at the next run (exit 1). The alarm cannot see a dump that is valid but holds the wrong data; the test restore does.

**What is in the dumps.** The whole game database: accounts (usernames, password hashes, session records stored as hashes per `docs/design/accounts.md`), characters, inventories and the item ledger. Password hashes can be attacked offline, so a dump is as sensitive as the database. Protection: the VPS folder is group-only (640 in a 2750 folder); the home copies are 600 in a 700 folder under a user with no login; the key can read and nothing else; nothing is ever copied to a laptop, a chat or the repo. At rest the home disk should be encrypted; whether it is, is not recorded (Questions for David). If it is not, either encrypt the volume or add `age` encryption to the script before production; staging holds only friends-alpha test data, production will need it settled first.

**Install (David, once).** Placeholders in angle brackets are yours; nothing real goes in the repo.

1. Check the tunnel (read-only; do not paste output anywhere public: it holds addresses and keys). On both machines `ip -brief addr show type wireguard`; from the home server `ping -c2 <VPS tunnel address>` and `ssh -p <port> -o ConnectTimeout=5 <your admin user>@<VPS tunnel address> true`. On the VPS `sudo sshd -T | grep -Ei '^(port|listenaddress|allowusers|allowgroups)'` and `sudo ufw status verbose`. If SSH does not answer over the tunnel: allow the SSH port on the tunnel interface in ufw and add `offsite` to `AllowUsers` if that is set; follow the Access rule (a second session open).
2. Look at what exists: on the VPS `cd /opt/islands && docker compose -f compose.staging.yml --env-file .env --env-file deploy.env exec backup ls -l /backups`. Note the size of one dump and that seven are there; tell OPERATIONS the size (it sets the disk need at home; 50 GB are free on the root volume).
3. VPS, once: `sudo useradd --system --create-home --shell /bin/sh offsite` (the shell must exist for the forced command; the account has no password), `command -v rrsync` (it is in the `rsync` package; install it if missing), `sudo install -d -o root -g offsite -m 2750 /opt/islands/offsite`.
4. Merge OPERATIONS' Compose proposal (the backup service copies each finished dump into `/opt/islands/offsite`; it is a proposal in a session's report, not a file here) on a branch not named `claude/`; the deploy restarts the backup service. The folder fills at the next 03:00 UTC dump (a manual dump has the wrong name and is not copied), so wait one night; next morning `ls -l /opt/islands/offsite` must show one `game-*.dump`, group `offsite`, mode 640.
5. Home server: `sudo useradd --system --home-dir /var/lib/islands-backup --shell /usr/sbin/nologin islands-backup`; `sudo install -d -o islands-backup -m 700 /var/backups/islands /var/lib/islands-backup`; `sudo install -d -m 755 /etc/islands-backup`; `sudo apt install postgresql-client-16 rsync`.
6. Key: `sudo ssh-keygen -t ed25519 -N '' -C islands-backup-pull -f /etc/islands-backup/id_ed25519 && sudo chown islands-backup /etc/islands-backup/id_ed25519*`. Put the `.pub` content into the `authorized_keys` line (shape above) of the VPS user `offsite` (`/home/offsite/.ssh/authorized_keys`, folder 700, file 600, owned by `offsite`).
7. Host key: `ssh-keyscan -p <port> <VPS tunnel address> | sudo tee /etc/islands-backup/known_hosts`, and compare `ssh-keygen -lf /etc/islands-backup/known_hosts` with `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` on the VPS before trusting it.
8. Install the script and units from a checkout (`sudo install -m 755 tools/islands-backup-pull/islands-backup-pull.sh /usr/local/bin/islands-backup-pull`, the two unit files into `/etc/systemd/system/`), create the env file (`sudo install -m 600 -o islands-backup /dev/null /etc/islands-backup/env`, `sudoedit` it) with the keys above.
9. Test, in this order, all as `sudo -u islands-backup /usr/local/bin/islands-backup-pull <option>`:
   - `--test-notify` prints `sent` and a message "Backup pull test" arrives.
   - `--dry-run` writes nothing and sends nothing; it is the one test of the SSH options, the `rrsync -ro` forced command and the `user@host:/` paths together (the repo's tests use stand-ins for them). Read its output, because it exits 0 even when it cannot list: expected is `would fetch game-<timestamp>Z.dump` for each dump in the VPS folder (one, after step 4). `pull: could not list the VPS folder (rsync exit N)` means the connection or the key line is wrong; 255 means ssh could not connect or log in (tunnel, port, `known_hosts`, the `authorized_keys` line), for other codes check the folder and `rrsync` on the VPS.
   - A real run with no option, only after step 4 (with an empty VPS folder it alerts "no verified copy at all"). Expected log lines: `stored game-<timestamp>Z.dump` and `newest: game-<timestamp>Z.dump; copies: 1; size: <size>; problems: 0`; the file is in `/var/backups/islands` with a line in `SHA256SUMS`.
   - `--status` prints `ok` (exit 0) or `problem` (exit 1) and writes and sends nothing; it does the cheap checks and reads the damaged list, it does not re-hash everything (`--recheck` does, and `--dry-run --recheck` shows it without writing: `recheck: hashed <n> of <m> copies; problems: <k>` and a `problem:` line each; `--status --recheck` is refused, exit 2). To prove the alarm: `sudo -u islands-backup env MAX_AGE_HOURS=0 /usr/local/bin/islands-backup-pull --status` must print `problem`, with a log line `problem: newest copy is <n> h old`; nothing is written or sent.
10. `sudo systemctl daemon-reload && sudo systemctl enable --now islands-backup-pull.timer`; `systemctl list-timers islands-backup-pull.timer` and `journalctl -u islands-backup-pull -n 20` (the log has no address: a failed pull logs `could not list the VPS folder (rsync exit N)`, and ssh's own error text is dropped). A real run that finds the copies fine prints only the `newest: …` line.

**If you installed the version of 2026-12-13 (tickets #354, #355):** copy the script again (`sudo install -m 755 tools/islands-backup-pull/islands-backup-pull.sh /usr/local/bin/islands-backup-pull`). Units, timer and env file format are unchanged: no `daemon-reload`. `REMIND_SECS` under 60 now exits 2. `SRC` must be in the env file, not only in the environment. The first run after the copy does one full re-hash and creates `last-recheck` in the state folder.

### Test restore into a scratch database

On the home server, in a throwaway PostgreSQL 16 container with no network, so it cannot reach anything and needs no password. Copies are read-only inputs; nothing touches staging. Repeat: after the first off-site copy, then every quarter, and after any change to the backup service, the dump options or the Postgres major version.

```bash
F=/var/backups/islands/game-<timestamp>Z.dump       # the newest copy (the real name ends in Z.dump)
sudo -u islands-backup pg_restore --list "$F" | head -20   # a table of contents, no errors
docker run -d --name islands-restore-test --network none \
  -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16-alpine
sleep 8 && docker exec islands-restore-test createdb -U postgres scratch
sudo cat "$F" | docker exec -i islands-restore-test \
  pg_restore -U postgres -d scratch --no-owner --single-transaction --exit-on-error
echo "pg_restore exit: $?"
docker exec islands-restore-test psql -U postgres -d scratch -c '\dt'
docker exec islands-restore-test psql -U postgres -d scratch -c '\dt drizzle.*'
docker rm -fv islands-restore-test                  # the scratch database is gone
```

**Successful means all of:** (1) `pg_restore` exits 0 with no error lines (`--exit-on-error` and a single transaction make a partial restore impossible); (2) `\dt` lists the same tables as the live database (compare the list with `\dt` on staging, or with `apps/server/src/db/schema.ts`); (3) the migrations table's newest row matches the migrations of the build that was running when the dump was made; (4) row counts of the accounts and inventory tables (`SELECT count(*) FROM <table>`) are plausible against staging, equal to within one day of play. The check that the game starts on the restored data is a later step (it needs the server image on the home server; the GHCR images are private) and is not required for this record. The copy used in the test is the one the pull verified, so a pass also proves the pull end to end.

**Record (David fills a row after each test restore).**

| Date | Dump used | Result (pass / fail, and what failed) |
| --- | --- | --- |
| not yet run | | |

## Monitoring

David's decision (2026-12-11, ticket #184): no hosted uptime service; a small check runs on the home server. It asks staging's `/health` once a minute, and alerts David's phone when staging is down. It also warns when a disk fills up. The script is `tools/islands-uptime/islands-uptime.sh` with a systemd service and timer beside it, tested in `pnpm check`. Nothing in the repo names the staging host: it lives only in an env file on the home server.

**What "down" means.** One check is down when `/health` gives no answer within 10 s (connect, TLS, DNS or timeout), answers anything but HTTP 200 (redirects are not followed), or the body lacks `"status":"ok"`. `/health` itself is ok only while the database answers one query within 2 s (`docs/design/accounts.md` → `GET /health`), so a dead or hung Postgres reads as `HTTP 503` while the server is up, and a dead server or Caddy reads as `HTTP 502` or no answer. Staging counts as down after 3 checks in a row (about 3 minutes) and as up again after 2 good ones in a row. A deploy restarts the server and may trip this; if deploys cause alerts, raise `FAIL_AFTER` to 5.

**No alert storms.** One message per change of state, never one per failed check:

| Event | Title | Text | Repeats |
| --- | --- | --- | --- |
| Staging goes down | `Staging DOWN` | `/health: <reason>`, the reason being `no answer (curl exit N)`, `HTTP <code>` or `answered, but not ok`; no address or URL | Reminder `Staging still down`, the same text plus `(for 3 h 10 min)`, every `REMIND_SECS` (default 3 h, at least 60) |
| Staging answers again | `Staging recovered` | `/health answers again (was down for 12 min)`, counted from the first failed check | Once |
| A disk reaches `DISK_WARN_PCT` (default 85 %) | `Disk warning` | `home server /: 87% used (warning at 85%)`; the VPS's label is `VPS` | Reminder `Disk still full` (the same text plus `(for 1 d 0 h)`) every day; `Disk back to normal` (`home server /: 79% used (was over the line for …)`) once it falls under the warning level minus 5 points |
| A disk cannot be read: a `DISK_PATHS` entry that `df` does not answer for, or `VPS_DISK_CMD` that fails, times out or prints anything but one number 0 to 100 | `Disk unreadable` | `VPS: cannot read the disk use` (or `home server /: cannot read the disk use`); never the command, a path's error or an address | After 3 failed reads in a row (the disks are read every 10th minute, so 20 to 30 minutes after the first failure: the third read is 20 minutes after the first; a tunnel blip stays quiet). Reminder `Disk still unreadable` every `DISK_REMIND_SECS`: the same text plus `(for 1 h 20 min)`, counted from the first failed read; `Disk readable again` once, after the first good read: `VPS: readable again (was unreadable for …)` |
| A disk with an open warning (over the line or unreadable) stops being watched: its path left `DISK_PATHS`, or `VPS_DISK_CMD` was unset | `Disk no longer watched` | `disk-home-_var: its warning is closed without a new reading (it was open for 2 d 3 h)`; the state file's name, never a path | Once; the state file is removed after delivery |
| Daily heartbeat | `Uptime check alive` | `Still watching. Staging is up.` (or `down`, as last recorded), at the first run from `HEARTBEAT_HOUR` (default 9, local time; `off` disables) | Once a day |

"Cannot read" is its own tracked state per disk (the same `track` function as the others, one state file each), so a broken VPS disk key or a down tunnel cannot hide a filling disk behind a heartbeat that says "Still watching": it sends one message, a daily reminder and a recovery. The heartbeat text stays as it is; the alarm, not the heartbeat, carries this. A failed read is logged (`cannot read the disk use of <path>`, `cannot read the VPS disk use`) and does not by itself make the run exit 1 (exit 1 means only an undelivered message or state that could not be written); the alert is the signal. While a disk is unreadable its full-disk state is left untouched, so a disk that was over the line stays "over" until a real reading shows otherwise.

A state change is recorded only after the message was delivered, so a failed delivery is retried and the run exits 1 (visible in `systemctl status`). For `/health` and the heartbeat the retry is the next run; a disk message (warning or unreadable) is retried at the next disk read, up to 10 minutes later, and only that run exits 1. A home-internet outage therefore cannot produce a false "down" alert later: it cannot send, and once the line is back staging answers. Wrong settings (no URL, an unknown channel, a missing channel key, a non-number), a reminder interval under 60 seconds (`REMIND_SECS` or `DISK_REMIND_SECS`) or a state folder that cannot be written stop the run with exit 2 before anything is checked or sent: a change that cannot be recorded would otherwise be sent again every minute.

A disk's state file lives in the state folder (`disk-home-<path with every character but letters and digits as _>`, `disk-vps`, and `disk-unreadable-…` for the unreadable state). A disk that is no longer watched (its path left `DISK_PATHS`, or `VPS_DISK_CMD` was unset) is cleaned up by the script: at each disk read, after the disks are read, it removes every `disk-*` state file it did not just read. If such a file says the warning was open, the phone gets one `Disk no longer watched` message first, naming the state file (for example `disk-home-_var`, never a path), and the file is removed only once that message was delivered, so an undelivered one is retried at the next disk read (the run exits 1). A file that was not open is removed silently. `--dry-run` removes nothing. Nothing is done by hand any more (written from the script; not tried on an install).

**Where things live (home server).** None of it is in the repo.

| What | Where |
| --- | --- |
| Script | `/usr/local/bin/islands-uptime`, copied from the repo |
| Settings and secrets | `/etc/islands-uptime/env`, owner `islands-uptime`; the script refuses unless the file is mode 600 (or 400) and owned by the user running it. It is a shell-style `KEY=value` file |
| State (counts, last alert, heartbeat day) | `/var/lib/islands-uptime/`, mode 700 |
| Runs as | a system user `islands-uptime` without a login shell; a systemd timer every minute (`OnCalendar=*:*:00`), service `Type=oneshot` with `TimeoutStartSec=120` (a hung run must not hold the lock), `StateDirectory=islands-uptime` with `StateDirectoryMode=0700`, `NoNewPrivileges`, `ProtectSystem=strict`, `ProtectHome` and `PrivateTmp`; cron works too but gives no `systemctl status` |

Env file keys:

| Key | Meaning |
| --- | --- |
| `STAGING_HEALTH_URL` | The full `/health` URL of staging. Required. The one place the host lives |
| `NOTIFY_CHANNEL` | `ntfy`, `telegram` or `webhook` (David picks one while installing); then `NTFY_URL`, or `TELEGRAM_TOKEN` and `TELEGRAM_CHAT_ID`, or `WEBHOOK_URL`. A webhook gets a POST with the form fields `title` and `message`. The whole request, token included, reaches curl on stdin, never on a command line |
| `FAIL_AFTER`, `OK_AFTER`, `TIMEOUT`, `REMIND_SECS` | 3, 2, 10 (seconds), 10800. `FAIL_AFTER`, `OK_AFTER` and `TIMEOUT` at least 1, `REMIND_SECS` at least 60 (below that the script stops with exit 2; there is no "0 means no reminders", because a silent outage is the worse mistake) |
| `DISK_PATHS`, `DISK_WARN_PCT`, `DISK_REMIND_SECS` | Paths on the home server, separated by spaces (default `/`), 85, 86400 (`DISK_REMIND_SECS` at least 60, like `REMIND_SECS`). Disks are read every 10th minute. Not under `/home`, `/root` or `/run/user`: `ProtectHome` hides them from the unit |
| `VPS_DISK_CMD`, `VPS_DISK_TIMEOUT` | Optional: a command that prints the VPS disk use (see below); its output must be one number 0 to 100, a `%` allowed; anything else, a failure or a timeout counts as "cannot read" (see the table above: logged, and a `Disk unreadable` message after 3 reads in a row). The command gets `VPS_DISK_TIMEOUT` seconds (30) |
| `HEARTBEAT_HOUR` | 9, or `off` |

**Where settings come from: the env file.** A setting given in the environment wins over the file only for the plain, non-secret ones (`STATE_DIR`, `FAIL_AFTER`, `OK_AFTER`, `TIMEOUT`, `REMIND_SECS`, `DISK_PATHS`, `DISK_WARN_PCT`, `DISK_REMIND_SECS`, `VPS_DISK_TIMEOUT`, `HEARTBEAT_HOUR`, and `FORCE_FAIL`, the test switch); that is how the test below overrides a value without editing the file. `STAGING_HEALTH_URL`, `VPS_DISK_CMD`, `NOTIFY_CHANNEL` and the channel's keys come from the file only: a variable of that name in the environment is ignored, also when the file leaves it unset (the script unsets them before it reads the file). `VPS_DISK_CMD` shows in `ps` on the home server while it runs (at most `VPS_DISK_TIMEOUT` seconds, once per 10 minutes), so it may hold the address, port and key path (private tunnel address, a file path) and never a secret itself.

**The VPS disk.** The home server sees only its own disks. The VPS disk (Docker images, the Postgres volume, the dumps) can be read in one of three ways; which one is David's choice, made while installing. The script has the hook ready: `VPS_DISK_CMD` is run when set, and its output must be one number. Not set means only the home server's disks are checked.

- **A. The home server asks over SSH (recommended).** A new key whose only right is one command: in the VPS user's `authorized_keys`, `restrict,command="df --output=pcent / | tail -1"` before the key. The key sits on the home server, never in GitHub and never the deploy key. The unit runs as `islands-uptime` with `ProtectHome`, so the private key and its `known_hosts` must be readable by that user and outside `/home` (for example `/etc/islands-uptime/vps_disk_key`, owner `islands-uptime`, mode 600). The address and port live in `VPS_DISK_CMD` in the env file, and the ssh in it needs `-o BatchMode=yes -o ConnectTimeout=10` (no prompt can be answered), plus `-i`, `-p`, `-o IdentitiesOnly=yes`, `-o StrictHostKeyChecking=yes` and `-o UserKnownHostsFile=<path>`. The `authorized_keys` line also takes `from="<home server tunnel address>"`. This changes the VPS's access rules, so it follows the Access rule: test from a second session.
- **B. The VPS pushes.** A cron job on the VPS sends its own warning to the same channel. Needs a messaging token on the VPS, and a full or dead VPS cannot warn about itself.
- **C. Skip it.** The deploy job fails when the disk is full, which is a late sign.

**Install (David, once).** Placeholders in angle brackets are yours to fill; nothing real goes in the repo.

1. Make the user and the directories: `sudo useradd --system --home-dir /var/lib/islands-uptime --shell /usr/sbin/nologin islands-uptime`, then `sudo install -d -o islands-uptime -m 700 /var/lib/islands-uptime` and `sudo install -d -m 755 /etc/islands-uptime`.
2. From a checkout of the repo: `sudo install -m 755 tools/islands-uptime/islands-uptime.sh /usr/local/bin/islands-uptime`, and the two unit files into `/etc/systemd/system/`.
3. Make the env file empty, then edit it: `sudo install -m 600 -o islands-uptime /dev/null /etc/islands-uptime/env` and `sudoedit /etc/islands-uptime/env`. First lines: `STAGING_HEALTH_URL="https://<staging host>/health"`, `NOTIFY_CHANNEL=<channel>` and that channel's key (the channel is one `notify` function in the script, so a change is one more branch). Look at `df -h` on the machine and set `DISK_PATHS="/ <the Docker volume's mount point>"` (not under `/home`). The channel is yours to pick here: nothing needs an answer first.
4. Test it (next block) before enabling the timer.
5. `sudo systemctl daemon-reload`, then `sudo systemctl enable --now islands-uptime.timer`.

**If you installed the version of 2026-12-13 (tickets #354, #355):** copy the script again (step 2's `sudo install -m 755 …`). Units, timer and env file format are unchanged: no `daemon-reload`. What differs: `REMIND_SECS` or `DISK_REMIND_SECS` under 60 now exits 2; the state folder gains `disk-unreadable-*` files by itself; `STAGING_HEALTH_URL`, `VPS_DISK_CMD` and the channel keys must be in the env file, not in the environment; and the unit's exit 1 no longer means "a disk read failed".

**If you installed a copy before the disk cleanup (session 2026-12-15, #384):** copy the script again (step 2's `sudo install -m 755 …`). The units and the env file are unchanged: no `daemon-reload`. What differs: a disk that is no longer watched has its state file removed at the next disk read, with one `Disk no longer watched` message if its warning was open. Ticket #354 (install and test the check) is still open, so a first install takes the new script anyway.

**Test (David).** Before the timer, and again after any change:

1. `sudo -u islands-uptime /usr/local/bin/islands-uptime --test-notify`: one message must reach the phone.
2. `sudo -u islands-uptime /usr/local/bin/islands-uptime --dry-run`: prints `health: ok` and one line per disk (`disk home server /: 42%`, and `disk VPS: 42%` if `VPS_DISK_CMD` is set), sends nothing, writes no state; where a message would go it prints `[dry-run] would send: …`. A wrong URL shows as `health: FAIL (no answer (curl exit N))`; a wrong channel setting is only a `warning:` line here and stops a real run. If `VPS_DISK_CMD` is set and fails, `cannot read the VPS disk use` shows here first.
3. A forced failure, in a scratch state directory so the real state stays clean (the three runs stand in for three minutes of failed checks; the last one must send "Staging DOWN" with `/health: forced failure (test)`; the next two good runs must send "Staging recovered"). Past `HEARTBEAT_HOUR` the first run in the scratch directory also sends one "Uptime check alive", which is expected:

```bash
T=$(mktemp -d) && sudo chown islands-uptime "$T"
for i in 1 2 3; do sudo -u islands-uptime env STATE_DIR="$T" FORCE_FAIL=1 /usr/local/bin/islands-uptime; done
for i in 1 2; do sudo -u islands-uptime env STATE_DIR="$T" /usr/local/bin/islands-uptime; done
```

4. The disk warning: `sudo -u islands-uptime env STATE_DIR="$T" DISK_WARN_PCT=1 /usr/local/bin/islands-uptime --disks` must send "Disk warning", `home server /: N% used (warning at 1%)` (and one for `VPS` if `VPS_DISK_CMD` is set; it also checks `/health` once). Then `rm -r "$T"`.
5. After enabling: `systemctl list-timers islands-uptime.timer` shows the next run, `journalctl -u islands-uptime -n 20` shows what it did. The log carries no URL, token or address.

**What the check needs to stay alive.**

- The home server on, with its internet line up: if it is down or offline nothing is sent, and the only sign is a missing morning heartbeat. A check on the check by a third party would need a hosted service, which David ruled out; the heartbeat is the accepted substitute. Keep the timer enabled (`systemctl is-enabled islands-uptime.timer`) and the machine on power that survives a short cut if possible.
- Its own outbound HTTPS to staging and to the channel: no inbound port, so DS-Lite does not matter.
- The channel's account or token staying valid: if it is revoked, nothing fails while no message is pending (the run is quiet), but the first message that is due (a change of state, a reminder, or at the latest the morning heartbeat) cannot be delivered, and from then on every run retries it and fails every minute: `systemctl status islands-uptime` shows failed. The first sign can therefore be the missing heartbeat. After a token change edit the env file; no restart is needed, it is read on each run.
- **Journal size.** A quiet run prints nothing itself (output goes to the log only when something is wrong: a failed check or read, an undelivered message; a terminal run or `--dry-run` prints more). What fills the journal is systemd's own lines for the once-a-minute unit: about three per run (start, finish, and on Ubuntu 24.04 the "Deactivated successfully" line with its CPU time), so about 4,000 a day, an estimate that is probably 1 to 2 MB a day in the journal's format, not measured. The bound is journald's own: `SystemMaxUse` (by default 10 % of the file system, at most 4 GiB) with the oldest entries dropped first, so it cannot fill the disk by itself, but it does shorten how far back `journalctl` reaches for every other service. Nothing needs setting now. While staging is down the unit adds one `health: FAIL (...)` line a minute. David checks once, after a week of running: `journalctl --disk-usage` and `journalctl -u islands-uptime --since '1 day ago' | wc -l`; if the line count is far above 4,500 or the journal is large, report both numbers to OPERATIONS. The backup pull runs hourly and prints one line per real run, so it adds nothing worth a note.
- Free space for its state (a few small files), a correct clock (`timedatectl`), and bash 4.4+, `curl`, `flock`, `timeout` (coreutils) and `df` (all in a stock Ubuntu 24.04).
- The script is not a deploy artifact: after a change in the repo David copies it again (step 2).

**When an alert arrives.** Open staging's `/health` in the phone's browser. A deploy running in Actions explains a short outage (during start-up, while migrations run, `/health` gives no answer at all). `HTTP 503` means the server is up and Postgres is not answering: look at the postgres container first (`deploy.sh --status`, then `--logs`). The server recovers by itself once Postgres is back, with no restart; this is written from the code and has not been tried against a really stopped Postgres on staging. Other API calls no longer hang for ever: the pool waits at most 5 s for a connection (`DB_CONNECT_TIMEOUT_MS`), Postgres cancels a statement after 15 s, and the server closes a connection whose query got no answer in 20 s (#382, #468). `HTTP 502` or no answer means the server container or Caddy is down. Otherwise follow Runbooks: Check the stack, then rollback. A disk warning on the VPS: `docker system df` and the backup volume first; on the home server, the ComfyUI checkpoints go first (Home server).

**The server started while Postgres accepts no connections (#382).** At start the server connects once to run its migrations (unless `SKIP_MIGRATIONS` is set), and that connection gives up after 5 s. The error is not caught in `apps/server/src/main.ts`, so the process ends on an unhandled rejection (Node's exit code 1, a stack trace in the log), before it listens. The container has `restart: unless-stopped` in `docker/compose.staging.yml`, so Docker starts it again, with its own growing delay between restarts, and it goes on until Postgres answers; `deploy.sh --status` then shows the server restarting and `/health` gives no answer (so the uptime check reports `no answer` or `HTTP 502`, not `HTTP 503`). Compose's `depends_on: service_healthy` (Postgres's `pg_isready` check) only holds the first start back, so this is what a Postgres that dies or stalls later looks like on a restart of the server. Not confirmed from the files: the exact restart delays, and what the server's log line reads; not tried on staging. Look at the postgres container first, as for a 503. `docs/DEPLOY.md` (protected) does not mention this; see the proposal below.

**Proposal for David: shorten what a dropped connection leaves behind in Postgres (#468).** When the server closes a connection whose query got no answer in 20 s, it destroys the socket and sends nothing. Postgres learns only when it next tries to use the socket; until then the orphaned session stays, and with it the row locks of any open transaction, so a later request that needs the same rows waits (up to the 15 s statement timeout, then fails). The transaction is rolled back, never committed, when Postgres notices. Postgres 16's defaults leave detection to the system's TCP settings (`tcp_keepalives_*` at 0 means the system default, hours), and `idle_in_transaction_session_timeout` is 0 (off). Proposed for the postgres service in `docker/compose.staging.yml` (David's; protected), as server flags:

```yaml
command: ['postgres', '-c', 'tcp_keepalives_idle=30', '-c', 'tcp_keepalives_interval=10', '-c', 'tcp_keepalives_count=3', '-c', 'idle_in_transaction_session_timeout=60s']
```

- `tcp_keepalives_idle=30`, `interval=10`, `count=3`: a peer that is gone is found after about 60 s (30 + 3 × 10) and its session ended, rolling back its transaction. Cost: a few tiny packets per idle connection every 10 s on the compose network; no effect on a healthy connection. Risk: low. A connection that is only half-open in the other direction is not helped (the server's own deadline covers that side).
- `idle_in_transaction_session_timeout=60s`: ends a session that sits inside an open transaction for 60 s without sending a statement, which also frees the locks of an orphan whose socket is still "up". Risk: it would also end a legitimate transaction that waits 60 s between two statements. No transaction in the server is expected to wait that long between statements, but the routes were not read for this: unconfirmed. Optional: take the keepalive flags first and add this one if orphans are seen.
- Not set on purpose: a `statement_timeout` on the server side of Postgres (the server already sets 15 s per connection).
- A change of command restarts Postgres on the next deploy (a few seconds of `HTTP 503`, which the uptime check may or may not report, depending on `FAIL_AFTER`). Not tried; the values are reasoned, not measured. To see orphans now, on the VPS: `docker compose exec postgres psql -U game -d game -c "select pid, state, now()-state_change as idle from pg_stat_activity where datname='game'"` and look for `idle in transaction` rows older than a minute.

## Runbooks

All commands are in [docs/DEPLOY.md](https://github.com/KingDaveII/islands-of-the-one/blob/main/docs/DEPLOY.md); this is the index.

| Situation | What to do |
| --- | --- |
| Ship a change | Merge to main. CI runs, then Deploy staging builds, deploys and waits for `/health` to report the new SHA. Check: the run is green and the start screen shows `build <first 7 of the SHA>` |
| Staging is broken after a deploy | Actions → Deploy staging → Run workflow on main with `sha` set to the last good commit. No rebuild |
| A deploy failed at the upload or at Pull and start | Warnings "lost the SSH connection … retry n of 3" on the run mean the job already retried 3 times: check that the VPS answers SSH as the admin user, then Re-run failed jobs (the images are already built). No such warnings means a real error on the VPS: read the step's output and the Diagnostics step (service status only; the server and Caddy logs stay on the VPS: deploy.sh --logs). A start that waits on .deploy.lock for 10 minutes means an earlier deploy.sh is stuck on the VPS: check deploy.sh --status there |
| GitHub is down and a rollback is needed | On the VPS: set `IMAGE_TAG` in `deploy.env` to an image still on the host, run `deploy.sh --no-pull` (DEPLOY.md, Rolling back) |
| Check the stack | `deploy.sh --status` and `deploy.sh --logs 100` as the deploy user, or open `https://<staging host>/health`. The start screen shows which client build is live and, if it differs, the server's |
| Take, list or restore a backup | DEPLOY.md, Backups |
| An uptime alert arrives on the phone | Monitoring, When an alert arrives |
| "Backup problem" alert on the phone | On the home server `sudo -u islands-backup /usr/local/bin/islands-backup-pull --status` and `journalctl -u islands-backup-pull -n 30`; then on the VPS `ls -l /opt/islands/offsite` and the backup service's log (`deploy.sh --logs`). Typical causes: the tunnel is down, the VPS dump failed ("pg_dump failed"), the Compose change was lost |
| Restore from the off-site copy (VPS lost) | Newest verified copy in `/var/backups/islands`; restore as in the scratch steps, into the new VPS's Postgres, with the server stopped (DEPLOY.md, Backups) |
| Locked out of SSH | Provider rescue system: mount the disk, fix `sshd_config` or `authorized_keys`, reboot |

## Ops TODOs

- [ ] Measure free memory with both stacks running; if it is tight, ask MAIN for memory limits in the compose file.
- [ ] Off-site backup copy (#163): decided (pull to the home server, 2026-12-11) and designed (Backups). The scripts are in `tools/islands-backup-pull/` (tested, shellcheck clean). Open: David merges the Compose proposal and does the install steps (Backups → Install).
- [ ] Test restore into a scratch database (#163): steps and the record table are in Backups; David runs it once and fills in the date. Then tick both items and update the Status row.
- [ ] Monitoring (#164): the check on the home server is designed (Monitoring). The scripts are in `tools/islands-uptime/` (tested, shellcheck clean). Open: David chooses the alert channel and the VPS disk method while installing (Monitoring → Install), installs and tests it, then this item is ticked and the Status row updated.
- [ ] Record the provider firewall and ufw state, so this tab matches the server.
- [ ] Check that the VPS installs security updates automatically.
- [ ] Move staging to an own domain during the friends alpha: DNS record, then update `STAGING_DOMAIN`, `DEPLOY_HOST` and `DEPLOY_KNOWN_HOSTS` (the host-key line is tied to the hostname).
- [ ] Production, later: its own GitHub environment `production` with its own key, and a backup plan before any friend's data lives there.
- [x] **G1 step 1, when G1 starts (after M1 tasks 4 and 5 merge):** run the server checks from Engineering → Art pipeline → G1b plan, step 1, on the home server: OS, CPU and AVX2, RAM, free disk (10–20 GB needed), GPU and the Docker GPU runtime, and what Satisfactory and any other containers there already use. Record them here in a Home server section. No changes to the server in this step.
- [x] **G1 tidy-up (local generation shelved 2026-10-14):** stop and remove the ComfyUI container, confirm nothing autostarts it and port 8188 is closed, keep the image and the read-only model files in `/srv/comfyui` while the disk has room, and update the Home server section. The self-hosted runner `art-local` and the G1.3 server steps are dropped.
- [ ] **After the G1.5 engine change merges:** check the staging deploy. It touches only the client, so expect Deploy staging green, `/health` reporting the new SHA, and the game loading in the browser on staging. Not ticked: G1 closed on 2026-10-17 and later deploys were green (for example 09d54a6 on 2026-10-20), but G1.5's own deploy run was never checked.
- [ ] **Every month on the 15th:** the PixelLab subscription renews. Check it renewed, or cancel it in time if art jobs are paused. A reminder arrives on the 13th (see Questions for David).

## Questions for David

Asked by OPERATIONS; three were answered on 2026-12-07.

- **Docker storage on the home server (2026-10-14), still open:** Docker images land on the root volume while the separate Docker volume sits almost empty. OPERATIONS offered to find out why and move Docker's storage location, and suggested `docker builder prune`. David wants storage tidy and persistent; the fix waits on the server's disk layout.
- **Backup retention against a hacked VPS (2026-12-13), open, changes the script:** keep at most one copy per UTC day in the newest 14? Today a VPS offering 14 or more readable dumps with newer names pushes the older daily copies out (the monthly firsts stay). One per day costs lead-dev a small change and nothing in normal running; without it, the exposure is accepted (Backups → Design).
- **Home server disk encryption (2026-12-13), open, a step while installing:** is the home server's disk encrypted? The backup copies hold password hashes (Backups). If not, encrypt the volume or add `age` before production; staging holds only test data.
- **Alert channel and VPS disk method (2026-12-13), not questions:** David picks ntfy, Telegram or a webhook in the env file, and A (recommended), B or C for the VPS disk, while installing (Monitoring). The script supports all of them, so no answer changes what is built.
- **WireGuard (2026-12-13), not a question:** whether SSH to the VPS works over the tunnel address is found out by step 1 of the off-site install; the fallback is the public SSH port.
- **Dependabot security updates:** on since 2026-12-07 (David). Fix PRs open automatically and run CI like any other PR.
- **IPv6 on the home server:** checked 2026-12-07 (David): the router shares no IPv6 port for the machine and independent port sharing is off, so the home services are not reachable from the internet over IPv6. The one sharing is SSH over IPv4.
- **PixelLab renewal reminder:** set up 2026-12-07 as a claude.ai scheduled task, on the 13th of each month at 09:36 Berlin time, two days before the renewal.

## What a Claude Code cloud session can do on GitHub

Observed 2026-10-17 to 2026-10-20.

- **It can:** push branches, open PRs, comment, delete and re-run workflow runs, and read branch protection and `security_and_analysis`.
- **It cannot:** change repo settings, branch protection, secret scanning or Dependabot; read or write environments, secrets or variables; touch runners or user-level GHCR package pages; download run logs. While the repo was private it also could not use the deployments API. David did all of those in the web UI or with his own `gh`.
- **The required check is matched by name:** `check + build`, the job name in `ci.yml`. The rule is a classic branch protection rule, not a ruleset. Renaming that job, or adding a required job, means updating the rule, or every PR waits on a check that never runs.
