/**
 * Changing steering/config.json, without I/O so the tests can pin every rule: the edits the
 * Calendar tab and the Board make, each a pure function from (config, edit, now) to config; the
 * resolver's own validation (a config it would reject is never written); the file's formatting;
 * and the pending change's pull request (its title, its description and the edits kept in it,
 * so the one pending change can be rebuilt from current main plus all its edits).
 *
 * The write path that uses these is pending.ts; github.ts refuses any other file or branch.
 */
// The producer's own resolver, never a copy of it.
import {
  DAYS as RESOLVER_DAYS,
  instantOf,
  allowedModels,
  load,
  localTime,
  MODEL_KEYS as RESOLVER_MODEL_KEYS,
  occurrences,
  ROLES,
  wallTime,
} from '../../../../scripts/steer-resolve.mjs';
import { modelWords } from '../shared/models.js';
import {
  AGENTS,
  DAYS,
  DEFAULT_MODEL,
  MODEL_KEYS,
  type ChangeRow,
  type Day,
  type Models,
  type Own,
  type Session,
  type SessionPatch,
  type SteerEdit,
} from '../shared/types.js';

export const CONFIG_PATH = 'steering/config.json';
/** The pending change's branch: `steer/config-<UTC timestamp>`. */
export const BRANCH_PREFIX = 'steer/config-';
export const BASE_BRANCH = 'main';
export const MAX_FLOOR = 100_000;
const MAX_ISSUE = 999_999_999;
/** The app's own limits on a session's numbers (the resolver takes any whole number). */
export const MAX_TASKS = 50;
export const MAX_MINUTES = 24 * 60;
export const MAX_CAP = 10_000;
/** `once` and `changed` entries older than this are dropped whenever the app writes the file. */
export const KEEP_DAYS = 14;
/** New sessions are made on this grid (the resolver takes any minute). */
export const GRID_MINUTES = 15;
const DAY_MS = 86_400_000;

type Json = Record<string, unknown>;

/** A config the resolver refuses: never written. */
export class ConfigInvalid extends Error {
  constructor(readonly reason: string) {
    super(`steering/config.json would be refused by the resolver: ${reason}`);
    this.name = 'ConfigInvalid';
  }
}

// The client's lists must be the resolver's: a role it does not know would break a session.
if (JSON.stringify(AGENTS) !== JSON.stringify(ROLES)) {
  throw new Error('src/shared/types.ts AGENTS is not scripts/steer-resolve.mjs ROLES');
}
if (JSON.stringify(MODEL_KEYS) !== JSON.stringify(RESOLVER_MODEL_KEYS)) {
  throw new Error('src/shared/types.ts MODEL_KEYS is not scripts/steer-resolve.mjs MODEL_KEYS');
}
if (JSON.stringify(DAYS) !== JSON.stringify(RESOLVER_DAYS)) {
  throw new Error('src/shared/types.ts DAYS is not scripts/steer-resolve.mjs DAYS');
}

const isObject = (v: unknown): v is Json =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** The resolver's verdict on a config's text: why it would refuse it, or null. */
export function validate(text: string | null): string | null {
  return load(text).error;
}

/** The config as an object, if the resolver accepts it; else ConfigInvalid. */
export function parseConfig(text: string): Json {
  const loaded = load(text) as { config: Json | null; error: string | null };
  if (loaded.config === null) throw new ConfigInvalid(loaded.error ?? 'it is not valid');
  return loaded.config;
}

/** The sessions between two instants, by the resolver, without the environment's ceilings. */
export function sessionsBetween(
  config: Json | string | null,
  from: Date,
  to: Date,
  skipped = false,
): Session[] {
  return occurrences(config, from, to, { env: {}, skipped }) as Session[];
}

// --- time, in the config's zone --------------------------------------------------------------

export const zoneOf = (config: Json): string =>
  typeof config.timezone === 'string' ? config.timezone : 'UTC';

/** The local date, time and weekday of an instant. */
export function local(zone: string, at: Date): { date: string; at: string; day: Day } {
  const t = localTime(zone, at);
  return { date: t.date, at: t.at, day: t.day as Day };
}

/** The instant of a local date and time (a skipped time: the next valid minute). */
export function instant(zone: string, date: string, at: string): Date {
  return new Date(instantOf(zone, wallTime(date, at)));
}

/** A date some days on: `2026-12-31`, 1 → `2027-01-01`. */
export function addDays(date: string, days: number): string {
  return new Date(wallTime(date) + days * DAY_MS).toISOString().slice(0, 10);
}

export const dayOf = (date: string): Day =>
  DAYS[(new Date(wallTime(date)).getUTCDay() + 6) % 7] as Day;

