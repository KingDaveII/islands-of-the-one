# islands-backup-pull

The off-site copy of staging's database dumps, on David's home server (decision of 2026-12-11,
ticket #185: self-hosted, no object storage). Once an hour it lists the dumps the VPS offers
(read-only, rsync over SSH inside the tunnel), fetches the new ones, checks that `pg_restore` can
read each one to the end, records its SHA-256, re-checks the stored copies, prunes to the newest 14
plus each recent month's first, and messages the phone when the newest verified copy is too old or
a copy is damaged.

**The re-check.** Every run looks that each copy with a line in `SHA256SUMS` still exists, and
hashes only the copies that have no line yet or are on the damaged list (a newly stored copy is
hashed once, when it is stored). Every stored copy is hashed once per UTC day, at the first run of
the day; the day is written to `<STATE_DIR>/last-recheck` only after that pass got through, so an
interrupted one is repeated by the next run. `--recheck` forces the full pass (`--dry-run --recheck`
shows its result and writes nothing). `--status` hashes only the copies on the damaged list.

**The damaged list** is `<STATE_DIR>/damaged`, one name per line, written by the script. A copy
found damaged or gone is on it and is a problem on every run, and nothing is pruned, until one of:

- its hash matches its `SHA256SUMS` line again (the good file was put back);
- its line was removed from `SHA256SUMS` by hand and the file is gone too;
- its line was removed by hand, the file is there and `pg_restore` can read all of it: it gets a new
  line. If `pg_restore` cannot, it stays a problem (`the stored copy <name> was damaged and has no
  checksum on record`).

Deleting a damaged file without removing its line turns it into `the stored copy <name> is gone`;
the script never forgets a copy by itself.

**The runbook is `docs/design-book/operations.md` → Backups**: the design, the env file's keys, the
install steps on both machines, the alarm and the test restore. This folder only holds the code.

| File | What |
| --- | --- |
| `islands-backup-pull.sh` | The script; installed as `/usr/local/bin/islands-backup-pull`. Its header lists the options and exit codes |
| `islands-backup-pull.service`, `islands-backup-pull.timer` | The systemd units (`/etc/systemd/system/`) |

Nothing here names a host, an address or a token: they live only in the env file on the home
server (`/etc/islands-backup/env`, mode 600). The script never prints `SRC`, and drops the error
text of `ssh` and `rsync` (it names the address); it logs their exit code instead.

**Env file only:** `SRC`, `NOTIFY_CHANNEL`, `NTFY_URL`, `TELEGRAM_TOKEN`, `TELEGRAM_CHAT_ID` and
`WEBHOOK_URL`. The script unsets them before it reads the file, so a variable of that name in the
environment is ignored, also when the file leaves it unset. The plain settings (`SSH_PORT`, `DEST`,
`STATE_DIR`, `KEY`, `KNOWN_HOSTS`, `KEEP_RECENT`, `KEEP_MONTHS`, `MAX_AGE_HOURS`, `MIN_BYTES`,
`REMIND_SECS`, `HEARTBEAT_HOUR`) may also be given in the environment for one run. `REMIND_SECS`
under 60 stops the run with exit 2 (0 would send a reminder on every run).

It is not a deploy artifact: after a change here, the script is copied to the home server again.

## Tests

`tools/islands-backup-pull.test.mjs`, part of `pnpm check`. To run them alone:

```bash
pnpm vitest run --project tools islands-backup-pull
```

They run the real script with stub `rsync`, `ssh` and `pg_restore` first on `PATH` (the "VPS" is a
temp folder; a "dump" is good if it starts with `PGDMP`), a listener on loopback as the phone's
channel, and temp folders for the env file, the state and the copies. The clock is `IOT_TEST_NOW`
(an epoch), which the script reads for the tests only. They need Linux with bash 4.4+, curl, flock
and GNU coreutils. Where one is missing they skip on a developer's machine and fail on CI (`CI`
set), naming what is missing. "A tool is not installed" is tested on a `PATH` that holds only the
stubs and links to the tools the script needs, so the machine's own `rsync`, `ssh` or `pg_restore`
cannot be found either.

What the tests cannot show, because no real `rsync`, `ssh` or `rrsync` is involved: that the SSH
options, the `rrsync -ro` forced command and the `<user>@<address>:/` paths work together. The
runbook's `--dry-run` step on the home server is that test.

Lint by hand (not part of `pnpm check`): `shellcheck tools/islands-backup-pull/islands-backup-pull.sh`
and `systemd-analyze verify` on the two units.

The `notify` block is shared word for word with `tools/islands-uptime/islands-uptime.sh` (see its
README).
