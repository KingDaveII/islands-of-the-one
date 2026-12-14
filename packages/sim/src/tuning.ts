import {
  accelToUnits,
  degToAngle,
  HALF_TURN,
  msToTicks,
  pxToUnits,
  speedToUnits,
  toPermille,
} from './fixed.js';

/**
 * Tuning values in human units (px, px/s, px/s², ms, degrees, fractions).
 * The canonical values live in packages/shared/data/tuning.json; a run takes
 * a full copy as part of its config, so tuning never breaks determinism.
 *
 * Shapes are kept JSON-friendly (no tuples, no discriminated unions) so the
 * imported JSON type-checks against this interface structurally.
 *
 * Every move has a startup / active / recovery timing in milliseconds; the
 * sim converts them to ticks when the tuning is compiled.
 */
export interface MoveTiming {
  startupMs: number;
  activeMs: number;
  recoveryMs: number;
}

/**
 * Armor frames: ticks of the move (counted from its start, in ms) during which
 * the player still takes damage but is not interrupted. 0/0 means none.
 */
export interface ArmorTiming {
  armorStartMs: number;
  armorEndMs: number;
}

export interface StrikeTuning extends MoveTiming, ArmorTiming {
  reachPx: number;
  arcDeg: number;
  damage: number;
  shellDamage: number;
  /** Knockback distance for a light-class enemy, px (scaled by weight class). */
  knockbackPx: number;
  hitstopMs: number;
  /** Screen-shake strength reported with the hit (presentation only). */
  shake: number;
  /** Forward step speed during startup + active, px/s. */
  stepSpeed: number;
}

/** The tap thrust (released before `charge.minMs`). Damage is a factor of the first light hit. */
export interface HeavyTapTuning extends MoveTiming, ArmorTiming {
  damageFactor: number;
  /** Poise (shell) damage. */
  shellDamage: number;
  shake: number;
  stepSpeed: number;
}

/** The charged thrust: everything scales with the charge between `charge.minMs` and `charge.maxMs`. */
export interface HeavyChargedTuning extends MoveTiming, ArmorTiming {
  damageFactorMin: number;
  damageFactorMax: number;
  shellDamageMin: number;
  shellDamageMax: number;
  shakeMin: number;
  shakeMax: number;
  stepSpeed: number;
}

/**
 * The heavy attack: a Hook-thrust. Its hitbox is a rectangle `thrust.lengthPx`
 * long and `thrust.widthPx` wide along the aim. A hit pins the target ("held")
 * for `holdMs`, then shoves it `shovePx`; there is no knockback.
 */
export interface HeavyTuning {
  thrust: { lengthPx: number; widthPx: number };
  /** Hold shorter than minMs for the tap; the charge fills between minMs and maxMs. */
  charge: { minMs: number; maxMs: number };
  holdMs: number;
  hitstopMs: number;
  shovePx: number;
  knockbackPx: number;
  chargeMoveFactor: number;
  tap: HeavyTapTuning;
  charged: HeavyChargedTuning;
}

/** Ability kinds the sim knows how to run. */
export const ABILITY_KINDS = ['haul', 'spin', 'none'] as const;
export type AbilityKind = (typeof ABILITY_KINDS)[number];

/** The Haul hook: a projectile that pulls by weight class. */
export interface HaulTuning {
  /** Full cone width centered on the aim, degrees. */
  coneDeg: number;
  rangePx: number;
  /** Hook speed, px/s. */
  speed: number;
  /** A light-class target ends this far from the player. */
  pullLightPx: number;
  /** Fraction of a light pull a medium-class target gets. */
  pullMedium: number;
  /** A heavy-class target pulls the player to this distance from it instead. */
  playerPullDistancePx: number;
  /** Armor frames once the player arrives at a heavy target. */
  arrivalArmorMs: number;
  /** Stagger on a light/medium target. */
  staggerMs: number;
  /** Stagger on a heavy target. */
  staggerHeavyMs: number;
  /** A light pressed this long after the hit starts at combo hit 3. */
  comboWindowMs: number;
  /** Fraction of the cooldown refunded when the hook hits nothing. */
  missRefund: number;
}

/**
 * One of a weapon's three ability slots. Each slot has its own cooldown; there
 * is no mana/energy resource. `kind` says how the sim runs it: `haul` fires
 * the hook (needs `haul`), `spin` hits everything within `hitRadiusPx` without
 * moving, `none` is a locked placeholder.
 */