const minutesOf = (at: string): number => Number(at.slice(0, 2)) * 60 + Number(at.slice(3, 5));
export const atOf = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

// --- the guard -------------------------------------------------------------------------------

const isDate = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(wallTime(v));
const isAt = (v: unknown): v is string =>
  typeof v === 'string' && !Number.isNaN(wallTime('2001-01-01', v));
const isName = (v: unknown): v is string =>
  typeof v === 'string' && /^[a-z0-9][a-z0-9-]{0,39}$/.test(v);
const isCount = (v: unknown, max: number): boolean =>
  Number.isInteger(v) && (v as number) >= 0 && (v as number) <= max;
const hasOnly = (v: Json, allowed: readonly string[]): boolean =>
  Object.keys(v).every((k) => allowed.includes(k));

function isOwn(v: unknown): v is Own {
  if (!isObject(v) || !hasOnly(v, ['max_tasks', 'wall_minutes', 'pixellab_cap', 'roles'])) {
    return false;
  }
  return (
    (v.max_tasks === undefined || isCount(v.max_tasks, MAX_TASKS)) &&
    (v.wall_minutes === undefined || isCount(v.wall_minutes, MAX_MINUTES)) &&
    (v.pixellab_cap === undefined || isCount(v.pixellab_cap, MAX_CAP)) &&
    (v.roles === undefined ||
      (Array.isArray(v.roles) &&
        v.roles.every((r) => (AGENTS as readonly unknown[]).includes(r)) &&
        new Set(v.roles).size === v.roles.length))
  );
}

const isModelName = (v: unknown): v is string =>
  typeof v === 'string' && /^[a-z0-9][a-z0-9.-]{0,39}$/.test(v);

/** A map of models, well formed (whether its names are allowed is the config's to say). */
function isModels(v: unknown): v is Models {
  return isObject(v) && hasOnly(v, MODEL_KEYS) && Object.values(v).every(isModelName);
}

function isPatch(v: unknown): v is SessionPatch {
  return (
    isObject(v) &&
    hasOnly(v, ['at', 'preset', 'own', 'models']) &&
    (v.models === undefined || isModels(v.models)) &&
    Object.keys(v).length > 0 &&
    (v.at === undefined || isAt(v.at)) &&
    (v.preset === undefined || isName(v.preset)) &&
    (v.own === undefined || isOwn(v.own))
  );
}

/** Whether a value is one well-formed edit (the API's guard, and the PR body's). */
export function isEdit(v: unknown): v is SteerEdit {
  if (!isObject(v)) return false;
  const keys = Object.keys(v).sort().join(',');
  switch (v.kind) {
    case 'pause-role':
    case 'resume-role':
      return keys === 'kind,role' && (AGENTS as readonly unknown[]).includes(v.role);
    case 'pin':
    case 'unpin':
      return (
        keys === 'issue,kind' &&
        Number.isInteger(v.issue) &&
        (v.issue as number) > 0 &&
        (v.issue as number) <= MAX_ISSUE
      );
    case 'floor':
      return keys === 'kind,value' && isCount(v.value, MAX_FLOOR);
    case 'role-model':
      return (
        keys === 'kind,model,role' &&
        (MODEL_KEYS as readonly unknown[]).includes(v.role) &&
        isModelName(v.model)
      );
    case 'add-once':
      return (
        keys === 'at,date,kind,preset' &&
        isDate(v.date) &&
        isAt(v.at) &&
        minutesOf(v.at) % GRID_MINUTES === 0 &&
        isName(v.preset)
      );
    case 'remove-once':
    case 'repeat-once':
      return keys === 'at,date,kind' && isDate(v.date) && isAt(v.at);
    case 'change-once':
      return (
        (keys === 'at,date,kind,to' || keys === 'at,date,kind,to,toDate') &&
        isDate(v.date) &&
        isAt(v.at) &&
        (v.toDate === undefined || isDate(v.toDate)) &&
        (isPatch(v.to) || (isObject(v.to) && Object.keys(v.to).length === 0 && isDate(v.toDate)))
      );
    case 'change-one':
      return (
        keys === 'date,kind,repeating,to' && isName(v.repeating) && isDate(v.date) && isPatch(v.to)
      );
    case 'skip-one':
    case 'restore-one':
      return keys === 'date,kind,repeating' && isName(v.repeating) && isDate(v.date);
    case 'change-repeating':
      return (
        (keys === 'id,kind,to' || keys === 'date,id,kind,to') &&
        isName(v.id) &&
        isPatch(v.to) &&
        (v.date === undefined || isDate(v.date))
      );
    case 'stop-repeating':
      return keys === 'id,kind' && isName(v.id);
    default:
      return false;
  }
}

