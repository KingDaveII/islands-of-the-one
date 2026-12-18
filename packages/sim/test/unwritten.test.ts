import { roomTemplates } from '@iot/shared';
import { describe, expect, it } from 'vitest';
import {
  atan2,
  autopilot,
  compileTuning,
  createRun,
  encodeInput,
  enemyParams,
  findTiles,
  hashRunState,
  isAwakeHostile,
  isFleeing,
  length,
  replayRun,
  runResults,
  staggerEnemy,
  stepRun,
  SUB,
  type EnemyState,
  type Run,
  type SimEvent,
  type Tuning,
} from '../src/index.js';
import golden from './fixtures/golden-tuning.json' with { type: 'json' };
import frozen from './fixtures/unwritten-tuning.json' with { type: 'json' };
import { addEnemy, arena, behaviourChecksum, Button, input, setRooms, step, steps, stepUntil, WEAPON } from './helpers.js';

/**
 * The Scratcher (UN-1, #266; docs/design/combat.md §8 "The Unwritten"): the
 * Snatch, the steal, the flight and the drop. The rule tests place one in an
 * arena; the five replay tests (a steal, a Haul that drops the glass, an
 * escape, a Snatch that kills, #459, a death beside a thief that holds glass, #487) are runs made by their config alone, driven by recorded inputs, on
 * the family's frozen tuning fixture, so `replayRun` plays them again and
 * their hashes are pinned.
 */

const FROZEN: Tuning = frozen;
const ofType = <T extends SimEvent['type']>(events: SimEvent[], type: T) =>
  events.filter((e): e is Extract<SimEvent, { type: T }> => e.type === type);

/** An arena on the frozen fixture with the Kindled carrying `glass`, and one Scratcher `distPx` ahead, ready to Snatch. */
function withScratcher(glass: number, distPx = 20, patch: Partial<EnemyState> = {}): { run: Run; e: EnemyState } {
  const run = arena(FROZEN);
  run.state.sparkglass = glass;
  const e = addEnemy(run, 'scratcher', distPx, { cooldown: 0, ...patch });
  return { run, e };
}

/** Stand still until the Snatch has stolen; returns the events up to and with that tick. */
function untilSteal(run: Run): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < 300; i++) {
    const tick = step(run);
    events.push(...tick);
    if (ofType(tick, 'steal').length > 0) return events;
  }
  throw new Error('no steal');
}

function nearestSpawnDistance(run: Run, e: EnemyState): number {
  return Math.min(...findTiles(run.state.room, 'S').map((pt) => length(pt.x - e.x, pt.y - e.y)));
}

describe("the Unwritten's block", () => {
  it('compiles into the enemy table and the family block, in ticks and units', () => {
    const P = arena(FROZEN).params;
    const u = P.unwritten;
    if (!u) throw new Error('no unwritten block');
    expect(u.scratcher).toBe(P.enemies.scratcher);
    expect(enemyParams(P, 'scratcher').family).toBe('unwritten');
    expect(u.scratcher.weightClass).toBe('light');
    expect({ stealMax: u.stealMax, fleeTicks: u.fleeTicks, overreach: u.overreach }).toEqual({ stealMax: 2, fleeTicks: 240, overreach: 18 });
    expect(u.fleeSpeed).toBeGreaterThan(P.player.speed);
    expect({ startup: u.scratcher.startup, active: u.scratcher.active, recovery: u.scratcher.recovery, damage: u.scratcher.damage }).toEqual({
      startup: 27,
      active: 8,
      recovery: 27,
      damage: 6,
    });
  });

  it('a tuning from before the block has no Scratcher row, and a wave of it that counts one is refused', () => {
    const old: Tuning = JSON.parse(JSON.stringify(golden)) as Tuning;
    const P = compileTuning(old, WEAPON);
    expect(P.unwritten).toBeNull();
    expect('scratcher' in P.enemies).toBe(false);
    expect(() => enemyParams(P, 'scratcher')).toThrow('the tuning has no numbers for enemy kind "scratcher"');
    setRooms(old, [{ waves: [{ scratcher: 1 }] }]);
    expect(() => compileTuning(old, WEAPON)).toThrow('a wave counts "scratcher", but the tuning has no numbers for it');
  });
});

