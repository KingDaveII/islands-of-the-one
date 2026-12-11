import { roomTemplates } from '@iot/shared';
import { describe, expect, it } from 'vitest';
import type { Ctx } from '../src/combat.js';
import {
  autopilot,
  createRun,
  dropCarried,
  enemyParams,
  hashRunState,
  holdsRoom,
  isAwakeHostile,
  isHittable,
  leaveRoom,
  scheduleLeave,
  setHostile,
  spawnEnemy,
  stepRun,
  SUB,
  TILE,
  type EnemyState,
  type Run,
  type SimEvent,
  type SpawnLimit,
  type Tuning,
} from '../src/index.js';
import golden from './fixtures/golden-tuning.json' with { type: 'json' };
import { arenaWith, behaviourChecksum, Button, setRooms, steps, stepUntil, WEAPON } from './helpers.js';

/**
 * Enemy spawns, exits and non-hostile enemies (EF-5, #265; docs/design/combat.md
 * §8). No shipped kind spawns, leaves or turns non-hostile yet, so these tests
 * drive the mechanisms directly from a scripted driver called before each step,
 * with test-only limits; a family task (UN-1, UN-7, CH-1, DS-7) calls the same
 * functions from its state machine and its tuning. A replay here is the same
 * seed, the same inputs and the same driver giving the same state.
 */

const FROZEN: Tuning = golden;
const ctxOf = (run: Run): Ctx => ({ s: run.state, P: run.params, events: run.events });
const ofType = <T extends SimEvent['type']>(events: SimEvent[], type: T) =>
  events.filter((e): e is Extract<SimEvent, { type: T }> => e.type === type);

/** Drive a run: `driver` before each step (it may change the state), then the autopilot or no input. */
function drive(run: Run, maxTicks: number, driver: (run: Run) => void, bot = true): { events: SimEvent[]; checksum: number } {
  const events: SimEvent[] = [];
  let checksum = 0;
  for (let i = 0; i < maxTicks && run.state.status === 'playing'; i++) {
    driver(run);
    events.push(...stepRun(run, bot ? autopilot(run.state, run.params) : 0));
    checksum = behaviourChecksum(run.state, checksum);
  }
  return { events, checksum };
}

/** Step without input until every enemy of the first wave is awake. */
function wake(run: Run): void {
  stepUntil(run, () => run.state.enemies.length > 0 && run.state.enemies.every((e) => e.action !== 'spawn'), 600);
}