// --- the edits -------------------------------------------------------------------------------

const list = (v: unknown): unknown[] => (Array.isArray(v) ? [...(v as unknown[])] : []);
const entries = (v: unknown): Json[] => list(v).filter(isObject);
const OWN_KEYS = ['max_tasks', 'wall_minutes', 'pixellab_cap', 'roles'] as const;

/** The config's `sessions`, as three lists that can be changed. */
function sessionsOf(config: Json): { repeating: Json[]; once: Json[]; changed: Json[] } {
  const s = isObject(config.sessions) ? config.sessions : {};
  return {
    repeating: entries(s.repeating),
    once: entries(s.once),
    changed: entries(s.changed),
  };
}

/**
 * An entry with a patch: its time and weight where given; `own` replaces its own numbers and
 * `models` its own models. `under` is the repeating entry of a changed occurrence: there only
 * what differs from it is kept, and `default` is kept where it takes back the entry's choice.
 */
function patched(entry: Json, to: SessionPatch, under?: Json): Json {
  const out: Json = to.own === undefined ? { ...entry } : without(entry, OWN_KEYS);
  if (to.at !== undefined) out.at = to.at;
  if (to.preset !== undefined) out.preset = to.preset;
  if (to.own !== undefined) {
    for (const key of OWN_KEYS) if (to.own[key] !== undefined) out[key] = to.own[key];
  }
  if (to.models !== undefined) {
    const base: Json = isObject(under?.models) ? under.models : {};
    const models: Models = {};
    for (const key of MODEL_KEYS) {
      const model = to.models[key];
      const usual = typeof base[key] === 'string' ? base[key] : DEFAULT_MODEL;
      if (model !== undefined && model !== usual) models[key] = model;
    }
    if (Object.keys(models).length > 0) out.models = models;
    else delete out.models;
  }
  return out;
}

/** An entry without some of its keys. */
function without(entry: Json, keys: readonly string[]): Json {
  return Object.fromEntries(Object.entries(entry).filter(([k]) => !keys.includes(k)));
}

const byDate = (a: Json, b: Json): number =>
  `${String(a.date)} ${typeof a.at === 'string' ? a.at : ''}`.localeCompare(
    `${String(b.date)} ${typeof b.at === 'string' ? b.at : ''}`,
  );

/** A repeating entry's id for its day and time, `tue-0207`, made unique among the others. */
function repeatingId(day: string, at: string, taken: readonly unknown[]): string {
  const base = `${day}-${at.replace(':', '')}`;
  let id = base;
  for (let n = 2; taken.includes(id); n++) id = `${base}-${String(n)}`;
  return id;
}

/**
 * One edit, as a new config (the input is not changed). An edit that names a session that is
 * not there changes nothing. `now` matters to one edit only: moving a repeating session whose
 * occurrence today has already started keeps today's as it ran.
 */
