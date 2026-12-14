import { roomTemplates } from '@iot/shared';
import { describe, expect, it } from 'vitest';
import type { Ctx } from '../src/combat.js';
import {
  compileTuning,
  createEnemy,
  createRun,
  encounterOf,
  ENEMY_FAMILIES,
  ENEMY_FAMILY,
  ENEMY_KINDS,
  enemyAggro,
  enemyParams,
  huskAggro,
  isAwakeHostile,
  isHittable,
  pickHaulTarget,
  strikeCircle,
  SUB,
  sweepHook,
  type EnemyFamily,
  type EnemyKind,
  type Hit,
  type Run,
  type SimEvent,
  type Tuning,
} from '../src/index.js';
import golden from './fixtures/golden-tuning.json' with { type: 'json' };
import { addEnemy, arena, Button, cloneTuning, retune, setRooms, step, steps, stepUntil, tuning, WEAPON } from './helpers.js';

/**
 * The generic enemy (EF-1, #263; docs/design/combat.md §8): one enemy type,
 * its numbers a row of a table keyed by kind, and nothing but a family's own
 * state machine asking which family an enemy is.
 */

const hits = (events: SimEvent[]) => events.filter((e): e is Extract<SimEvent, { type: 'hit' }> => e.type === 'hit');
const ctxOf = (run: Run): Ctx => ({ s: run.state, P: run.params, events: [] });

/**
 * Re-tag a kind's row as another family. The tests here re-tag a Peeling as a
 * Choir, a family with no kind and no state machine yet, so this is how a
 * test stands such a body in the room: the row keeps its numbers, and the
 * enemy is no Husk to anything that asks. A retune compiles
 * the table again, so call it after the last one.
 */
function asFamily(run: Run, kind: EnemyKind, family: EnemyFamily): void {
  enemyParams(run.params, kind).family = family;
}

function still(run: Run): void {
  retune(run, (t) => {
    t.husks.peeling.speed = 0;
    t.husks.nutshell.speed = 0;
  });
}

describe('the enemy table', () => {
  it('has one row per kind, each with its kind and its family', () => {
    const P = arena().params;
    expect(Object.keys(P.enemies).sort()).toEqual([...ENEMY_KINDS].sort());
    for (const kind of ENEMY_KINDS) {
      const row = enemyParams(P, kind);
      expect(row).toBe(P.enemies[kind]);
      expect(row.kind).toBe(kind);
      expect(row.family).toBe(ENEMY_FAMILY[kind]);
      expect(ENEMY_FAMILIES).toContain(row.family);
    }
    // The Husks' own blocks are the same rows, with what only their attacks read.
    expect(P.husks.peeling).toBe(P.enemies.peeling);
    expect(P.husks.nutshell).toBe(P.enemies.nutshell);
    expect([P.enemies.peeling.family, P.enemies.nutshell.family]).toEqual(['husk', 'husk']);
  });

  it('a new enemy takes its shell and core from its row and spawns in', () => {
    const run = arena();
    const ctx = ctxOf(run);
    for (const kind of ENEMY_KINDS) {
      const e = createEnemy(ctx, kind, 10 * SUB, 20 * SUB);
      const row = enemyParams(run.params, kind);
      expect([e.kind, e.shell, e.core, e.action]).toEqual([kind, row.shell, row.core, 'spawn']);
      expect(e.shell).not.toBe(row.shell);
      expect(isHittable(e)).toBe(false);
    }
    expect(ctx.events.map((e) => e.type)).toEqual(ENEMY_KINDS.map(() => 'spawn'));
  });
});

