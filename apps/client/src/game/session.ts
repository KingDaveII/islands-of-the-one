import { roomTemplates } from '@iot/shared';
import {
  autopilot,
  createRun,
  hashRunState,
  runResults,
  setRunTuning,
  stepRun,
  SUB,
  TICK_HZ,
  type AutopilotOptions,
  type ItemSlot,
  type Params,
  type RoomTemplate,
  type Run,
  type RunState,
  type RunResults,
  type SimEvent,
} from '@iot/sim';
import type { Controls, SampleContext } from './controls.js';
import { currentEncounter, keepEncounter } from './encounter.js';
import { tuningStore } from './tuningStore.js';

const TICK_MS = 1000 / TICK_HZ;
const MAX_STEPS_PER_FRAME = 5;

/**
 * How a playtest's run starts (`window.__iot.startRun`'s last argument): set on the session as it is made, so before
 * its first step. The autopilot then plays from tick 0 and the hold is asked before tick 0, whatever frame the
 * run's scene starts on (#346). Pacing and the input's source only, never part of the record.
 */
export interface PlaytestStart {
  autopilot?: AutopilotOptions;
  speed?: number;
  hold?: (state: RunState) => boolean;
}

/** Whether two values of plain data (a tuning) say the same, whatever the order of their keys. */
function sameData(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every((k) => k in b && sameData((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

export interface Snapshot {
  x: number;
  y: number;
}

/**
 * Runs the sim at a fixed 60 Hz from real time. The client never changes
 * gameplay state: it only feeds inputs and reads state/events for rendering.
 */
export class Session {
  readonly run: Run;
  private acc = 0;
  /** Positions before the latest step (by entity key), for render interpolation. */
  prev = new Map<string, Snapshot>();
  alpha = 0;
  stepsThisFrame = 0;
  autopilot: AutopilotOptions | null = null;
  /** A scripted input source for playtests (packed input per tick from the state); overrides the controls and the autopilot. */
  inputSource: ((state: RunState, params: Params) => number) | null = null;
  /** Real-time pacing for playtests and screenshots (1 = normal); presentation only, never part of the record. */
  speed = 1;
  /**
   * Playtests: the session takes no step while this says so of the state. It is asked before every step, so a run
   * stops on an exact tick whatever the frame rate (the smoke's encounter leg samples its hash there, #333). Pacing
   * only, like `speed`: never part of the record.
   */
  holdWhen: ((state: RunState) => boolean) | null = null;
  private unsubscribe: () => void;
  /** The events of creating the run (the first room's `roomEnter`), delivered with the first update: stepRun would drop them. */
  private pending: SimEvent[];
  /** The `itemUsed` events that started a heal (`startsHeal`); weak, so an event the scene has dropped is forgotten. */
  private readonly healStarts = new WeakSet<SimEvent>();

  constructor(
    readonly seed: number,
    readonly weapon: string,
    /** The input sampler; read only when neither the autopilot nor an input source plays. */
    private readonly controls: Pick<Controls, 'sample' | 'softLockDeg'>,
    rooms: readonly RoomTemplate[] = roomTemplates,
    /** The consumable slots as the server filled them from the pack (absent: a run the server doesn't know, slots empty). */
    items?: ItemSlot[],
    /** A playtest's start: in place before the first step. */
    playtest?: PlaytestStart,
  ) {
    if (playtest?.autopilot) this.autopilot = playtest.autopilot;
    if (playtest?.speed !== undefined) this.speed = Math.max(0, playtest.speed);
    if (playtest?.hold) this.holdWhen = playtest.hold;
    // One weapon per run: it is part of the run config and never changes mid-run.
    const tuning = tuningStore.get();
    this.run = createRun({ seed, tuning, rooms: [...rooms], weapon, ...(items ? { items } : {}) });
    this.pending = this.run.events;
    // Like the weapon, the encounter is part of the run's start: an edit mid-run changes every other number live,
    // and `run.encounter` only for the next run (#316, docs/design/combat.md §9).
    const encounter = currentEncounter(tuning);
    this.unsubscribe = tuningStore.subscribe((t) => {
      if (this.run.state.status !== 'playing') return;
      const kept = keepEncounter(t, encounter);
      // An edit that leaves the run's tuning as it is (only `run.encounter` changed, and the run keeps its own) is no
      // change for this run: nothing is set and the record gets no `tuningChanges` entry (#346). A replay is the
      // same with or without such an entry, since it would set the tuning the run already has.
      if (sameData(kept, this.run.tuning)) return;
      setRunTuning(this.run, kept);
    });
  }

  dispose(): void {
    this.unsubscribe();
  }

  get state() {
    return this.run.state;
  }

  /** Real-time multiplier (perfect-dodge slow-mo). */
  timeScale(): number {
    return this.run.state.slowmo > 0 ? this.run.params.perfect.slowmoScale / 1000 : 1;
  }

  /**
   * What the input sampler needs from the world: enemy offsets (soft lock) and the input context. The soft lock is
   * offered hostile enemies only (combat.md §8, controls.md §3; the autopilot's test): a non-hostile one never takes
   * the aim or the reticle, on the pad or on touch, and a lock held on one that stands down lets go.
   */
  private sampleContext(): SampleContext {
    const s = this.run.state;
    const p = s.player;
    const soft = this.run.tuning.softlock;
    return {
      enemies: s.enemies
        .filter((h) => h.core > 0 && h.action !== 'spawn' && h.hostile !== false)
        .map((h) => ({ id: h.id, dx: (h.x - p.x) / SUB, dy: (h.y - p.y) / SUB })),
      context: s.context,
      softLockDeg: this.controls.softLockDeg(soft),
    };
  }

  private snapshot(): void {
    const s = this.run.state;
    this.prev.set('p', { x: s.player.x, y: s.player.y });
    for (const h of s.enemies) this.prev.set(`h${h.id}`, { x: h.x, y: h.y });
    for (const k of s.pickups) this.prev.set(`k${k.id}`, { x: k.x, y: k.y });
  }

  /**
   * Whether this `itemUsed` event (one `update` returned) started a heal: no heal was running on the tick it was
   * used, and it was that tick's first use (a second slot used on the same tick adds to the heal the first began,
   * #613). One frame can step the sim more than once, so a heal can end and the next begin between two drawn frames;
   * the HUD lights the slots of the heal that runs, not of the one before (game/healSlots.ts, #605). Read off the
   * sim's state before the step; the sim and its events are as they were.
   */
  startsHeal(event: SimEvent): boolean {
    return this.healStarts.has(event);
  }

  isEnded(): boolean {
    return this.run.state.status !== 'playing';
  }

  /** Advance by real time; returns events from all steps taken. */
  update(dtMs: number): SimEvent[] {
    const events: SimEvent[] = this.pending;
    this.pending = [];
    this.stepsThisFrame = 0;
    if (this.isEnded()) return events;
    this.acc += Math.min(dtMs, 250) * this.timeScale() * this.speed;
    while (this.acc >= TICK_MS && this.stepsThisFrame < MAX_STEPS_PER_FRAME) {
      if (this.holdWhen?.(this.run.state)) {
        // Held: the time is dropped, not saved up for when the hold lifts.
        this.acc = 0;
        break;
      }
      this.snapshot();
      const p = this.run.state.player;
      const input = this.inputSource
        ? this.inputSource(this.run.state, this.run.params)
        : this.autopilot
          ? autopilot(this.run.state, this.run.params, this.autopilot)
          : this.controls.sample(p.x / SUB, p.y / SUB, this.sampleContext());
      // A use on a tick that began with no heal running starts one (the sim eats before it heals, so a heal's last
      // tick still counts as running): noted per step, since a frame's last state cannot tell (`startsHeal`).
      // Only the step's first use starts it: both slots pressed on one tick are two uses in one step, and the
      // second goes on with the heal the first began (both frames stay lit, #613).
      const healing = p.healLeft > 0;
      const stepped = stepRun(this.run, input);
      const first = healing ? undefined : stepped.find((e) => e.type === 'itemUsed');
      if (first) this.healStarts.add(first);
      events.push(...stepped);
      this.acc -= TICK_MS;
      this.stepsThisFrame++;
      if (this.isEnded()) break;
    }
    if (this.stepsThisFrame === MAX_STEPS_PER_FRAME) this.acc = 0;
    this.alpha = Math.min(1, this.acc / TICK_MS);
    return events;
  }

  /** Interpolated world-pixel position for an entity. */
  lerp(key: string, x: number, y: number): { x: number; y: number } {
    const prev = this.prev.get(key);
    if (!prev || Math.abs(prev.x - x) > 32 * SUB || Math.abs(prev.y - y) > 32 * SUB) return { x: x / SUB, y: y / SUB };
    const a = this.alpha;
    return { x: (prev.x + (x - prev.x) * a) / SUB, y: (prev.y + (y - prev.y) * a) / SUB };
  }

  results(): RunResults {
    return runResults(this.run);
  }

  hash(): number {
    return hashRunState(this.run.state);
  }
}
