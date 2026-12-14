# islands-uptime

The staging uptime check that runs on David's home server (decision of 2026-12-11, ticket #184: no
hosted uptime service). Once a minute it asks staging's `/health`; every 10th minute it reads the
disks. It messages the phone on a change of state (down, still down, recovered, disk warning) and
once a day as a heartbeat, never once per failed check.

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
coreutils, and skip where one is missing.

Lint by hand (not part of `pnpm check`, since neither tool is a dependency of the repo):
`shellcheck tools/islands-uptime/islands-uptime.sh` and `systemd-analyze verify` on the two units
(it reports the script as missing on a machine where it is not installed; nothing else).

The `notify` block (between `# >>> notify` and `# <<< notify`) is the same text as in
`tools/islands-backup-pull/islands-backup-pull.sh`; a test fails if the two differ. A new channel is
one more branch there, in both files.
