import type { EnemyKind } from './tuning.js';

/**
 * Plain-data run state. Everything here is integers, strings, booleans and
 * arrays (no Maps/Sets, no classes) so it can be hashed, cloned and compared,
 * and iteration order is always the array order.
 */

export type PlayerAction = 'idle' | 'light' | 'charge' | 'heavy' | 'ability' | 'dodge' | 'hurt' | 'dead';
export type BufferedAction = 'none' | 'light' | 'heavy' | 'dodge' | 'ability1' | 'ability2' | 'ability3';

/** The Haul hook while it is out: flying, then pulling one side along the chain. */
export interface HookState {
  /** Hook head position (units). */
  x: number;
  y: number;
  /** Flight direction. */
  dir: number;
  /** Units flown so far. */
  travel: number;
  /** Enemy the hook locked on at launch (-1: flies along the aim). */
  targetId: number;
  /** Enemy the hook hit (-1 while flying). */
  hitId: number;
  /**
   * Who slides after the hit: the enemy (light/medium), whatever its family,
   * or the player (heavy). The value is part of the hashed state.
   */
  pull: 'none' | 'enemy' | 'player';
  /** Ticks of pull left. */
  pullLeft: number;
}

/** One consumable slot. */
export interface ItemSlot {
  /** Consumable id ('' = empty). */
  id: string;
  count: number;
}

export interface PlayerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  /** Aim angle from the latest input. */
  aim: number;
  /** Last movement input angle (used for dodge direction). */
  moveAngle: number;
  moveMag: number;
  action: PlayerAction;
  /** Ticks spent in the current action. */
  t: number;
  /** Direction locked at the start of an attack / dodge. */
  dir: number;
  /** Light combo step currently executing. */
  comboStep: number;
  /** Light combo step the next light press will perform. */
  nextCombo: number;
  /** Ticks left to continue the combo after a light attack finished. */
  comboTimer: number;
  /** Charge ticks (while charging, and the charge used by the heavy). */
  charge: number;
  /** Ability slot executing while action is 'ability'. */
  abilitySlot: number;
  /** Enemy ids already hit by the current attack. */
  hitIds: number[];
  /**
   * Strongest hitstop the current swing has played so far. A swing that hits
   * several enemies freezes once, at its strongest hit's level, never summed.
   */
  swingHitstop: number;
  dodgeCooldown: number;
  iframes: number;
  /** Ticks since the last dodge started (capped). */
  dodgeAge: number;
  perfectUsed: boolean;
  hurtInvuln: number;
  hitstop: number;
  /** Per ability slot. */
  cooldowns: number[];
  heavyHeld: boolean;
  /** Light was held on the last tick: a held light keeps attacking but never replaces another buffered action (GAME DESIGN, 2026-10-21). */
  lightHeld: boolean;
  /** The buffered light comes only from holding (no fresh press since): letting go of light drops it, so a release never adds a hit. */
  bufferFromHold: boolean;
  buffer: BufferedAction;
  bufferAge: number;
  /** The Haul hook, while out. */
  hook: HookState | null;
  /** Armor frames granted by an event (arriving on a Haul), ticks left. */
  armor: number;
  /** Ticks left in which a light starts at combo hit 3 (after a Haul hit). */
  haulCombo: number;
  /** Consumable slots. */
  items: ItemSlot[];
  /** Healing over time: ticks left and milli-HP still to heal. */
  healLeft: number;
  healPool: number;
  /** Milli-HP carried between ticks. */
  healAcc: number;
}

export type EnemyAction = 'spawn' | 'chase' | 'windup' | 'attack' | 'recover' | 'stagger' | 'flinch' | 'held';

/** Pinned on the Hook-thrust: frozen for `left` ticks, then shoved `shove` units along `dir`. */
export interface HeldState {
  left: number;
  dir: number;
  shove: number;
  /** A shell layer broke on the hit: the hold ends in a stagger. */
  broke: boolean;
}

