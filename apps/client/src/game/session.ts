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

  constructor(
    readonly seed: number,
    readonly weapon: string,
    /** The input sampler; read only when neither the autopilot nor an input source plays. */
    private readonly controls: Pick<Controls, 'sample' | 'softLockDeg'>,
    rooms: readonly RoomTemplate[] = roomTemplates,
    /** The consumable slots as the server filled them from the pack (absent: a run the server doesn't know, slots empty). */
    items?: ItemSlot[],
  ) {
    // One weapon per run: it is part of the run config and never changes mid-run.
    const tuning = tuningStore.get();
    this.run = createRun({ seed, tuning, rooms: [...rooms], weapon, ...(items ? { items } : {}) });
    this.pending = this.run.events;
    // Like the weapon, the encounter is part of the run's start: an edit mid-run changes every other number live,
    // and `run.encounter` only for the next run (#316, docs/design/combat.md §9).
    const encounter = currentEncounter(tuning);
    this.unsubscribe = tuningStore.subscribe((t) => {
      if (this.run.state.status === 'playing') setRunTuning(this.run, keepEncounter(t, encounter));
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
      events.push(...stepRun(this.run, input));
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
