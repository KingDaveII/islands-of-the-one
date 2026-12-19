import { brake, moveBody } from './body.js';
import { enemyParams, stepPush, type Ctx } from './combat.js';
import { huskAggro, updateHusk } from './husks.js';
import { shakeLoose, updateUnwritten } from './unwritten.js';
import { randInt } from './rng.js';
import { isSolid, tileOf } from './rooms.js';
import type { EnemyState } from './state.js';
import { ENEMY_FAMILY, type EnemyKind } from './tuning.js';

/**
 * The generic enemy: every kind is one `EnemyState` whose numbers are its
 * kind's row of the enemy table (`Params.enemies`). A family brings its own
 * state machine; creating, hitting, hooking, pushing and counting an enemy
 * never ask which family it is.
 */

/** A new enemy of `kind` at (x, y), materializing; `by` names its spawner in the event. */
export function createEnemy(ctx: Ctx, kind: EnemyKind, x: number, y: number, by?: number): EnemyState {
  const { s, P } = ctx;
  const ep = enemyParams(P, kind);
  const e: EnemyState = {
    id: s.nextId++,
    kind,
    x,
    y,
    vx: 0,
    vy: 0,
    shell: [...ep.shell],
    core: ep.core,
    action: 'spawn',
    t: 0,
    attackDir: 0,
    attackHit: false,
    cooldown: 0,
    hitstop: 0,
    strafe: randInt(s, 0, 1) === 0 ? 1 : -1,
    pushX: 0,
    pushY: 0,
    pushT: 0,
    stagger: 0,
    held: null,
    sinceHit: 0,
  };
  ctx.events.push({ type: 'spawn', id: e.id, kind, x: e.x, y: e.y, ...(by === undefined ? {} : { by }) });
  return e;
}

/**
 * Pursuit multiplier (permille) for one enemy. Only the Husks are drawn to
 * the Sparkglass the player carries; every other family pursues at its own
 * pace whatever is carried (1000).
 */
export function enemyAggro(ctx: Ctx, e: EnemyState): number {
  return enemyParams(ctx.P, e.kind).family === 'husk' ? huskAggro(ctx) : 1000;
}

/**
 * How many enemies one spawner may have (EF-5): `alive` at once (its spawns
 * still in the room), and optionally `total` over its life. The numbers are
 * the spawning kind's, from its family's block in the tuning; the sim has no
 * default.
 */
export interface SpawnLimit {
  alive: number;
  total?: number;
}

/**
 * An enemy spawns another (EF-5: a summon, a rally, a hatch, a fling) of
 * `kind` at (x, y), or at its own position when (x, y) is in a wall. The new
 * enemy carries `spawnedBy`, materializes like a wave's, and is in the room's
 * list at once, so it holds the room in Combat once awake and keeps the door
 * shut like any other; it acts from the next tick. Refused (null) when the
 * spawner is dead or gone, when the room is not fighting (a cleared room
 * stays cleared), or when the spawner is at its `limit`. The spawner counts
 * its spawns in `spawned`.
 */
export function spawnEnemy(ctx: Ctx, by: EnemyState, kind: EnemyKind, x: number, y: number, limit: SpawnLimit): EnemyState | null {
  const { s } = ctx;
  if (by.core <= 0 || by.left || s.room.phase !== 'fighting') return null;
  const spawned = by.spawned ?? 0;
  if (limit.total !== undefined && spawned >= limit.total) return null;
  const alive = s.enemies.filter((e) => e.spawnedBy === by.id && e.core > 0 && !e.left).length;
  if (alive >= limit.alive) return null;
  const inWall = isSolid(s.room, tileOf(x), tileOf(y));
  const e = createEnemy(ctx, kind, inWall ? by.x : x, inWall ? by.y : y, by.id);
  e.spawnedBy = by.id;
  by.spawned = spawned + 1;
  s.enemies.push(e);
  return e;
}