describe('the Snatch', () => {
  it('telegraphs, lunges and hurts for its damage', () => {
    const { run, e } = withScratcher(0);
    const sp = enemyParams(run.params, 'scratcher');
    const events = stepUntil(run, () => e.action === 'windup', 10);
    expect(ofType(events, 'telegraph')).toHaveLength(1);
    const more = stepUntil(run, () => e.action === 'attack', 60);
    expect(e.t).toBe(0);
    more.push(...steps(run, sp.active + 2));
    const hurt = ofType(more, 'playerHurt');
    expect(hurt).toHaveLength(1);
    expect(hurt[0]?.damage).toBe(6);
    expect(run.state.player.hp).toBe(run.params.player.maxHp - 6);
  });

  it('with nothing to take it only hurts: no steal, no flight, the steal unspent', () => {
    const { run, e } = withScratcher(0);
    const events = stepUntil(run, () => e.action === 'recover', 120);
    expect(ofType(events, 'playerHurt')).toHaveLength(1);
    expect(ofType(events, 'steal')).toHaveLength(0);
    expect('stole' in e || 'carried' in e || 'leaveIn' in e).toBe(false);
    expect(isFleeing(e)).toBe(false);
  });

  it('on a hit takes up to stealGlassMax of the run\'s Sparkglass and starts its flight clock', () => {
    const { run, e } = withScratcher(5);
    const events = untilSteal(run);
    expect(ofType(events, 'steal')).toEqual([expect.objectContaining({ id: e.id, kind: 'scratcher', count: 2 })]);
    expect(run.state.sparkglass).toBe(3);
    expect(e.carried).toBe(2);
    expect(e.stole).toBe(true);
    expect(e.leaveIn).toBe(run.params.unwritten?.fleeTicks);
    expect(isFleeing(e)).toBe(true);
  });

  it('takes only what is there', () => {
    const { run, e } = withScratcher(1);
    untilSteal(run);
    expect(run.state.sparkglass).toBe(0);
    expect(e.carried).toBe(1);
  });

  it('a Snatch that kills takes nothing: no steal, no flight, and the death keeps half of the whole pack', () => {
    const { run, e } = withScratcher(5);
    const p = run.state.player;
    // One Snatch from death (its damage is 6).
    p.hp = 6;
    const events = stepUntil(run, () => run.state.status !== 'playing', 120);
    expect(ofType(events, 'playerHurt')).toHaveLength(1);
    expect(ofType(events, 'runEnd')).toEqual([{ type: 'runEnd', status: 'dead' }]);
    expect(ofType(events, 'steal')).toHaveLength(0);
    expect(p.hp).toBe(0);
    expect(run.state.sparkglass).toBe(5);
    expect('stole' in e || 'carried' in e || 'leaveIn' in e).toBe(false);
    expect(isFleeing(e)).toBe(false);
    // Nothing leaves with it afterwards either: it stands by the dead Kindled past its flight clock.
    const after = steps(run, (run.params.unwritten?.fleeTicks ?? 0) + 60);
    expect(ofType(after, 'steal')).toHaveLength(0);
    expect(ofType(after, 'enemyLeft')).toHaveLength(0);
    expect(run.state.enemies).toContain(e);
    expect('stolen' in run.state.stats).toBe(false);
    // Half of all five (permille 500, rounded down), not half of the three a steal would have left.
    const results = runResults(run);
    expect(results).toMatchObject({ status: 'dead', sparkglassCollected: 5, sparkglassKept: 2 });
    expect('sparkglassStolen' in results).toBe(false);
  });

  it('a Snatch that leaves the Kindled at 1 HP still steals', () => {
    const { run, e } = withScratcher(5);
    run.state.player.hp = 7;
    untilSteal(run);
    expect(run.state.status).toBe('playing');
    expect(run.state.player.hp).toBe(1);
    expect(run.state.sparkglass).toBe(3);
    expect(e.carried).toBe(2);
  });

  it('perfectly dodged, it is voided and the Scratcher stands staggered for the overreach', () => {
    const { run, e } = withScratcher(5);
    stepUntil(run, () => e.action === 'attack', 60);
    const events = step(run, Button.Dodge);
    expect(ofType(events, 'perfectDodge')).toHaveLength(1);
    expect(ofType(events, 'playerHurt')).toHaveLength(0);
    expect(e.action).toBe('stagger');
    expect(e.stagger).toBe(run.params.unwritten?.overreach);
    // The flare's bonus, and nothing taken.
    expect(run.state.sparkglass).toBe(5 + run.params.perfect.bonus);
    expect('stole' in e).toBe(false);
    stepUntil(run, () => e.action !== 'stagger', 60);
    expect(e.action).toBe('chase');
  });
});

