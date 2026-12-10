/**
 * The rules every enemy attack in the data keeps (docs/design/combat.md §8,
 * GAME DESIGN's four rules), read from a tuning in the shape of
 * `data/tuning.json`:
 *
 * 1. Telegraph floor: an attack that can hurt has a startup of at least
 *    `enemyRules.telegraphFloorMs`.
 * 2. Lock lead: it stops tracking (`trackMs`) at least `enemyRules.lockLeadMs`
 *    before its active frames.
 * 3. Dodge cadence: two hits of it are at least `enemyRules.dodgeCadenceMs`
 *    apart, and that cadence is never shorter than the dodge's own
 *    start-to-start time.
 * 4. Damage ceiling: one hit takes no more than
 *    `enemyRules.damageCeiling[<the enemy's weightClass>]`.
 *
 * One reader finds the attacks, so a family's block is checked the day it
 * lands: add its key to `ENEMY_FAMILY_BLOCKS`. Nothing here reads a file; the
 * test (`test/enemy-rules.test.ts`) runs it over the shipped data.
 */

/** The top-level blocks of tuning.json that hold enemies. Each family's first sim task adds its block here. */
export const ENEMY_FAMILY_BLOCKS: readonly string[] = ['husks'];

/** One attack of one enemy, as the rules see it. */
export interface EnemyAttackRow {
  /** Where it is in the tuning: `<block>.<enemy>.<attack>`. */
  path: string;
  weightClass: string;
  startupMs: number;
  /** How long the wind-up follows the player (0: it never tracks). */
  trackMs: number;
  /** HP one hit takes. */
  damage: number;
  /**
   * The shortest time from one hit of this attack to the same enemy's next,
   * ms; null when the data gives the enemy no cooldown to work it out from.
   */
  repeatMs: number | null;
}

type Obj = Record<string, unknown>;

function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/**
 * Every attack that can hurt, of every enemy in the family blocks. An enemy
 * is an object in a block with a `weightClass`; an attack is an object in the
 * enemy with a `startupMs`. An attack's `damage` and `trackMs` are its own,
 * else the enemy's; one with no damage hurts nobody and is left out.
 *
 * `repeatMs`, where the enemy has a `cooldownMs`, is the shorter of the two
 * ways the sim brings the same attack round again:
 * - played out: active + recovery + the shortest cooldown (the cooldown
 *   divided by the block's full aggro, `1 + aggroMax`, where it has one) +
 *   startup;
 * - cut short by a flinch right after it hit: `flinchMs` + a third of the
 *   cooldown + startup.
 */
export function enemyAttacks(tuning: unknown): EnemyAttackRow[] {
  const rows: EnemyAttackRow[] = [];
  if (!isObj(tuning)) return rows;
  for (const blockKey of ENEMY_FAMILY_BLOCKS) {
    const block = tuning[blockKey];
    if (!isObj(block)) continue;
    const aggro = 1 + Math.max(0, num(block.aggroMax) ?? 0);
    for (const [enemyKey, enemy] of Object.entries(block)) {
      if (!isObj(enemy) || typeof enemy.weightClass !== 'string') continue;
      for (const [attackKey, attack] of Object.entries(enemy)) {
        if (!isObj(attack)) continue;
        const startupMs = num(attack.startupMs);
        if (startupMs === null) continue;
        const damage = num(attack.damage) ?? num(enemy.damage) ?? 0;
        if (damage <= 0) continue;
        const cooldownMs = num(attack.cooldownMs) ?? num(enemy.cooldownMs);
        let repeatMs: number | null = null;
        if (cooldownMs !== null) {
          const playedOut = (num(attack.activeMs) ?? 0) + (num(attack.recoveryMs) ?? 0) + cooldownMs / aggro;
          const flinchMs = num(enemy.flinchMs);
          const cutShort = flinchMs === null ? playedOut : flinchMs + cooldownMs / 3;
          repeatMs = Math.min(playedOut, cutShort) + startupMs;
        }
        rows.push({
          path: `${blockKey}.${enemyKey}.${attackKey}`,
          weightClass: enemy.weightClass,
          startupMs,
          trackMs: Math.max(0, num(attack.trackMs) ?? num(enemy.trackMs) ?? 0),
          damage,
          repeatMs,
        });
      }
    }
  }
  return rows;
}