export interface AbilityTuning extends MoveTiming, ArmorTiming {
  id: string;
  name: string;
  /** Locked slots exist in data but never execute. */
  locked: boolean;
  /** One of ABILITY_KINDS. */
  kind: string;
  cooldownMs: number;
  /** Player travel speed during active, px/s (Haul: the pull toward a heavy target). */
  speed: number;
  /** Hit radius (Haul: the hook head). */
  hitRadiusPx: number;
  damage: number;
  shellDamage: number;
  knockbackPx: number;
  hitstopMs: number;
  shake: number;
  haul?: HaulTuning;
}

export interface WeaponTuning {
  name: string;
  /** Rarity tier (1–5), shown as pips. */
  tier: number;
  blurb: string;
  lore: string;
  comboResetMs: number;
  light: StrikeTuning[];
  heavy: HeavyTuning;
  abilities: AbilityTuning[];
}

/** Weapons offered on the start screen. Locked entries are placeholders. */
export interface WeaponRosterEntry {
  id: string;
  name: string;
  locked: boolean;
}

/** Enemy weight classes: how far pulls and knockback move them. */
export const WEIGHT_CLASSES = ['light', 'medium', 'heavy'] as const;
export type WeightClass = (typeof WEIGHT_CLASSES)[number];

/**
 * The enemy families. A family shares a state machine and a tuning block;
 * the Husks have both, the Unwritten theirs from the Scratcher on (UN-1; the
 * order of the rest is docs/tasks/enemy-families-plan.md), and only the Husks
 * are drawn to carried Sparkglass.
 */
export const ENEMY_FAMILIES = ['husk', 'unwritten', 'choir', 'dreamSpawn'] as const;
export type EnemyFamily = (typeof ENEMY_FAMILIES)[number];

/**
 * Every enemy kind the sim can run, in the order a wave spawns them (heaviest
 * first, as M1 did: Nutshells, then Peelings). A new kind is a row here and in
 * `ENEMY_FAMILY`, compiled into `Params.enemies`; append it, so the order of
 * the kinds before it never moves.
 */
export const ENEMY_KINDS = ['nutshell', 'peeling', 'scratcher'] as const;
export type EnemyKind = (typeof ENEMY_KINDS)[number];

export const ENEMY_FAMILY: Record<EnemyKind, EnemyFamily> = { nutshell: 'husk', peeling: 'husk', scratcher: 'unwritten' };

export function isEnemyKind(k: string): k is EnemyKind {
  return (ENEMY_KINDS as readonly string[]).includes(k);
}

/** A Husk's tuning (`husks.<kind>`): one attack, timed as startup / active / recovery. */
export interface HuskTuning {
  radiusPx: number;
  /** Shell layers, outermost first. */
  shell: number[];
  core: number;
  speed: number;
  acceleration: number;
  friction: number;
  /** Body mass for pushing apart overlapping bodies (not knockback). */
  mass: number;
  /** One of WEIGHT_CLASSES. */
  weightClass: string;
  attackRangePx: number;
  /** startup = wind-up (telegraph), active = lunge/slam, recovery = recover. */
  attack: MoveTiming;
  /** Part of the wind-up during which the attack still tracks the player. */
  trackMs: number;
  cooldownMs: number;
  cooldownJitterMs: number;
  damage: number;
  hitstopMs: number;
  shake: number;
  /** Stagger after a shell layer breaks (interrupts attacks). */
  staggerMs: number;
  /** Flinch after a core hit once the shell is gone (interrupts attacks). */
  flinchMs: number;
  /** Knockback multiplier while the shell absorbs the hit. */
  armoredKnockbackFactor: number;
  sparkglassDrop: number;
  spawnMs: number;
}

export interface PeelingTuning extends HuskTuning {
  lungeSpeed: number;
  hitPadPx: number;
}

export interface NutshellTuning extends HuskTuning {
  slamRadiusPx: number;
  slamOffsetPx: number;
  /** The inner shell layer regrows this long after its last hit, unless it broke. */
  innerRegrowMs: number;
}

/**
 * The Scratcher (`unwritten.scratcher`): an enemy row in the Peeling's keys,
 * with the Snatch's lunge (the Peeling's lunge pattern, its own numbers).
 */
export interface ScratcherTuning extends HuskTuning {
  lungeSpeed: number;
  hitPadPx: number;
}

/**
 * The Unwritten's block (`unwritten`, docs/design/combat.md §8 "The
 * Unwritten"): the family's shared keys, then one row per kind. Keys land
 * with the task that reads them (the surrender's and Frayed's are not here
 * yet).
 */
export interface UnwrittenTuning {
  /** The most Sparkglass one Snatch takes from what the run carries. */
  stealGlassMax: number;
  /** A thief's speed while it flees with what it took, px/s. */
  fleeSpeed: number;
  /** A thief is gone from the room this long after its steal, with what it carries. */
  fleeMs: number;
  /** A perfect-dodged Snatch leaves the Scratcher staggered this long. */
  perfectDodgeOverreachMs: number;
  scratcher: ScratcherTuning;
}