describe('the flight', () => {
  it('runs for the nearest spawn point at fleeSpeed, with no recovery after the lunge', () => {
    const { run, e } = withScratcher(5);
    untilSteal(run);
    stepUntil(run, () => e.action === 'chase', 20);
    const from = nearestSpawnDistance(run, e);
    steps(run, 40);
    expect(e.action).toBe('chase');
    expect(nearestSpawnDistance(run, e)).toBeLessThan(from);
    const fleeSpeed = run.params.unwritten?.fleeSpeed ?? 0;
    expect(Math.abs(length(e.vx, e.vy) - fleeSpeed)).toBeLessThanOrEqual(2);
    // It never turns back for another Snatch while it carries the glass.
    const events = steps(run, 60);
    expect(ofType(events, 'telegraph')).toHaveLength(0);
  });

  it('is gone fleeMs after the steal with what it took: no kill, no drop, counted as stolen', () => {
    const { run, e } = withScratcher(5);
    untilSteal(run);
    const stolenAt = run.state.tick;
    const events: SimEvent[] = [];
    while (run.state.enemies.length > 0) events.push(...step(run));
    expect(run.state.tick - stolenAt).toBe(run.params.unwritten?.fleeTicks);
    expect(ofType(events, 'enemyLeft')).toEqual([expect.objectContaining({ id: e.id, kind: 'scratcher', carried: 2 })]);
    expect(ofType(events, 'enemyDeath')).toHaveLength(0);
    expect(run.state.pickups).toHaveLength(0);
    expect(run.state.sparkglass).toBe(3);
    expect(run.state.stats.kills).toBe(0);
    expect(run.state.stats.stolen).toBe(2);
    // FOUND counts the two that left with it (#460); on a clear KEPT is FOUND minus STOLEN.
    expect(runResults(run)).toMatchObject({ sparkglassCollected: 5, sparkglassStolen: 2 });
  });

  it('the results add up: FOUND is the carried glass plus the stolen, KEPT is worked out on the carried alone (#460)', () => {
    const { run } = withScratcher(5);
    untilSteal(run);
    while (run.state.enemies.length > 0) step(run);
    expect(run.state.sparkglass).toBe(3);
    // A clear: FOUND 5, STOLEN 2, KEPT 3.
    run.state.status = 'cleared';
    expect(runResults(run)).toMatchObject({ sparkglassCollected: 5, sparkglassStolen: 2, sparkglassKept: 3 });
    // A death: half of FOUND minus STOLEN, rounded down (3 carried keep 1), never half of FOUND (which would be 2).
    run.state.status = 'dead';
    expect(runResults(run)).toMatchObject({ sparkglassCollected: 5, sparkglassStolen: 2, sparkglassKept: 1 });
  });

  it('a run nothing was stolen from has no stolen count', () => {
    const { run } = withScratcher(0);
    steps(run, 120);
    expect('stolen' in run.state.stats).toBe(false);
    expect('sparkglassStolen' in runResults(run)).toBe(false);
  });
});

