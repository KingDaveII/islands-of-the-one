# islands-uptime

The staging uptime check that runs on David's home server (decision of 2026-12-11, ticket #184: no
hosted uptime service). Once a minute it asks staging's `/health`; every 10th minute it reads the
disks. It messages the phone on a change of state (down, still down, recovered, disk warning, disk
unreadable, disk no longer watched) and once a day as a heartbeat, never once per failed check.

A disk that cannot be read (a `DISK_PATHS` entry `df` does not answer for, or a `VPS_DISK_CMD` that
fails, times out or prints anything but one number 0 to 100) is a state of its own per disk: the
read is logged, `Disk unreadable` goes out after 3 failed reads in a row, `Disk still unreadable`
every `DISK_REMIND_SECS`, `Disk readable again` at the first good read. A failed read is not an
exit 1 (an undelivered message is), and the disk's full-disk state is left as it was.

A disk that is no longer watched (its path was taken out of `DISK_PATHS`, or `VPS_DISK_CMD` was
unset) loses its state files at the next disk read. If a warning was open on it, the phone gets
`Disk no longer watched` once, naming the state file (`disk-home-_var`, `disk-unreadable-vps`),
and the file goes only once that message was delivered.

**The runbook is `docs/design-book/operations.md` → Monitoring**: what "down" means, the messages,
the env file's keys, how to install and how to test it on the machine. This folder only holds the
code.

| File | What |
| --- | --- |
| `islands-uptime.sh` | The script; installed as `/usr/local/bin/islands-uptime`. Its header lists the options and exit codes |
| `islands-uptime.service`, `islands-uptime.timer` | The systemd units (`/etc/systemd/system/`) |

Nothing here names a host, an address or a token: they live only in the env file on the home
server (`/etc/islands-uptime/env`, mode 600, e.g. `STAGING_HEALTH_URL="https://<staging host>/health"`).
A test checks that this folder stays that way.

**Env file only:** `STAGING_HEALTH_URL`, `VPS_DISK_CMD`, `NOTIFY_CHANNEL`, `NTFY_URL`,
`TELEGRAM_TOKEN`, `TELEGRAM_CHAT_ID` and `WEBHOOK_URL`. The script unsets them before it reads the
file, so a variable of that name in the environment is ignored, also when the file leaves it unset.
The plain settings (`STATE_DIR`, `FAIL_AFTER`, `OK_AFTER`, `TIMEOUT`, `REMIND_SECS`, `DISK_PATHS`,
`DISK_WARN_PCT`, `DISK_REMIND_SECS`, `VPS_DISK_TIMEOUT`, `HEARTBEAT_HOUR`, and the test switch
`FORCE_FAIL`) may also be given in the environment for one run. `REMIND_SECS` and
`DISK_REMIND_SECS` under 60 stop the run with exit 2 (0 would send a reminder on every run).

It is not a deploy artifact: after a change here, the script is copied to the home server again.

## Tests

`tools/islands-uptime.test.mjs`, part of `pnpm check`. To run them alone:

```bash
pnpm vitest run --project tools islands-uptime
```

They run the real script against a listener on loopback that plays `/health` (ok, HTTP 500, a wrong
body, a redirect, no answer) and the phone's channel (`webhook`, which can refuse a message), with a
stub `df` and temp folders for the env file and the state. The clock is `IOT_TEST_NOW` (an epoch),
which the script reads for the tests only. They need Linux with bash 4.4+, curl, flock and GNU
coreutils. Where one is missing they skip on a developer's machine and fail on CI (`CI` set), with
a message that names what is missing, so a runner without a tool cannot leave `pnpm check` green
with the scripts untested (`skipOrFail` in `tools/lib/home-server-test.mjs`).

For anyone who bisects: commit `a241214` (this folder's first) fails the test "share one notify
block" by itself, because the backup pull it compares with arrives in the next commit.

Lint by hand (not part of `pnpm check`, since neither tool is a dependency of the repo):
`shellcheck tools/islands-uptime/islands-uptime.sh` and `systemd-analyze verify` on the two units
(it reports the script as missing on a machine where it is not installed; nothing else).

The `notify` block (between `# >>> notify` and `# <<< notify`) is the same text as in
`tools/islands-backup-pull/islands-backup-pull.sh`; a test fails if the two differ. A new channel is
one more branch there, in both files.