export function applyEdit(config: Json, edit: SteerEdit, now: Date): Json {
  const out = structuredClone(config);
  const s = sessionsOf(out);
  const write = (): void => {
    out.sessions = {
      ...(isObject(out.sessions) ? out.sessions : {}),
      repeating: s.repeating,
      once: s.once.sort(byDate),
      changed: s.changed.sort(byDate),
    };
  };
  const isOnce = (e: Json, date: string, at: string): boolean => e.date === date && e.at === at;
  const isChanged = (e: Json, repeating: string, date: string): boolean =>
    e.repeating === repeating && e.date === date;

  switch (edit.kind) {
    case 'pause-role': {
      const roles = list(out.roles_disabled);
      if (!roles.includes(edit.role)) roles.push(edit.role);
      out.roles_disabled = roles;
      break;
    }
    case 'resume-role':
      out.roles_disabled = list(out.roles_disabled).filter((r) => r !== edit.role);
      break;
    case 'pin': {
      const pins = list(out.pins);
      if (!pins.includes(edit.issue)) pins.push(edit.issue);
      out.pins = pins;
      break;
    }
    case 'unpin':
      out.pins = list(out.pins).filter((n) => n !== edit.issue);
      break;
    case 'floor':
      out.pixellab = { ...(isObject(out.pixellab) ? out.pixellab : {}), floor: edit.value };
      break;
    case 'role-model': {
      if (!isObject(out.models) && edit.model === DEFAULT_MODEL) break;
      const models: Json = isObject(out.models) ? out.models : { allowed: [DEFAULT_MODEL] };
      const roles: Json = without(isObject(models.roles) ? models.roles : {}, [edit.role]);
      if (edit.model !== DEFAULT_MODEL) roles[edit.role] = edit.model;
      out.models = {
        ...models,
        roles: Object.fromEntries(
          MODEL_KEYS.filter((k) => Object.hasOwn(roles, k)).map((k) => [k, roles[k]]),
        ),
      };
      break;
    }

    case 'add-once':
      if (s.once.some((e) => isOnce(e, edit.date, edit.at))) break;
      s.once.push({ date: edit.date, at: edit.at, preset: edit.preset });
      write();
      break;
    case 'remove-once':
      if (!s.once.some((e) => isOnce(e, edit.date, edit.at))) break;
      s.once = s.once.filter((e) => !isOnce(e, edit.date, edit.at));
      write();
      break;
    case 'change-once': {
      const i = s.once.findIndex((e) => isOnce(e, edit.date, edit.at));
      if (i < 0) break;
      s.once[i] = { ...patched(s.once[i] as Json, edit.to), date: edit.toDate ?? edit.date };
      write();
      break;
    }
    case 'repeat-once': {
      const one = s.once.find((e) => isOnce(e, edit.date, edit.at));
      if (one === undefined) break;
      const day = dayOf(edit.date);
      const rest = without(one, ['date']);
      s.once = s.once.filter((e) => e !== one);
      s.repeating.push({
        id: repeatingId(
          day,
          edit.at,
          s.repeating.map((r) => r.id),
        ),
        day,
        ...rest,
      });
      write();
      break;
    }
    case 'change-one': {
      const of = s.repeating.find((r) => r.id === edit.repeating);
      if (of === undefined || of.day !== dayOf(edit.date)) break;
      const i = s.changed.findIndex((e) => isChanged(e, edit.repeating, edit.date));
      const before: Json =
        i < 0 ? { repeating: edit.repeating, date: edit.date } : (s.changed[i] as Json);
      const next = patched(without(before, ['skip']), edit.to, of);
      // What says nothing other than the repeating entry is not kept.
      if (next.at === of.at) delete next.at;
      if (next.preset === of.preset) delete next.preset;
      const says = Object.keys(next).some((k) => k !== 'repeating' && k !== 'date');
      if (i >= 0) s.changed.splice(i, 1);
      if (says) s.changed.push(next);
      write();
      break;
    }
    case 'skip-one': {
      const of = s.repeating.find((r) => r.id === edit.repeating);
      if (of === undefined || of.day !== dayOf(edit.date)) break;
      s.changed = s.changed.filter((e) => !isChanged(e, edit.repeating, edit.date));
      s.changed.push({ repeating: edit.repeating, date: edit.date, skip: true });
      write();
      break;
    }
    case 'restore-one':
      if (!s.changed.some((e) => isChanged(e, edit.repeating, edit.date))) break;
      s.changed = s.changed.filter((e) => !isChanged(e, edit.repeating, edit.date));
      write();
      break;
    case 'change-repeating': {
      const i = s.repeating.findIndex((r) => r.id === edit.id);
      if (i < 0) break;
      const before = s.repeating[i] as Json;
      const next = patched(before, edit.to);
      const moved = next.at !== before.at;
      if (moved) {
        // Today's occurrence, if it has started, stays where it ran: no second run today.
        const zone = zoneOf(out);
        const today = local(zone, now).date;
        const mine = s.changed.find((e) => isChanged(e, edit.id, today));
        if (
          dayOf(today) === before.day &&
          mine === undefined &&
          instant(zone, today, String(before.at)).getTime() <= now.getTime()
        ) {
          s.changed.push({ repeating: edit.id, date: today, at: before.at });
        }
        next.id = repeatingId(
          String(next.day),
          String(next.at),
          s.repeating.filter((_, j) => j !== i).map((r) => r.id),
        );
        for (const c of s.changed) if (c.repeating === edit.id) c.repeating = next.id;
      }
      s.repeating[i] = next;
      // The occurrence it was changed from follows the entry in what was changed.
      if (edit.date !== undefined) {
        const j = s.changed.findIndex((e) => isChanged(e, String(next.id), String(edit.date)));
        const c = j < 0 ? undefined : s.changed[j];
        if (c !== undefined && c.skip !== true) {
          if (edit.to.at !== undefined) delete c.at;
          if (edit.to.preset !== undefined) delete c.preset;
          const kept = without(c, [
            ...(edit.to.own === undefined ? [] : OWN_KEYS),
            ...(edit.to.models === undefined ? [] : ['models']),
          ]);
          if (Object.keys(kept).some((k) => k !== 'repeating' && k !== 'date')) s.changed[j] = kept;
          else s.changed.splice(j, 1);
        }
      }
      write();
      break;
    }
    case 'stop-repeating':
      if (!s.repeating.some((r) => r.id === edit.id)) break;
      s.repeating = s.repeating.filter((r) => r.id !== edit.id);
      s.changed = s.changed.filter((e) => e.repeating !== edit.id);
      write();
      break;
  }
  return out;
}

