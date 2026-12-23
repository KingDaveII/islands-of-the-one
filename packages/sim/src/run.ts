import { brake, collideChests, moveBody } from './body.js';
import { enemyParams, type Ctx } from './combat.js';
import { idiv, isqrt, length, SUB, TILE } from './fixed.js';
import { hashValue } from './hash.js';
import { createEnemy, holdsRoom, updateEnemy } from './enemies.js';
import { decodeInput } from './input.js';
import { updatePlayer } from './player.js';
import { randInt, shuffle } from './rng.js';
import { collideWalls, findTiles, roomFromTemplate, tileAt, tileOf, type RoomTemplate } from './rooms.js';
import type { EnemyState, ItemSlot, PlayerState, RunState, SimEvent } from './state.js';
import { atan2, dirX, dirY } from './trig.js';
import { compileTuning, ENEMY_KINDS, isWeaponAvailable, type EnemyKind, type Params, type Tuning } from './tuning.js';

export interface RunConfig {
  seed: number;
  tuning: Tuning;
  rooms: RoomTemplate[];
  /** One weapon per run, picked on the start screen; it can't change mid-run. */
  weapon: string;
  /**
   * What the consumable slots hold at the start, one entry per slot (the
   * server fills them from the pack; the sim never reads the inventory).
   * Absent: every slot starts empty.
   */
  items?: ItemSlot[];
}

/** Everything needed to replay a run exactly. */
export interface RunRecord {
  seed: number;
  tuning: Tuning;
  rooms: RoomTemplate[];
  weapon: string;
  /** The consumable slots at the start (RunConfig.items); absent: empty. */
  items?: ItemSlot[];
  /** Packed input per tick (see encodeInput). */
  inputs: number[];
  /** Live tuning changes; each applies before the step at `tick`. */
  tuningChanges: { tick: number; tuning: Tuning }[];
}

export interface Run {
  state: RunState;
  params: Params;
  tuning: Tuning;
  templates: RoomTemplate[];
  record: RunRecord;
  /** Events from the latest step. */
  events: SimEvent[];
}

const PICKUP_RADIUS = 2 * SUB;
const PICKUP_COLLECT = 6 * SUB;

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function newPlayer(P: Params, x: number, y: number): PlayerState {
  return {
    x,
    y,
    vx: 0,
    vy: 0,
    hp: P.player.maxHp,
    aim: 0,
    moveAngle: 0,
    moveMag: 0,
    action: 'idle',
    t: 0,
    dir: 0,
    comboStep: 0,
    nextCombo: 0,
    comboTimer: 0,
    charge: 0,
    abilitySlot: 0,
    hitIds: [],
    swingHitstop: 0,
    dodgeCooldown: 0,
    iframes: 0,
    dodgeAge: 600,
    perfectUsed: false,
    hurtInvuln: 0,
    hitstop: 0,
    cooldowns: P.weapon.abilities.map(() => 0),
    heavyHeld: false,
    lightHeld: false,
    bufferFromHold: false,
    buffer: 'none',
    bufferAge: 0,
    hook: null,
    armor: 0,
    haulCombo: 0,
    items: Array.from({ length: P.consumables.slots }, (): ItemSlot => ({ id: '', count: 0 })),
    healLeft: 0,
    healPool: 0,
    healAcc: 0,
  };
}

/**
 * Put `count` of a consumable into the player's slots: onto a stack of the
 * same item first (capped at its stackMax), else into an empty slot. Returns
 * how many were taken.
 */
export function giveItem(p: PlayerState, P: Params, id: string, count: number): number {
  const kind = P.consumables.kinds.find((k) => k.id === id);
  if (!kind || count <= 0) return 0;
  const slot = p.items.find((i) => i.id === id && i.count > 0) ?? p.items.find((i) => i.count === 0);
  if (!slot) return 0;
  const room = kind.stackMax - (slot.id === id ? slot.count : 0);
  const taken = Math.max(0, Math.min(count, room));
  if (taken === 0) return 0;
  slot.id = id;
  slot.count += taken;
  return taken;
}

/**
 * Fill the slots from a run's config: slot i takes `items[i]` when the sim
 * knows the consumable, capped at its stackMax; anything else stays empty.
 */