describe('waves are a kind-to-count map', () => {
  const waveOf = (t: Tuning) => compileTuning(t, WEAPON).run.rooms[0]?.waves[0];

  it("M1's { peeling, nutshell } waves still compile, the frozen fixture's too", () => {
    const first = encounterOf(tuning).rooms[0]?.waves[0];
    expect(waveOf(tuning)).toEqual({ nutshell: first?.nutshell, peeling: first?.peeling, scratcher: 0 });
    const frozen: Tuning = golden;
    expect(compileTuning(frozen, WEAPON).run.rooms.map((r) => r.waves)).toEqual(
      (frozen.run.rooms ?? []).map((r) => r.waves.map((w) => ({ nutshell: w.nutshell ?? 0, peeling: w.peeling ?? 0, scratcher: 0 }))),
    );
  });

  it('a kind a wave leaves out is none of it; a key that is no kind is refused', () => {
    const t = cloneTuning();
    setRooms(t, [{ waves: [{ peeling: 2 }, { nutshell: 1 }, {}] }]);
    expect(compileTuning(t, WEAPON).run.rooms[0]?.waves).toEqual([
      { nutshell: 0, peeling: 2, scratcher: 0 },
      { nutshell: 1, peeling: 0, scratcher: 0 },
      { nutshell: 0, peeling: 0, scratcher: 0 },
    ]);
    const bad = cloneTuning();
    setRooms(bad, [{ waves: [{ peeling: 1, wisp: 3 } as Record<string, number>] }]);
    expect(() => compileTuning(bad, WEAPON)).toThrow('unknown enemy kind "wisp" in a wave');
  });

  it('a wave spawns every kind it counts, in the table order', () => {
    const t = cloneTuning();
    setRooms(t, [{ waves: [{ peeling: 3, nutshell: 2 }] }]);
    const run = createRun({ seed: 5, tuning: t, rooms: roomTemplates, weapon: WEAPON });
    stepUntil(run, () => run.state.enemies.length > 0);
    expect(run.state.enemies.map((e) => e.kind)).toEqual(['nutshell', 'nutshell', 'peeling', 'peeling', 'peeling']);
  });
});

describe('aggro from carried Sparkglass is the Husks alone', () => {
  it('a Husk pursues harder with glass carried; an enemy of another family does not', () => {
    const run = arena();
    const husk = addEnemy(run, 'nutshell', 60);
    const other = addEnemy(run, 'peeling', 80);
    asFamily(run, 'peeling', 'choir');
    const ctx = ctxOf(run);
    expect([enemyAggro(ctx, husk), enemyAggro(ctx, other)]).toEqual([1000, 1000]);
    run.state.sparkglass = 10;
    expect(huskAggro(ctx)).toBe(1000 + 10 * run.params.husks.aggroPer);
    expect(enemyAggro(ctx, husk)).toBe(huskAggro(ctx));
    expect(enemyAggro(ctx, other)).toBe(1000);
  });
});

