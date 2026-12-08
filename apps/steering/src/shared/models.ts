/**
 * Models in words, for the calendar and for a change's rows: "producer and lore-writer on
 * fable, ops as usual". Used by both sides.
 */
import { DEFAULT_MODEL, MODEL_KEYS, type Models } from './types.js';

const joined = (names: readonly string[]): string =>
  names.length <= 1
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1] ?? ''}`;

/** A map of models in words, grouped by model; `''` for an empty map. */
export function modelWords(models: Models): string {
  const groups = new Map<string, string[]>();
  for (const key of MODEL_KEYS) {
    const model = models[key];
    if (model === undefined) continue;
    groups.set(model, [...(groups.get(model) ?? []), key]);
  }
  return [...groups]
    .map(([model, who]) =>
      model === DEFAULT_MODEL ? `${joined(who)} as usual` : `${joined(who)} on ${model}`,
    )
    .join(', ');
}

/** The entries of a map that choose a model (not `default`), among these keys. */
export function chosen(models: Models, keys: readonly string[] = MODEL_KEYS): Models {
  const out: Models = {};
  for (const key of MODEL_KEYS) {
    const model = models[key];
    if (keys.includes(key) && model !== undefined && model !== DEFAULT_MODEL) out[key] = model;
  }
  return out;
}