function fillSlots(p: PlayerState, P: Params, items: readonly ItemSlot[]): void {
  items.forEach((item, i) => {
    const slot = p.items[i];
    const kind = P.consumables.kinds.find((k) => k.id === item.id);
    if (!slot || !kind) return;
    const count = Math.max(0, Math.min(Math.trunc(item.count), kind.stackMax));
    if (count === 0) return;
    slot.id = item.id;
    slot.count = count;
  });
}

function enterRoom(ctx: Ctx, templates: RoomTemplate[], index: number): void {
  const { s } = ctx;
  const templateIndex = s.roomOrder[index] ?? 0;
  const template = templates[templateIndex];
  if (!template) throw new Error(`missing room template ${templateIndex}`);
  s.roomIndex = index;
  s.room = roomFromTemplate(templateIndex, template);
  const start = findTiles(s.room, 'P')[0] ?? { x: TILE * 2, y: TILE * 2 };
  const p = s.player;
  p.x = start.x;
  p.y = start.y;
  p.vx = 0;
  p.vy = 0;
  s.enemies = [];
  s.pickups = [];
  s.chests = findTiles(s.room, 'C').map((c) => ({ id: s.nextId++, x: c.x, y: c.y, opened: false }));
  ctx.events.push({ type: 'roomEnter', index });
}

export function createRun(config: RunConfig): Run {
  if (config.rooms.length === 0) throw new Error('no room templates');
  if (!isWeaponAvailable(config.tuning, config.weapon)) throw new Error(`weapon "${config.weapon}" is not available`);
  const tuning = clone(config.tuning);
  const P = compileTuning(tuning, config.weapon);
  const placeholderRoom = roomFromTemplate(0, config.rooms[0] as RoomTemplate);
  const s: RunState = {
    tick: 0,
    rng: config.seed >>> 0,
    status: 'playing',
    endTick: 0,
    roomIndex: 0,
    roomOrder: [],
    room: placeholderRoom,
    player: newPlayer(P, 0, 0),
    enemies: [],
    pickups: [],
    chests: [],
    chestsOpened: 0,
    nextId: 1,
    sparkglass: 0,
    stats: { kills: 0, perfectDodges: 0, hitsLanded: 0, damageTaken: 0 },
    slowmo: 0,
    clearTimer: 0,
    context: 'calm',
    calmTimer: 0,
  };
  const order = shuffle(
    s,
    config.rooms.map((_, i) => i),
  );
  // The seed orders the templates (always, so an encounter that names its rooms draws the same numbers after);
  // a room of the encounter that names its template plays that one (EF-6).
  s.roomOrder = P.run.rooms.map((r, i) => {
    if (r.template === undefined) return order[i % order.length] ?? 0;
    const at = config.rooms.findIndex((t) => t.name === r.template);
    if (at < 0) throw new Error(`encounter "${P.run.encounter}" names room template "${r.template}", which the run was not given`);
    return at;
  });
  if (config.items) fillSlots(s.player, P, config.items);
  const run: Run = {
    state: s,
    params: P,
    tuning,
    templates: clone(config.rooms),
    record: {
      seed: config.seed >>> 0,
      tuning: clone(tuning),
      rooms: clone(config.rooms),
      weapon: config.weapon,
      ...(config.items ? { items: clone(config.items) } : {}),
      inputs: [],
      tuningChanges: [],
    },
    events: [],
  };
  enterRoom({ s, P, events: run.events }, run.templates, 0);
  return run;
}

/**
 * Replace the run's tuning from the next step on (recorded for replays). The
 * run keeps its weapon: tuning edits change the weapon's numbers, never which
 * weapon is held.
 */
export function setRunTuning(run: Run, tuning: Tuning): void {
  const t = clone(tuning);
  run.params = compileTuning(t, run.record.weapon);
  run.tuning = t;
  run.record.tuningChanges.push({ tick: run.state.tick, tuning: clone(t) });
}