const RULE_KEYS = ['telegraphFloorMs', 'lockLeadMs', 'dodgeCadenceMs'] as const;
const CEILING_ORDER = ['light', 'medium', 'heavy', 'bossTier'] as const;

/**
 * Every way a tuning breaks the enemy rules, one line each as `tuning.json
 * <path>: <what is wrong>; <what to do>`; an empty list is a tuning that keeps
 * them.
 */
export function enemyRuleProblems(tuning: unknown): string[] {
  const problems: string[] = [];
  const rules = isObj(tuning) ? tuning.enemyRules : undefined;
  if (!isObj(rules)) return ['tuning.json enemyRules: the block is missing; add it (docs/design/combat.md §8)'];

  const rule: Record<(typeof RULE_KEYS)[number], number> = { telegraphFloorMs: 0, lockLeadMs: 0, dodgeCadenceMs: 0 };
  for (const key of RULE_KEYS) {
    const v = num(rules[key]);
    if (v === null || v <= 0) problems.push(`tuning.json enemyRules.${key}: must be a number above 0; set it`);
    else rule[key] = v;
  }
  const ceilings = isObj(rules.damageCeiling) ? rules.damageCeiling : {};
  let below = 0;
  for (const key of CEILING_ORDER) {
    const v = num(ceilings[key]);
    if (v === null || v <= 0) problems.push(`tuning.json enemyRules.damageCeiling.${key}: must be a number above 0; set it`);
    else if (v < below) problems.push(`tuning.json enemyRules.damageCeiling.${key}: ${v} is under the lighter class's ${below}; a heavier class's ceiling is never lower`);
    else below = v;
  }

  // The cadence is the dodge's start-to-start time: a rule shorter than the dodge itself asks for a dodge nobody has.
  const dodge = isObj(tuning) && isObj(tuning.dodge) ? tuning.dodge : {};
  const dodgeMs = (num(dodge.startupMs) ?? 0) + (num(dodge.activeMs) ?? 0) + (num(dodge.recoveryMs) ?? 0) + (num(dodge.cooldownMs) ?? 0);
  if (rule.dodgeCadenceMs > 0 && rule.dodgeCadenceMs < dodgeMs) {
    problems.push(
      `tuning.json enemyRules.dodgeCadenceMs: ${rule.dodgeCadenceMs} ms is shorter than the dodge's own start-to-start time of ${dodgeMs} ms (dodge.startupMs + activeMs + recoveryMs + cooldownMs); raise it to that`,
    );
  }

  for (const a of enemyAttacks(tuning)) {
    const at = `tuning.json ${a.path}`;
    if (a.startupMs < rule.telegraphFloorMs) {
      problems.push(`${at}: a startup of ${a.startupMs} ms is under the telegraph floor of ${rule.telegraphFloorMs} ms; lengthen the wind-up`);
    }
    const lead = a.startupMs - a.trackMs;
    if (lead < rule.lockLeadMs) {
      problems.push(
        `${at}: it tracks for ${a.trackMs} ms of a ${a.startupMs} ms startup, so it locks ${lead} ms before it lands, under the lock lead of ${rule.lockLeadMs} ms; cut trackMs`,
      );
    }
    if (a.repeatMs !== null && a.repeatMs < rule.dodgeCadenceMs) {
      problems.push(
        `${at}: two of its hits can land ${Math.floor(a.repeatMs)} ms apart, under the dodge cadence of ${rule.dodgeCadenceMs} ms; lengthen the recovery or the cooldown`,
      );
    }
    const ceiling = num(ceilings[a.weightClass]);
    if (ceiling === null) {
      problems.push(`${at}: the enemy's weightClass "${a.weightClass}" has no ceiling in enemyRules.damageCeiling; use light, medium or heavy`);
    } else if (a.damage > ceiling) {
      problems.push(`${at}: a hit of ${a.damage} is over the ${a.weightClass} ceiling of ${ceiling}; lower the damage`);
    }
  }
  return problems;
}