/**
 * Why an edit is refused now, in one line, or null: a time that has passed, a session that has
 * already started, one that is not there. (Overlaps are the resolver's to refuse.)
 */
export function refusal(config: Json, edit: SteerEdit, now: Date): string | null {
  const zone = zoneOf(config);
  const s = sessionsOf(config);
  const started = (date: string, at: string): boolean =>
    instant(zone, date, at).getTime() <= now.getTime();
  const PAST = 'That time has passed.';
  const STARTED = 'That session has already started.';
  const NONE = 'There is no such session now. Refresh.';
  const fits = (date: string, at: string, minutes: number): string | null =>
    minutesOf(at) + minutes > MAX_MINUTES
      ? 'It would run past the day.'
      : started(date, at)
        ? PAST
        : null;
  /** A session's length with a patch: its own minutes, else its preset's. */
  const length = (entry: Json): number => {
    const preset = isObject(config.presets) ? config.presets[String(entry.preset)] : undefined;
    const own = entry.wall_minutes;
    return typeof own === 'number'
      ? own
      : isObject(preset) && typeof preset.wall_minutes === 'number'
        ? preset.wall_minutes
        : 0;
  };
  const known = (preset: string | undefined): string | null =>
    preset === undefined || (isObject(config.presets) && Object.hasOwn(config.presets, preset))
      ? null
      : `There is no weight "${preset}".`;
  const allowed = allowedModels(config) as string[];
  const offered = (models: Models | undefined): string | null => {
    const bad = Object.values(models ?? {}).find((m) => !allowed.includes(m));
    return bad === undefined ? null : `"${bad}" is not a model the config allows.`;
  };

  switch (edit.kind) {
    case 'role-model':
      return offered({ [edit.role]: edit.model });
    case 'add-once':
      return (
        known(edit.preset) ??
        fits(edit.date, edit.at, length({ preset: edit.preset })) ??
        (s.once.some((e) => e.date === edit.date && e.at === edit.at)
          ? 'That slot is taken.'
          : null)
      );
    case 'remove-once':
    case 'repeat-once':
    case 'change-once': {
      const one = s.once.find((e) => e.date === edit.date && e.at === edit.at);
      if (one === undefined) return NONE;
      if (started(edit.date, edit.at)) return STARTED;
      if (edit.kind !== 'change-once') return null;
      const next = patched(one, edit.to);
      return (
        known(edit.to.preset) ??
        offered(edit.to.models) ??
        fits(edit.toDate ?? edit.date, String(next.at), length(next))
      );
    }
    case 'change-one':
    case 'skip-one':
    case 'restore-one': {
      const of = s.repeating.find((r) => r.id === edit.repeating);
      if (of === undefined || of.day !== dayOf(edit.date)) return NONE;
      const mine = s.changed.find((e) => e.repeating === edit.repeating && e.date === edit.date);
      const at = String(mine?.at ?? of.at);
      if (edit.kind === 'restore-one') {
        if (mine === undefined) return NONE;
        // Bringing back a skipped one, or its usual time: that time must still be ahead.
        return mine.skip !== true && started(edit.date, at)
          ? STARTED
          : started(edit.date, String(of.at))
            ? PAST
            : null;
      }
      if (mine?.skip !== true && started(edit.date, at)) return STARTED;
      if (edit.kind === 'skip-one') return null;
      const next = patched({ ...of, ...without(mine ?? {}, ['skip']) }, edit.to);
      return (
        known(edit.to.preset) ??
        offered(edit.to.models) ??
        fits(edit.date, String(next.at), length(next))
      );
    }
    case 'change-repeating': {
      const of = s.repeating.find((r) => r.id === edit.id);
      if (of === undefined) return NONE;
      const next = patched(of, edit.to);
      return (
        known(edit.to.preset) ??
        offered(edit.to.models) ??
        (minutesOf(String(next.at)) + length(next) > MAX_MINUTES
          ? 'It would run past the day.'
          : null)
      );
    }
    case 'stop-repeating':
      return s.repeating.some((r) => r.id === edit.id) ? null : NONE;
    default:
      return null;
  }
}

