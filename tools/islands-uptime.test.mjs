/**
 * Tests of tools/islands-uptime/islands-uptime.sh, the staging uptime and disk check that runs on
 * the home server (docs/design-book/operations.md -> Monitoring). The real script runs against a
 * loopback listener that plays /health and the phone's channel; `df` is a stub; the clock is the
 * script's IOT_TEST_NOW. Where bash 4.4+, curl, flock or GNU coreutils are missing the file is
 * skipped on a developer's machine and fails on CI (`CI` set).
 */
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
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
const SCRIPT = join(HERE, 'islands-uptime/islands-uptime.sh');
const PULL_SCRIPT = join(HERE, 'islands-backup-pull/islands-backup-pull.sh');
const MISSING = missingTools(['curl', 'flock', 'timeout', 'df', 'tr', 'tail', 'grep', 'mktemp']);
const CAN = skipOrFail(MISSING);

/** 2026-12-13 08:03 UTC: before the heartbeat hour, and not a 10th minute (no disk check). */
const T0 = utc(2026, 12, 13, 8, 3);
const MIN = 60;

if (CAN === 'fail') {
  it('islands-uptime: this runner has what the script needs', () => {
    expect.fail(missingMessage(MISSING));
  });
}

describe.skipIf(CAN !== 'run')('islands-uptime', { timeout: 60_000 }, () => {
  let listener;
  let box;
  let state;

  beforeAll(async () => {
    listener = await startListener();
  });
  afterAll(async () => {
    await listener.close();
  });
  beforeEach(() => {
    Object.assign(listener.state, { health: 'ok', notifyStatus: 200, healthHits: 0 });
    listener.state.attempts.length = 0;
    listener.state.posts.length = 0;
    box = makeSandbox('iot-uptime-');
    state = box.path('state');
    box.stub('df', '#!/bin/sh\necho "Use%"\necho " $(cat "$FAKE_DF")%"\n');
    writeFileSync(box.path('df-pct'), '40');
    env();
  });
  afterEach(() => box.remove());

  /** The env file: loopback URLs, the webhook channel, no heartbeat unless a test asks. */
  const env = (extra = {}, mode = 0o600) =>
    box.writeEnv(
      {
        STAGING_HEALTH_URL: `${listener.origin}/health`,
        NOTIFY_CHANNEL: 'webhook',
        WEBHOOK_URL: `${listener.origin}/hook?key=SECRET-IN-URL`,
        HEARTBEAT_HOUR: 'off',
        ...extra,
      },
      mode,
    );
  const run = (now, args = [], extra = {}) =>
    runScript(SCRIPT, box, args, {
      IOT_UPTIME_ENV: box.envFile,
      STATE_DIR: state,
      IOT_TEST_NOW: now,
      FAKE_DF: box.path('df-pct'),
      ...extra,
    });
  const titles = () => listener.state.posts.map((p) => p.title);
  const setDisk = (pct) => writeFileSync(box.path('df-pct'), String(pct));

  it('stays silent while /health is ok', async () => {
    for (let i = 0; i < 3; i++) expect((await run(T0 + i * MIN)).code).toBe(0);
    expect(listener.state.healthHits).toBe(3);
    expect(listener.state.attempts).toEqual([]);
  });

  it('down after FAIL_AFTER failures in a row: exactly one alert, with the reason and no address', async () => {
    listener.state.health = 'http500';
    await run(T0);
    await run(T0 + MIN);
    expect(listener.state.attempts).toEqual([]);
    for (let i = 2; i < 8; i++) expect((await run(T0 + i * MIN)).code).toBe(0);
    expect(titles()).toEqual(['Staging DOWN']);
    expect(listener.state.posts[0].message).toBe('/health: HTTP 500');
    expect(listener.state.posts[0].raw).not.toContain('127.0.0.1');
  });

  it('a failure streak broken by a good check starts over', async () => {
    listener.state.health = 'http500';
    await run(T0);
    await run(T0 + MIN);
    listener.state.health = 'ok';
    await run(T0 + 2 * MIN);
    listener.state.health = 'http500';
    await run(T0 + 3 * MIN);
    await run(T0 + 4 * MIN);
    expect(listener.state.attempts).toEqual([]);
    await run(T0 + 5 * MIN);
    expect(titles()).toEqual(['Staging DOWN']);
  });

  it('reminds every REMIND_SECS while down, and reports the recovery once', async () => {
    env({ REMIND_SECS: 3600 });
    listener.state.health = 'http500';
    for (let i = 0; i < 3; i++) await run(T0 + i * MIN); // down, told at T0 + 2 min
    const told = T0 + 2 * MIN;
    await run(told + 3600 - MIN);
    expect(titles()).toEqual(['Staging DOWN']);
    await run(told + 3600);
    await run(told + 3600 + MIN);
    expect(titles()).toEqual(['Staging DOWN', 'Staging still down']);
    // Counted from the first failed check, T0.
    expect(listener.state.posts[1].message).toBe('/health: HTTP 500 (for 1 h 2 min)');
    await run(told + 7200);
    expect(titles()).toEqual(['Staging DOWN', 'Staging still down', 'Staging still down']);

    listener.state.health = 'ok';
    await run(T0 + 3 * 3600);
    expect(titles()).toHaveLength(3); // one good check is not a recovery yet
    await run(T0 + 3 * 3600 + MIN);
    await run(T0 + 3 * 3600 + 2 * MIN);
    expect(titles().slice(3)).toEqual(['Staging recovered']);
    expect(listener.state.posts[3].message).toBe('/health answers again (was down for 3 h 1 min)');
  });

  it('an undelivered alert is retried by the next run and recorded only once delivered', async () => {
    listener.state.health = 'http500';
    listener.state.notifyStatus = 500;
    await run(T0);
    await run(T0 + MIN);
    const failed = await run(T0 + 2 * MIN);
    expect(failed.code).toBe(1);
    expect(failed.stderr).toContain('notify: not delivered (curl exit 0, HTTP 500)');
    expect(readFileSync(join(state, 'staging-health'), 'utf8')).toContain('S_status=up');
    expect((await run(T0 + 3 * MIN)).code).toBe(1);
    expect(listener.state.attempts).toHaveLength(2);
    expect(listener.state.posts).toEqual([]);

    listener.state.notifyStatus = 200;
    expect((await run(T0 + 4 * MIN)).code).toBe(0);
    await run(T0 + 5 * MIN);
    expect(titles()).toEqual(['Staging DOWN']);
    expect(readFileSync(join(state, 'staging-health'), 'utf8')).toContain('S_status=down');

    // The same for the recovery.
    listener.state.health = 'ok';
    listener.state.notifyStatus = 503;
    await run(T0 + 6 * MIN);
    expect((await run(T0 + 7 * MIN)).code).toBe(1);
    listener.state.notifyStatus = 200;
    expect((await run(T0 + 8 * MIN)).code).toBe(0);
    await run(T0 + 9 * MIN);
    expect(titles()).toEqual(['Staging DOWN', 'Staging recovered']);
  });

  it('a channel that cannot be reached at all is "not delivered" too', async () => {
    env({ WEBHOOK_URL: 'http://127.0.0.1:1/hook', FAIL_AFTER: 1 });
    listener.state.health = 'http500';
    const r = await run(T0);
    expect(r.code).toBe(1);
    expect(r.stderr).toMatch(/notify: not delivered \(curl exit \d+, HTTP 000\)/);
    expect(r.stderr).not.toContain('127.0.0.1');
  });

  it.each([
    ['a body without "status":"ok"', 'wrongbody', {}, '/health: answered, but not ok'],
    ['a redirect (not followed)', 'redirect', {}, '/health: HTTP 302'],
    ['no answer within TIMEOUT', 'hang', { TIMEOUT: 1 }, '/health: no answer (curl exit 28)'],
  ])('counts %s as down', async (_name, health, extra, message) => {
    env({ FAIL_AFTER: 1, ...extra });
    listener.state.health = health;
    const r = await run(T0);
    expect(r.stdout).toContain('health: FAIL');
    expect(listener.state.posts.map((p) => p.message)).toEqual([message]);
  });

  it('counts a refused connection as down', async () => {
    env({ FAIL_AFTER: 1, STAGING_HEALTH_URL: 'http://127.0.0.1:1/health' });
    await run(T0);
    expect(listener.state.posts.map((p) => p.message)).toEqual([
      '/health: no answer (curl exit 7)',
    ]);
  });

  it('FORCE_FAIL=1 fails the check without asking staging (the runbook test)', async () => {
    for (let i = 0; i < 3; i++) await run(T0 + i * MIN, [], { FORCE_FAIL: 1 });
    expect(listener.state.healthHits).toBe(0);
    expect(listener.state.posts.map((p) => p.message)).toEqual(['/health: forced failure (test)']);
    await run(T0 + 3 * MIN);
    await run(T0 + 4 * MIN);
    expect(titles()).toEqual(['Staging DOWN', 'Staging recovered']);
  });

  it('the disk warning: once over the line, a daily reminder, back to normal 5 points under it', async () => {
    setDisk(84);
    await run(T0, ['--disks']);
    expect(listener.state.attempts).toEqual([]);
    setDisk(87);
    await run(T0 + MIN, ['--disks']);
    await run(T0 + 2 * MIN, ['--disks']);
    expect(titles()).toEqual(['Disk warning']);
    expect(listener.state.posts[0].message).toBe('home server /: 87% used (warning at 85%)');
    setDisk(82); // under the line, but not 5 points under it
    await run(T0 + 3 * MIN, ['--disks']);
    expect(titles()).toHaveLength(1);
    await run(T0 + MIN + 86400, ['--disks']);
    expect(titles()).toEqual(['Disk warning', 'Disk still full']);
    expect(listener.state.posts[1].message).toBe(
      'home server /: 82% used (warning at 85%) (for 1 d 0 h)',
    );
    setDisk(79);
    await run(T0 + 2 * 86400, ['--disks']);
    await run(T0 + 2 * 86400 + MIN, ['--disks']);
    expect(titles().slice(2)).toEqual(['Disk back to normal']);
    expect(listener.state.posts[2].message).toMatch(/^home server \/: 79% used \(was over/);
  });

  it('reads the disks only every 10th minute, each path of DISK_PATHS on its own', async () => {
    env({ DISK_PATHS: '/ /var' });
    setDisk(90);
    await run(utc(2026, 12, 13, 8, 9));
    expect(listener.state.attempts).toEqual([]);
    await run(utc(2026, 12, 13, 8, 10));
    expect(listener.state.posts.map((p) => p.message)).toEqual([
      'home server /: 90% used (warning at 85%)',
      'home server /var: 90% used (warning at 85%)',
    ]);
  });

  it('a disk that is no longer watched: its state files go, and an open warning is closed with one message (#363)', async () => {
    const diskFiles = () => readdirSync(state).filter((n) => n.startsWith('disk-')).sort();
    // Two paths over the line, and a VPS disk that cannot be read (3 reads in a row).
    env({ DISK_PATHS: '/ /var', VPS_DISK_CMD: 'exit 3' });
    setDisk(90);
    for (let i = 0; i < 3; i++) await run(T0 + i * MIN, ['--disks']);
    expect(titles()).toEqual(['Disk warning', 'Disk warning', 'Disk unreadable']);
    expect(diskFiles()).toEqual([
      'disk-home-_',
      'disk-home-_var',
      'disk-unreadable-home-_',
      'disk-unreadable-home-_var',
      'disk-unreadable-vps',
    ]);

    // /var leaves DISK_PATHS and VPS_DISK_CMD is unset. The phone is down first: nothing is removed that was not told.
    env({ DISK_PATHS: '/' });
    listener.state.notifyStatus = 500;
    expect((await run(T0 + 60 * MIN, ['--disks'])).code).toBe(1);
    // The state that was "up" (no warning open) goes in silence; the two open warnings stay until they are told.
    expect(diskFiles()).toEqual(['disk-home-_', 'disk-home-_var', 'disk-unreadable-home-_', 'disk-unreadable-vps']);
    listener.state.notifyStatus = 200;
    listener.state.posts.length = 0;
    expect((await run(T0 + 61 * MIN, ['--disks'])).code).toBe(0);
    expect(listener.state.posts.map((p) => `${p.title}: ${p.message}`).sort()).toEqual([
      'Disk no longer watched: disk-home-_var: its warning is closed without a new reading (it was open for 1 h 1 min)',
      'Disk no longer watched: disk-unreadable-vps: its warning is closed without a new reading (it was open for 1 h 1 min)',
    ]);
    // What is still watched is untouched: / is still over the line, with no new message.
    expect(diskFiles()).toEqual(['disk-home-_', 'disk-unreadable-home-_']);
    expect(readFileSync(join(state, 'disk-home-_'), 'utf8')).toContain('S_status=down\n');
    listener.state.posts.length = 0;
    expect((await run(T0 + 62 * MIN, ['--disks'])).code).toBe(0);
    expect(listener.state.posts).toEqual([]);

    // Only a disk read cleans up, and a dry run removes nothing.
    env({ DISK_PATHS: '/var' });
    await run(T0 + 63 * MIN);
    await run(T0 + 63 * MIN, ['--dry-run']);
    expect(diskFiles()).toEqual(['disk-home-_', 'disk-unreadable-home-_']);
  });

  it('VPS_DISK_CMD: a number is tracked; anything else, or a hang, is logged as unreadable and not an error', async () => {
    env({ VPS_DISK_CMD: 'echo " 91%"' });
    expect((await run(T0, ['--disks'])).code).toBe(0);
    expect(listener.state.posts.map((p) => p.message)).toEqual(['VPS: 91% used (warning at 85%)']);

    // Each kind of bad answer once, with a good read between them: never 3 in a row, no message.
    for (const cmd of ['echo "87% 12%"', 'echo connection refused', 'echo 250', 'exit 3']) {
      env({ VPS_DISK_CMD: cmd });
      const r = await run(T0 + MIN, ['--disks']);
      expect(r.code, cmd).toBe(0);
      expect(r.stderr, cmd).toContain('cannot read the VPS disk use');
      expect(readFileSync(join(state, 'disk-unreadable-vps'), 'utf8'), cmd).toContain('S_bad=1\n');
      env({ VPS_DISK_CMD: 'echo 91' });
      await run(T0 + MIN, ['--disks']);
    }
    env({ VPS_DISK_CMD: 'sleep 30', VPS_DISK_TIMEOUT: 1 });
    const hung = await run(T0 + 2 * MIN, ['--disks']);
    expect(hung.code).toBe(0);
    expect(hung.stderr).toContain('cannot read the VPS disk use');
    expect(listener.state.posts).toHaveLength(1);
  });

  it('a VPS disk that cannot be read: silent twice, "Disk unreadable" at the 3rd read, a reminder, one recovery', async () => {
    env({ VPS_DISK_CMD: 'echo connection refused; exit 255', DISK_REMIND_SECS: 3600 });
    const TEN = 10 * MIN;
    expect((await run(T0, ['--disks'])).code).toBe(0);
    expect((await run(T0 + TEN, ['--disks'])).code).toBe(0);
    expect(listener.state.attempts).toEqual([]);

    const third = await run(T0 + 2 * TEN, ['--disks']);
    expect(third.code).toBe(0);
    expect(third.stderr).toContain('cannot read the VPS disk use');
    expect(listener.state.posts.map((p) => `${p.title}: ${p.message}`)).toEqual([
      'Disk unreadable: VPS: cannot read the disk use',
    ]);
    // Never the command, its output or an address.
    expect(listener.state.posts[0].raw).not.toMatch(/refused|echo|255/);

    await run(T0 + 3 * TEN, ['--disks']);
    await run(T0 + 2 * TEN + 3600 - MIN, ['--disks']);
    expect(titles()).toEqual(['Disk unreadable']);
    await run(T0 + 2 * TEN + 3600, ['--disks']);
    await run(T0 + 2 * TEN + 3600 + TEN, ['--disks']);
    expect(titles()).toEqual(['Disk unreadable', 'Disk still unreadable']);
    // Counted from the first failed read, T0.
    expect(listener.state.posts[1].message).toBe('VPS: cannot read the disk use (for 1 h 20 min)');

    env({ VPS_DISK_CMD: 'echo 40', DISK_REMIND_SECS: 3600 });
    await run(T0 + 2 * 3600, ['--disks']);
    await run(T0 + 2 * 3600 + TEN, ['--disks']);
    expect(titles().slice(2)).toEqual(['Disk readable again']);
    expect(listener.state.posts[2].message).toBe(
      'VPS: readable again (was unreadable for 2 h 0 min)',
    );
  });

  it('a home disk that cannot be read is tracked per path; a good read in between starts the count over', async () => {
    env({ DISK_PATHS: '/ /var/lib' });
    // `df` answers for / and fails for /var/lib while the flag file exists.
    box.stub(
      'df',
      '#!/bin/sh\nfor a; do p=$a; done\nif [ "$p" = /var/lib ] && [ -e "$FAKE_DF.broken" ]; then exit 1; fi\necho "Use%"\necho " $(cat "$FAKE_DF")%"\n',
    );
    const broken = `${box.path('df-pct')}.broken`;
    const TEN = 10 * MIN;
    writeFileSync(broken, '');
    await run(T0, ['--disks']);
    const second = await run(T0 + TEN, ['--disks']);
    expect(second.code).toBe(0);
    expect(second.stderr).toContain('cannot read the disk use of /var/lib');
    rmSync(broken);
    await run(T0 + 2 * TEN, ['--disks']); // a good read: the streak is over
    writeFileSync(broken, '');
    await run(T0 + 3 * TEN, ['--disks']);
    await run(T0 + 4 * TEN, ['--disks']);
    expect(listener.state.attempts).toEqual([]);
    await run(T0 + 5 * TEN, ['--disks']);
    expect(listener.state.posts.map((p) => `${p.title}: ${p.message}`)).toEqual([
      'Disk unreadable: home server /var/lib: cannot read the disk use',
    ]);
    expect(readdirSync(state)).toContain('disk-unreadable-home-_var_lib');
    expect(readFileSync(join(state, 'disk-unreadable-home-_'), 'utf8')).toContain('S_status=up');
  });

  it('while a disk is unreadable its full-disk state is left alone', async () => {
    const TEN = 10 * MIN;
    setDisk(90);
    await run(T0, ['--disks']);
    expect(titles()).toEqual(['Disk warning']);
    const before = readFileSync(join(state, 'disk-home-_'), 'utf8');

    box.stub('df', '#!/bin/sh\nexit 1\n');
    for (let i = 1; i <= 3; i++) await run(T0 + i * TEN, ['--disks']);
    expect(titles()).toEqual(['Disk warning', 'Disk unreadable']);
    expect(readFileSync(join(state, 'disk-home-_'), 'utf8')).toBe(before);

    // Readable again and still over the line: no second warning, no "back to normal".
    box.stub('df', '#!/bin/sh\necho "Use%"\necho " $(cat "$FAKE_DF")%"\n');
    await run(T0 + 4 * TEN, ['--disks']);
    expect(titles()).toEqual(['Disk warning', 'Disk unreadable', 'Disk readable again']);
    expect(readFileSync(join(state, 'disk-home-_'), 'utf8')).toContain('S_status=down');
  });

  it('an undelivered "Disk unreadable" is an exit 1 and is sent by the next disk read', async () => {
    env({ VPS_DISK_CMD: 'exit 1' });
    const TEN = 10 * MIN;
    await run(T0, ['--disks']);
    await run(T0 + TEN, ['--disks']);
    listener.state.notifyStatus = 500;
    expect((await run(T0 + 2 * TEN, ['--disks'])).code).toBe(1);
    listener.state.notifyStatus = 200;
    expect((await run(T0 + 3 * TEN, ['--disks'])).code).toBe(0);
    expect(titles()).toEqual(['Disk unreadable']);
  });

  it('the heartbeat: once a day at the first run from HEARTBEAT_HOUR on, retried until delivered', async () => {
    env({ HEARTBEAT_HOUR: '09' });
    await run(utc(2026, 12, 13, 8, 59));
    expect(listener.state.attempts).toEqual([]);
    listener.state.notifyStatus = 500;
    expect((await run(utc(2026, 12, 13, 9, 1))).code).toBe(1);
    listener.state.notifyStatus = 200;
    await run(utc(2026, 12, 13, 9, 2));
    await run(utc(2026, 12, 13, 9, 3));
    await run(utc(2026, 12, 13, 23, 59));
    expect(listener.state.posts.map((p) => `${p.title}: ${p.message}`)).toEqual([
      'Uptime check alive: Still watching. Staging is up.',
    ]);
    await run(utc(2026, 12, 14, 8, 59));
    await run(utc(2026, 12, 14, 9, 1));
    expect(titles()).toEqual(['Uptime check alive', 'Uptime check alive']);
  });

  it('the heartbeat hour is local time (TZ)', async () => {
    env({ HEARTBEAT_HOUR: 9 });
    await run(utc(2026, 12, 13, 8, 1), [], { TZ: 'Europe/Berlin' }); // 09:01 in Berlin
    expect(titles()).toEqual(['Uptime check alive']);
  });

  it('--test-notify sends one message and nothing else', async () => {
    const r = await run(T0, ['--test-notify']);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain('sent');
    expect(titles()).toEqual(['Uptime check test']);
    expect(listener.state.healthHits).toBe(0);
    expect(existsSync(state)).toBe(false);

    listener.state.notifyStatus = 401;
    expect((await run(T0, ['--test-notify'])).code).toBe(1);
  });

  it('--dry-run prints health and disks, sends nothing and writes nothing', async () => {
    setDisk(99);
    listener.state.health = 'http500';
    env({ FAIL_AFTER: 1, HEARTBEAT_HOUR: 0 });
    const r = await run(T0, ['--dry-run']);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain('health: FAIL (HTTP 500)');
    expect(r.stdout).toContain('disk home server /: 99%');
    expect(r.stdout).toContain('[dry-run] would send: Staging DOWN - /health: HTTP 500');
    expect(listener.state.attempts).toEqual([]);
    expect(existsSync(state)).toBe(false);

    listener.state.health = 'ok';
    expect((await run(T0, ['--dry-run'])).stdout).toContain('health: ok');
  });

  it('--dry-run shows a disk that cannot be read, and the message it would send, without sending or writing', async () => {
    env({ VPS_DISK_CMD: 'exit 1' });
    let r = await run(T0, ['--dry-run']);
    expect(r.code).toBe(0);
    expect(r.stderr).toContain('cannot read the VPS disk use');
    expect(r.stdout).not.toContain('Disk unreadable');
    expect(existsSync(state)).toBe(false);

    // Two failed reads on record: the dry run is the third and shows the message.
    await run(T0, ['--disks']);
    await run(T0 + 10 * MIN, ['--disks']);
    const before = readFileSync(join(state, 'disk-unreadable-vps'), 'utf8');
    r = await run(T0 + 20 * MIN, ['--dry-run']);
    expect(r.stdout).toContain(
      '[dry-run] would send: Disk unreadable - VPS: cannot read the disk use',
    );
    expect(readFileSync(join(state, 'disk-unreadable-vps'), 'utf8')).toBe(before);
    expect(listener.state.attempts).toEqual([]);
  });

  it('refuses a loose, missing or foreign-looking env file and wrong settings, sending nothing', async () => {
    env({}, 0o644);
    let r = await run(T0);
    expect(r.code).toBe(2);
    expect(r.stderr).toContain('the env file must be mode 600');

    env({}, 0o400);
    expect((await run(T0)).code).toBe(0);

    r = await run(T0, [], { IOT_UPTIME_ENV: box.path('nowhere') });
    expect(r.code).toBe(2);

    const cases = [
      [{ NOTIFY_CHANNEL: '' }, 'NOTIFY_CHANNEL is not set'],
      [{ NOTIFY_CHANNEL: 'pigeon' }, 'NOTIFY_CHANNEL must be ntfy, telegram or webhook'],
      [{ NOTIFY_CHANNEL: 'ntfy' }, 'NTFY_URL is not set'],
      [{ NOTIFY_CHANNEL: 'telegram', TELEGRAM_TOKEN: 'x' }, 'TELEGRAM_TOKEN and TELEGRAM_CHAT_ID'],
      [{ WEBHOOK_URL: '' }, 'WEBHOOK_URL is not set'],
      [{ STAGING_HEALTH_URL: '' }, 'STAGING_HEALTH_URL is not set'],
      [{ FAIL_AFTER: 'three' }, 'FAIL_AFTER must be a whole number'],
      [{ FAIL_AFTER: 0 }, 'must be at least 1'],
      [{ HEARTBEAT_HOUR: 24 }, 'HEARTBEAT_HOUR must be 0 to 23, or off'],
      [{ REMIND_SECS: 0 }, 'REMIND_SECS and DISK_REMIND_SECS must be at least 60'],
      [{ REMIND_SECS: 59 }, 'REMIND_SECS and DISK_REMIND_SECS must be at least 60'],
      [{ DISK_REMIND_SECS: 0 }, 'REMIND_SECS and DISK_REMIND_SECS must be at least 60'],
    ];
    for (const [extra, message] of cases) {
      env(extra);
      r = await run(T0);
      expect(r.code, message).toBe(2);
      expect(r.stderr).toContain(message);
    }
    expect(r.stderr).not.toContain('SECRET-IN-URL');
    expect(listener.state.attempts).toEqual([]);
    expect(listener.state.healthHits).toBe(1); // only the mode-400 run
    expect((await run(T0, ['--nonsense'])).code).toBe(2);

    // The smallest interval that is allowed.
    env({ REMIND_SECS: 60, DISK_REMIND_SECS: 60 });
    expect((await run(T0)).code).toBe(0);
  });

  it('the URL, the VPS disk command and the channel come from the env file only, never the environment', async () => {
    // The file leaves the URL unset; the environment's one is not used.
    box.writeEnv({ NOTIFY_CHANNEL: 'webhook', WEBHOOK_URL: `${listener.origin}/hook` });
    let r = await run(T0, [], { STAGING_HEALTH_URL: `${listener.origin}/health` });
    expect(r.code).toBe(2);
    expect(r.stderr).toContain('STAGING_HEALTH_URL is not set');
    expect(listener.state.healthHits).toBe(0);

    // The file names no channel; the environment's channel and key are ignored.
    box.writeEnv({ STAGING_HEALTH_URL: `${listener.origin}/health`, HEARTBEAT_HOUR: 'off' });
    r = await run(T0, ['--test-notify'], {
      NOTIFY_CHANNEL: 'webhook',
      WEBHOOK_URL: `${listener.origin}/from-the-environment`,
    });
    expect(r.code).toBe(2);
    expect(r.stderr).toContain('NOTIFY_CHANNEL is not set');

    // The file's channel wins over the environment's, and a VPS_DISK_CMD from the environment never runs.
    env({ FAIL_AFTER: 1 });
    listener.state.health = 'http500';
    r = await run(T0, ['--disks'], {
      NOTIFY_CHANNEL: 'ntfy',
      NTFY_URL: `${listener.origin}/from-the-environment`,
      WEBHOOK_URL: `${listener.origin}/from-the-environment`,
      VPS_DISK_CMD: `touch ${box.path('ran')}; echo 99`,
    });
    expect(r.code).toBe(0);
    expect(listener.state.attempts.map((p) => p.path)).toEqual(['/hook?key=SECRET-IN-URL']);
    expect(titles()).toEqual(['Staging DOWN']);
    expect(existsSync(box.path('ran'))).toBe(false);
  });

  it('a setting in the environment wins over the env file', async () => {
    env({ FAIL_AFTER: 5 });
    listener.state.health = 'http500';
    await run(T0, [], { FAIL_AFTER: 1 });
    expect(titles()).toEqual(['Staging DOWN']);
  });

  it('stops with exit 2, sending nothing, when the state folder cannot be written', async () => {
    writeFileSync(box.path('a-file'), '');
    listener.state.health = 'http500';
    env({ FAIL_AFTER: 1 });
    const r = await run(T0, [], { STATE_DIR: box.path('a-file', 'state') });
    expect(r.code).toBe(2);
    expect(r.stderr).toContain('cannot write to the state folder');
    expect(listener.state.attempts).toEqual([]);
  });

  it('reads its state as data: a damaged state file is neither run nor fatal', async () => {
    listener.state.health = 'http500';
    await run(T0);
    await run(T0 + MIN);
    writeFileSync(
      join(state, 'staging-health'),
      `S_status=down; touch ${box.path('pwned')}\nS_bad=$(touch ${box.path('pwned')})\nS_good=\n\0garbage\n`,
    );
    const r = await run(T0 + 2 * MIN);
    expect(r.code).toBe(0);
    expect(existsSync(box.path('pwned'))).toBe(false);
    // The counters were unreadable, so the streak starts over: one bad check, no alert yet.
    expect(readFileSync(join(state, 'staging-health'), 'utf8')).toContain('S_bad=1\n');
    expect(listener.state.attempts).toEqual([]);
  });

  it('does nothing while another run holds the lock', async () => {
    await run(T0);
    listener.state.healthHits = 0;
    const holder = spawn('flock', [join(state, 'lock'), 'sh', '-c', 'echo held; sleep 30']);
    try {
      await new Promise((resolve) => holder.stdout.once('data', resolve));
      const r = await run(T0 + MIN);
      expect(r.code).toBe(0);
      expect(listener.state.healthHits).toBe(0);
    } finally {
      holder.kill();
    }
  });

  it('keeps the URL, the token and the text off every curl command line, and state files private', async () => {
    const real = which('curl');
    box.stub('curl', `#!/bin/sh\nprintf '%s\\n' "$*" >>"$CURL_ARGV"\nexec ${real} "$@"\n`);
    listener.state.health = 'http500';
    env({ FAIL_AFTER: 1 });
    const r = await run(T0, [], { CURL_ARGV: box.path('argv') });
    expect(titles()).toEqual(['Staging DOWN']);
    const argv = readFileSync(box.path('argv'), 'utf8');
    expect(argv.trim().split('\n')).toHaveLength(2); // the health check and the message
    for (const secret of ['127.0.0.1', 'SECRET-IN-URL', 'hook', 'Staging']) {
      expect(argv).not.toContain(secret);
      expect(r.stdout + r.stderr).not.toContain(secret === 'Staging' ? 'SECRET' : secret);
    }
    for (const name of readdirSync(state)) {
      expect(readFileSync(join(state, name), 'utf8')).not.toContain('127.0.0.1');
    }
  });

  it('the ntfy and telegram channels: the request curl is given on stdin', async () => {
    // ntfy against the listener: the title is a header, the text the raw body.
    env({ NOTIFY_CHANNEL: 'ntfy', NTFY_URL: `${listener.origin}/topic-PLACEHOLDER` });
    await run(T0, ['--test-notify']);
    expect(listener.state.posts[0].path).toBe('/topic-PLACEHOLDER');
    expect(listener.state.posts[0].headers.title).toBe('Uptime check test');
    expect(listener.state.posts[0].raw).toBe('If you read this, alerts reach this phone.');

    // telegram: a stub curl shows what it was fed (the real API is never called).
    box.stub(
      'curl',
      '#!/bin/sh\ncat >"$CURL_STDIN"\nprintf \'%s\\n\' "$*" >"$CURL_ARGV"\nprintf 200\n',
    );
    env({
      NOTIFY_CHANNEL: 'telegram',
      TELEGRAM_TOKEN: 'TOKEN"\\PLACEHOLDER',
      TELEGRAM_CHAT_ID: '42',
    });
    const r = await run(T0, ['--test-notify'], {
      CURL_STDIN: box.path('stdin'),
      CURL_ARGV: box.path('argv'),
    });
    expect(r.code).toBe(0);
    expect(readFileSync(box.path('stdin'), 'utf8')).toBe(
      [
        'url = "https://api.telegram.org/botTOKEN\\"\\\\PLACEHOLDER/sendMessage"',
        'data-urlencode = "chat_id=42"',
        'data-urlencode = "text=Uptime check test: If you read this, alerts reach this phone."',
        '',
      ].join('\n'),
    );
    expect(readFileSync(box.path('argv'), 'utf8')).not.toMatch(/PLACEHOLDER|42/);
  });
});

describe('a runner that lacks a tool', () => {
  it('skips these tests on a developer machine and fails them on CI', () => {
    expect(skipOrFail([], { CI: 'true' })).toBe('run');
    expect(skipOrFail(['flock'], {})).toBe('skip');
    expect(skipOrFail(['flock'], { CI: '' })).toBe('skip');
    expect(skipOrFail(['flock'], { CI: 'false' })).toBe('skip');
    expect(skipOrFail(['flock'], { CI: '0' })).toBe('skip');
    expect(skipOrFail(['flock'], { CI: 'true' })).toBe('fail');
    expect(skipOrFail(['flock'], { CI: '1' })).toBe('fail');
    expect(missingMessage(['flock', 'bash 4.4+'])).toContain('missing: flock, bash 4.4+');
  });

  it('names what is missing', () => {
    if (process.platform !== 'linux') return;
    expect(missingTools(['sh'])).not.toContain('sh');
    expect(missingTools(['sh', 'no-such-command-iot'])).toContain('no-such-command-iot');
  });
});

describe('the two home-server scripts', () => {
  const block = (file) => {
    const m = /^# >>> notify.*?^# <<< notify$/ms.exec(readFileSync(file, 'utf8'));
    return m ? m[0] : null;
  };

  it('share one notify block, word for word', () => {
    expect(block(SCRIPT)).not.toBeNull();
    expect(block(PULL_SCRIPT)).toBe(block(SCRIPT));
  });

  it('name no host, address or token (the env file on the home server does)', () => {
    for (const dir of ['islands-uptime', 'islands-backup-pull']) {
      for (const name of readdirSync(join(HERE, dir))) {
        const text = readFileSync(join(HERE, dir, name), 'utf8');
        // The only URL allowed is the public Telegram API endpoint; no IPv4 address at all.
        const urls = text.match(/https?:\/\/[^\s"'<>)]+/g) ?? [];
        expect(
          urls.filter((u) => !u.startsWith('https://api.telegram.org/bot%s/')),
          `${dir}/${name}`,
        ).toEqual([]);
        expect(text, `${dir}/${name}`).not.toMatch(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/);
      }
    }
  });
});