describe('an enemy that spawns others', () => {
  const LIMIT: SpawnLimit = { alive: 2, total: 3 };

  /** The Nutshell summons Peelings beside itself whenever it may (a test-only limit, no shipped numbers). */
  function summoner(log: { maxAlive: number; spawned: EnemyState[] }) {
    return (run: Run) => {
      const s = run.state;
      const boss = s.enemies.find((e) => e.kind === 'nutshell' && e.spawnedBy === undefined);
      if (!boss || boss.action === 'spawn') return;
      const child = spawnEnemy(ctxOf(run), boss, 'peeling', boss.x + 12 * SUB, boss.y, LIMIT);
      if (child) log.spawned.push(structuredClone(child));
      const alive = s.enemies.filter((e) => e.spawnedBy === boss.id).length;
      log.maxAlive = Math.max(log.maxAlive, alive);
    };
  }

  it('is held to its limit, alive at once and in all, and its spawns count for the clear', () => {
    const run = arenaWith(['nutshell'], FROZEN, 41);
    const log = { maxAlive: 0, spawned: [] as EnemyState[] };
    drive(run, 60 * 60, summoner(log));
    expect(log.spawned).toHaveLength(3);
    expect(log.maxAlive).toBe(2);
    expect(log.spawned.every((e) => e.kind === 'peeling' && e.spawnedBy !== undefined)).toBe(true);
    // The Nutshell and its three Peelings were all killed before the room cleared.
    expect(run.state.status).toBe('cleared');
    expect(run.state.stats.kills).toBe(4);
  });

  it('replays to the same state, and is pinned on the frozen fixture', () => {
    const play = () => {
      const run = arenaWith(['nutshell'], FROZEN, 41);
      const out = drive(run, 60 * 60, summoner({ maxAlive: 0, spawned: [] }));
      return { run, checksum: out.checksum };
    };
    const a = play();
    const b = play();
    expect(b.run.state).toEqual(a.run.state);
    expect(hashRunState(b.run.state)).toBe(hashRunState(a.run.state));
    expect(hashRunState(a.run.state)).toMatchInlineSnapshot(`32872523`);
    expect(a.checksum).toMatchInlineSnapshot(`3048675162`);
  });

  it('names its spawner, materializes, acts from the next tick and keeps the room fighting after the spawner dies', () => {
    const run = arenaWith(['nutshell'], FROZEN, 41);
    wake(run);
    const s = run.state;
    const boss = s.enemies[0] as EnemyState;
    const events: SimEvent[] = [];
    const child = spawnEnemy({ s, P: run.params, events }, boss, 'peeling', boss.x, boss.y + 12 * SUB, { alive: 1 });
    expect(child).not.toBeNull();
    if (!child) return;
    expect(events).toEqual([{ type: 'spawn', id: child.id, kind: 'peeling', x: boss.x, y: boss.y + 12 * SUB, by: boss.id }]);
    expect(child.spawnedBy).toBe(boss.id);
    expect(child.action).toBe('spawn');
    expect(child.t).toBe(0);
    expect(boss.spawned).toBe(1);
    expect(spawnEnemy(ctxOf(run), boss, 'peeling', boss.x, boss.y, { alive: 1 })).toBeNull();
    // The spawner dies: its spawn still holds the room.
    boss.core = 0;
    steps(run, 1);
    expect(s.enemies).toEqual([child]);
    expect(child.t).toBe(1);
    expect(s.room.phase).toBe('fighting');
    // A dead spawner spawns nothing.
    expect(spawnEnemy(ctxOf(run), boss, 'peeling', boss.x, boss.y, { alive: 9 })).toBeNull();
    child.core = 0;
    steps(run, 1);
    expect(s.room.phase).toBe('cleared');
  });

  it('spawns at its own position when asked to spawn into a wall, and never in a cleared room', () => {
    const run = arenaWith(['nutshell'], FROZEN, 41);
    wake(run);
    const boss = run.state.enemies[0] as EnemyState;
    const inWall = spawnEnemy(ctxOf(run), boss, 'peeling', TILE / 2, TILE / 2, { alive: 5 });
    expect(inWall && { x: inWall.x, y: inWall.y }).toEqual({ x: boss.x, y: boss.y });
    run.state.room.phase = 'cleared';
    expect(spawnEnemy(ctxOf(run), boss, 'peeling', boss.x, boss.y, { alive: 5 })).toBeNull();
  });

  it('leaves a wave-spawned enemy without spawnedBy or spawned, so runs without spawners hash as before', () => {
    const run = arenaWith(['peeling', 'nutshell'], FROZEN, 41);
    wake(run);
    for (const e of run.state.enemies) {
      expect('spawnedBy' in e).toBe(false);
      expect('spawned' in e).toBe(false);
      expect('hostile' in e).toBe(false);
      expect('carried' in e).toBe(false);
      expect('leaveIn' in e).toBe(false);
      expect('left' in e).toBe(false);
    }
  });
});