function spawnWave(ctx: Ctx): void {
  const { s, P } = ctx;
  const wave = P.run.rooms[s.roomIndex]?.waves[s.room.wave];
  if (!wave) return;
  const p = s.player;
  const points = findTiles(s.room, 'S');
  const far = points.filter((pt) => length(pt.x - p.x, pt.y - p.y) >= P.run.spawnMinDistance);
  const pool = shuffle(s, far.length > 0 ? far : points);
  if (pool.length === 0) return;
  // Every kind the wave counts, in the table's order (M1's: Nutshells, then Peelings).
  const kinds = ENEMY_KINDS.flatMap((kind) => Array.from({ length: wave[kind] }, (): EnemyKind => kind));
  kinds.forEach((kind, i) => {
    const pt = pool[i % pool.length] ?? { x: 0, y: 0 };
    const jitter = 4 * SUB;
    s.enemies.push(createEnemy(ctx, kind, pt.x + randInt(s, -jitter, jitter), pt.y + randInt(s, -jitter, jitter)));
  });
}

function updateRoom(ctx: Ctx, templates: RoomTemplate[]): void {
  const { s, P } = ctx;
  const room = s.room;
  const waves = P.run.rooms[s.roomIndex]?.waves ?? [];
  const last = s.roomIndex >= P.run.rooms.length - 1;
  switch (room.phase) {
    case 'intro':
      if (++room.timer >= P.run.waveDelay) {
        room.phase = 'fighting';
        room.timer = 0;
        spawnWave(ctx);
      }
      break;
    case 'fighting':
      // Every hostile enemy still in the room keeps it fighting, spawned ones included; a non-hostile one does not (EF-5).
      if (s.enemies.some(holdsRoom)) break;
      if (room.wave + 1 < waves.length) {
        room.wave++;
        room.phase = 'intro';
        room.timer = 0;
      } else {
        room.phase = 'cleared';
        room.doorOpen = !last;
        ctx.events.push({ type: 'roomCleared', index: s.roomIndex });
        if (last) s.clearTimer = Math.max(1, P.run.clearDelay);
      }
      break;
    case 'cleared': {
      if (last) {
        if (--s.clearTimer <= 0 && s.status === 'playing') {
          s.status = 'cleared';
          s.endTick = s.tick;
          ctx.events.push({ type: 'runEnd', status: 'cleared' });
        }
        break;
      }
      const p = s.player;
      if (tileAt(room, tileOf(p.x), tileOf(p.y)) === 'D') enterRoom(ctx, templates, s.roomIndex + 1);
      break;
    }
  }
}

/**
 * True for a hostile of any family that is awake: spawned in, alive, still in
 * the room and not turned non-hostile (EF-5: a surrendered or delivering
 * enemy, later an unstruck Glowing Shell, does not count).
 */
export function isAwakeHostile(h: EnemyState): boolean {
  return holdsRoom(h) && h.action !== 'spawn';
}

/**
 * The input context: Combat the tick a hostile is awake, Calm once none has
 * been for `calmDelayTicks`. Runs after the enemies so one that woke this
 * tick counts at once.
 */
function updateContext(ctx: Ctx): void {
  const { s, P } = ctx;
  const was = s.context;
  if (s.enemies.some(isAwakeHostile)) {
    s.context = 'combat';
    s.calmTimer = P.calmDelayTicks;
  } else if (s.context === 'combat') {
    if (s.calmTimer > 0) s.calmTimer--;
    if (s.calmTimer <= 0) s.context = 'calm';
  }
  if (s.context !== was) ctx.events.push({ type: 'context', context: s.context });
}

/** Push overlapping bodies apart, split by mass. Dodging players and abilities pass through. */
function separate(ctx: Ctx): void {
  const { s, P } = ctx;
  const bodies: { b: { x: number; y: number }; r: number; w: number }[] = [];
  const p = s.player;
  if (p.action !== 'dodge' && p.action !== 'ability' && p.action !== 'dead') {
    bodies.push({ b: p, r: P.player.radius, w: P.player.mass });
  }
  for (const h of s.enemies) {
    if (h.action === 'spawn' || h.core <= 0) continue;
    const hp = enemyParams(P, h.kind);
    bodies.push({ b: h, r: hp.radius, w: hp.mass });
  }
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i];
      const c = bodies[j];
      if (!a || !c) continue;
      const dx = c.b.x - a.b.x;
      const dy = c.b.y - a.b.y;
      const min = a.r + c.r;
      const d2 = dx * dx + dy * dy;
      if (d2 >= min * min) continue;
      const d = isqrt(d2);
      const overlap = min - d;
      const nx = d === 0 ? SUB : idiv(dx * SUB, d);
      const ny = d === 0 ? 0 : idiv(dy * SUB, d);
      const total = a.w + c.w;
      const pa = idiv(overlap * c.w, total);
      const pc = overlap - pa;
      a.b.x -= idiv(nx * pa, SUB);
      a.b.y -= idiv(ny * pa, SUB);
      c.b.x += idiv(nx * pc, SUB);
      c.b.y += idiv(ny * pc, SUB);
    }
  }
}