/** A consumable's effect; its name and card are the item's (items.json, the same id). */
export interface ConsumableTuning {
  /** Fraction of max HP healed over `durationMs`. */
  healFraction: number;
  durationMs: number;
  /** The most one consumable slot holds (the slot's cap, not the item's). */
  stackMax: number;
}

/** What a chest holds; chests are scripted in the order they are opened in a run. */
export interface ChestTuning {
  item: string;
  count: number;
}

/**
 * A wave: how many of each enemy kind it spawns, keyed by kind. A kind left
 * out is none, so M1's `{ peeling, nutshell }` waves (the frozen fixture and
 * every older record) are waves of this shape.
 */
export type WaveTuning = Partial<Record<EnemyKind, number>>;

/**
 * One room of an encounter: its waves, and optionally the room template it
 * plays in, by name (rooms.json). Without a template the room is the one the
 * seed picked for that place in the run (every room of `cave`).
 */
export interface EncounterRoomTuning {
  template?: string;
  waves: WaveTuning[];
}

/** A named encounter (EF-6, docs/design/combat.md §9): its rooms in order, each with its waves. */
export interface EncounterTuning {
  rooms: EncounterRoomTuning[];
}

/** The encounter a run plays when its tuning names none: today's run. */
export const DEFAULT_ENCOUNTER = 'cave';

/**
 * The rules every enemy attack in the data keeps (GAME DESIGN's four rules;
 * docs/design/combat.md §8). Checked from the data by `enemyRuleProblems` in
 * @iot/shared; the sim does not read them yet.
 */
export interface EnemyRulesTuning {
  /** The shortest startup (telegraph) an attack that can hurt may have. */
  telegraphFloorMs: number;
  /** An attack stops tracking at least this long before its active frames. */
  lockLeadMs: number;
  /** The dodge's start-to-start time: two hits the same dodge must answer are at least this far apart. */
  dodgeCadenceMs: number;
  /** The most one hit may take, by the enemy's weight class; `bossTier` is a boss pattern's exception. */
  damageCeiling: Record<WeightClass, number> & { bossTier: number };
}

export interface Tuning {
  player: {
    radiusPx: number;
    maxHp: number;
    moveSpeed: number;
    acceleration: number;
    friction: number;
    mass: number;
    hurtStunMs: number;
    hurtInvulnMs: number;
    hurtKnockback: number;
    /**
     * The backpedal (GAME DESIGN 2026-10-17): free movement away from the aim
     * is slower. The factor is 1 up to `backpedalFromDeg` between the movement
     * and the aim (strafing is never slowed), eases linearly down to
     * `backpedalFactor` at `backpedalFullDeg` and stays there to 180°. The
     * dodge, the Haul's pull and every forced movement keep their full
     * distances.
     */
    backpedalFactor: number;
    backpedalFromDeg: number;
    backpedalFullDeg: number;
  };
  /** startup = no i-frames yet, active = i-frames, recovery = still sliding. */
  dodge: MoveTiming & {
    speed: number;
    cooldownMs: number;
    exitSpeedFactor: number;
  };
  perfectDodge: {
    windowMs: number;
    marginPx: number;
    slowmoMs: number;
    slowmoScale: number;
    sparkglassBonus: number;
    /** Taken off every ability cooldown. */
    cooldownRefundMs: number;
  };
  input: {
    bufferMs: number;
    /**
     * A light's recovery can be cancelled into the next light only once this
     * much of it has passed (dodge, heavy and abilities still cancel on its
     * first tick), so a bumper and a mouse reach the same top light cadence.
     */
    lightChainMs: number;
    /** The room turns Calm this long after the last awake hostile dies (docs/design/controls.md). */
    calmDelayMs: number;
  };
  /** Gamepad soft lock (client only; the sim never reads it). */
  softlock: {
    angleDeg: number;
    leftStickAngleDeg: number;
  };
  weaponRoster: WeaponRosterEntry[];
  weapons: Record<string, WeaponTuning>;
  husks: {
    aggroPerSparkglass: number;
    aggroMax: number;
    /** Fraction of a hit's core damage that lands on the hit that breaks a shell layer. */
    shellBreakCoreFactor: number;
    /** Fraction of a pull/knockback distance applied per weight class. */
    weightClasses: Record<WeightClass, number>;
    /** Time a knockback slide takes. */
    knockbackMs: number;
    peeling: PeelingTuning;
    nutshell: NutshellTuning;
  };
  /**
   * The Unwritten's block. Absent in tunings made before UN-1 (the frozen
   * Husk fixture, older records): such a tuning has no Unwritten rows in the
   * enemy table, and a wave of it that counts one is refused.
   */
  unwritten?: UnwrittenTuning;
  /** Absent in records made before the block existed; nothing in the sim reads it yet. */
  enemyRules?: EnemyRulesTuning;
  consumables: {
    slots: number;
    ration: ConsumableTuning;
  };
  run: {
    /**
     * The named encounters (EF-6), by name. A run plays `encounters[encounter]`
     * (`DEFAULT_ENCOUNTER` when `encounter` is absent); the run record carries
     * the choice in the tuning it already stores.
     */
    encounters?: Record<string, EncounterTuning>;
    /** Which of `encounters` the run plays. */
    encounter?: string;
    /**
     * The one encounter of records made before EF-6 (the frozen fixture and
     * older runs): read only when `encounters` is absent; a tuning with both is
     * refused.
     */
    rooms?: { waves: WaveTuning[] }[];
    chests: ChestTuning[];
    /** A chest is a solid round pillar of this radius (GAME DESIGN 2026-10-17): it blocks the Kindled and every Husk alike. */
    chestRadiusPx: number;
    /** A chest opens when the Kindled's edge comes within this of the chest's edge. */
    chestOpenReachPx: number;
    waveDelayMs: number;
    clearDelayMs: number;
    spawnMinDistancePx: number;
    sparkglassKeptOnDeath: number;
    pickupMagnetRadiusPx: number;
    pickupSpeed: number;
    pickupScatter: number;
  };
}

