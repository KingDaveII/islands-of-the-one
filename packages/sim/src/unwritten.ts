import { accelerate, brake, moveBody } from './body.js';
import { displace, dropCarried, enemyAttackOutcome, enemyParams, staggerEnemy, stepPush, type Ctx } from './combat.js';
import { idiv, length, QUARTER_TURN } from './fixed.js';
import { randInt } from './rng.js';
import { findTiles } from './rooms.js';
import type { EnemyState } from './state.js';
import { atan2, dirX, dirY } from './trig.js';
import type { Params } from './tuning.js';

/**
 * The Unwritten family (docs/design/combat.md §8 "The Unwritten"): raiders
 * who come for what the Kindled carries. Its first kind is the Scratcher
 * (UN-1), a thief: the Snatch (the Peeling's lunge pattern with its own
 * numbers), the steal, the flight to a spawn point and the drop. Everything
 * that is not the family's own (being hit, hooked, pushed, counted, leaving
 * the room) is the generic enemy code in combat.ts and enemies.ts.
 */

const SINCE_HIT_CAP = 60 * 600;

/** The family's compiled block; a run with an Unwritten in it always has one (`enemyParams` refuses the kind otherwise). */
function block(P: Params): NonNullable<Params['unwritten']> {
  if (!P.unwritten) throw new Error('the tuning has no "unwritten" block');
  return P.unwritten;
}

/** True while a thief runs with what it took. */
export function isFleeing(e: EnemyState): boolean {
  return (e.carried ?? 0) > 0 && e.stole === true;
}

/**
 * A staggered thief drops everything it carries where it stands (the Haul, a
 * shell break, a hold that broke a layer) and its flight is over: the leave
 * clock stops and it fights on, its one steal spent. `updateEnemy` calls it
 * before the leave clock, whatever the hitstop, so the stagger that lands on
 * the thief's last tick still saves the glass. A kill drops the glass through
 * the generic `dropCarried`.
 */
export function shakeLoose(ctx: Ctx, e: EnemyState): void {
  if (e.action !== 'stagger' || !isFleeing(e)) return;
  dropCarried(ctx, e);
  if (e.leaveIn !== undefined) delete e.leaveIn;
}

/**
 * The Snatch landed: the Scratcher takes up to `stealGlassMax` of the run's
 * Sparkglass and its flight clock starts (`fleeMs`, then it is gone with what
 * it carries). One steal each. With nothing to take the Snatch only hurts,
 * and the steal is still unspent.
 *
 * A Snatch that kills takes nothing (#459): `enemyAttackOutcome` ends the run
 * (`status` 'dead') before it returns 'hit', so the status check below is that
 * rule, and the death's kept half (`runResults`) is worked out on the whole
 * pack. Keep the steal after the damage.
 */
function steal(ctx: Ctx, e: EnemyState): void {
  const { s, P } = ctx;
  if (e.stole || s.status !== 'playing') return;
  const u = block(P);
  const count = Math.min(u.stealMax, s.sparkglass);
  if (count <= 0) return;
  s.sparkglass -= count;
  e.carried = (e.carried ?? 0) + count;
  e.stole = true;
  e.leaveIn = u.fleeTicks;
  ctx.events.push({ type: 'steal', id: e.id, kind: e.kind, x: s.player.x, y: s.player.y, count });
}

/** The spawn point (`S`) nearest to the enemy, the first in the room's reading order on a tie; null in a room with none. */
function nearestSpawnPoint(ctx: Ctx, e: EnemyState): { x: number; y: number } | null {
  let best: { x: number; y: number } | null = null;
  let bestDist = Number.MAX_SAFE_INTEGER;
  for (const pt of findTiles(ctx.s.room, 'S')) {
    const d = length(pt.x - e.x, pt.y - e.y);
    if (d < bestDist) {
      bestDist = d;
      best = pt;
    }
  }
  return best;
}

function toChase(e: EnemyState, cooldown: number): void {
  e.action = 'chase';
  e.t = 0;
  e.cooldown = Math.max(e.cooldown, cooldown);
}

/** The Unwritten are not drawn to carried glass as the Husks are: the cooldown is the data's, with its seeded jitter. */
function rolledCooldown(ctx: Ctx, e: EnemyState): number {
  const ep = enemyParams(ctx.P, e.kind);
  return ep.cooldown + randInt(ctx.s, 0, ep.cooldownJitter);
}

/**
 * The Scratcher. It goes for the carrier of the most wild glass (solo, the
 * only carrier is the Kindled), circles at the edge of its range while its
 * Snatch cools down, and lunges. A Snatch that hits takes glass (`steal`);
 * from then on it runs for the nearest spawn point at `fleeSpeed`, with no
 * recovery after the lunge, and the generic leave clock takes it out of the
 * room. A perfect-dodged Snatch leaves it staggered (`perfectDodgeOverreachMs`).
 */