describe('the drop', () => {
  it('a stagger drops everything it carries where it stands and ends the flight; it fights on', () => {
    const { run, e } = withScratcher(5);
    untilSteal(run);
    steps(run, 30);
    staggerEnemy(e, 20);
    const at = { x: e.x, y: e.y };
    step(run);
    expect('carried' in e || 'leaveIn' in e).toBe(false);
    expect(e.stole).toBe(true);
    expect(isFleeing(e)).toBe(false);
    expect(run.state.pickups).toHaveLength(2);
    for (const k of run.state.pickups) expect(length(k.x - at.x, k.y - at.y)).toBeLessThan(8 * SUB);
    // It stays in the room past its old clock, hostile, and comes back at the Kindled.
    steps(run, (run.params.unwritten?.fleeTicks ?? 0) + 10);
    expect(run.state.enemies).toContain(e);
    expect(isAwakeHostile(e)).toBe(true);
    expect(run.state.stats.stolen).toBeUndefined();
  });

  it('a stagger on the flight\'s last tick still saves the glass', () => {
    const { run, e } = withScratcher(5);
    untilSteal(run);
    stepUntil(run, () => e.leaveIn === 1, 400);
    staggerEnemy(e, 20);
    const events = step(run);
    expect(ofType(events, 'enemyLeft')).toHaveLength(0);
    expect(run.state.enemies).toContain(e);
    expect(run.state.pickups).toHaveLength(2);
  });

  it('a shell break staggers it, so a strike that breaks the shell drops the glass', () => {
    const { run, e } = withScratcher(5, 20);
    untilSteal(run);
    // Hold it beside the Kindled so the light lands: its shell (6) breaks on one light (10).
    const p = run.state.player;
    stepUntil(run, () => p.action === 'idle', 60);
    e.x = p.x + 16 * SUB;
    e.y = p.y;
    e.vx = 0;
    e.vy = 0;
    const events = stepUntil(run, () => !('carried' in e), 30, Button.Light, 0);
    expect(ofType(events, 'hit').some((h) => h.id === e.id && h.broke === 0)).toBe(true);
    // Beside the Kindled the two slivers are picked up as they fall, or lie on the floor.
    expect(run.state.pickups.length + ofType(events, 'pickup').length).toBe(2);
    expect(e.action).toBe('stagger');
    expect('leaveIn' in e).toBe(false);
  });

  it('a kill drops its own glass and what it carries', () => {
    const { run, e } = withScratcher(5, 20, { shell: [0], core: 1 });
    untilSteal(run);
    const p = run.state.player;
    stepUntil(run, () => p.action === 'idle', 60);
    e.x = p.x + 16 * SUB;
    e.y = p.y;
    e.vx = 0;
    e.vy = 0;
    const events = stepUntil(run, () => run.state.enemies.length === 0, 30, Button.Light, 0);
    expect(ofType(events, 'enemyDeath')).toHaveLength(1);
    expect(ofType(events, 'enemyLeft')).toHaveLength(0);
    expect(run.state.pickups.length + ofType(events, 'pickup').length).toBe(enemyParams(run.params, 'scratcher').drop + 2);
    expect(run.state.stats.stolen).toBeUndefined();
  });

  it('one steal each: after the drop its Snatch only hurts', () => {
    const { run, e } = withScratcher(5);
    untilSteal(run);
    staggerEnemy(e, 5);
    // The glass falls beside the Kindled and comes straight back.
    stepUntil(run, () => run.state.pickups.length === 0 && !('carried' in e), 120);
    expect(run.state.sparkglass).toBe(5);
    const events: SimEvent[] = [];
    for (let i = 0; i < 600 && ofType(events, 'playerHurt').length === 0; i++) events.push(...step(run));
    expect(ofType(events, 'playerHurt')).toHaveLength(1);
    expect(ofType(events, 'steal')).toHaveLength(0);
    expect(run.state.sparkglass).toBe(5);
    expect('carried' in e || 'leaveIn' in e).toBe(false);
    expect(e.stole).toBe(true);
  });
});