/**
 * An enemy leaves the room without dying (EF-5: a thief fleeing through a
 * spawn point), taking what it carries: not a kill, no drop, its Sparkglass
 * gone with it and counted in `stats.stolen` (absent until the first). It is
 * out of the list before the tick ends, so it no longer holds the room or the
 * door. Nothing happens to a dead enemy.
 *
 * All of `carried` counts as stolen because only `steal` (unwritten.ts) ever
 * fills it; see `EnemyState.carried` before a kind carries glass of its own.
 */
export function leaveRoom(ctx: Ctx, e: EnemyState): void {
  if (e.core <= 0 || e.left) return;
  const carried = e.carried ?? 0;
  if (carried > 0) ctx.s.stats.stolen = (ctx.s.stats.stolen ?? 0) + carried;
  if (e.carried !== undefined) delete e.carried;
  if (e.leaveIn !== undefined) delete e.leaveIn;
  e.left = true;
  ctx.events.push({ type: 'enemyLeft', id: e.id, kind: e.kind, x: e.x, y: e.y, carried });
}

/**
 * The enemy leaves the room on its own `ticks` updates from now (at least
 * one), whatever it does meanwhile; dying first cancels it. The clock runs
 * through hitstop.
 */
export function scheduleLeave(e: EnemyState, ticks: number): void {
  e.leaveIn = Math.max(1, Math.trunc(ticks));
}

/**
 * Make an enemy hostile again or not (EF-5). A non-hostile enemy is not
 * awake for the input context (`isAwakeHostile`) and does not keep the door
 * shut, but it can still be hit. Hostile is the field's absence, so an enemy
 * turned back hashes like one that never turned.
 */
export function setHostile(e: EnemyState, hostile: boolean): void {
  if (hostile) delete e.hostile;
  else e.hostile = false;
}

/** True for an enemy that keeps its room from clearing: alive, not gone and hostile. */
export function holdsRoom(e: EnemyState): boolean {
  return e.core > 0 && !e.left && e.hostile !== false;
}

/**
 * An enemy with no state machine to run: it freezes with a hit, slides with
 * a push and stands. It finishes materializing after its kind's `spawn`
 * ticks, and shrugs off a hit reaction (flinch, stagger, hold) on its next
 * tick, so it never sits in an action with nothing to end it.
 */
function stand(ctx: Ctx, e: EnemyState): void {
  const ep = enemyParams(ctx.P, e.kind);
  if (e.hitstop > 0) {
    e.hitstop--;
    return;
  }
  stepPush(e);
  e.t++;
  if (e.action === 'spawn' ? e.t >= ep.spawn : e.action !== 'chase') {
    e.action = 'chase';
    e.t = 0;
    e.held = null;
  }
  brake(e, ep.friction);
  moveBody(ctx.s.room, e, ep.radius);
}

/**
 * One tick of an enemy: its leave clock, then its family's state machine. A
 * non-hostile enemy stands (`stand`): no family has a non-hostile behaviour
 * yet; the first that does (a delivering Malakh walking, CH-1) routes it here.
 * An Unwritten thief staggered since its last update drops what it carries
 * before the leave clock runs, so a stagger on its last tick still saves the
 * glass.
 */
export function updateEnemy(ctx: Ctx, e: EnemyState): void {
  if (ENEMY_FAMILY[e.kind] === 'unwritten') shakeLoose(ctx, e);
  if (e.leaveIn !== undefined && --e.leaveIn <= 0) {
    leaveRoom(ctx, e);
    return;
  }
  if (e.hostile === false) {
    stand(ctx, e);
    return;
  }
  const ep = enemyParams(ctx.P, e.kind);
  switch (ep.family) {
    case 'husk':
      updateHusk(ctx, e);
      break;
    case 'unwritten':
      updateUnwritten(ctx, e);
      break;
    default:
      // No kind of the Choirs or the Dream-Spawn exists yet; each family's first
      // task brings its state machine. Until then such an enemy stands.
      stand(ctx, e);
  }
}
