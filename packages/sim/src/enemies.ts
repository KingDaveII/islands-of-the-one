import { brake, moveBody } from './body.js';
import { enemyParams, stepPush, type Ctx } from './combat.js';
import { huskAggro, updateHusk } from './husks.js';
import { randInt } from './rng.js';
import type { EnemyState } from './state.js';
import type { EnemyKind } from './tuning.js';

/**
 * The generic enemy: every kind is one `EnemyState` whose numbers are its
 * kind's row of the enemy table (`Params.enemies`). A family brings its own
 * state machine; creating, hitting, hooking, pushing and counting an enemy
 * never ask which family it is.
 */

/** A new enemy of `kind` at (x, y), materializing. */
export function createEnemy(ctx: Ctx, kind: EnemyKind, x: number, y: number): EnemyState {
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
  ctx.events.push({ type: 'spawn', id: e.id, kind, x, y });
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

/** One tick of an enemy: its family's state machine. */
export function updateEnemy(ctx: Ctx, e: EnemyState): void {
  const ep = enemyParams(ctx.P, e.kind);
  switch (ep.family) {
    case 'husk':
      updateHusk(ctx, e);
      break;
    default:
      // No kind of the other families exists yet; each family's first task
      // brings its state machine. Until then such an enemy is a body and no
      // more: it freezes with a hit, slides with a push and stands.
      if (e.hitstop > 0) {
        e.hitstop--;
        break;
      }
      stepPush(e);
      brake(e, ep.friction);
      moveBody(ctx.s.room, e, ep.radius);
  }
}