describe('glass a thief still holds when the run ends (#487)', () => {
  /** A Scratcher holding two of the Kindled's five, and a second one whose Snatch is the death (a killing Snatch takes nothing, #459). */
  function deathBesideAThief(): { run: Run; e: EnemyState } {
    const { run, e } = withScratcher(5);
    untilSteal(run);
    run.state.player.hp = 1;
    addEnemy(run, 'scratcher', 20, { cooldown: 0 });
    // The death has to land inside the first thief's flight (it does with about a second to spare on the frozen fixture).
    stepUntil(run, () => run.state.status !== 'playing', (e.leaveIn ?? 0) - 1);
    return { run, e };
  }

  it('a death beside a Scratcher still carrying 2: STOLEN 2, FOUND counts it, KEPT is half of FOUND minus STOLEN', () => {
    const { run, e } = deathBesideAThief();
    const s = run.state;
    expect(s.status).toBe('dead');
    // The thief has not left: it is in the room with the two in hand, and nothing has gone for good.
    expect(s.enemies).toContain(e);
    expect(e.carried).toBe(2);
    expect('stolen' in s.stats).toBe(false);
    expect(s.sparkglass).toBe(3);
    expect(s.pickups).toHaveLength(0);
    const before = hashRunState(s);
    const results = runResults(run);
    // FOUND 5, STOLEN 2, KEPT 1: half of the three still carried, rounded down, never half of FOUND.
    expect(results).toMatchObject({ status: 'dead', sparkglassCollected: 5, sparkglassStolen: 2, sparkglassKept: 1 });
    // Reading the results changes nothing: the state and its hash are as they were.
    expect(e.carried).toBe(2);
    expect('stolen' in s.stats).toBe(false);
    expect(hashRunState(s)).toBe(before);
  });

  it('a clear while it has not left: STOLEN 2, FOUND 5, KEPT all three carried', () => {
    const { run, e } = withScratcher(5);
    untilSteal(run);
    expect(e.carried).toBe(2);
    run.state.status = 'cleared';
    expect(runResults(run)).toMatchObject({ sparkglassCollected: 5, sparkglassStolen: 2, sparkglassKept: 3 });
  });

  it('the rows are the same whether its flight clock ran out before the end or not', () => {
    const { run, e } = withScratcher(5);
    untilSteal(run);
    run.state.status = 'dead';
    const held = runResults(run);
    run.state.status = 'playing';
    while (run.state.enemies.includes(e)) step(run);
    expect(run.state.stats.stolen).toBe(2);
    run.state.status = 'dead';
    expect(runResults(run)).toMatchObject({
      sparkglassCollected: held.sparkglassCollected,
      sparkglassStolen: held.sparkglassStolen,
      sparkglassKept: held.sparkglassKept,
    });
  });

  it('glass a thief dropped and nobody picked up lies on the floor and is in no row', () => {
    const { run, e } = withScratcher(5);
    untilSteal(run);
    // Let it run off, so the two fall out of the Kindled's reach.
    steps(run, 60);
    staggerEnemy(e, 20);
    step(run);
    expect('carried' in e).toBe(false);
    expect(run.state.pickups).toHaveLength(2);
    run.state.status = 'dead';
    const results = runResults(run);
    expect(results).toMatchObject({ sparkglassCollected: 3, sparkglassKept: 1 });
    expect('sparkglassStolen' in results).toBe(false);
  });
});

/**
 * The replay runs: one room, a wave of two Peelings (their glass is what there
 * is to steal), then a wave of one Scratcher. The autopilot fights the
 * Peelings; from the Scratcher's spawn the Kindled stands still, so the Snatch
 * lands. What happens after the steal is each test's `after`.
 */