describe('an enemy that leaves the room', () => {
  const LEAVE_TICKS = 90;

  /** Ten ticks after the wave wakes, the first Peeling picks up 3 Sparkglass and starts its leave clock. */
  function thief(at: { tick: number; id: number }) {
    return (run: Run) => {
      const s = run.state;
      if (at.tick >= 0 || s.enemies.length === 0 || s.enemies.some((e) => e.action === 'spawn')) return;
      const e = s.enemies.find((x) => x.kind === 'peeling');
      if (!e) return;
      e.carried = 3;
      scheduleLeave(e, LEAVE_TICKS);
      at.tick = s.tick;
      at.id = e.id;
    };
  }

  it('is removed on its tick with what it carried: no kill, no drop, the room clears without it', () => {
    // Driven without input (the Kindled stands and takes hits) until the clock is set.
    const again = arenaWith(['peeling', 'peeling'], FROZEN, 43);
    const at2 = { tick: -1, id: -1 };
    const t = again.state;
    const driver = thief(at2);
    while (at2.tick < 0) {
      driver(again);
      stepRun(again, 0);
    }
    // The clock was set before the step of tick at2.tick + 1; it is that step's first update.
    const pickups = t.pickups.length;
    steps(again, LEAVE_TICKS - 2);
    expect(t.enemies.some((e) => e.id === at2.id)).toBe(true);
    const events = stepRun(again, 0);
    expect(t.tick).toBe(at2.tick + LEAVE_TICKS);
    expect(t.enemies.some((e) => e.id === at2.id)).toBe(false);
    expect(ofType(events, 'enemyLeft')).toEqual([expect.objectContaining({ id: at2.id, kind: 'peeling', carried: 3 })]);
    expect(ofType(events, 'enemyDeath')).toEqual([]);
    expect(t.stats.kills).toBe(0);
    expect(t.pickups.length).toBe(pickups);
    expect(t.sparkglass).toBe(0);
    // The other Peeling still holds the room; once it is gone the room clears.
    expect(t.room.phase).toBe('fighting');
    for (const e of t.enemies) e.core = 0;
    steps(again, 1);
    expect(t.room.phase).toBe('cleared');
  });

  it('replays to the same state', () => {
    const play = () => {
      const run = arenaWith(['peeling', 'peeling'], FROZEN, 43);
      drive(run, 400, thief({ tick: -1, id: -1 }), false);
      return run;
    };
    const a = play();
    const b = play();
    expect(b.state).toEqual(a.state);
    expect(hashRunState(b.state)).toBe(hashRunState(a.state));
  });

  it('drops what it carried when it dies instead, after its own drop', () => {
    const run = arenaWith(['peeling'], FROZEN, 43);
    wake(run);
    const e = run.state.enemies[0] as EnemyState;
    e.carried = 2;
    const before = run.state.pickups.length;
    dropCarried(ctxOf(run), e);
    expect(run.state.pickups.length).toBe(before + 2);
    expect('carried' in e).toBe(false);
    // Leaving or dropping twice does nothing more.
    dropCarried(ctxOf(run), e);
    expect(run.state.pickups.length).toBe(before + 2);
    const drop = enemyParams(run.params, 'peeling').drop;
    e.carried = 3;
    // The kill path: the enemy's own drop, then what it carried.
    e.shell = e.shell.map(() => 0);
    e.core = 1;
    run.state.player.x = e.x - 14 * SUB;
    run.state.player.y = e.y;
    // Pickups next to the Kindled are collected the tick they land, so count both.
    const glass = () => run.state.pickups.length + run.state.sparkglass;
    const before2 = glass();
    const events = stepUntil(run, () => run.state.enemies.length === 0, 120, Button.Light, 0);
    expect(ofType(events, 'enemyDeath')).toHaveLength(1);
    expect(glass()).toBe(before2 + drop + 3);
  });

  it('cannot leave once dead, and leaves at once when told', () => {
    const run = arenaWith(['peeling', 'peeling'], FROZEN, 43);
    wake(run);
    const [a, b] = run.state.enemies as [EnemyState, EnemyState];
    const events: SimEvent[] = [];
    b.core = 0;
    leaveRoom({ s: run.state, P: run.params, events }, b);
    expect(events).toEqual([]);
    leaveRoom({ s: run.state, P: run.params, events }, a);
    expect(ofType(events, 'enemyLeft')).toEqual([expect.objectContaining({ id: a.id, carried: 0 })]);
    expect(holdsRoom(a)).toBe(false);
    expect(isAwakeHostile(a)).toBe(false);
    steps(run, 1);
    expect(run.state.enemies).toEqual([]);
    expect(run.state.room.phase).toBe('cleared');
  });
});