/** `once` and `changed` entries older than 14 days, dropped (whenever the app writes the file). */
export function dropOld(config: Json, now: Date): Json {
  if (!isObject(config.sessions)) return config;
  const oldest = addDays(local(zoneOf(config), now).date, -KEEP_DAYS);
  const keep = (e: unknown): boolean =>
    !(isObject(e) && typeof e.date === 'string' && e.date < oldest);
  const s = config.sessions;
  const once = list(s.once);
  const changed = list(s.changed);
  if (once.every(keep) && changed.every(keep)) return config;
  const out = structuredClone(config);
  out.sessions = {
    ...s,
    ...(Array.isArray(s.once) ? { once: once.filter(keep) } : {}),
    ...(Array.isArray(s.changed) ? { changed: changed.filter(keep) } : {}),
  };
  return out;
}

/** The config the app would write: old entries dropped, then each edit in order. */
export function applyEdits(config: Json, edits: readonly SteerEdit[], now: Date): Json {
  return edits.reduce((c, e) => applyEdit(c, e, now), dropOld(config, now));
}

/**
 * Edits on the same setting replace each other: a role, a pin, the floor. An edit to the
 * calendar has no key: each is kept, and they are replayed in the order they were made.
 */
export function editKey(edit: SteerEdit): string | null {
  switch (edit.kind) {
    case 'pause-role':
    case 'resume-role':
      return `role:${edit.role}`;
    case 'pin':
    case 'unpin':
      return `pin:${String(edit.issue)}`;
    case 'floor':
      return 'floor';
    case 'role-model':
      return `model:${edit.role}`;
    default:
      return null;
  }
}

/** The pending edits plus new ones: a later edit on the same setting replaces the earlier. */
export function mergeEdits(
  earlier: readonly SteerEdit[],
  later: readonly SteerEdit[],
): SteerEdit[] {
  let out = [...earlier];
  for (const edit of later) {
    const key = editKey(edit);
    if (key !== null) out = out.filter((e) => editKey(e) !== key);
    out.push(edit);
  }
  return out;
}

/**
 * The edits that change something when replayed in order on this config (pausing a paused role
 * does not, nor does changing a session that is gone); none at all when together they leave the
 * config as it was (a session added and then removed).
 */
export function effectiveEdits(config: Json, edits: readonly SteerEdit[], now: Date): SteerEdit[] {
  const start = JSON.stringify(config);
  let current = config;
  const out: SteerEdit[] = [];
  for (const edit of edits) {
    const next = applyEdit(current, edit, now);
    if (JSON.stringify(next) === JSON.stringify(current)) continue;
    current = next;
    out.push(edit);
  }
  return JSON.stringify(current) === start ? [] : out;
}

// --- the file -------------------------------------------------------------------------------

const WIDTH = 100;

/**
 * The config as the repo's Prettier writes it (printWidth 100): an object or a list stays on
 * one line when it fits, else one entry per line; two-space indent, a final newline. So an
 * edit changes only its own lines in the diff.
 */
export function formatConfig(config: Json): string {
  return `${formatValue(config, '', '', true, true)}\n`;
}

/** A value on one line, Prettier's way: `{ "a": 1 }`, `[1, 2]`. */
function flat(value: unknown): string {
  if (Array.isArray(value)) return `[${(value as unknown[]).map(flat).join(', ')}]`;
  if (isObject(value)) {
    const entries = Object.entries(value);
    if (entries.length === 0) return '{}';
    return `{ ${entries.map(([k, v]) => `${JSON.stringify(k)}: ${flat(v)}`).join(', ')} }`;
  }
  return JSON.stringify(value);
}

function formatValue(
  value: unknown,
  indent: string,
  prefix: string,
  last: boolean,
  top = false,
): string {
  if (!Array.isArray(value) && !isObject(value)) return JSON.stringify(value);
  const entries: [string, unknown][] = Array.isArray(value)
    ? (value as unknown[]).map((v) => ['', v])
    : Object.entries(value).map(([k, v]) => [`${JSON.stringify(k)}: `, v]);
  const [open, close] = Array.isArray(value) ? ['[', ']'] : ['{', '}'];
  if (entries.length === 0) return `${open}${close}`;
  const oneLine = flat(value);
  // The top level is always expanded; anything inside fits on its line or breaks.
  if (!top && indent.length + prefix.length + oneLine.length + (last ? 0 : 1) <= WIDTH) {
    return oneLine;
  }
  const inner = `${indent}  `;
  const lines = entries.map(([k, v], i) => {
    const isLast = i === entries.length - 1;
    return `${inner}${k}${formatValue(v, inner, k, isLast)}${isLast ? '' : ','}`;
  });
  return `${open}\n${lines.join('\n')}\n${indent}${close}`;
}

// --- what changes ---------------------------------------------------------------------------

