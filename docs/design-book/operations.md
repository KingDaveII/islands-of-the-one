# Operations

Owned by OPERATIONS. The server as it stands: hosting, access, network, backups, runbooks and open ops work. Exact commands live with the code in [docs/DEPLOY.md](https://github.com/KingDaveII/islands-of-the-one/blob/main/docs/DEPLOY.md); this tab says what exists, why, and what is still missing. Never put secrets, passwords, private keys or IP addresses here.

## Status

| Area | State |
| --- | --- |
| Staging | Live since 2026-10-08 (M0), on an sslip.io hostname |
| Deploys | Automatic on every push to main after CI; a manual run with a commit SHA rolls back. Since 2026-10-17 (#65) the upload and the start retry a dropped SSH connection up to 3 times, and only one deploy runs on the VPS at a time. The start screen shows the deployed build (`build <sha> · <date>`, plus the server's build when it differs) |
| Backups | Nightly on-host dumps, 7 days kept. No off-site copy, restore never tested |
| Monitoring | None beyond the deploy job's `/health` check |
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

David's own machine at home, behind DS-Lite (no public IPv4). It runs the Satisfactory dedicated server (players reach it through the VPS relay) and a set of home services. It hosted the G1.1 local art-generation spike; since local generation was shelved (2026-10-14), nothing from the game project runs here. Hardware checked on 2026-10-13 (G1.0, read-only).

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
| `islands_caddy_data`, `islands_caddy_config` | Certificates and Caddy state | Caddy |

## Backups

- **Now:** the `backup` service runs `pg_dump` every night at 03:00 UTC into `islands_pgbackups` and deletes dumps older than 7 days.
- **What that covers:** a bad migration, a bug that corrupts data, a mistaken delete.
- **What it does not cover:** losing the VPS or its disk, because the dumps sit on the same machine.
- **Restore:** steps are in DEPLOY.md, but no restore has been tested yet. A backup counts as done once there is an off-site copy and a successful test restore is recorded here.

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
| Locked out of SSH | Provider rescue system: mount the disk, fix `sshd_config` or `authorized_keys`, reboot |

## Ops TODOs

- [ ] Measure free memory with both stacks running; if it is tight, ask MAIN for memory limits in the compose file.
- [ ] Decide and set up an off-site backup copy, for example a nightly pull to the home server through WireGuard, or object storage.
- [ ] Run a test restore into a scratch database and record the date here.
- [ ] Monitoring: an external uptime check on `/health` with an alert to David's phone, and a disk-space warning.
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
- **Dependabot security updates:** on since 2026-12-07 (David). Fix PRs open automatically and run CI like any other PR.
- **IPv6 on the home server:** checked 2026-12-07 (David): the router shares no IPv6 port for the machine and independent port sharing is off, so the home services are not reachable from the internet over IPv6. The one sharing is SSH over IPv4.
- **PixelLab renewal reminder:** set up 2026-12-07 as a claude.ai scheduled task, on the 13th of each month at 09:36 Berlin time, two days before the renewal.

## What a Claude Code cloud session can do on GitHub

Observed 2026-10-17 to 2026-10-20.

- **It can:** push branches, open PRs, comment, delete and re-run workflow runs, and read branch protection and `security_and_analysis`.
- **It cannot:** change repo settings, branch protection, secret scanning or Dependabot; read or write environments, secrets or variables; touch runners or user-level GHCR package pages; download run logs. While the repo was private it also could not use the deployments API. David did all of those in the web UI or with his own `gh`.
- **The required check is matched by name:** `check + build`, the job name in `ci.yml`. The rule is a classic branch protection rule, not a ruleset. Renaming that job, or adding a required job, means updating the rule, or every PR waits on a check that never runs.
