import { defaultTuning, roomTemplates } from '@iot/shared';
import {
  Button,
  createRun,
  DEFAULT_ENCOUNTER,
  encodeInput,
  hashValue,
  enemyParams,
  lightStrike,
  setRunTuning,
  stepRun,
  SUB,
  type EnemyKind,
  type EnemyState,
  type Run,
  type RunState,
  type SimEvent,
  type Tuning,
  type WaveTuning,
} from '../src/index.js';

/** The real data file must satisfy the sim's tuning type. */
export const tuning: Tuning = defaultTuning;

export const WEAPON = 'hookblade';

export function cloneTuning(): Tuning {
  return JSON.parse(JSON.stringify(tuning)) as Tuning;
}

/**
 * Give a tuning these rooms: the rooms of the encounter it plays (EF-6), or
 * the old `run.rooms` of a tuning made before encounters (the frozen fixture).
 */
export function setRooms(t: Tuning, rooms: { waves: WaveTuning[] }[]): void {
  if (!t.run.encounters) {
    t.run.rooms = rooms;
    return;
  }
  t.run.encounters[t.run.encounter ?? DEFAULT_ENCOUNTER] = { rooms };
}

/** A run in its first room with wave spawning disabled, so tests control the enemies. */
export function arena(t: Tuning = tuning, seed = 7): Run {
  const run = createRun({ seed, tuning: t, rooms: roomTemplates, weapon: WEAPON });
  run.state.room.timer = -1_000_000;
  return run;
}

/**
 * The family fixture (docs/tasks/enemy-families-plan.md §2 rules 4 and 5): a
 * seeded run of one room whose one wave is `kinds`, made by the config alone,
 * so its record replays (`replayRun`). Pass a family's frozen tuning fixture
 * as `t` where a hash is pinned.
 */
export function arenaWith(kinds: readonly EnemyKind[], t: Tuning = tuning, seed = 7): Run {
  const arenaTuning = JSON.parse(JSON.stringify(t)) as Tuning;
  const wave: WaveTuning = {};
  for (const kind of kinds) wave[kind] = (wave[kind] ?? 0) + 1;
  setRooms(arenaTuning, [{ waves: [wave] }]);
  return createRun({ seed, tuning: arenaTuning, rooms: roomTemplates, weapon: WEAPON });
}

export function input(buttons = 0, aim = 0, moveMag = 0, moveDir = 0): number {
  return encodeInput({ aim, moveDir, moveMag, buttons });
}

/** Hold heavy until the charge is full, then release; returns the events of the hold. */
export function chargeFull(run: Run, aim = 0): SimEvent[] {
  const p = run.state.player;
  const events = stepUntil(run, () => p.action === 'charge' && p.charge >= run.params.weapon.heavy.chargeMax, 200, Button.Heavy, aim);
  events.push(...step(run, 0, aim));
  return events;
}

/** Step once; returns that tick's events. */
export function step(run: Run, buttons = 0, aim = 0): SimEvent[] {
  return stepRun(run, input(buttons, aim));
}

export function steps(run: Run, n: number, buttons = 0, aim = 0): SimEvent[] {
  const all: SimEvent[] = [];
  for (let i = 0; i < n; i++) all.push(...step(run, buttons, aim));
  return all;
}

export function stepUntil(run: Run, pred: () => boolean, max = 600, buttons = 0, aim = 0): SimEvent[] {
  const all: SimEvent[] = [];
  for (let i = 0; i < max; i++) {
    if (pred()) return all;
    all.push(...step(run, buttons, aim));
  }
  throw new Error('stepUntil: condition not reached');
}

/**
 * Run the current light to its chain point: the first recovery tick on which
 * the next light may start (docs/design/combat.md §4). A light pressed on the
 * next tick chains.
 */
export function toChainPoint(run: Run): void {
  const p = run.state.player;
  const st = lightStrike(run.params, p.comboStep);
  const chain = st.startup + st.active + 1 + run.params.lightChainTicks;
  stepUntil(run, () => p.action !== 'light' || p.t >= chain);
}

/** Place an enemy `distPx` to the right of the player (aim 0 points at it). */
export function addEnemy(run: Run, kind: EnemyKind, distPx: number, patch: Partial<EnemyState> = {}): EnemyState {
  const s = run.state;
  const hp = enemyParams(run.params, kind);
  const h: EnemyState = {
    id: s.nextId++,
    kind,
    x: s.player.x + distPx * SUB,
    y: s.player.y,
    vx: 0,
    vy: 0,
    shell: [...hp.shell],
    core: hp.core,
    action: 'chase',
    t: 0,
    attackDir: 2048,
    attackHit: false,
    cooldown: 10_000,
    hitstop: 0,
    strafe: 1,
    pushX: 0,
    pushY: 0,
    pushT: 0,
    stagger: 0,
    held: null,
    sinceHit: 0,
    ...patch,
  };
  s.enemies.push(h);
  return h;
}

/**
 * One tick of the behaviour pin (docs/tasks/enemy-families-plan.md §2 rule 3):
 * the player's position and HP and each enemy's position and core, in list
 * order, folded into `prev`. Numbers only, no key names, so a renamed or added
 * state field leaves it alone and only a change in what happens moves it.
 */
export function behaviourChecksum(s: RunState, prev: number): number {
  const p = s.player;
  return hashValue([p.x, p.y, p.hp, ...s.enemies.flatMap((e) => [e.x, e.y, e.core])], prev);
}

export function retune(run: Run, edit: (t: Tuning) => void): void {
  const t = cloneTuning();
  edit(t);
  setRunTuning(run, t);
}

export { Button };