function thiefRun(seed: number, edit?: (t: Tuning) => void): Run {
  const t = JSON.parse(JSON.stringify(FROZEN)) as Tuning;
  setRooms(t, [{ waves: [{ peeling: 2 }, { scratcher: 1 }] }]);
  edit?.(t);
  return createRun({ seed, tuning: t, rooms: roomTemplates, weapon: WEAPON });
}

interface Played {
  run: Run;
  events: SimEvent[];
  checksum: number;
  /** The tick of the steal (0: none). */
  stolenAt: number;
}

function playThief(
  seed: number,
  after: (run: Run, thief: EnemyState | undefined) => number,
  maxTicks = 60 * 60,
  edit?: (t: Tuning) => void,
): Played {
  const run = thiefRun(seed, edit);
  const events: SimEvent[] = [];
  let checksum = 0;
  let stolenAt = 0;
  for (let i = 0; i < maxTicks && run.state.status === 'playing'; i++) {
    const s = run.state;
    const thief = s.enemies.find((e) => e.kind === 'scratcher');
    let packed: number;
    if (stolenAt > 0) packed = after(run, thief);
    else if (s.room.wave === 0) packed = autopilot(s, run.params);
    else packed = input();
    const tick = stepRun(run, packed);
    events.push(...tick);
    if (stolenAt === 0 && ofType(tick, 'steal').length > 0) stolenAt = s.tick;
    checksum = behaviourChecksum(s, checksum);
  }
  return { run, events, checksum, stolenAt };
}

const SEED = 266;

describe('replay: a steal', () => {
  const stand = (): number => input();

  it('the Scratcher takes two of the Sparkglass the Peelings dropped, and the run replays to the same hash', () => {
    const { run, events, checksum, stolenAt } = playThief(SEED, stand, 60 * 20);
    expect(stolenAt).toBeGreaterThan(0);
    const steal = ofType(events, 'steal');
    expect(steal).toHaveLength(1);
    expect(steal[0]?.count).toBe(2);
    const again = replayRun(run.record);
    expect(again.state).toEqual(run.state);
    expect(hashRunState(again.state)).toBe(hashRunState(run.state));
    // Standing still after the steal, this run clears at tick 744, inside its 20 s: it is the escape's run below, so
    // the two pin the same values.
    expect(hashRunState(run.state)).toMatchInlineSnapshot(`630630091`);
    expect({ results: runResults(run), checksum }).toMatchInlineSnapshot(`
      {
        "checksum": 2275889664,
        "results": {
          "kills": 2,
          "perfectDodges": 0,
          "roomsCleared": 1,
          "sparkglassCollected": 2,
          "sparkglassKept": 0,
          "sparkglassStolen": 2,
          "status": "cleared",
          "ticks": 744,
        },
      }
    `);
  });
});

describe('replay: an escape', () => {
  it('left alone, the thief is gone 4 s after the steal, the room clears without a kill of it, and the run replays', () => {
    const { run, events, checksum, stolenAt } = playThief(SEED, () => input());
    const left = ofType(events, 'enemyLeft');
    expect(left).toEqual([expect.objectContaining({ kind: 'scratcher', carried: 2 })]);
    expect(run.state.status).toBe('cleared');
    expect(run.state.stats.kills).toBe(2);
    expect(run.state.stats.stolen).toBe(2);
    expect(run.state.endTick).toBeGreaterThanOrEqual(stolenAt + (run.params.unwritten?.fleeTicks ?? 0));
    const again = replayRun(run.record);
    expect(again.state).toEqual(run.state);
    expect(hashRunState(run.state)).toMatchInlineSnapshot(`630630091`);
    expect({ results: runResults(run), checksum }).toMatchInlineSnapshot(`
      {
        "checksum": 2275889664,
        "results": {
          "kills": 2,
          "perfectDodges": 0,
          "roomsCleared": 1,
          "sparkglassCollected": 2,
          "sparkglassKept": 0,
          "sparkglassStolen": 2,
          "status": "cleared",
          "ticks": 744,
        },
      }
    `);
  });
});