// --- Compiled (integer) parameters used by the sim -------------------------

export interface Timing {
  startup: number;
  active: number;
  recovery: number;
  /** Armored while armorStart < t <= armorEnd (t = ticks since the move started). */
  armorStart: number;
  armorEnd: number;
}

export interface Strike extends Timing {
  reach: number;
  halfArc: number;
  damage: number;
  shellDamage: number;
  knockback: number;
  hitstop: number;
  shake: number;
  /** Strikes never pin (see the heavy). */
  hold: number;
  shove: number;
  step: number;
}

export interface Haul {
  halfCone: number;
  range: number;
  /** Hook speed, units/tick. */
  speed: number;
  pullLight: number;
  /** Permille. */
  pullMedium: number;
  playerPull: number;
  arrivalArmor: number;
  stagger: number;
  staggerHeavy: number;
  comboWindow: number;
  /** Permille. */
  missRefund: number;
}

export interface Ability extends Timing {
  id: string;
  name: string;
  locked: boolean;
  kind: AbilityKind;
  cooldown: number;
  speed: number;
  radius: number;
  damage: number;
  shellDamage: number;
  knockback: number;
  hitstop: number;
  shake: number;
  hold: number;
  shove: number;
  /** Present for the `haul` kind. */
  haul: Haul | null;
}

/** The Hook-thrust (compiled). */
export interface Heavy {
  chargeMin: number;
  chargeMax: number;
  chargeMove: number;
  hold: number;
  hitstop: number;
  shove: number;
  knockback: number;
  length: number;
  halfWidth: number;
  tap: Timing & { damage: number; shellDamage: number; shake: number; step: number };
  charged: Timing & {
    damage: [number, number];
    shellDamage: [number, number];
    shake: [number, number];
    step: number;
  };
}

export interface Consumable {
  id: string;
  /** Permille of max HP. */
  heal: number;
  duration: number;
  stackMax: number;
}

/** One row of the enemy table (`Params.enemies`): what the generic enemy code reads for a kind. */
export interface EnemyParams {
  kind: EnemyKind;
  family: EnemyFamily;
  radius: number;
  weightClass: WeightClass;
  shell: number[];
  core: number;
  speed: number;
  accel: number;
  friction: number;
  mass: number;
  /** Permille of a pull/knockback distance this enemy actually moves. */
  kbScale: number;
  attackRange: number;
  startup: number;
  active: number;
  recovery: number;
  track: number;
  cooldown: number;
  cooldownJitter: number;
  damage: number;
  hitstop: number;
  shake: number;
  stagger: number;
  flinch: number;
  armoredKb: number;
  drop: number;
  spawn: number;
  /** Ticks after its last hit before the innermost layer regrows (0 = never). */
  innerRegrow: number;
}

/**
 * The enemy table: the Husks' rows always, another family's rows when the
 * tuning has that family's block (`unwritten` is absent in tunings made before
 * UN-1). Read a row with `enemyParams`, which refuses a kind with no row.
 */
export type EnemyTable = Record<'nutshell' | 'peeling', EnemyParams> & Partial<Record<EnemyKind, EnemyParams>>;

/** A wave, compiled: a count for every kind (0 for one the data leaves out). */
export type Wave = Record<EnemyKind, number>;