function updatePickups(ctx: Ctx): void {
  const { s, P } = ctx;
  const p = s.player;
  const alive = p.action !== 'dead';
  const magnetAll = s.room.phase === 'cleared';
  s.pickups = s.pickups.filter((k) => {
    const dx = p.x - k.x;
    const dy = p.y - k.y;
    const d = length(dx, dy);
    if (alive && d <= PICKUP_COLLECT + P.player.radius) {
      s.sparkglass += k.value;
      ctx.events.push({ type: 'pickup', x: k.x, y: k.y, value: k.value });
      return false;
    }
    if (alive && (magnetAll || d <= P.run.magnetRadius)) {
      const a = atan2(dy, dx);
      k.vx = dirX(a, P.run.pickupSpeed);
      k.vy = dirY(a, P.run.pickupSpeed);
    } else {
      brake(k, idiv(P.run.pickupScatter, 20) + 1);
    }
    moveBody(s.room, k, PICKUP_RADIUS);
    return true;
  });
}

/**
 * Chests are solid pillars (GAME DESIGN 2026-10-17): after the walls, the
 * Kindled and every enemy are pushed out of every chest as circles. A body a
 * chest pushed gets a second wall pass, so a chest near a wall (the clearance
 * rule asks for two tiles of floor around one, but not every template keeps
 * it yet) never leaves a body in the wall at the end of a tick.
 */
function collideBodiesWithChests(ctx: Ctx): void {
  const { s, P } = ctx;
  const r = P.run.chestRadius;
  if (collideChests(s.chests, s.player, P.player.radius, r)) collideWalls(s.room, s.player, P.player.radius);
  for (const h of s.enemies) {
    const radius = enemyParams(P, h.kind).radius;
    if (collideChests(s.chests, h, radius, r)) collideWalls(s.room, h, radius);
  }
}

/**
 * A chest opens when the Kindled touches it: its edge within
 * `run.chestOpenReachPx` of the chest's edge (the chest is solid, so the two
 * never overlap). It stays standing, still solid, with its lid open. Its
 * contents are scripted by the order chests are opened in the run.
 */
function updateChests(ctx: Ctx): void {
  const { s, P } = ctx;
  const p = s.player;
  if (p.action === 'dead') return;
  for (const c of s.chests) {
    if (c.opened) continue;
    if (length(p.x - c.x, p.y - c.y) > P.player.radius + P.run.chestRadius + P.run.chestOpenReach) continue;
    c.opened = true;
    const script = P.run.chests;
    const contents = script[Math.min(s.chestsOpened, script.length - 1)];
    s.chestsOpened++;
    const count = contents ? giveItem(p, P, contents.item, contents.count) : 0;
    ctx.events.push({
      type: 'chestOpened',
      id: c.id,
      x: c.x,
      y: c.y,
      item: contents?.item ?? '',
      count,
      found: contents?.count ?? 0,
      roomCleared: s.room.phase === 'cleared',
    });
  }
}

/** Still in the room's list: alive and not gone through an exit (EF-5). */
function inRoom(h: EnemyState): boolean {
  return h.core > 0 && !h.left;
}

