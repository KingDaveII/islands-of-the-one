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

/** The encounter after the current one, in the data's order, wrapping round. */
export function nextEncounter(t: TuningData): string {
  const names = encounterNames(t);
  if (names.length === 0) return currentEncounter(t);
  const at = names.indexOf(currentEncounter(t));
  return names[(at + 1) % names.length] ?? DEFAULT_ENCOUNTER;
}

/** A copy of the tuning that plays `name` (the store's value is never changed in place). */
export function choose(t: TuningData, name: string): TuningData {
  return { ...t, run: { ...t.run, encounter: name } };
}

/** How the start screen writes an encounter's name. */
export function encounterLabel(name: string): string {
  return name.replace(/-/g, ' ').toUpperCase();
}
