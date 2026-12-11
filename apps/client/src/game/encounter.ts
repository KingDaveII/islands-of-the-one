import { defaultTuning, type TuningData } from '@iot/shared';
import { DEFAULT_ENCOUNTER, encounterNames } from '@iot/sim';

/**
 * The encounter picker (EF-6, docs/design/combat.md §9): the choice is the
 * tuning's `run.encounter`, kept in the tuning store, so a run takes it with
 * the rest of its config, its record carries it, and the F2 panel shows the
 * same value. The start screen's ENCOUNTER row steps through the names and
 * sends the choice with the run's start, so the server replays the same one.
 */

/** The encounter a tuning plays: `run.encounter`, else the default (`cave`). */
export function currentEncounter(t: TuningData): string {
  return t.run.encounter || DEFAULT_ENCOUNTER;
}

/**
 * The `encounter` field of a run's start: the choice, left out when it is the
 * shipped tuning's default (the server plays that for an absent one). So a
 * default run's start is one an older server's guard still takes after a
 * rollback; only a picked encounter needs a server that knows it.
 */
export function encounterField(t: TuningData): { encounter?: string } {
  const name = currentEncounter(t);
  return name === currentEncounter(defaultTuning) ? {} : { encounter: name };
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