describe('replay: a Haul that drops the glass', () => {
  /** Aim at the thief and throw the Haul once it is ready; with the thief staggered or gone, the autopilot finishes. */
  const hook = (run: Run, thief: EnemyState | undefined): number => {
    const s = run.state;
    const p = s.player;
    if (!thief || !isFleeing(thief)) return autopilot(s, run.params);
    const aim = atan2(thief.y - p.y, thief.x - p.x);
    const ready = p.action === 'idle' && (p.cooldowns[0] ?? 1) === 0;
    return encodeInput({ aim, moveDir: aim, moveMag: 0, buttons: ready ? Button.Ability1 : 0 });
  };

  it('the hook staggers the thief, the glass falls where it stands and comes back, and the run replays', () => {
    const { run, events, checksum, stolenAt } = playThief(SEED, hook);
    expect(stolenAt).toBeGreaterThan(0);
    const haul = ofType(events, 'haulHit');
    expect(haul.some((h) => h.kind === 'scratcher' && h.pull === 'enemy')).toBe(true);
    expect(ofType(events, 'enemyLeft')).toHaveLength(0);
    expect(run.state.status).toBe('cleared');
    expect(run.state.stats.kills).toBe(3);
    expect(run.state.stats.stolen).toBeUndefined();
    // Every sliver found is kept: the two it took came back as pickups.
    const found = ofType(events, 'pickup').reduce((n, e) => n + e.value, 0) + ofType(events, 'perfectDodge').reduce((n, e) => n + e.bonus, 0);
    expect(run.state.sparkglass).toBe(found - 2);
    // FOUND counts those two once (#460): what is carried, with nothing stolen for good to add.
    expect(runResults(run).sparkglassCollected).toBe(found - 2);
    const again = replayRun(run.record);
    expect(again.state).toEqual(run.state);
    expect(hashRunState(run.state)).toMatchInlineSnapshot(`3978895853`);
    expect({ results: runResults(run), checksum }).toMatchInlineSnapshot(`
      {
        "checksum": 1765468969,
        "results": {
          "kills": 3,
          "perfectDodges": 0,
          "roomsCleared": 1,
          "sparkglassCollected": 3,
          "sparkglassKept": 3,
          "status": "cleared",
          "ticks": 716,
        },
      }
    `);
  });
});

