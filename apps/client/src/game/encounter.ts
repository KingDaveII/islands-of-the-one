import { defaultTuning, type HealthResponse, type TuningData } from '@iot/shared';
import { DEFAULT_ENCOUNTER, encounterNames } from '@iot/sim';
import { api, type ApiResult } from '../api.js';

/**
 * The encounter picker (EF-6, docs/design/combat.md §9): the choice is the
 * tuning's `run.encounter`, kept in the tuning store, so a run takes it with
 * the rest of its config, its record carries it, and the F2 panel shows the
 * same value. The start screen's ENCOUNTER row steps through the names and
 * sends the choice with the run's start, so the server replays the same one.
 *
 * It is a development and testing tool (#330): in the game an encounter
 * belongs to a place. The server says whether it is on (its /health,
 * `encounterPicker`); until it has, and when it can't be reached, it is off:
 * no row, no F2 select, and every run plays the default encounter.
 */

export interface PickerStore {
  /** Asks the server once whether the picker is on; an answer that didn't come is asked again by the next call. */
  ask(): Promise<void>;
  /**
   * The answer may be stale (the server refused a start that named an encounter, #333): the next `ask()` asks the
   * server again. `on()` keeps the last answer until that one comes.
   */
  forget(): void;
  /** Whether the server said the picker is on (false until it has). */
  on(): boolean;
  /** Called when the answer changes what `on()` says; returns the unsubscribe. */
  subscribe(fn: () => void): () => void;
}

export function createPickerStore(health: () => Promise<ApiResult<HealthResponse>>): PickerStore {
  let on = false;
  let asked: Promise<void> | null = null;
  const listeners = new Set<() => void>();
  return {
    ask() {
      asked ??= health().then((res) => {
        if (!res.ok) {
          asked = null;
          return;
        }
        const next = res.value.encounterPicker === true;
        if (next === on) return;
        on = next;
        for (const fn of listeners) fn();
      });
      return asked;
    },
    forget() {
      asked = null;
    },
    on: () => on,
    subscribe(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
}

/** Whether this server's encounter picker is on: the server's word (its /health), never the client's. */
export const encounterPicker: PickerStore = createPickerStore(() => api.health());

/** The encounter a tuning plays: `run.encounter`, else the default (`cave`). */
export function currentEncounter(t: TuningData): string {
  return t.run.encounter || DEFAULT_ENCOUNTER;
}

/**
 * The `encounter` field of a run's start: the choice, left out when it is the
 * shipped tuning's default (the server plays that for an absent one). So a
 * default run's start is one an older server's guard still takes after a
 * rollback; only a picked encounter needs a server that knows it. With the
 * picker off nothing is ever sent.
 */
export function encounterField(t: TuningData, picker: boolean): { encounter?: string } {
  const name = currentEncounter(t);
  return !picker || name === currentEncounter(defaultTuning) ? {} : { encounter: name };
}

/**
 * The tuning a run may start from: `t` itself with the picker on; with it off,
 * `t` playing the default encounter (the same object when it already does), so
 * a run on its own (signed out, or the server away) plays no picked one either.
 */
export function startTuning(t: TuningData, picker: boolean): TuningData {
  const fallback = currentEncounter(defaultTuning);
  return picker || currentEncounter(t) === fallback ? t : choose(t, fallback);
}

/**
 * The tuning the start screen keeps after a start the server refused (GAME DESIGN, Controls → Menu screens; #457).
 * `named` says the refusal was of the encounter the start named (`StartRefusal.encounter`). With the picker still on
 * that is a name the server does not know (or cannot start), so the choice goes back to the default: the ENCOUNTER
 * row shows a choice the next START RUN can play, never the refused one, and the refusal's line is shown once, under
 * the weapon's name. Any other refusal (the rack's, the rate limit, an ended session) leaves the choice alone, the
 * same object. With the picker off the row is gone and `startTuning` plays the default, so nothing changes here.
 */
export function afterRefusedStart(t: TuningData, picker: boolean, named: boolean): TuningData {
  const fallback = currentEncounter(defaultTuning);
  return !picker || !named || currentEncounter(t) === fallback ? t : choose(t, fallback);
}

/**
 * The encounter `by` places on from the current one (1: the next, -1: the one before), in the data's order,
 * wrapping round both ways. The row's NEXT and the pad's D-pad right step 1, the D-pad left -1 (#316).
 */
export function stepEncounter(t: TuningData, by: 1 | -1): string {
  const names = encounterNames(t);
  if (names.length === 0) return currentEncounter(t);
  // A current one the data doesn't list (index -1) steps to the first (next) or the last (before).
  const at = names.indexOf(currentEncounter(t));
  const from = at < 0 && by < 0 ? 0 : at;
  return names[(from + by + names.length) % names.length] ?? DEFAULT_ENCOUNTER;
}

/** The encounter after the current one, in the data's order, wrapping round. */
export function nextEncounter(t: TuningData): string {
  return stepEncounter(t, 1);
}

/**
 * The tuning a run already playing takes from an edit (F2, Reset, a playtest's): `t` with the run's own
 * encounter (the same object when it already plays it). A run's encounter is part of its start, like its
 * weapon: the room order and templates were laid out then and the server recorded the name, so an edit of
 * `run.encounter` mid-run is the next run's and never this one's (#316, docs/design/combat.md §9).
 */
export function keepEncounter(t: TuningData, encounter: string): TuningData {
  return currentEncounter(t) === encounter ? t : choose(t, encounter);
}

/** A copy of the tuning that plays `name` (the store's value is never changed in place). */
export function choose(t: TuningData, name: string): TuningData {
  return { ...t, run: { ...t.run, encounter: name } };
}

/** How the start screen writes an encounter's name. */
export function encounterLabel(name: string): string {
  return name.replace(/-/g, ' ').toUpperCase();
}