describe('a non-hostile enemy', () => {
  /** Two rooms, so a cleared first room opens its door. */
  function twoRooms(seed: number): Run {
    const t = JSON.parse(JSON.stringify(FROZEN)) as Tuning;
    setRooms(t, [{ waves: [{ peeling: 2 }] }, { waves: [{ peeling: 1 }] }]);
    return createRun({ seed, tuning: t, rooms: roomTemplates, weapon: WEAPON });
  }

  /** Once the wave is awake: the first Peeling surrenders, the second is killed. */
  function surrender(done: { tick: number }) {
    return (run: Run) => {
      const s = run.state;
      if (done.tick >= 0 || s.enemies.length < 2 || s.enemies.some((e) => e.action === 'spawn')) return;
      const [a, b] = s.enemies as [EnemyState, EnemyState];
      setHostile(a, false);
      b.core = 0;
      done.tick = s.tick;
    };
  }

  it('lets the room turn Calm and open its door while it stands in it, and stands harmless', () => {
    const run = twoRooms(47);
    const s = run.state;
    const done = { tick: -1 };
    const driver = surrender(done);
    stepUntil(run, () => {
      driver(run);
      return done.tick >= 0;
    });
    expect(s.context).toBe('combat');
    const a = s.enemies[0] as EnemyState;
    expect(isAwakeHostile(a)).toBe(false);
    expect(holdsRoom(a)).toBe(false);
    expect(isHittable(a)).toBe(true);
    const events = steps(run, 1);
    expect(s.enemies).toEqual([a]);
    expect(s.room.phase).toBe('cleared');
    expect(s.room.doorOpen).toBe(true);
    expect(ofType(events, 'roomCleared')).toHaveLength(1);
    const hp = s.player.hp;
    const more = steps(run, run.params.calmDelayTicks);
    expect(s.context).toBe('calm');
    expect(ofType(more, 'context')).toEqual([{ type: 'context', context: 'calm' }]);
    // It never attacked: no telegraph, no hurt; it is still there.
    expect(ofType(more, 'telegraph')).toEqual([]);
    expect(s.player.hp).toBe(hp);
    expect(s.enemies).toEqual([a]);
    // Turned hostile again it holds Combat at once, and hashes as one that never turned.
    setHostile(a, true);
    expect('hostile' in a).toBe(false);
    steps(run, 1);
    expect(s.context).toBe('combat');
  });

  it('turns Calm in a replay too', () => {
    const play = () => {
      const run = twoRooms(47);
      const out = drive(run, 200, surrender({ tick: -1 }), false);
      return { run, events: out.events };
    };
    const a = play();
    const b = play();
    expect(a.run.state.context).toBe('calm');
    expect(a.run.state.enemies.map((e) => e.hostile)).toEqual([false]);
    expect(b.run.state).toEqual(a.run.state);
    expect(hashRunState(b.run.state)).toBe(hashRunState(a.run.state));
  });

  it('is left alone by the autopilot, which walks to the open door', () => {
    const run = twoRooms(47);
    const done = { tick: -1 };
    drive(run, 60 * 30, surrender(done));
    expect(run.state.roomIndex).toBe(1);
  });

  it('shrugs off a hit reaction instead of sitting in it', () => {
    const run = twoRooms(47);
    wake(run);
    const a = run.state.enemies[0] as EnemyState;
    setHostile(a, false);
    a.action = 'flinch';
    a.t = 0;
    steps(run, 1);
    expect(a.action).toBe('chase');
  });
});