describe('replay: a Snatch that kills', () => {
  /**
   * The same run with three Peelings to drop the glass and a Snatch that hurts for the Kindled's whole HP (the tuning
   * is part of the run's config, so the record replays): the first Snatch that lands is the death.
   */
  const lethal = (t: Tuning): void => {
    setRooms(t, [{ waves: [{ peeling: 3 }, { scratcher: 1 }] }]);
    if (!t.unwritten) throw new Error('no unwritten block');
    t.unwritten.scratcher.damage = t.player.maxHp;
  };

  it('the Kindled dies carrying glass, nothing is stolen, the death keeps half of the whole pack, and the run replays', () => {
    const { run, events, checksum, stolenAt } = playThief(SEED, () => input(), 60 * 60, lethal);
    const s = run.state;
    expect(s.status).toBe('dead');
    expect(stolenAt).toBe(0);
    expect(ofType(events, 'steal')).toHaveLength(0);
    expect(ofType(events, 'enemyLeft')).toHaveLength(0);
    // The Snatch is what killed: the last hurt is the Scratcher's damage, on the run's last tick.
    const hurt = ofType(events, 'playerHurt');
    expect(hurt[hurt.length - 1]?.damage).toBe(run.params.enemies.scratcher?.damage);
    expect(events[events.length - 1]).toEqual({ type: 'runEnd', status: 'dead' });
    const thief = s.enemies.find((e) => e.kind === 'scratcher');
    if (!thief) throw new Error('no Scratcher');
    expect('stole' in thief || 'carried' in thief || 'leaveIn' in thief).toBe(false);
    expect('stolen' in s.stats).toBe(false);
    // The pack is whole: every sliver found is still carried, and the death rule halves all of it.
    const found = ofType(events, 'pickup').reduce((n, e) => n + e.value, 0) + ofType(events, 'perfectDodge').reduce((n, e) => n + e.bonus, 0);
    expect(found).toBeGreaterThanOrEqual(2);
    expect(s.sparkglass).toBe(found);
    const results = runResults(run);
    expect(results.sparkglassCollected).toBe(found);
    expect(results.sparkglassKept).toBe(Math.floor(found / 2));
    expect('sparkglassStolen' in results).toBe(false);
    const again = replayRun(run.record);
    expect(again.state).toEqual(s);
    expect(hashRunState(again.state)).toBe(hashRunState(s));
    expect(hashRunState(s)).toMatchInlineSnapshot(`1628732678`);
    expect({ results, checksum }).toMatchInlineSnapshot(`
      {
        "checksum": 2357948778,
        "results": {
          "kills": 3,
          "perfectDodges": 0,
          "roomsCleared": 0,
          "sparkglassCollected": 3,
          "sparkglassKept": 1,
          "status": "dead",
          "ticks": 476,
        },
      }
    `);
  });
});

describe('replay: a death beside a thief that holds glass (#487)', () => {
  /**
   * Three Peelings to drop the glass, then two Scratchers whose Snatch hurts for half the Kindled's HP: standing
   * still, the first Snatch steals and the second is the death, with the first thief still in the room.
   */
  const twoThieves = (t: Tuning): void => {
    setRooms(t, [{ waves: [{ peeling: 3 }, { scratcher: 2 }] }]);
    if (!t.unwritten) throw new Error('no unwritten block');
    t.unwritten.scratcher.damage = Math.ceil(t.player.maxHp / 2);
  };

  it('the glass in its hand is STOLEN and in FOUND, the death keeps half of what was carried, and the run replays', () => {
    const { run, events, checksum, stolenAt } = playThief(SEED, () => input(), 60 * 60, twoThieves);
    const s = run.state;
    expect(s.status).toBe('dead');
    expect(stolenAt).toBeGreaterThan(0);
    expect(ofType(events, 'steal')).toEqual([expect.objectContaining({ count: 2 })]);
    expect(ofType(events, 'enemyLeft')).toHaveLength(0);
    const holder = s.enemies.find((e) => (e.carried ?? 0) > 0);
    expect(holder?.carried).toBe(2);
    expect('stolen' in s.stats).toBe(false);
    const found = ofType(events, 'pickup').reduce((n, e) => n + e.value, 0) + ofType(events, 'perfectDodge').reduce((n, e) => n + e.bonus, 0);
    expect(s.sparkglass).toBe(found - 2);
    const results = runResults(run);
    expect(results.sparkglassCollected).toBe(found);
    expect(results.sparkglassStolen).toBe(2);
    expect(results.sparkglassKept).toBe(Math.floor((found - 2) / 2));
    const again = replayRun(run.record);
    expect(again.state).toEqual(s);
    expect(runResults(again)).toEqual(results);
    expect(hashRunState(again.state)).toBe(hashRunState(s));
    expect(hashRunState(s)).toMatchInlineSnapshot(`4025095196`);
    expect({ results, checksum }).toMatchInlineSnapshot(`
      {
        "checksum": 3741789133,
        "results": {
          "kills": 3,
          "perfectDodges": 0,
          "roomsCleared": 0,
          "sparkglassCollected": 3,
          "sparkglassKept": 0,
          "sparkglassStolen": 2,
          "status": "dead",
          "ticks": 615,
        },
      }
    `);
  });
});