/**
 * One enemy of any kind. Its numbers are its kind's row of the enemy table
 * (`enemyParams`). State only one kind needs is an optional field that is
 * absent on every other kind, so adding a kind never changes the hash of a
 * run without it (docs/tasks/enemy-families-plan.md §2 rule 2).
 */
export interface EnemyState {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Remaining HP per shell layer, outermost first. */
  shell: number[];
  core: number;
  action: EnemyAction;
  t: number;
  attackDir: number;
  attackHit: boolean;
  cooldown: number;
  hitstop: number;
  /** +1 / -1: which way it circles while waiting to attack. */
  strafe: number;
  /** Knockback/pull displacement still to apply (units), spread over pushT ticks. */
  pushX: number;
  pushY: number;
  pushT: number;
  /** Length of the current stagger, ticks (set when it starts). */
  stagger: number;
  held: HeldState | null;
  /** Ticks since the shell was last hit (capped), for the inner layer's regrow. */
  sinceHit: number;
  /*
   * EF-5's fields (docs/design/combat.md §8, "Spawns, exits and non-hostiles"). Each is absent on an
   * enemy that does not use it, so a run without spawners, leavers or non-hostiles hashes as before.
   */
  /** The enemy that spawned this one (`spawnEnemy`); absent on a wave's enemies. */
  spawnedBy?: number;
  /** How many enemies this one has spawned in all (`spawnEnemy`'s `total` limit); absent until its first. */
  spawned?: number;
  /** Not hostile (surrendered, delivering): holds neither the Combat context nor the door. Absent: hostile. */
  hostile?: false;
  /**
   * Sparkglass it carries: dropped where it dies, gone with it when it leaves the room. Today every unit of it was
   * taken from the Kindled (`steal` in unwritten.ts is the only writer), and `leaveRoom` and `runResults` rely on
   * that: they count all of it as STOLEN and in FOUND. A kind that spawns carrying glass of its own needs a second
   * field for what it took (or those two must count only that) before it ships (#503).
   */
  carried?: number;
  /** Ticks until it leaves the room on its own (`scheduleLeave`); absent: it is not leaving. */
  leaveIn?: number;
  /** It left the room this tick (`leaveRoom`); the run drops it from the list before the tick ends. */
  left?: true;
  /**
   * A Scratcher's one steal is spent (UN-1, docs/design/combat.md §8 "The Unwritten"): its Snatch only hurts from
   * now on. Absent on every other kind and on a Scratcher that has not stolen.
   */
  stole?: true;
}

export interface ChestState {
  id: number;
  x: number;
  y: number;
  opened: boolean;
}

export interface PickupState {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  value: number;
}

export type RoomPhase = 'intro' | 'fighting' | 'cleared';

export interface RoomState {
  /** Index into the room templates. */
  template: number;
  cols: number;
  rows: number;
  tiles: string[];
  doorOpen: boolean;
  phase: RoomPhase;
  wave: number;
  timer: number;
}

export type RunStatus = 'playing' | 'dead' | 'cleared';

/**
 * The input context (docs/design/controls.md): Combat while at least one
 * hostile in the room is awake, Calm everything else. A room turns Combat the
 * tick a hostile wakes and Calm `calmDelayTicks` after the last one dies.
 */
export type InputContext = 'combat' | 'calm';

export interface RunStats {
  kills: number;
  perfectDodges: number;
  hitsLanded: number;
  damageTaken: number;
  /**
   * Sparkglass that left the run with an enemy that got away (a Scratcher that escaped with its steal). Absent until
   * the first, so a run nothing was stolen from hashes as before.
   */
  stolen?: number;
}

