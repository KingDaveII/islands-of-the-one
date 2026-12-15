/**
 * Tests of tools/islands-backup-pull/islands-backup-pull.sh, the off-site backup pull that runs on
 * the home server (docs/design-book/operations.md -> Backups). The real script runs with stub
 * `rsync`, `ssh` and `pg_restore` on PATH (the "VPS" is a temp folder), a loopback listener as the
 * phone's channel and the script's IOT_TEST_NOW as the clock. Where bash 4.4+, curl, flock or GNU
 * coreutils are missing the file is skipped on a developer's machine and fails on CI (`CI` set).
 */
import { createHash } from 'node:crypto';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  makeSandbox,
  missingMessage,
  missingTools,
  runScript,
  skipOrFail,
  startListener,
  utc,
  which,
} from './lib/home-server-test.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, 'islands-backup-pull/islands-backup-pull.sh');
/** Everything the script and the stubs call that is not a bash builtin (the list a bare PATH needs). */
const TOOLS = [
  'bash',
  'env',
  'stat',
  'id',
  'mkdir',
  'mv',
  'rm',
  'cp',
  'cat',
  'head',
  'cut',
  'curl',
  'flock',
  'timeout',
  'sha256sum',
  'awk',
  'sort',
  'du',
  'date',
];
const MISSING = missingTools(TOOLS);
const CAN = skipOrFail(MISSING);

/** The "VPS": lists and hands out the files of $FAKE_REMOTE; `.down` in it means no connection. */
const FAKE_RSYNC = `#!/usr/bin/env bash
printf '%s\\n' "$*" >>"$FAKE_LOG"
[ -e "$FAKE_REMOTE/.down" ] && exit 255
list=0; args=()
while [ $# -gt 0 ]; do
  case $1 in
    --list-only) list=1 ;;
    -e) shift ;;
    -*) ;;
    *) args+=("$1") ;;
  esac
  shift
done
if [ "$list" = 1 ]; then
  echo 'drwxr-s---          4,096 2026/12/13 03:00:05 .'
  for f in "$FAKE_REMOTE"/*; do
    [ -e "$f" ] || continue
    printf -- '-rw-r----- %14s 2026/12/13 03:00:05 %s\\n' "$(stat -c %s "$f")" "\${f##*/}"
  done
  exit 0
fi
cp "$FAKE_REMOTE/\${args[0]#*:/}" "\${args[1]}"
`;
/** Reads a "dump" the way the script asks (\`--file=/dev/null <path>\`): good if it starts PGDMP. */
const FAKE_PG_RESTORE = `#!/usr/bin/env bash
[ "$1" = --file=/dev/null ] || exit 64
[ "$(head -c 5 "$2")" = PGDMP ]
`;

const STUBS = { rsync: FAKE_RSYNC, ssh: '#!/bin/sh\nexit 0\n', pg_restore: FAKE_PG_RESTORE };

const dumpName = (y, mo, d, h = 3) =>
  `game-${y}${String(mo).padStart(2, '0')}${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}0005Z.dump`;
const goodDump = (seed) => `PGDMP${seed}${'x'.repeat(2000)}`;

if (CAN === 'fail') {
  it('islands-backup-pull: this runner has what the script needs', () => {
    expect.fail(missingMessage(MISSING));
  });
}