export interface Params {
  player: {
    radius: number;
    maxHp: number;
    speed: number;
    accel: number;
    friction: number;
    mass: number;
    hurtStun: number;
    hurtInvuln: number;
    hurtKnockback: number;
    /** The backpedal's slowest factor, permille of the target speed. */
    backpedal: number;
    /** Movement this far from the aim (1/4096 turn) or less is never slowed. */
    backpedalFrom: number;
    /** The slowest factor applies from this far (1/4096 turn) on. */
    backpedalFull: number;
  };
  dodge: { startup: number; active: number; recovery: number; speed: number; cooldown: number; exitSpeed: number };
  perfect: { window: number; margin: number; slowmo: number; slowmoScale: number; bonus: number; cooldownRefund: number };
  bufferTicks: number;
  /** Ticks of a light's recovery that must pass before the next light may start. */
  lightChainTicks: number;
  /** Ticks after the last awake hostile dies before the input context turns Calm. */
  calmDelayTicks: number;
  weapon: {
    id: string;
    comboReset: number;
    light: Strike[];
    heavy: Heavy;
    /** Always three slots. */
    abilities: Ability[];
  };
  /**
   * The enemy table: one row per kind, whatever its family. Everything that
   * is not a family's own state machine reads an enemy's numbers from here
   * (`enemyParams`).
   */
  enemies: EnemyTable;
  /**
   * The Husks' block. `breakCore` and `knockbackTicks` are the poise and
   * knockback rules every enemy shares (their data keys are
   * `husks.shellBreakCoreFactor` and `husks.knockbackMs`); the aggro is the
   * Husk family's alone. `peeling` and `nutshell` are those kinds' rows of
   * the table with the numbers only their own attacks read.
   */
  husks: {
    aggroPer: number;
    aggroMax: number;
    breakCore: number;
    knockbackTicks: number;
    peeling: EnemyParams & { lungeSpeed: number; hitPad: number };
    nutshell: EnemyParams & { slamRadius: number; slamOffset: number };
  };
  /**
   * The Unwritten's block, compiled; null for a tuning without one. `scratcher`
   * is that kind's row of the table with the Snatch's numbers.
   */
  unwritten: {
    /** The most Sparkglass one Snatch takes. */
    stealMax: number;
    /** Units/tick. */
    fleeSpeed: number;
    /** Ticks from the steal to the thief leaving the room. */
    fleeTicks: number;
    /** Ticks of stagger after a perfect-dodged Snatch. */
    overreach: number;
    scratcher: EnemyParams & { lungeSpeed: number; hitPad: number };
  } | null;
  consumables: {
    slots: number;
    kinds: Consumable[];
  };
  run: {
    /** The encounter played (EF-6): its name (`legacy` for a pre-EF-6 tuning) and its rooms. */
    encounter: string;
    /** Each room's waves, and its template by name where the encounter names one. */
    rooms: { template?: string; waves: Wave[] }[];
    chests: { item: string; count: number }[];
    chestRadius: number;
    /** A chest opens within this (units) of the Kindled's edge. */
    chestOpenReach: number;
    waveDelay: number;
    clearDelay: number;
    spawnMinDistance: number;
    keptOnDeath: number;
    magnetRadius: number;
    pickupSpeed: number;
    pickupScatter: number;
  };
}

export const ABILITY_SLOTS = 3;

function int(v: number): number {
  return Math.round(v);
}

function timing(m: MoveTiming & ArmorTiming): Timing {
  return {
    startup: msToTicks(m.startupMs),
    active: Math.max(1, msToTicks(m.activeMs)),
    recovery: msToTicks(m.recoveryMs),
    armorStart: msToTicks(m.armorStartMs),
    armorEnd: msToTicks(m.armorEndMs),
  };
}

function strike(s: StrikeTuning): Strike {
  return {
    ...timing(s),
    reach: pxToUnits(s.reachPx),
    halfArc: degToAngle(s.arcDeg) >> 1,
    damage: int(s.damage),
    shellDamage: int(s.shellDamage),
    knockback: pxToUnits(s.knockbackPx),
    hitstop: msToTicks(s.hitstopMs),
    shake: int(s.shake),
    hold: 0,
    shove: 0,
    step: speedToUnits(s.stepSpeed),
  };
}

function isAbilityKind(k: string): k is AbilityKind {
  return (ABILITY_KINDS as readonly string[]).includes(k);
}

function isWeightClass(k: string): k is WeightClass {
  return (WEIGHT_CLASSES as readonly string[]).includes(k);
}