const names = (v: unknown): string => {
  const l = list(v);
  return l.length === 0 ? 'none' : l.map(String).join(', ');
};
const pins = (v: unknown): string => {
  const l = list(v);
  return l.length === 0 ? 'none' : l.map((n) => `#${String(n)}`).join(', ');
};
const floorOf = (c: Json): string =>
  isObject(c.pixellab) && typeof c.pixellab.floor === 'number' ? String(c.pixellab.floor) : '?';

/** The standing models in words: "lore-writer on fable", or "as usual". */
function standingModels(c: Json): string {
  const roles = isObject(c.models) && isModels(c.models.roles) ? c.models.roles : {};
  return modelWords(roles) || 'as usual';
}

/** An entry's own numbers in words: ", 5 tasks, 30 minutes". */
function ownWords(e: Json): string {
  const parts: string[] = [];
  if (typeof e.max_tasks === 'number') parts.push(`${String(e.max_tasks)} tasks`);
  if (typeof e.wall_minutes === 'number') parts.push(`${String(e.wall_minutes)} minutes`);
  if (typeof e.pixellab_cap === 'number') parts.push(`PixelLab cap ${String(e.pixellab_cap)}`);
  if (Array.isArray(e.roles)) parts.push(e.roles.length === 0 ? 'nobody' : e.roles.join(' '));
  if (isModels(e.models) && Object.keys(e.models).length > 0) parts.push(modelWords(e.models));
  return parts.map((p) => `, ${p}`).join('');
}

/** What differs between two configs, in the tab's words: old (main) → new. */
export function changesFrom(main: Json, after: Json, now: Date): ChangeRow[] {
  // An entry dropped for its age is not a change David made: one row for all of them.
  const before = dropOld(main, now);
  const count = (c: Json): number => sessionsOf(c).once.length + sessionsOf(c).changed.length;
  const dropped = count(main) - count(before);
  const rows = changeRows(before, after);
  if (dropped > 0) rows.push({ field: 'Old entries', old: String(dropped), new: 'dropped' });
  return rows;
}

/** What differs between two configs, field by field and session by session. */
export function changeRows(before: Json, after: Json): ChangeRow[] {
  const rows: ChangeRow[] = [];
  const add = (field: string, old: string, now: string) => {
    if (old !== now) rows.push({ field, old, new: now });
  };
  add('Paused roles', names(before.roles_disabled), names(after.roles_disabled));
  add('Pins', pins(before.pins), pins(after.pins));
  add('PixelLab floor', floorOf(before), floorOf(after));
  add('Models', standingModels(before), standingModels(after));

  const [was, is] = [sessionsOf(before), sessionsOf(after)];
  const diff = (
    old: Json[],
    now: Json[],
    key: (e: Json) => string,
    name: (e: Json) => string,
    words: (e: Json) => string,
    none: string,
    gone: string,
  ): void => {
    const [a, b] = [new Map(old.map((e) => [key(e), e])), new Map(now.map((e) => [key(e), e]))];
    for (const k of [...new Set([...a.keys(), ...b.keys()])].sort()) {
      const [x, y] = [a.get(k), b.get(k)];
      add(
        name((y ?? x) as Json),
        x === undefined ? none : words(x),
        y === undefined ? gone : words(y),
      );
    }
  };
  const words = (e: Json): string => `${String(e.at)} ${String(e.preset)}${ownWords(e)}`;
  diff(
    was.repeating,
    is.repeating,
    (e) => String(e.id),
    (e) => `Every ${String(e.day)} (${String(e.id)})`,
    words,
    'none',
    'stops',
  );
  diff(
    was.once,
    is.once,
    (e) => `${String(e.date)} ${String(e.at)}`,
    (e) => `Once, ${String(e.date)}`,
    words,
    'none',
    'removed',
  );
  diff(
    was.changed,
    is.changed,
    (e) => `${String(e.date)} ${String(e.repeating)}`,
    (e) => `${String(e.repeating)} on ${String(e.date)}`,
    (e) =>
      e.skip === true
        ? 'skipped'
        : `${[e.at, e.preset]
            .filter((v) => v !== undefined)
            .map(String)
            .join(' ')}${ownWords(e)}`.replace(/^, /, ''),
    'as every week',
    'as every week',
  );
  return rows;
}

/** A patch in a few words: "03:00, light". */
function patchWords(to: SessionPatch): string {
  const parts: string[] = [];
  if (to.at !== undefined) parts.push(to.at);
  if (to.preset !== undefined) parts.push(to.preset);
  if (to.own !== undefined)
    parts.push(Object.keys(to.own).length === 0 ? 'the weight’s numbers' : 'its own numbers');
  if (to.models !== undefined) parts.push(modelWords(to.models) || 'models as usual');
  return parts.join(', ');
}