describe('the Haul and every strike take any hittable enemy, not only Husks', () => {
  /** An arena with one enemy that is no Husk (a re-tagged Peeling row), `distPx` ahead of the aim. */
  function withOther(distPx: number, patch = {}) {
    const run = arena();
    still(run);
    asFamily(run, 'peeling', 'choir');
    const e = addEnemy(run, 'peeling', distPx, { shell: [0], core: 1000, ...patch });
    expect(enemyParams(run.params, e.kind).family).toBe('choir');
    return { run, e };
  }

  it('a light arc hits it', () => {
    const { run, e } = withOther(16);
    const events = [...step(run, Button.Light, 0), ...stepUntil(run, () => run.state.player.action === 'idle')];
    expect(hits(events).map((h) => h.id)).toEqual([e.id]);
    expect(e.core).toBeLessThan(1000);
  });

  it('the Hook-thrust rectangle hits it and pins it', () => {
    const { run, e } = withOther(20);
    const events = [...steps(run, 2, Button.Heavy, 0), ...step(run, 0, 0), ...stepUntil(run, () => run.state.player.action === 'idle')];
    expect(hits(events).map((h) => h.id)).toEqual([e.id]);
    expect(events.some((ev) => ev.type === 'held' && ev.id === e.id)).toBe(true);
  });

  it('a circle strike hits it', () => {
    const { run, e } = withOther(16);
    const ctx = ctxOf(run);
    const hit: Hit = { damage: 5, shellDamage: 0, knockback: 0, hitstop: 0, shake: 0, hold: 0, shove: 0 };
    const hitIds: number[] = [];
    strikeCircle(ctx, run.state.player.x, run.state.player.y, 20 * SUB, hit, hitIds);
    expect(hitIds).toEqual([e.id]);
    expect(e.core).toBe(995);
  });

  it('the Haul locks on it, the hook stops at it, and it is pulled in by its weight class', () => {
    const { run, e } = withOther(70);
    const p = run.state.player;
    const haul = run.params.weapon.abilities[0]?.haul;
    if (!haul) throw new Error('slot 1 is not a Haul');
    expect(pickHaulTarget(ctxOf(run), p.x, p.y, 0, haul.halfCone, haul.range)).toBe(e.id);
    expect(sweepHook(ctxOf(run), p.x, p.y, e.x, e.y, SUB)?.enemy).toBe(e);
    const events = [...step(run, Button.Ability1, 0), ...stepUntil(run, () => p.action === 'idle', 400)];
    expect(events).toContainEqual(expect.objectContaining({ type: 'haulHit', id: e.id, weightClass: 'light', pull: 'enemy' }));
    expect(e.x - p.x).toBeLessThan(70 * SUB);
    expect(Math.abs(e.x - p.x - haul.pullLight)).toBeLessThanOrEqual(2 * SUB);
  });

  it('nearest wins between a Husk and an enemy that is none, whichever it is', () => {
    const run = arena();
    still(run);
    asFamily(run, 'peeling', 'choir');
    const p = run.state.player;
    const haul = run.params.weapon.abilities[0]?.haul;
    if (!haul) throw new Error('slot 1 is not a Haul');
    const husk = addEnemy(run, 'nutshell', 90);
    const other = addEnemy(run, 'peeling', 60);
    expect(pickHaulTarget(ctxOf(run), p.x, p.y, 0, haul.halfCone, haul.range)).toBe(other.id);
    other.x = p.x + 110 * SUB;
    expect(pickHaulTarget(ctxOf(run), p.x, p.y, 0, haul.halfCone, haul.range)).toBe(husk.id);
  });

  it('only enemies are candidates: a pickup or a chest in the cone is never hooked', () => {
    const run = arena();
    const s = run.state;
    const p = s.player;
    const haul = run.params.weapon.abilities[0]?.haul;
    if (!haul) throw new Error('slot 1 is not a Haul');
    s.pickups.push({ id: s.nextId++, x: p.x + 40 * SUB, y: p.y, vx: 0, vy: 0, value: 1 });
    s.chests = [{ id: s.nextId++, x: p.x + 60 * SUB, y: p.y, opened: true }];
    expect(pickHaulTarget(ctxOf(run), p.x, p.y, 0, haul.halfCone, haul.range)).toBe(-1);
    expect(sweepHook(ctxOf(run), p.x, p.y, p.x + 80 * SUB, p.y, SUB)).toBeNull();
    // An enemy still spawning in, or dead, is none either.
    const spawning = addEnemy(run, 'peeling', 50, { action: 'spawn' });
    addEnemy(run, 'peeling', 55, { core: 0 });
    expect(isHittable(spawning)).toBe(false);
    expect(pickHaulTarget(ctxOf(run), p.x, p.y, 0, haul.halfCone, haul.range)).toBe(-1);
  });

  it('an enemy of a family with no state machine yet is a body: it holds the room in Combat, is pushed and killed, never attacks', () => {
    const { run, e } = withOther(60, { core: 4 });
    const s = run.state;
    expect(isAwakeHostile(e)).toBe(true);
    const events = steps(run, 120);
    expect(s.context).toBe('combat');
    expect([e.x, e.y, e.action]).toEqual([s.player.x + 60 * SUB, s.player.y, 'chase']);
    expect(events.some((ev) => ev.type === 'telegraph' || ev.type === 'enemyAttack')).toBe(false);
    // Walk into light reach and kill it: it counts, drops its glass and leaves the list.
    e.x = s.player.x + 16 * SUB;
    const kill = [...step(run, Button.Light, 0), ...stepUntil(run, () => s.enemies.length === 0, 120)];
    expect(kill).toContainEqual(expect.objectContaining({ type: 'enemyDeath', id: e.id, kind: 'peeling' }));
    expect(s.stats.kills).toBe(1);
  });
});