describe.skipIf(CAN !== 'run')('islands-backup-pull', { timeout: 60_000 }, () => {
  let listener;
  let box;
  let dest;
  let state;
  let remote;

  beforeAll(async () => {
    listener = await startListener();
  });
  afterAll(async () => {
    await listener.close();
  });
  beforeEach(() => {
    listener.state.notifyStatus = 200;
    listener.state.attempts.length = 0;
    listener.state.posts.length = 0;
    box = makeSandbox('iot-backup-');
    dest = box.path('copies');
    state = box.path('state');
    remote = box.path('vps');
    mkdirSync(remote);
    for (const [name, script] of Object.entries(STUBS)) box.stub(name, script);
    writeFileSync(box.path('rsync.log'), '');
    env();
  });
  afterEach(() => box.remove());

  const env = (extra = {}, mode = 0o600) =>
    box.writeEnv(
      {
        SRC: 'offsite@tunnel.invalid',
        SSH_PORT: 2222,
        NOTIFY_CHANNEL: 'webhook',
        WEBHOOK_URL: `${listener.origin}/hook`,
        HEARTBEAT_HOUR: 'off',
        ...extra,
      },
      mode,
    );
  const run = (now, args = [], extra = {}) =>
    runScript(SCRIPT, box, args, {
      IOT_BACKUP_ENV: box.envFile,
      DEST: dest,
      STATE_DIR: state,
      IOT_TEST_NOW: now,
      FAKE_REMOTE: remote,
      FAKE_LOG: box.path('rsync.log'),
      ...extra,
    });
  const offer = (name, content = goodDump(name)) => writeFileSync(join(remote, name), content);
  /** Puts verified-looking copies straight into the copy folder (the next run records their checksums). */
  const seed = (names) => {
    mkdirSync(dest, { recursive: true });
    for (const n of names) writeFileSync(join(dest, n), goodDump(n));
  };
  const stored = () =>
    readdirSync(dest)
      .filter((n) => n.endsWith('.dump'))
      .sort();
  const sums = () =>
    readFileSync(join(dest, 'SHA256SUMS'), 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => line.split('  '));
  /** SHA256SUMS lists exactly the stored copies, each with its real checksum. */
  const expectSumsConsistent = () => {
    expect(sums().map(([, n]) => n)).toEqual(stored());
    for (const [hash, name] of sums()) {
      expect(hash).toBe(
        createHash('sha256')
          .update(readFileSync(join(dest, name)))
          .digest('hex'),
      );
    }
  };
  const messages = () => listener.state.posts.map((p) => `${p.title}: ${p.message}`);
  const fetches = () =>
    readFileSync(box.path('rsync.log'), 'utf8')
      .split('\n')
      .filter((l) => l && !l.includes('--list-only'));

  const D13 = dumpName(2026, 12, 13);
  const NOW = utc(2026, 12, 13, 4, 25);
  const HOUR = 3600;

  it('fetches a new dump, verifies it, stores it with its checksum and stays silent', async () => {
    offer(D13);
    offer(`${D13}.partial`, 'half a dump');
    offer('game-manual.dump');
    offer('notes.txt', 'not a dump');
    const r = await run(NOW);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain(`stored ${D13}`);
    expect(stored()).toEqual([D13]);
    expect(readFileSync(join(dest, D13), 'utf8')).toBe(goodDump(D13));
    expect(statSync(join(dest, D13)).mode & 0o777).toBe(0o600);
    expect(statSync(join(dest, 'SHA256SUMS')).mode & 0o777).toBe(0o600);
    expectSumsConsistent();
    expect(fetches()).toHaveLength(1);
    expect(readdirSync(join(dest, 'incoming')).filter((n) => n.startsWith('game-'))).toEqual([]);
    expect(listener.state.attempts).toEqual([]);

    // The next hour: nothing new, nothing fetched again.
    expect((await run(NOW + HOUR)).code).toBe(0);
    expect(fetches()).toHaveLength(1);
    expectSumsConsistent();
  });

  it('asks ssh for the key, strict host-key checking and no prompts, and logs no address', async () => {
    offer(D13);
    const r = await run(NOW);
    const log = readFileSync(box.path('rsync.log'), 'utf8');
    for (const opt of [
      '-F /dev/null',
      '-p 2222',
      '-i /etc/islands-backup/id_ed25519',
      '-o IdentitiesOnly=yes',
      '-o BatchMode=yes',
      '-o StrictHostKeyChecking=yes',
      '-o UserKnownHostsFile=/etc/islands-backup/known_hosts',
    ]) {
      expect(log).toContain(opt);
    }
    expect(log).toContain('offsite@tunnel.invalid:/');
    expect(r.stdout + r.stderr).not.toContain('tunnel.invalid');
  });

  it('rejects a dump pg_restore cannot read, and one that is too small, and says so once', async () => {
    offer(D13, 'this is not a dump at all, but it is long enough'.repeat(40));
    let r = await run(NOW);
    expect(r.code).toBe(0);
    expect(stored()).toEqual([]);
    expect(readdirSync(join(dest, 'rejected'))).toEqual([D13]);
    expect(messages()).toEqual([
      `Backup problem: no verified copy at all; the fetched dump ${D13} failed verification`,
    ]);
    await run(NOW + HOUR); // fetched again, rejected again, no second message
    expect(messages()).toHaveLength(1);

    const small = dumpName(2026, 12, 13, 5);
    offer(small, 'PGDMP');
    await run(NOW + 2 * HOUR);
    expect(stored()).toEqual([]);
    expect(readdirSync(join(dest, 'rejected')).sort()).toEqual([D13, small]);
    expect(messages()).toHaveLength(1);
  });

  it('a rejected dump alerts while it is the newest, recovers with a good newer one and is then left alone', async () => {
    const d12 = dumpName(2026, 12, 12);
    offer(d12);
    await run(utc(2026, 12, 12, 4, 25));
    offer(D13, 'garbage'.repeat(400));
    await run(NOW);
    expect(stored()).toEqual([d12]);
    expect(messages()).toEqual([`Backup problem: the fetched dump ${D13} failed verification`]);

    const d14 = dumpName(2026, 12, 14);
    offer(d14);
    await run(utc(2026, 12, 14, 4, 25));
    expect(stored()).toEqual([d12, d14]);
    expect(messages().slice(1)).toEqual([`Backup recovered: Newest copy: ${d14}`]);
    const before = fetches().length;
    await run(utc(2026, 12, 14, 5, 25));
    expect(fetches()).toHaveLength(before); // the bad one is not fetched every hour
    expect(messages()).toHaveLength(2);
    expectSumsConsistent();
  });

  it('the freshness alarm: over MAX_AGE_HOURS, one message, a reminder every REMIND_SECS, recovered once', async () => {
    offer(D13);
    await run(NOW);
    writeFileSync(join(remote, '.down'), '');
    const made = utc(2026, 12, 13, 3, 0, 5);

    let r = await run(made + 27 * HOUR); // exactly 27 h: still fine
    expect(r.code).toBe(0);
    expect(r.stdout).toContain('could not list the VPS folder (rsync exit 255)');
    expect(listener.state.attempts).toEqual([]);

    await run(made + 28 * HOUR);
    await run(made + 29 * HOUR);
    expect(messages()).toEqual(['Backup problem: newest copy is 28 h old']);

    await run(made + 28 * HOUR + 43200 - 60);
    expect(messages()).toHaveLength(1);
    await run(made + 28 * HOUR + 43200);
    await run(made + 28 * HOUR + 43200 + HOUR);
    expect(messages().slice(1)).toEqual(['Backup problem (reminder): newest copy is 40 h old']);

    rmSync(join(remote, '.down'));
    const d15 = dumpName(2026, 12, 15);
    offer(d15);
    await run(utc(2026, 12, 15, 4, 25));
    await run(utc(2026, 12, 15, 5, 25));
    expect(messages().slice(2)).toEqual([`Backup recovered: Newest copy: ${d15}`]);
  });

  it('an undelivered alert is retried by the next run; so is an undelivered recovery', async () => {
    seed([dumpName(2026, 12, 10)]);
    listener.state.notifyStatus = 500;
    let r = await run(NOW);
    expect(r.code).toBe(1);
    expect(r.stderr).toContain('notify: not delivered');
    expect(existsSync(join(state, 'alert'))).toBe(false);
    listener.state.notifyStatus = 200;
    expect((await run(NOW + HOUR)).code).toBe(0);
    await run(NOW + 2 * HOUR);
    expect(listener.state.attempts).toHaveLength(2);
    expect(messages()).toEqual(['Backup problem: newest copy is 74 h old']);

    offer(D13);
    listener.state.notifyStatus = 500;
    r = await run(NOW + 3 * HOUR);
    expect(r.code).toBe(1);
    expect(existsSync(join(state, 'alert'))).toBe(true);
    listener.state.notifyStatus = 200;
    await run(NOW + 4 * HOUR);
    await run(NOW + 5 * HOUR);
    expect(messages().slice(1)).toEqual([`Backup recovered: Newest copy: ${D13}`]);
  });

  it('a new kind of problem is a change of state: it does not wait for the reminder', async () => {
    const d10 = dumpName(2026, 12, 10);
    const d9 = dumpName(2026, 12, 9);
    seed([d9, d10]);
    await run(NOW);
    expect(messages()).toEqual(['Backup problem: newest copy is 73 h old']);
    appendFileSync(join(dest, d9), 'bit rot');
    await run(NOW + HOUR, ['--recheck']); // the daily pass, now
    await run(NOW + 2 * HOUR);
    expect(messages().slice(1)).toEqual([
      `Backup problem: the stored copy ${d9} no longer matches its checksum; newest copy is 74 h old`,
    ]);
  });

  it('retention: the newest KEEP_RECENT plus the first copy of each of the last KEEP_MONTHS months', async () => {
    const names = [
      dumpName(2026, 8, 30),
      dumpName(2026, 9, 2), // first of September: outside the last 3 months with copies
      dumpName(2026, 9, 3),
      dumpName(2026, 10, 1), // kept: first of October
      dumpName(2026, 10, 2),
      dumpName(2026, 10, 31),
      dumpName(2026, 11, 3), // kept: first of November
      dumpName(2026, 11, 4),
      dumpName(2026, 12, 9), // kept: first of December
      dumpName(2026, 12, 10),
      dumpName(2026, 12, 11), // kept: newest 3
      dumpName(2026, 12, 12),
      D13,
    ];
    seed(names);
    env({ KEEP_RECENT: 3, KEEP_MONTHS: 3 });
    const r = await run(NOW);
    expect(r.code).toBe(0);
    expect(stored()).toEqual([
      dumpName(2026, 10, 1),
      dumpName(2026, 11, 3),
      dumpName(2026, 12, 9),
      dumpName(2026, 12, 11),
      dumpName(2026, 12, 12),
      D13,
    ]);
    expect(r.stdout).toContain(`pruned ${dumpName(2026, 12, 10)}`);
    expect(r.stdout).toContain('copies: 6;');
    // Every pruned file's line left SHA256SUMS; the rest still check out, with sha256sum itself too.
    expectSumsConsistent();
    const check = await runScript('/usr/bin/env', box, [
      'sh',
      '-c',
      `cd "${dest}" && sha256sum -c --quiet SHA256SUMS`,
    ]);
    expect(check.code).toBe(0);
    expect(listener.state.attempts).toEqual([]);

    // A pruned dump the VPS still offers is not fetched back, and a second run prunes nothing.
    offer(dumpName(2026, 12, 10));
    const again = await run(NOW + HOUR);
    expect(again.stdout).not.toContain('pruned');
    expect(fetches()).toEqual([]);
    expect(stored()).toHaveLength(6);
  });

  it('keeps everything with the defaults until there are more than 14 copies', async () => {
    const names = Array.from({ length: 16 }, (_, i) => dumpName(2026, 11, 10 + i));
    seed(names.slice(0, 14));
    await run(utc(2026, 11, 23, 4, 25));
    expect(stored()).toHaveLength(14);
    offer(names[14]);
    offer(names[15]);
    await run(utc(2026, 11, 25, 4, 25));
    // 16 copies: the newest 14, and the 10th as November's first.
    expect(stored()).toEqual([names[0], ...names.slice(2)]);
    expectSumsConsistent();
  });

  it('a damaged or vanished stored copy is reported, and nothing is pruned while it lasts', async () => {
    const names = [9, 10, 11, 12, 13].map((d) => dumpName(2026, 12, d));
    seed(names);
    await run(NOW);
    expectSumsConsistent();

    writeFileSync(join(dest, names[4]), goodDump('changed on disk'));
    rmSync(join(dest, names[1]));
    env({ KEEP_RECENT: 1, KEEP_MONTHS: 0 });
    const r = await run(NOW + HOUR, ['--recheck']);
    expect(r.stdout).toContain('not pruning');
    expect(stored()).toEqual([names[0], names[2], names[3], names[4]]);
    expect(messages()).toEqual([
      `Backup problem: the stored copy ${names[1]} is gone; the stored copy ${names[4]} no longer matches its checksum`,
    ]);
    expect((await run(NOW + HOUR, ['--status'])).stdout).toMatch(/problem\n$/);
  });

  /** A \`sha256sum\` that notes each file it is asked for, then hashes it for real. */
  const countHashes = () => {
    const real = which('sha256sum');
    writeFileSync(box.path('hashed.log'), '');
    box.stub(
      'sha256sum',
      `#!/bin/sh\nfor a; do f=$a; done\nprintf '%s\\n' "\${f##*/}" >>"${box.path('hashed.log')}"\nexec ${real} "$@"\n`,
    );
    return () => {
      const names = readFileSync(box.path('hashed.log'), 'utf8').split('\n').filter(Boolean);
      writeFileSync(box.path('hashed.log'), '');
      return names.sort();
    };
  };
  const DAY0 = utc(2026, 12, 13, 0, 25);
  const NAMES = [9, 10, 11, 12].map((d) => dumpName(2026, 12, d));
  /** These tests are about the stored copies, not their age. */
  const AGELESS = { MAX_AGE_HOURS: 1000 };

  it('hashes every stored copy once per UTC day; the other runs only look that each one exists', async () => {
    env(AGELESS);
    seed(NAMES);
    await run(DAY0); // records the four checksums
    const hashed = countHashes();
    expect(readFileSync(join(state, 'last-recheck'), 'utf8')).toBe('2026-12-13\n');

    for (let h = 1; h <= 23; h++) expect((await run(DAY0 + h * HOUR)).code).toBe(0);
    expect(hashed()).toEqual([]);

    // A newly stored copy is hashed once, when it is stored, and nothing else with it.
    offer(D13);
    await run(DAY0 + 23 * HOUR + 60);
    expect(hashed()).toEqual([D13]);

    // The first run of the next UTC day hashes all five, the one after it none.
    await run(DAY0 + 24 * HOUR);
    expect(hashed()).toEqual([...NAMES, D13]);
    expect(readFileSync(join(state, 'last-recheck'), 'utf8')).toBe('2026-12-14\n');
    await run(DAY0 + 25 * HOUR);
    expect(hashed()).toEqual([]);
    expect(listener.state.attempts).toEqual([]);
  });

  it('the day of the recheck is UTC, whatever the time zone of the machine', async () => {
    env(AGELESS);
    seed(NAMES);
    await run(utc(2026, 12, 13, 22, 25), [], { TZ: 'Europe/Berlin' }); // 23:25 in Berlin
    const hashed = countHashes();
    await run(utc(2026, 12, 13, 23, 25), [], { TZ: 'Europe/Berlin' }); // the 14th in Berlin, not in UTC
    expect(hashed()).toEqual([]);
    await run(utc(2026, 12, 14, 0, 25), [], { TZ: 'Europe/Berlin' });
    expect(hashed()).toEqual(NAMES);
  });

  it('damage found by the daily pass stays a problem on the hourly runs, blocks pruning, and ends when the copy matches again', async () => {
    env(AGELESS);
    seed(NAMES);
    await run(DAY0);
    const good = readFileSync(join(dest, NAMES[1]));
    appendFileSync(join(dest, NAMES[1]), 'bit rot');

    // Not seen the same day: the hourly run does not hash.
    await run(DAY0 + HOUR);
    expect(listener.state.attempts).toEqual([]);
    expect(existsSync(join(state, 'damaged'))).toBe(false);

    const text = `the stored copy ${NAMES[1]} no longer matches its checksum`;
    await run(DAY0 + 24 * HOUR);
    expect(messages()).toEqual([`Backup problem: ${text}`]);
    expect(readFileSync(join(state, 'damaged'), 'utf8')).toBe(`${NAMES[1]}\n`);

    // The next hourly runs: still a problem (no "recovered"), only the damaged copy is hashed,
    // nothing is pruned, and --status says so without writing.
    const hashed = countHashes();
    env({ ...AGELESS, KEEP_RECENT: 1, KEEP_MONTHS: 0 });
    const r = await run(DAY0 + 25 * HOUR);
    expect(r.stdout).toContain(`problem: ${text}`);
    expect(r.stdout).toContain('not pruning');
    expect(hashed()).toEqual([NAMES[1]]);
    const status = await run(DAY0 + 25 * HOUR, ['--status']);
    expect(status.code).toBe(1);
    expect(status.stdout).toContain(`problem: ${text}`);
    expect(hashed()).toEqual([NAMES[1]]);
    await run(DAY0 + 26 * HOUR);
    expect(messages()).toHaveLength(1);
    expect(stored()).toEqual(NAMES);

    // David puts the good bytes back: off the list, recovered, and pruning goes on.
    writeFileSync(join(dest, NAMES[1]), good);
    const fixed = await run(DAY0 + 27 * HOUR);
    expect(messages().slice(1)).toEqual([`Backup recovered: Newest copy: ${NAMES[3]}`]);
    expect(existsSync(join(state, 'damaged'))).toBe(false);
    expect(fixed.stdout).toContain(`pruned ${NAMES[0]}`);
    expect(stored()).toEqual([NAMES[3]]);
    expectSumsConsistent();
  });

  it('a copy that is gone stays a problem until its line leaves SHA256SUMS; a damaged copy that is deleted counts as gone', async () => {
    env(AGELESS);
    seed(NAMES);
    await run(DAY0);
    rmSync(join(dest, NAMES[0]));
    appendFileSync(join(dest, NAMES[2]), 'bit rot');
    await run(DAY0 + 24 * HOUR);
    expect(messages()).toEqual([
      `Backup problem: the stored copy ${NAMES[0]} is gone; the stored copy ${NAMES[2]} no longer matches its checksum`,
    ]);
    expect(readFileSync(join(state, 'damaged'), 'utf8')).toBe(`${NAMES[0]}\n${NAMES[2]}\n`);

    // Deleting the damaged file alone does not end it: it is "gone" now.
    rmSync(join(dest, NAMES[2]));
    let r = await run(DAY0 + 25 * HOUR);
    expect(r.stdout).toContain(`problem: the stored copy ${NAMES[2]} is gone`);
    expect(readFileSync(join(state, 'damaged'), 'utf8')).toBe(`${NAMES[0]}\n${NAMES[2]}\n`);

    // Both lines removed by hand: fine again.
    const keep = sums().filter(([, n]) => n !== NAMES[0] && n !== NAMES[2]);
    writeFileSync(join(dest, 'SHA256SUMS'), keep.map((l) => `${l.join('  ')}\n`).join(''));
    r = await run(DAY0 + 26 * HOUR);
    expect(r.stdout).toContain('problems: 0');
    expect(existsSync(join(state, 'damaged'))).toBe(false);
    expect(messages().at(-1)).toBe(`Backup recovered: Newest copy: ${NAMES[3]}`);
    expectSumsConsistent();
  });

  it('a damaged copy whose line was removed gets a new one only if pg_restore can read it', async () => {
    env(AGELESS);
    seed(NAMES);
    await run(DAY0);
    writeFileSync(join(dest, NAMES[1]), 'garbage'.repeat(400));
    await run(DAY0 + 24 * HOUR);
    const keep = sums().filter(([, n]) => n !== NAMES[1]);
    writeFileSync(join(dest, 'SHA256SUMS'), keep.map((l) => `${l.join('  ')}\n`).join(''));

    const text = `the stored copy ${NAMES[1]} was damaged and has no checksum on record`;
    let r = await run(DAY0 + 25 * HOUR);
    expect(r.stdout).toContain(`problem: ${text}`);
    expect(sums().map(([, n]) => n)).not.toContain(NAMES[1]);
    expect((await run(DAY0 + 25 * HOUR, ['--status'])).stdout).toContain(`problem: ${text}`);

    writeFileSync(join(dest, NAMES[1]), goodDump('a readable replacement'));
    r = await run(DAY0 + 26 * HOUR);
    expect(r.stdout).toContain(`recorded the missing checksum of ${NAMES[1]}`);
    expect(r.stdout).toContain('problems: 0');
    expect(existsSync(join(state, 'damaged'))).toBe(false);
    expectSumsConsistent();
  });

  it('an interrupted daily pass is repeated: the day is recorded only when the pass got through', async () => {
    env(AGELESS);
    seed(NAMES);
    await run(DAY0);
    const hashed = countHashes();
    // The second hash of the next day's pass kills the run (the script and the subshell that
    // asked for the hash), as systemd's time limit or a power cut would.
    const real = which('sha256sum');
    box.stub(
      'sha256sum',
      [
        '#!/bin/sh',
        'for a; do f=$a; done',
        `printf '%s\\n' "\${f##*/}" >>"${box.path('hashed.log')}"`,
        `if [ "$(wc -l <"${box.path('hashed.log')}")" -ge 2 ]; then`,
        '  p=$PPID; chain=',
        '  while grep -q islands-backup-pull "/proc/$p/cmdline" 2>/dev/null; do',
        '    chain="$p $chain"; read -r _ _ _ p _ <"/proc/$p/stat"',
        '  done',
        '  kill -KILL $chain', // the script itself first, so it cannot go on to the next copy
        '  exit 1',
        'fi',
        `exec ${real} "$@"`,
        '',
      ].join('\n'),
    );
    const killed = await run(DAY0 + 24 * HOUR);
    expect(killed.code).not.toBe(0);
    expect(killed.stdout).toBe('');
    expect(readFileSync(join(state, 'last-recheck'), 'utf8')).toBe('2026-12-13\n');
    expect(hashed()).toHaveLength(2);

    countHashes();
    await run(DAY0 + 25 * HOUR);
    expect(hashed()).toEqual(NAMES);
    expect(readFileSync(join(state, 'last-recheck'), 'utf8')).toBe('2026-12-14\n');
    await run(DAY0 + 26 * HOUR);
    expect(hashed()).toEqual([]);
  });

  it('--recheck hashes every copy now; with --dry-run it shows the result and writes nothing', async () => {
    env(AGELESS);
    seed(NAMES);
    await run(DAY0);
    appendFileSync(join(dest, NAMES[3]), 'bit rot');
    const hashed = countHashes();
    const text = `the stored copy ${NAMES[3]} no longer matches its checksum`;

    const dry = await run(DAY0 + HOUR, ['--dry-run', '--recheck']);
    expect(dry.code).toBe(0);
    expect(dry.stdout).toContain('recheck: hashed 4 of 4 copies; problems: 1');
    expect(dry.stdout).toContain(`problem: ${text}`);
    expect(hashed()).toEqual(NAMES);
    expect(existsSync(join(state, 'damaged'))).toBe(false);
    expect(listener.state.attempts).toEqual([]);

    // A plain --dry-run hashes nothing.
    await run(DAY0 + HOUR, ['--dry-run']);
    expect(hashed()).toEqual([]);

    await run(DAY0 + HOUR, ['--recheck']);
    expect(hashed()).toEqual(NAMES);
    expect(messages()).toEqual([`Backup problem: ${text}`]);
    expect(readFileSync(join(state, 'damaged'), 'utf8')).toBe(`${NAMES[3]}\n`);
    expect(readFileSync(join(state, 'last-recheck'), 'utf8')).toBe('2026-12-13\n');

    for (const args of [
      ['--status', '--recheck'],
      ['--test-notify', '--recheck'],
      ['--dry-run', '--status'],
    ]) {
      const r = await run(DAY0 + HOUR, args);
      expect(r.code, args.join(' ')).toBe(2);
      expect(r.stderr).toContain('usage:');
    }
  });

  it.each(['rsync', 'ssh', 'pg_restore'])(
    'a missing %s is reported to the phone as a problem, not a crash',
    async (tool) => {
      seed([dumpName(2026, 12, 12)]);
      offer(D13);
      // A PATH with the stubs and the tools the script needs, and no other copy of the three.
      rmSync(join(box.stubs, tool));
      const PATH = box.pathWithOnly(TOOLS);
      let r = await run(NOW, [], { PATH });
      expect(r.code).toBe(0);
      expect(r.stdout).toContain(`pull: ${tool} is not installed`);
      expect(messages()).toEqual([`Backup problem: ${tool} is not installed on the home server`]);
      expect(fetches()).toEqual([]);
      expect(stored()).toEqual([dumpName(2026, 12, 12)]);
      expectSumsConsistent();

      // The next run says it again in the log, not on the phone.
      r = await run(NOW + 60, [], { PATH });
      expect(r.stdout).toContain(`problem: ${tool} is not installed on the home server`);
      expect(messages()).toHaveLength(1);
      // --status does not pull, so it needs none of the three.
      const status = await run(NOW + 60, ['--status'], { PATH });
      expect(status.stdout).toMatch(/problems: 0\nok\n$/);

      // Installed again: recovered, and the pull goes on.
      box.stub(tool, STUBS[tool]);
      const back = await run(NOW + 120, [], { PATH });
      expect(back.stdout).toContain(`stored ${D13}`);
      expect(messages().slice(1)).toEqual([`Backup recovered: Newest copy: ${D13}`]);
    },
  );

  it('a copy without a checksum line gets one (a run that died between the move and the record)', async () => {
    offer(D13);
    await run(NOW);
    writeFileSync(join(dest, 'SHA256SUMS'), '');
    const r = await run(NOW + HOUR);
    expect(r.stdout).toContain(`recorded the missing checksum of ${D13}`);
    expectSumsConsistent();
  });

  it('a SHA256SUMS that cannot be written is a problem, said once; nothing is pruned without it (#363)', async () => {
    // Its temporary file's name is taken by a folder: the write fails for any user, root too.
    const names = [9, 10, 11, 12, 13].map((d) => dumpName(2026, 12, d));
    seed(names);
    mkdirSync(join(dest, 'SHA256SUMS.tmp'));
    const first = await run(NOW);
    expect(first.stdout).toContain('problem: could not write SHA256SUMS');
    expect(messages()).toEqual(['Backup problem: could not write SHA256SUMS']);
    expect(existsSync(join(dest, 'SHA256SUMS'))).toBe(false);
    // The next hour it is still so, and still one message.
    await run(NOW + HOUR);
    expect(messages()).toHaveLength(1);

    // Writable again: the checksums are recorded and the problem ends.
    rmSync(join(dest, 'SHA256SUMS.tmp'), { recursive: true });
    expect((await run(NOW + 2 * HOUR)).code).toBe(0);
    expectSumsConsistent();
    expect(messages()).toHaveLength(2);
    expect(messages()[1]).not.toContain('could not write');

    // Pruning rewrites the file before it deletes a copy: when that write fails no copy is deleted.
    mkdirSync(join(dest, 'SHA256SUMS.tmp'));
    env({ KEEP_RECENT: 1, KEEP_MONTHS: 0 });
    const pruning = await run(NOW + 3 * HOUR);
    expect(pruning.stdout).toContain('problem: could not write SHA256SUMS');
    expect(stored()).toEqual(names);
    expectSumsConsistent();
    rmSync(join(dest, 'SHA256SUMS.tmp'), { recursive: true });
    await run(NOW + 4 * HOUR);
    expect(stored()).toEqual([names[4]]);
    expectSumsConsistent();
  });

  it('a damaged list that cannot be written is a problem beside the damage, and the damage is still found each run (#363)', async () => {
    seed(NAMES);
    await run(DAY0, [], AGELESS);
    expectSumsConsistent();
    writeFileSync(join(dest, NAMES[1]), goodDump('changed on disk'));
    mkdirSync(join(state, 'damaged.tmp'));
    const r = await run(DAY0 + HOUR, ['--recheck'], AGELESS);
    expect(r.stdout).toContain('problem: could not write the damaged list');
    expect(messages()).toEqual([
      `Backup problem: the stored copy ${NAMES[1]} no longer matches its checksum; could not write the damaged list`,
    ]);
    expect(existsSync(join(state, 'damaged'))).toBe(false);

    // Writable again: the list is kept, and only the damage is left to say.
    rmSync(join(state, 'damaged.tmp'), { recursive: true });
    const next = await run(DAY0 + 2 * HOUR, ['--recheck'], AGELESS);
    expect(next.stdout).not.toContain('could not write');
    expect(readFileSync(join(state, 'damaged'), 'utf8')).toBe(`${NAMES[1]}\n`);
  });

  it('skips a dump dated in the future or with an impossible date', async () => {
    offer(D13);
    offer(dumpName(2027, 6, 1));
    offer('game-20261340T030005Z.dump');
    const r = await run(NOW);
    expect(stored()).toEqual([D13]);
    expect(r.stdout).toContain('dated in the future');
    expect(r.stdout).toContain('not a real date');
    expect(listener.state.attempts).toEqual([]);
  });

  it('a failed fetch is not an alert by itself and leaves nothing behind', async () => {
    seed([dumpName(2026, 12, 12)]);
    box.stub('rsync', `${FAKE_RSYNC.replace('cp "$FAKE_REMOTE', 'exit 30; cp "$FAKE_REMOTE')}`);
    offer(D13);
    const r = await run(NOW);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain(`fetch of ${D13} failed (rsync exit 30)`);
    expect(stored()).toEqual([dumpName(2026, 12, 12)]);
    expect(readdirSync(join(dest, 'incoming')).filter((n) => n.startsWith('game-'))).toEqual([]);
    expect(listener.state.attempts).toEqual([]);
  });

  it('the weekly heartbeat: once per ISO week from HEARTBEAT_HOUR on, only while all is well', async () => {
    env({ HEARTBEAT_HOUR: 9 });
    offer(D13); // 2026-12-13 is a Sunday
    await run(utc(2026, 12, 13, 8, 25));
    expect(listener.state.attempts).toEqual([]);
    await run(utc(2026, 12, 13, 9, 25));
    await run(utc(2026, 12, 13, 10, 25));
    expect(messages()).toHaveLength(1);
    expect(messages()[0]).toMatch(
      new RegExp(`^Backups OK: newest ${D13.replace('.', '\\.')}, 1 copies, \\S+$`),
    );
    const d14 = dumpName(2026, 12, 14);
    offer(d14);
    await run(utc(2026, 12, 14, 8, 25)); // Monday, a new week, before the hour
    expect(messages()).toHaveLength(1);
    await run(utc(2026, 12, 14, 9, 25));
    offer(dumpName(2026, 12, 15));
    await run(utc(2026, 12, 15, 9, 25)); // the same week: no second heartbeat
    expect(messages()).toHaveLength(2);
    // A stale week sends the problem, not the heartbeat.
    await run(utc(2026, 12, 22, 9, 25));
    expect(messages()[2]).toMatch(/^Backup problem: newest copy is \d+ h old$/);
    expect(messages()).toHaveLength(3);
  });

  it('--status reports without writing or sending; MAX_AGE_HOURS=0 proves the alarm (the runbook test)', async () => {
    offer(D13);
    await run(NOW);
    const before = readdirSync(state).sort();
    offer(dumpName(2026, 12, 13, 4));

    let r = await run(NOW, ['--status']);
    expect(r.code).toBe(0);
    expect(r.stdout).toMatch(
      /newest: game-20261213T030005Z\.dump; copies: 1; .*problems: 0\nok\n$/,
    );

    r = await run(NOW, ['--status'], { MAX_AGE_HOURS: 0 });
    expect(r.code).toBe(1);
    expect(r.stdout).toContain('problem: newest copy is 1 h old');
    expect(r.stdout).toMatch(/problem\n$/);

    expect(stored()).toEqual([D13]);
    expect(readdirSync(state).sort()).toEqual(before);
    expect(fetches()).toHaveLength(1);
    expect(listener.state.attempts).toEqual([]);
  });

  it('--dry-run lists what it would fetch and changes nothing', async () => {
    offer(D13);
    const r = await run(NOW, ['--dry-run']);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain(`would fetch ${D13}`);
    expect(existsSync(dest)).toBe(false);
    expect(existsSync(state)).toBe(false);
    expect(fetches()).toEqual([]);
    expect(listener.state.attempts).toEqual([]);
  });

  it('--test-notify sends one message', async () => {
    const r = await run(NOW, ['--test-notify']);
    expect(r.code).toBe(0);
    expect(messages()).toEqual([
      'Backup pull test: If you read this, backup alerts reach this phone.',
    ]);
    expect(existsSync(dest)).toBe(false);
  });

  it('refuses a loose env file and wrong settings without echoing SRC', async () => {
    env({}, 0o640);
    let r = await run(NOW);
    expect(r.code).toBe(2);
    expect(r.stderr).toContain('the env file must be mode 600');

    const cases = [
      [{ SRC: '' }, 'SRC must look like user@host'],
      [{ SRC: 'offsite@tunnel.invalid -oProxyCommand=evil' }, 'SRC must look like user@host'],
      [{ SRC: '-oProxyCommand=evil@tunnel.invalid' }, 'SRC must look like user@host'],
      [{ KEY: '/etc/islands backup/key' }, 'KEY and KNOWN_HOSTS must be absolute paths'],
      [{ KEEP_RECENT: 0 }, 'KEEP_RECENT must be at least 1'],
      [{ MAX_AGE_HOURS: 'a day' }, 'MAX_AGE_HOURS must be a whole number'],
      [{ NOTIFY_CHANNEL: '' }, 'NOTIFY_CHANNEL is not set'],
      [{ REMIND_SECS: 0 }, 'REMIND_SECS must be at least 60'],
      [{ REMIND_SECS: 59 }, 'REMIND_SECS must be at least 60'],
    ];
    for (const [extra, message] of cases) {
      env(extra);
      r = await run(NOW);
      expect(r.code, message).toBe(2);
      expect(r.stderr).toContain(message);
      expect(r.stderr).not.toMatch(/tunnel\.invalid|evil/);
    }
    expect(existsSync(dest)).toBe(false);
    expect(readFileSync(box.path('rsync.log'), 'utf8')).toBe('');
    expect((await run(NOW, ['--nonsense'])).code).toBe(2);
  });

  it('SRC and the channel come from the env file only, never the environment', async () => {
    // The file leaves SRC unset; the environment's one is not used.
    box.writeEnv({ NOTIFY_CHANNEL: 'webhook', WEBHOOK_URL: `${listener.origin}/hook` });
    let r = await run(NOW, [], { SRC: 'someone@elsewhere.invalid' });
    expect(r.code).toBe(2);
    expect(r.stderr).toContain('SRC must look like user@host');
    expect(readFileSync(box.path('rsync.log'), 'utf8')).toBe('');

    // The file names no channel; the environment's channel and key are ignored.
    box.writeEnv({ SRC: 'offsite@tunnel.invalid' });
    r = await run(NOW, ['--test-notify'], {
      NOTIFY_CHANNEL: 'webhook',
      WEBHOOK_URL: `${listener.origin}/from-the-environment`,
    });
    expect(r.code).toBe(2);
    expect(r.stderr).toContain('NOTIFY_CHANNEL is not set');

    // The file's values win; the plain settings can still be given in the environment.
    env();
    r = await run(NOW, [], {
      SRC: 'someone@elsewhere.invalid',
      NOTIFY_CHANNEL: 'ntfy',
      NTFY_URL: `${listener.origin}/from-the-environment`,
      WEBHOOK_URL: `${listener.origin}/from-the-environment`,
      SSH_PORT: 2200,
    });
    expect(r.code).toBe(0);
    const log = readFileSync(box.path('rsync.log'), 'utf8');
    expect(log).toContain('offsite@tunnel.invalid:/');
    expect(log).not.toContain('elsewhere');
    expect(log).toContain('-p 2200');
    expect(listener.state.attempts.map((p) => p.path)).toEqual(['/hook']);
  });
});
