import { describe, expect, it } from 'vitest';
import { defaultTuning, ENEMY_FAMILY_BLOCKS, enemyAttacks, enemyRuleProblems } from '../src/index.js';

/**
 * The enemy rules (docs/design/combat.md §8; #263, the unblocked half of
 * #223): every enemy attack in the data keeps the telegraph floor, the lock
 * lead, the dodge cadence and its class's damage ceiling.
 */

type Edit = (t: typeof defaultTuning) => void;

function edited(edit: Edit): typeof defaultTuning {
  const t = JSON.parse(JSON.stringify(defaultTuning)) as typeof defaultTuning;
  edit(t);
  return t;
}

describe('the enemy rules', () => {
  it('the shipped tuning keeps all four, for every enemy attack in the data', () => {
    expect(enemyRuleProblems(defaultTuning)).toEqual([]);
  });

  it('reads every attack of every enemy in the family blocks', () => {
    const attacks = enemyAttacks(defaultTuning);
    expect(attacks.map((a) => a.path).sort()).toEqual(['husks.nutshell.attack', 'husks.peeling.attack', 'unwritten.scratcher.attack']);
    // Every enemy in a family block is read: none is skipped for a missing weight class or attack.
    for (const block of ENEMY_FAMILY_BLOCKS) {
      const enemies = Object.entries((defaultTuning as Record<string, unknown>)[block] as Record<string, unknown>)
        .filter(([, v]) => typeof v === 'object' && v !== null && 'radiusPx' in v)
        .map(([k]) => k);
      expect(enemies.length).toBeGreaterThan(0);
      for (const enemy of enemies) expect(attacks.some((a) => a.path.startsWith(`${block}.${enemy}.`)), `${block}.${enemy}`).toBe(true);
    }
    const peeling = attacks.find((a) => a.path === 'husks.peeling.attack');
    const p = defaultTuning.husks.peeling;
    expect(peeling).toMatchObject({ weightClass: p.weightClass, startupMs: p.attack.startupMs, trackMs: p.trackMs, damage: p.damage });
    // The shorter way round: a flinch right after the hit, a third of the cooldown, the wind-up again.
    const playedOut = p.attack.activeMs + p.attack.recoveryMs + p.cooldownMs / (1 + defaultTuning.husks.aggroMax) + p.attack.startupMs;
    const cutShort = p.flinchMs + p.cooldownMs / 3 + p.attack.startupMs;
    expect(peeling?.repeatMs).toBe(Math.min(playedOut, cutShort));
  });

  it('the cadence is the dodge it is named for', () => {
    const d = defaultTuning.dodge;
    expect(defaultTuning.enemyRules.dodgeCadenceMs).toBe(d.startupMs + d.activeMs + d.recoveryMs + d.cooldownMs);
    expect(enemyRuleProblems(edited((t) => (t.dodge.cooldownMs += 100)))).toEqual([
      "tuning.json enemyRules.dodgeCadenceMs: 640 ms is shorter than the dodge's own start-to-start time of 740 ms (dodge.startupMs + activeMs + recoveryMs + cooldownMs); raise it to that",
    ]);
  });

  it('reports a startup under the telegraph floor', () => {
    const floor = defaultTuning.enemyRules.telegraphFloorMs;
    const problems = enemyRuleProblems(
      edited((t) => {
        t.husks.peeling.attack.startupMs = floor - 1;
        t.husks.peeling.trackMs = 0;
      }),
    );
    expect(problems).toEqual([`tuning.json husks.peeling.attack: a startup of ${floor - 1} ms is under the telegraph floor of ${floor} ms; lengthen the wind-up`]);
  });

  it('reports a lock that comes too late', () => {
    const p = defaultTuning.husks.peeling;
    const lead = defaultTuning.enemyRules.lockLeadMs;
    const track = p.attack.startupMs - lead + 1;
    expect(enemyRuleProblems(edited((t) => (t.husks.peeling.trackMs = track)))).toEqual([
      `tuning.json husks.peeling.attack: it tracks for ${track} ms of a ${p.attack.startupMs} ms startup, so it locks ${lead - 1} ms before it lands, under the lock lead of ${lead} ms; cut trackMs`,
    ]);
    // Exactly the lead is allowed.
    expect(enemyRuleProblems(edited((t) => (t.husks.peeling.trackMs = track - 1)))).toEqual([]);
  });

  it('reports two hits closer than the dodge cadence, by either way round', () => {
    const playedOut = enemyRuleProblems(
      edited((t) => {
        // Played out: the 70 ms slam, no recovery, no cooldown, the 500 ms wind-up.
        t.husks.nutshell.attack.recoveryMs = 0;
        t.husks.nutshell.cooldownMs = 0;
        t.husks.nutshell.attack.startupMs = 500;
        t.husks.nutshell.trackMs = 0;
      }),
    );
    expect(playedOut).toEqual([
      'tuning.json husks.nutshell.attack: two of its hits can land 570 ms apart, under the dodge cadence of 640 ms; lengthen the recovery or the cooldown',
    ]);
    const cutShort = enemyRuleProblems(
      edited((t) => {
        t.husks.peeling.flinchMs = 0;
        t.husks.peeling.cooldownMs = 300;
      }),
    );
    expect(cutShort).toEqual([
      'tuning.json husks.peeling.attack: two of its hits can land 550 ms apart, under the dodge cadence of 640 ms; lengthen the recovery or the cooldown',
    ]);
  });

  it("reports a hit over its class's ceiling, and a class with none", () => {
    const light = defaultTuning.enemyRules.damageCeiling.light;
    expect(enemyRuleProblems(edited((t) => (t.husks.peeling.damage = light + 1)))).toEqual([
      `tuning.json husks.peeling.attack: a hit of ${light + 1} is over the light ceiling of ${light}; lower the damage`,
    ]);
    // The same hit is inside a heavier class's ceiling.
    expect(
      enemyRuleProblems(
        edited((t) => {
          t.husks.peeling.damage = light + 1;
          t.husks.peeling.weightClass = 'medium';
        }),
      ),
    ).toEqual([]);
    expect(enemyRuleProblems(edited((t) => (t.husks.peeling.weightClass = 'feather')))).toEqual([
      'tuning.json husks.peeling.attack: the enemy\'s weightClass "feather" has no ceiling in enemyRules.damageCeiling; use light, medium or heavy',
    ]);
  });

  it('reports a rules block that is missing, incomplete or out of order', () => {
    const none = JSON.parse(JSON.stringify(defaultTuning)) as Record<string, unknown>;
    delete none.enemyRules;
    expect(enemyRuleProblems(none)).toEqual(['tuning.json enemyRules: the block is missing; add it (docs/design/combat.md §8)']);
    expect(enemyRuleProblems(edited((t) => (t.enemyRules.lockLeadMs = 0)))).toContain('tuning.json enemyRules.lockLeadMs: must be a number above 0; set it');
    expect(enemyRuleProblems(edited((t) => (t.enemyRules.damageCeiling.heavy = 15)))).toContain(
      "tuning.json enemyRules.damageCeiling.heavy: 15 is under the lighter class's 20; a heavier class's ceiling is never lower",
    );
  });

  it('an attack that does no damage is not an attack the rules cover', () => {
    const t = edited((x) => {
      x.husks.peeling.damage = 0;
      x.husks.peeling.attack.startupMs = 50;
    });
    expect(enemyAttacks(t).map((a) => a.path)).toEqual(['husks.nutshell.attack', 'unwritten.scratcher.attack']);
    expect(enemyRuleProblems(t)).toEqual([]);
  });
});