function haul(h: HaulTuning): Haul {
  return {
    halfCone: degToAngle(h.coneDeg) >> 1,
    range: pxToUnits(h.rangePx),
    speed: Math.max(1, speedToUnits(h.speed)),
    pullLight: pxToUnits(h.pullLightPx),
    pullMedium: toPermille(h.pullMedium),
    playerPull: pxToUnits(h.playerPullDistancePx),
    arrivalArmor: msToTicks(h.arrivalArmorMs),
    stagger: msToTicks(h.staggerMs),
    staggerHeavy: msToTicks(h.staggerHeavyMs),
    comboWindow: msToTicks(h.comboWindowMs),
    missRefund: Math.max(0, Math.min(1000, toPermille(h.missRefund))),
  };
}

function ability(a: AbilityTuning): Ability {
  if (!isAbilityKind(a.kind)) throw new Error(`unknown ability kind "${a.kind}"`);
  if (a.kind === 'haul' && !a.haul) throw new Error(`ability "${a.id}" is a haul but has no haul data`);
  return {
    ...timing(a),
    id: a.id,
    name: a.name,
    locked: a.locked || a.kind === 'none',
    kind: a.kind,
    cooldown: msToTicks(a.cooldownMs),
    speed: speedToUnits(a.speed),
    radius: pxToUnits(a.hitRadiusPx),
    damage: int(a.damage),
    shellDamage: int(a.shellDamage),
    knockback: pxToUnits(a.knockbackPx),
    hitstop: msToTicks(a.hitstopMs),
    shake: int(a.shake),
    hold: 0,
    shove: 0,
    haul: a.kind === 'haul' && a.haul ? haul(a.haul) : null,
  };
}

function heavy(h: HeavyTuning, lightDamage: number): Heavy {
  const chargeMin = Math.max(1, msToTicks(h.charge.minMs));
  return {
    chargeMin,
    chargeMax: Math.max(chargeMin, msToTicks(h.charge.maxMs)),
    chargeMove: toPermille(h.chargeMoveFactor),
    hold: msToTicks(h.holdMs),
    hitstop: msToTicks(h.hitstopMs),
    shove: pxToUnits(h.shovePx),
    knockback: pxToUnits(h.knockbackPx),
    length: pxToUnits(h.thrust.lengthPx),
    halfWidth: pxToUnits(h.thrust.widthPx) >> 1,
    tap: {
      ...timing(h.tap),
      damage: int(lightDamage * h.tap.damageFactor),
      shellDamage: int(h.tap.shellDamage),
      shake: int(h.tap.shake),
      step: speedToUnits(h.tap.stepSpeed),
    },
    charged: {
      ...timing(h.charged),
      damage: [int(lightDamage * h.charged.damageFactorMin), int(lightDamage * h.charged.damageFactorMax)],
      shellDamage: [int(h.charged.shellDamageMin), int(h.charged.shellDamageMax)],
      shake: [int(h.charged.shakeMin), int(h.charged.shakeMax)],
      step: speedToUnits(h.charged.stepSpeed),
    },
  };
}

/** A wave's counts for every kind; a key that is no enemy kind is refused, never dropped. */
function wave(w: WaveTuning): Wave {
  for (const key of Object.keys(w)) {
    if (!isEnemyKind(key)) throw new Error(`unknown enemy kind "${key}" in a wave`);
  }
  // Every kind in ENEMY_KINDS order (the order a wave spawns them), so a new kind is counted the day it is listed.
  return Object.fromEntries(ENEMY_KINDS.map((kind) => [kind, Math.max(0, int(w[kind] ?? 0))])) as Wave;
}

function consumable(id: string, c: ConsumableTuning): Consumable {
  return {
    id,
    heal: Math.max(0, toPermille(c.healFraction)),
    duration: Math.max(1, msToTicks(c.durationMs)),
    stackMax: Math.max(1, int(c.stackMax)),
  };
}

function husk(kind: EnemyKind, h: HuskTuning, classes: Record<WeightClass, number>): EnemyParams {
  if (!isWeightClass(h.weightClass)) throw new Error(`unknown weight class "${h.weightClass}"`);
  return {
    kind,
    family: ENEMY_FAMILY[kind],
    radius: pxToUnits(h.radiusPx),
    weightClass: h.weightClass,
    shell: h.shell.map(int),
    core: Math.max(1, int(h.core)),
    speed: speedToUnits(h.speed),
    accel: accelToUnits(h.acceleration),
    friction: accelToUnits(h.friction),
    mass: Math.max(1, toPermille(h.mass)),
    kbScale: Math.max(0, toPermille(classes[h.weightClass])),
    attackRange: pxToUnits(h.attackRangePx),
    startup: Math.max(1, msToTicks(h.attack.startupMs)),
    active: Math.max(1, msToTicks(h.attack.activeMs)),
    recovery: msToTicks(h.attack.recoveryMs),
    track: msToTicks(h.trackMs),
    cooldown: msToTicks(h.cooldownMs),
    cooldownJitter: msToTicks(h.cooldownJitterMs),
    damage: int(h.damage),
    hitstop: msToTicks(h.hitstopMs),
    shake: int(h.shake),
    stagger: msToTicks(h.staggerMs),
    flinch: msToTicks(h.flinchMs),
    armoredKb: toPermille(h.armoredKnockbackFactor),
    drop: int(h.sparkglassDrop),
    spawn: msToTicks(h.spawnMs),
    innerRegrow: 0,
  };
}

