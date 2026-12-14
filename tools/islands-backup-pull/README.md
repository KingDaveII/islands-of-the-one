# islands-backup-pull

The off-site copy of staging's database dumps, on David's home server (decision of 2026-12-11,
ticket #185: self-hosted, no object storage). Once an hour it lists the dumps the VPS offers
(read-only, rsync over SSH inside the tunnel), fetches the new ones, checks that `pg_restore` can
read each one to the end, records its SHA-256, re-checks every stored copy, prunes to the newest 14
plus each recent month's first, and messages the phone when the newest verified copy is too old or
a copy is damaged.

**The runbook is `docs/design-book/operations.md` → Backups**: the design, the env file's keys, the
install steps on both machines, the alarm and the test restore. This folder only holds the code.

| File | What |
| --- | --- |
| `islands-backup-pull.sh` | The script; installed as `/usr/local/bin/islands-backup-pull`. Its header lists the options and exit codes |
| `islands-backup-pull.service`, `islands-backup-pull.timer` | The systemd units (`/etc/systemd/system/`) |

Nothing here names a host, an address or a token: they live only in the env file on the home
server (`/etc/islands-backup/env`, mode 600). The script never prints `SRC`, and drops the error
text of `ssh` and `rsync` (it names the address); it logs their exit code instead.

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
and GNU coreutils, and skip where one is missing.

What the tests cannot show, because no real `rsync`, `ssh` or `rrsync` is involved: that the SSH
options, the `rrsync -ro` forced command and the `<user>@<address>:/` paths work together. The
runbook's `--dry-run` step on the home server is that test.

Lint by hand (not part of `pnpm check`): `shellcheck tools/islands-backup-pull/islands-backup-pull.sh`
and `systemd-analyze verify` on the two units.

The `notify` block is shared word for word with `tools/islands-uptime/islands-uptime.sh` (see its
README).