export interface RunState {
  tick: number;
  rng: number;
  status: RunStatus;
  endTick: number;
  roomIndex: number;
  roomOrder: number[];
  room: RoomState;
  player: PlayerState;
  /**
   * Every enemy in the room, of every family, in spawn order. The state hash
   * covers key names, so renaming this key moves every golden hash.
   */
  enemies: EnemyState[];
  pickups: PickupState[];
  chests: ChestState[];
  /** Chests opened so far this run (indexes the scripted contents). */
  chestsOpened: number;
  nextId: number;
  /** Sparkglass carried this run. */
  sparkglass: number;
  stats: RunStats;
  /** Sim ticks of perfect-dodge slow-mo left (presentation plays them slower). */
  slowmo: number;
  /** Ticks until the run counts as cleared after the last room is cleared. */
  clearTimer: number;
  /** The input context the client resolves buttons with. */
  context: InputContext;
  /** Ticks of Combat left after the last awake hostile died. */
  calmTimer: number;
}

/** Things that happened this tick, for presentation (sound, particles, shake). Not hashed. */
export type SimEvent =
  /** `step`: combo step (light), charge ticks (heavy) or slot index (ability). */
  | { type: 'swing'; attack: 'light' | 'heavy' | 'ability'; step: number; x: number; y: number; dir: number }
  | {
      type: 'hit';
      id: number;
      kind: EnemyKind;
      x: number;
      y: number;
      dir: number;
      shake: number;
      /** Hit was absorbed by a shell layer. */
      shell: boolean;
      /** A shell layer broke on this hit (index of the layer). */
      broke: number;
      killed: boolean;
    }
  /** `armored`: the hit landed during armor frames (damage taken, no interrupt). */
  | { type: 'playerHurt'; x: number; y: number; damage: number; shake: number; dir: number; armored: boolean }
  /** The Hook-thrust pinned an enemy. */
  | { type: 'held'; id: number; kind: EnemyKind; ms: number }
  /** The hook landed: `pull` says which side slides along the chain. */
  | { type: 'haulHit'; id: number; kind: EnemyKind; weightClass: string; pull: 'enemy' | 'player'; x: number; y: number }
  | { type: 'haulMiss'; x: number; y: number; refund: number }
  | { type: 'itemUsed'; slot: number; id: string }
  /**
   * `count`: what went into the slots; `found`: what the chest held (the rest waits in the run's loot, settled after
   * the run); `roomCleared`: its room was Calm, fully cleared, at the opening tick (a left run keeps only those finds).
   */
  | { type: 'chestOpened'; id: number; x: number; y: number; item: string; count: number; found: number; roomCleared: boolean }
  | { type: 'shellRegrow'; id: number; kind: EnemyKind }
  | { type: 'dodge'; x: number; y: number; dir: number }
  | { type: 'perfectDodge'; x: number; y: number; bonus: number }
  | { type: 'telegraph'; id: number; kind: EnemyKind }
  | { type: 'enemyAttack'; id: number; kind: EnemyKind }
  | { type: 'enemyDeath'; id: number; kind: EnemyKind; x: number; y: number }
  /** `by`: the enemy that spawned it (absent for a wave's enemies). */
  | { type: 'spawn'; id: number; kind: EnemyKind; x: number; y: number; by?: number }
  /** A thief took `count` of the run's Sparkglass from the Kindled at (x, y) and now carries it (it flees). */
  | { type: 'steal'; id: number; kind: EnemyKind; x: number; y: number; count: number }
  /** An enemy left the room without dying, taking `carried` Sparkglass with it (not a kill, no drop). */
  | { type: 'enemyLeft'; id: number; kind: EnemyKind; x: number; y: number; carried: number }
  | { type: 'pickup'; x: number; y: number; value: number }
  /** An interact press the sim accepted (Calm only); nothing to interact with yet in M1. */
  | { type: 'interact'; x: number; y: number }
  /** The input context changed. */
  | { type: 'context'; context: InputContext }
  | { type: 'roomEnter'; index: number }
  | { type: 'roomCleared'; index: number }
  | { type: 'runEnd'; status: RunStatus };