/** The name `encounterOf` gives the one encounter of a tuning made before EF-6 (`run.rooms`). */
export const LEGACY_ENCOUNTER = 'legacy';

/** The encounters a tuning offers, by name, in the data's order (none for a pre-EF-6 tuning). */
export function encounterNames(t: Tuning): string[] {
  return Object.keys(t.run.encounters ?? {});
}

/**
 * The encounter a tuning plays: `run.encounters[run.encounter]` (the default
 * `cave` when `run.encounter` is absent), or the old `run.rooms` of a tuning
 * made before EF-6. Throws on a name the tuning has no encounter for, and on
 * a tuning with both (which of the two it meant can't be told). The rooms
 * returned are the tuning's own (not a copy).
 */
export function encounterOf(t: Tuning): EncounterTuning & { name: string } {
  const { encounters, rooms } = t.run;
  if (encounters) {
    if (rooms) throw new Error('run has both "encounters" and the old "rooms"');
    const name = t.run.encounter ?? DEFAULT_ENCOUNTER;
    const e = Object.prototype.hasOwnProperty.call(encounters, name) ? encounters[name] : undefined;
    if (!e) throw new Error(`unknown encounter "${name}"`);
    return { name, rooms: e.rooms };
  }
  if (!rooms) throw new Error('run has no encounters');
  return { name: LEGACY_ENCOUNTER, rooms };
}

/** A copy of the tuning that plays `name` (one of its `encounters`); throws on an unknown name. */
export function withEncounter(t: Tuning, name: string): Tuning {
  const out: Tuning = { ...t, run: { ...t.run, encounter: name } };
  encounterOf(out);
  return out;
}

/** True when the roster offers this weapon and it has data. */
export function isWeaponAvailable(t: Tuning, weaponId: string): boolean {
  return t.weaponRoster.some((w) => w.id === weaponId && !w.locked) && weaponId in t.weapons;
}

/**
 * The consumables a run knows, compiled from the tuning (no weapon needed).
 * Each slot is capped at `stackMax` = max(1, round(tuning stackMax)). The
 * server fills the slots with `slotCap` from @iot/shared, which uses the
 * same rounding (apps/server/test/runs.test.ts checks they agree); if they
 * ever differed, the sim's cap wins, since `createRun` caps what it is given.
 */
export function consumableKinds(t: Tuning): Consumable[] {
  return [consumable('ration', t.consumables.ration)];
}