function updateScratcher(ctx: Ctx, e: EnemyState): void {
  const { s, P } = ctx;
  const u = block(P);
  const sp = u.scratcher;
  const p = s.player;
  if (e.hitstop > 0) {
    e.hitstop--;
    return;
  }
  stepPush(e);
  if (e.cooldown > 0) e.cooldown--;
  if (e.sinceHit < SINCE_HIT_CAP) e.sinceHit++;
  e.t++;
  const dx = p.x - e.x;
  const dy = p.y - e.y;
  const dist = length(dx, dy);
  const toward = atan2(dy, dx);
  const playerAlive = p.action !== 'dead';

  switch (e.action) {
    case 'spawn':
      brake(e, sp.friction);
      if (e.t >= sp.spawn) toChase(e, idiv(sp.cooldown, 2) + randInt(s, 0, sp.cooldownJitter));
      break;
    case 'chase': {
      if (isFleeing(e)) {
        const to = nearestSpawnPoint(ctx, e);
        // At the spawn point (or in a room without one) it waits out its clock.
        if (!to || length(to.x - e.x, to.y - e.y) <= sp.radius) {
          brake(e, sp.friction);
          break;
        }
        const away = atan2(to.y - e.y, to.x - e.x);
        accelerate(e, dirX(away, u.fleeSpeed), dirY(away, u.fleeSpeed), sp.accel);
        break;
      }
      if (!playerAlive) {
        brake(e, sp.friction);
        break;
      }
      if (e.cooldown === 0 && dist <= sp.attackRange) {
        e.action = 'windup';
        e.t = 0;
        e.attackDir = toward;
        brake(e, sp.friction);
        ctx.events.push({ type: 'telegraph', id: e.id, kind: e.kind });
        break;
      }
      let speed = sp.speed;
      let angle = toward;
      // Waiting for the next Snatch: circle at the edge of its range, as the Peeling does.
      if (e.cooldown > 0 && dist < sp.attackRange + sp.radius) {
        angle = toward + e.strafe * (QUARTER_TURN + QUARTER_TURN / 3);
        speed = idiv(speed * 3, 5);
      }
      accelerate(e, dirX(angle, speed), dirY(angle, speed), sp.accel);
      break;
    }
    case 'windup':
      brake(e, sp.friction);
      if (e.t <= sp.track && playerAlive) e.attackDir = toward;
      if (e.t >= sp.startup) {
        e.action = 'attack';
        e.t = 0;
        e.attackHit = false;
        ctx.events.push({ type: 'enemyAttack', id: e.id, kind: e.kind });
        e.vx = dirX(e.attackDir, sp.lungeSpeed);
        e.vy = dirY(e.attackDir, sp.lungeSpeed);
      }
      break;
    case 'attack': {
      e.vx = dirX(e.attackDir, sp.lungeSpeed);
      e.vy = dirY(e.attackDir, sp.lungeSpeed);
      if (!e.attackHit) {
        const outcome = enemyAttackOutcome(ctx, e, dist, P.player.radius + sp.radius + sp.hitPad);
        e.attackHit = outcome !== 'miss';
        if (outcome === 'hit') steal(ctx, e);
        if (outcome === 'perfect') {
          // The rider: it overreaches and stands open.
          staggerEnemy(e, u.overreach);
          break;
        }
      }
      if (e.t >= sp.active) {
        // With glass in hand it runs at once; else the Snatch has its recovery.
        if (isFleeing(e)) toChase(e, 0);
        else {
          e.action = 'recover';
          e.t = 0;
        }
      }
      break;
    }
    case 'recover':
      brake(e, sp.friction);
      if (e.t >= sp.recovery) toChase(e, rolledCooldown(ctx, e));
      break;
    case 'stagger':
      brake(e, sp.friction);
      if (e.t >= Math.max(1, e.stagger)) toChase(e, rolledCooldown(ctx, e));
      break;
    // Pinned on the Hook-thrust: frozen, then shoved off it.
    case 'held': {
      brake(e, sp.friction);
      e.vx = 0;
      e.vy = 0;
      const held = e.held;
      if (!held) {
        toChase(e, idiv(sp.cooldown, 3));
        break;
      }
      if (e.t >= held.left) {
        displace(ctx, e, held.dir, held.shove);
        e.held = null;
        if (held.broke) staggerEnemy(e, sp.stagger);
        else toChase(e, idiv(sp.cooldown, 3));
      }
      break;
    }
    case 'flinch':
      brake(e, sp.friction);
      if (e.t >= sp.flinch) toChase(e, idiv(sp.cooldown, 3));
      break;
  }
  moveBody(s.room, e, sp.radius);
}

/** One tick of an Unwritten: its kind's state machine. */
export function updateUnwritten(ctx: Ctx, e: EnemyState): void {
  switch (e.kind) {
    case 'scratcher':
      updateScratcher(ctx, e);
      break;
    default:
      throw new Error(`"${e.kind}" is no Unwritten`);
  }
}