/** Advance the run by one tick. Returns this tick's presentation events. */
export function stepRun(run: Run, packedInput: number): SimEvent[] {
  const s = run.state;
  run.events = [];
  if (s.status !== 'playing') return run.events;
  run.record.inputs.push(packedInput >>> 0);
  const ctx: Ctx = { s, P: run.params, events: run.events };
  s.tick++;

  updatePlayer(ctx, decodeInput(packedInput));
  s.enemies = s.enemies.filter(inRoom);
  // Enemies spawned this tick (EF-5) are appended after the ones counted here and act from the next tick.
  const acting = s.enemies.length;
  for (let i = 0; i < acting; i++) {
    const h = s.enemies[i];
    if (h && h.core > 0 && !h.left) updateEnemy(ctx, h);
  }
  s.enemies = s.enemies.filter(inRoom);
  updateContext(ctx);
  separate(ctx);
  collideWalls(s.room, s.player, run.params.player.radius);
  for (const h of s.enemies) collideWalls(s.room, h, enemyParams(run.params, h.kind).radius);
  collideBodiesWithChests(ctx);
  updatePickups(ctx);
  updateChests(ctx);
  updateRoom(ctx, run.templates);
  if (s.slowmo > 0) s.slowmo--;
  return run.events;
}

/** Re-run a recorded run from scratch. */
export function replayRun(record: RunRecord): Run {
  const run = createRun({
    seed: record.seed,
    tuning: record.tuning,
    rooms: record.rooms,
    weapon: record.weapon,
    ...(record.items ? { items: record.items } : {}),
  });
  run.record.tuningChanges = [];
  let change = 0;
  for (const input of record.inputs) {
    while (change < record.tuningChanges.length && (record.tuningChanges[change]?.tick ?? 0) <= run.state.tick) {
      const c = record.tuningChanges[change];
      if (c) setRunTuning(run, c.tuning);
      change++;
    }
    stepRun(run, input);
  }
  return run;
}

export function hashRunState(state: RunState): number {
  return hashValue(state);
}

export interface RunResults {
  status: RunState['status'];
  ticks: number;
  kills: number;
  perfectDodges: number;
  /**
   * The results' FOUND (#460, #487): the wild glass the Kindled picked up and did not get back, so what it carried at
   * the end (`RunState.sparkglass`) plus `sparkglassStolen`. Glass a thief took and dropped again is counted once if it
   * is picked up again; left on the floor when the run ends it is in no row.
   */
  sparkglassCollected: number;
  /**
   * The results' KEPT, what comes home: all that was carried at the end on a clear, `run.sparkglassKeptOnDeath` of it
   * (rounded down) on a death. Stolen glass is never in it, so on a clear it is `sparkglassCollected` minus
   * `sparkglassStolen`.
   */
  sparkglassKept: number;
  roomsCleared: number;
  /**
   * The results' STOLEN: Sparkglass gone with enemies that got away (`stats.stolen`) plus what an enemy still in the
   * room holds when the run ends (`heldByEnemies`, #487: a death beside a thief that has not left yet). Counted in
   * `sparkglassCollected`, never in `sparkglassKept`. Absent when it is 0.
   */
  sparkglassStolen?: number;
}

/**
 * Sparkglass in the hands of enemies still in the room (`EnemyState.carried`): what `leaveRoom` would count in
 * `stats.stolen` if each left now. Read by `runResults` only (#487); it changes no state, so no hash moves. A sum, so
 * the list's order does not matter. Like `leaveRoom`, it takes all of `carried` as taken from the Kindled, which holds
 * while `steal` is its only writer (`EnemyState.carried`).
 */
function heldByEnemies(s: RunState): number {
  let held = 0;
  for (const e of s.enemies) if (e.core > 0 && !e.left) held += e.carried ?? 0;
  return held;
}

export function runResults(run: Run): RunResults {
  const s = run.state;
  const P = run.params;
  const cleared = s.status === 'cleared';
  const roomsCleared = s.roomIndex + (s.room.phase === 'cleared' ? 1 : 0);
  // Glass a thief still holds at the end was taken from the pack and not given back: STOLEN, like what left (#487).
  const stolen = (s.stats.stolen ?? 0) + heldByEnemies(s);
  return {
    status: s.status,
    ticks: s.endTick || s.tick,
    kills: s.stats.kills,
    perfectDodges: s.stats.perfectDodges,
    // FOUND counts the stolen glass, so the rows add up (#460); KEPT is worked out on what is carried.
    sparkglassCollected: s.sparkglass + stolen,
    sparkglassKept: cleared ? s.sparkglass : idiv(s.sparkglass * P.run.keptOnDeath, 1000),
    roomsCleared,
    ...(stolen ? { sparkglassStolen: stolen } : {}),
  };
}