/** Convert tuning (human units) into integer sim parameters for one weapon. */
export function compileTuning(t: Tuning, weaponId: string): Params {
  const weapon = t.weapons[weaponId];
  if (!weapon) throw new Error(`unknown weapon "${weaponId}"`);
  if (weapon.light.length === 0) throw new Error('weapon needs at least one light strike');
  if (weapon.abilities.length !== ABILITY_SLOTS) throw new Error(`weapon needs exactly ${ABILITY_SLOTS} ability slots`);
  const encounter = encounterOf(t);
  if (encounter.rooms.length === 0) throw new Error('run needs at least one room');
  const pTun = t.husks.peeling;
  const nTun = t.husks.nutshell;
  const classes = t.husks.weightClasses;
  const peeling = {
    ...husk('peeling', pTun, classes),
    lungeSpeed: speedToUnits(pTun.lungeSpeed),
    hitPad: pxToUnits(pTun.hitPadPx),
  };
  const nutshell = {
    ...husk('nutshell', nTun, classes),
    slamRadius: pxToUnits(nTun.slamRadiusPx),
    slamOffset: pxToUnits(nTun.slamOffsetPx),
    innerRegrow: msToTicks(nTun.innerRegrowMs),
  };
  const uTun = t.unwritten;
  const unwritten: Params['unwritten'] = uTun
    ? {
        stealMax: Math.max(0, int(uTun.stealGlassMax)),
        fleeSpeed: speedToUnits(uTun.fleeSpeed),
        fleeTicks: Math.max(1, msToTicks(uTun.fleeMs)),
        overreach: Math.max(1, msToTicks(uTun.perfectDodgeOverreachMs)),
        scratcher: {
          ...husk('scratcher', uTun.scratcher, classes),
          lungeSpeed: speedToUnits(uTun.scratcher.lungeSpeed),
          hitPad: pxToUnits(uTun.scratcher.hitPadPx),
        },
      }
    : null;
  const enemies: EnemyTable = { nutshell, peeling, ...(unwritten ? { scratcher: unwritten.scratcher } : {}) };
  const rooms = encounter.rooms.map((r) => ({
    ...(r.template !== undefined ? { template: r.template } : {}),
    waves: r.waves.map(wave),
  }));
  // A wave may only count a kind the tuning has numbers for (a tuning from before a family's block has none of its kinds).
  for (const room of rooms) {
    for (const w of room.waves) {
      for (const kind of ENEMY_KINDS) {
        if (w[kind] > 0 && !enemies[kind]) throw new Error(`a wave counts "${kind}", but the tuning has no numbers for it`);
      }
    }
  }
  return {
    player: {
      radius: pxToUnits(t.player.radiusPx),
      maxHp: Math.max(1, int(t.player.maxHp)),
      speed: speedToUnits(t.player.moveSpeed),
      accel: accelToUnits(t.player.acceleration),
      friction: accelToUnits(t.player.friction),
      mass: Math.max(1, toPermille(t.player.mass)),
      hurtStun: msToTicks(t.player.hurtStunMs),
      hurtInvuln: msToTicks(t.player.hurtInvulnMs),
      hurtKnockback: speedToUnits(t.player.hurtKnockback),
      backpedal: Math.max(0, Math.min(1000, toPermille(t.player.backpedalFactor))),
      backpedalFrom: Math.max(0, Math.min(HALF_TURN, degToAngle(t.player.backpedalFromDeg))),
      backpedalFull: Math.max(0, Math.min(HALF_TURN, degToAngle(t.player.backpedalFullDeg))),
    },
    dodge: {
      startup: msToTicks(t.dodge.startupMs),
      active: msToTicks(t.dodge.activeMs),
      recovery: msToTicks(t.dodge.recoveryMs),
      speed: speedToUnits(t.dodge.speed),
      cooldown: msToTicks(t.dodge.cooldownMs),
      exitSpeed: toPermille(t.dodge.exitSpeedFactor),
    },
    perfect: {
      window: msToTicks(t.perfectDodge.windowMs),
      margin: pxToUnits(t.perfectDodge.marginPx),
      // Slow-mo is expressed in real time; this many sim ticks play at slowmoScale.
      slowmo: msToTicks(t.perfectDodge.slowmoMs * t.perfectDodge.slowmoScale),
      slowmoScale: toPermille(t.perfectDodge.slowmoScale),
      bonus: int(t.perfectDodge.sparkglassBonus),
      cooldownRefund: msToTicks(t.perfectDodge.cooldownRefundMs),
    },
    bufferTicks: msToTicks(t.input.bufferMs),
    lightChainTicks: msToTicks(t.input.lightChainMs),
    calmDelayTicks: Math.max(0, msToTicks(t.input.calmDelayMs)),
    weapon: {
      id: weaponId,
      comboReset: msToTicks(weapon.comboResetMs),
      light: weapon.light.map(strike),
      heavy: heavy(weapon.heavy, (weapon.light[0] as StrikeTuning).damage),
      abilities: weapon.abilities.map(ability),
    },
    enemies,
    husks: {
      aggroPer: toPermille(t.husks.aggroPerSparkglass),
      aggroMax: toPermille(t.husks.aggroMax),
      breakCore: toPermille(t.husks.shellBreakCoreFactor),
      knockbackTicks: Math.max(1, msToTicks(t.husks.knockbackMs)),
      peeling,
      nutshell,
    },
    unwritten,
    consumables: {
      slots: Math.max(1, int(t.consumables.slots)),
      kinds: consumableKinds(t),
    },
    run: {
      encounter: encounter.name,
      rooms,
      chests: t.run.chests.map((c) => ({ item: c.item, count: Math.max(0, int(c.count)) })),
      chestRadius: pxToUnits(t.run.chestRadiusPx),
      chestOpenReach: Math.max(0, pxToUnits(t.run.chestOpenReachPx)),
      waveDelay: msToTicks(t.run.waveDelayMs),
      clearDelay: msToTicks(t.run.clearDelayMs),
      spawnMinDistance: pxToUnits(t.run.spawnMinDistancePx),
      keptOnDeath: toPermille(t.run.sparkglassKeptOnDeath),
      magnetRadius: pxToUnits(t.run.pickupMagnetRadiusPx),
      pickupSpeed: speedToUnits(t.run.pickupSpeed),
      pickupScatter: speedToUnits(t.run.pickupScatter),
    },
  };
}