/** One edit in a few words: "pause ops", "pin #170", "add heavy 2026-12-10 14:00". */
export function describeEdit(edit: SteerEdit): string {
  switch (edit.kind) {
    case 'pause-role':
      return `pause ${edit.role}`;
    case 'resume-role':
      return `bring back ${edit.role}`;
    case 'pin':
      return `pin #${String(edit.issue)}`;
    case 'unpin':
      return `unpin #${String(edit.issue)}`;
    case 'floor':
      return `PixelLab floor ${String(edit.value)}`;
    case 'role-model':
      return modelWords({ [edit.role]: edit.model });
    case 'add-once':
      return `add ${edit.preset} ${edit.date} ${edit.at}`;
    case 'remove-once':
      return `remove ${edit.date} ${edit.at}`;
    case 'change-once':
      return `${edit.date} ${edit.at}: ${[edit.toDate, patchWords(edit.to)].filter((p) => p !== undefined && p !== '').join(' ')}`;
    case 'repeat-once':
      return `repeat ${edit.date} ${edit.at} every week`;
    case 'change-one':
      return `${edit.repeating} on ${edit.date}: ${patchWords(edit.to)}`;
    case 'skip-one':
      return `skip ${edit.repeating} on ${edit.date}`;
    case 'restore-one':
      return `${edit.repeating} on ${edit.date} as every week`;
    case 'change-repeating':
      return `every ${edit.id}: ${patchWords(edit.to)}`;
    case 'stop-repeating':
      return `stop ${edit.id}`;
  }
}

/** The commit's message and the PR's title: "Steering: <what changed>". */
export function changeTitle(edits: readonly SteerEdit[]): string {
  const all = edits.map(describeEdit).join(', ');
  const title = `Steering: ${all === '' ? 'tidy the config' : all}`;
  return title.length <= 120 ? title : `${title.slice(0, 117)}...`;
}

const EDITS_RE = /<!-- steering-edits: (\[[^\n]*\]) -->/;

/** The PR's description: the change as a small table, who opened it, and the edits kept. */
export function changeBody(rows: readonly ChangeRow[], edits: readonly SteerEdit[]): string {
  const table = [
    '| Setting | On main | With this change |',
    '| --- | --- | --- |',
    ...rows.map((r) => `| ${r.field} | ${r.old} | ${r.new} |`),
  ].join('\n');
  // The edits, so a further Set rebuilds the change from current main (pending.ts).
  return `${table}\n\nOpened by the steering app for David.\n\n<!-- steering-edits: ${JSON.stringify(edits)} -->\n`;
}

/** The edits kept in a PR's description, or null if there are none or any is malformed. */
export function parseChangeBody(body: string): SteerEdit[] | null {
  const m = EDITS_RE.exec(body);
  if (m?.[1] === undefined) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(m[1]);
  } catch {
    return null;
  }
  return Array.isArray(raw) && raw.every(isEdit) ? raw : null;
}

/** `steer/config-20261208T013000Z`. */
export function branchName(now: Date): string {
  return `${BRANCH_PREFIX}${now
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d+Z$/, 'Z')}`;
}

// --- PixelLab's renewal ----------------------------------------------------------------------

/** The next renewal on the anchor day (clamped to the month's length) and the days until it. */
export function renewal(
  anchorDay: number | null,
  today: string,
): { renewsOn: string | null; daysLeft: number | null } {
  if (anchorDay === null || !Number.isInteger(anchorDay) || anchorDay < 1 || anchorDay > 31) {
    return { renewsOn: null, daysLeft: null };
  }
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  const day = (yy: number, mm: number) =>
    Math.min(anchorDay, new Date(Date.UTC(yy, mm, 0)).getUTCDate());
  let ry = y;
  let rm = m;
  if (d >= day(y, m)) {
    rm = m === 12 ? 1 : m + 1;
    ry = m === 12 ? y + 1 : y;
  }
  const rd = day(ry, rm);
  const daysLeft = Math.round((Date.UTC(ry, rm - 1, rd) - Date.UTC(y, m - 1, d)) / DAY_MS);
  const pad = (n: number) => String(n).padStart(2, '0');
  return { renewsOn: `${String(ry)}-${pad(rm)}-${pad(rd)}`, daysLeft };
}

/** Whether PixelLab renews on a date: the anchor day, clamped to the month's length. */
export function renewsOn(anchorDay: number | null, date: string): boolean {
  if (anchorDay === null) return false;
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return d === Math.min(anchorDay, new Date(Date.UTC(y, m, 0)).getUTCDate());
}
