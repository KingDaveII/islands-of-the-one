#!/usr/bin/env node
/**
 * The sessions on the calendar in steering/config.json (steering/README.md explains every
 * field), and the one that is starting now.
 *
 *   git show origin/main:steering/config.json | node scripts/steer-resolve.mjs --session
 *   node scripts/steer-resolve.mjs steering/config.json --session --now 2026-12-12T02:07:00+01:00
 *   node scripts/steer-resolve.mjs steering/config.json --session --field max_tasks
 *   node scripts/steer-resolve.mjs steering/config.json --upcoming
 *   node scripts/steer-resolve.mjs session.json --task-model lore-writer --labels role:lore,model:fable
 *
 * `--session` prints the session whose start is at most 20 minutes before now, as JSON, or
 * `{"session": null, "reason": "…"}`. `--field` prints one of its fields (a string or number as
 * it is, anything else as JSON; `null` when there is no session). `--upcoming` prints the next
 * seven days' sessions. `--task-model <role>` reads a session as `--session` printed it and
 * prints the model one task runs on (`default`: no override). It never throws on a bad config: a config that does not parse or does not
 * validate has no sessions at all, and the reason says why.
 *
 * Everyone who needs the schedule asks `occurrences()`: the steering app's calendar and its
 * scheduler, the producer (through `--session`) and the PixelLab budget hook. A session's id is
 * its scheduled start in the config's time zone, `YYYY-MM-DD-HHMM`; it names the branch
 * `claude/session-<id>` and the report `docs/reports/<id>.md`. A time that does not exist on a
 * day (the spring change) runs at the next valid minute; a time that happens twice (the autumn
 * change) runs the first time only. Its length is its `wall_minutes`.
 *
 * A session's numbers: the entry's own (`max_tasks`, `wall_minutes`, `pixellab_cap`, `roles`),
 * else its preset's; then `roles_disabled` is taken out of `roles`. Hard ceilings from the
 * environment clamp the result last: HARD_MAX_TASKS, HARD_WALL_MINUTES, PIXELLAB_HARD_NIGHT_MAX
 * (upper bounds) and PIXELLAB_HARD_FLOOR (a lower bound on the floor). An unset ceiling does not
 * clamp; one that is set but not a whole number clamps to 0.
 *
 * A session's models: `models` in the config names the `allowed` model names and the standing
 * choice per role (`roles`); a session entry may carry a `models` map of its own. Keys are
 * `producer` and the role names; `default` at any level means that level makes no choice. For a
 * role the order is: the session's own entry, else the standing choice, else `default` (what
 * the agent's own file says; for the producer, the default scheduled task). One task can ask
 * for a model with a `model:<name>` label on its issue, which wins (`taskModel`).
 *
 * Self-contained on purpose (no imports but node: built-ins): the PixelLab budget hook loads
 * this file from origin/main, so a session's branch cannot change how its own cap is read.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const SCHEMA = 'steer-config/v2';

/** The role agents in .claude/agents/ a preset may name. */
export const ROLES = [
  'lead-dev',
  'game-designer',
  'lore-writer',
  'art-director',
  'ops',
  'reviewer',
];

/** Who a model can be chosen for: the producer itself, then the role agents. */
export const MODEL_KEYS = ['producer', ...ROLES];
/** No choice at this level: what the agent's own file says (the producer: the default task). */
export const DEFAULT_MODEL = 'default';
/** A task's issue asks for a model with this label prefix: `model:fable`. */
export const MODEL_LABEL_PREFIX = 'model:';

/** The days of a week, as the config names them (Monday first). */
export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

/** `sessionFor`: a session counts as starting now for this long after its start. */
export const START_WINDOW_MINUTES = 20;
/** `sessions.max_unreviewed` when the config does not set it. */
export const DEFAULT_MAX_UNREVIEWED = 7;
/** A session's branch is this plus its id. */
export const BRANCH_PREFIX = 'claude/session-';
/** A session's id: its scheduled start in the config's time zone. */
export const ID_RE = /^(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})$/;

const NUMBERS = ['max_tasks', 'wall_minutes', 'pixellab_cap'];
const MINUTE = 60_000;
const DAY = 86_400_000;

const isCount = (v) => Number.isInteger(v) && v >= 0;
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const pad = (n, width = 2) => String(n).padStart(width, '0');

// --- time ------------------------------------------------------------------------------------
// A "wall" time is a local date and time written as if it were UTC (Date.UTC of its parts), so
// local times can be compared and stepped without a time zone; `instantOf` turns one into a
// real instant.

const formatters = new Map();

/** The local wall time of an instant (ms) in a zone. */
function wallOf(zone, ms) {
  let format = formatters.get(zone);
  if (format === undefined) {
    format = new Intl.DateTimeFormat('en-CA', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(zone, format);
  }
  const p = {};
  for (const part of format.formatToParts(new Date(ms))) p[part.type] = Number(part.value);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
}

const offsetAt = (zone, ms) => wallOf(zone, ms) - Math.floor(ms / 1000) * 1000;

/**
 * The instant (ms) of a wall time in a zone. A time the day skips (clocks forward) is the next
 * valid minute, the change itself; a time the day has twice (clocks back) is the first.
 */
export function instantOf(zone, wall) {
  const before = offsetAt(zone, wall - DAY);
  const after = offsetAt(zone, wall + DAY);
  const hits = [wall - before, wall - after].filter((t) => wallOf(zone, t) === wall);
  if (hits.length > 0) return Math.min(...hits);
  // No such local time: find the minute the offset changes.
  let lo = wall - before - DAY;
  let hi = wall - before;
  while (hi - lo > MINUTE) {
    const mid = lo + Math.floor((hi - lo) / 2 / MINUTE) * MINUTE;
    if (offsetAt(zone, mid) === before) lo = mid;
    else hi = mid;
  }
  return hi;
}

/** The local date and time of an instant in a zone: `{ date, at, day, wall }`. */
export function localTime(zone, instant) {
  const wall = wallOf(zone, instant instanceof Date ? instant.getTime() : instant);
  const d = new Date(wall);
  return {
    date: `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
    at: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`,
    day: DAYS[(d.getUTCDay() + 6) % 7],
    wall,
  };
}

/** The wall time of a local date and time (`YYYY-MM-DD`, `HH:MM`), or NaN. */
export function wallTime(date, at = '00:00') {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const t = /^(\d{2}):(\d{2})$/.exec(at);
  if (d === null || t === null) return NaN;
  const [y, m, day] = [Number(d[1]), Number(d[2]), Number(d[3])];
  const [h, min] = [Number(t[1]), Number(t[2])];
  const wall = Date.UTC(y, m - 1, day, h, min);
  const back = new Date(wall);
  // 2026-02-30 and 24:00 are not times.
  if (back.getUTCMonth() !== m - 1 || back.getUTCDate() !== day || h > 23 || min > 59) return NaN;
  return wall;
}

const dateOfWall = (wall) => new Date(wall).toISOString().slice(0, 10);
const dayOfWall = (wall) => DAYS[(new Date(wall).getUTCDay() + 6) % 7];

/** A session's id for a local date and time: `2026-12-10`, `14:00` → `2026-12-10-1400`. */
export function sessionId(date, at) {
  return `${date}-${at.replace(':', '')}`;
}

// --- validation ------------------------------------------------------------------------------

function rolesProblem(roles) {
  if (!Array.isArray(roles)) return 'roles is not a list';
  const unknown = roles.find((r) => !ROLES.includes(r));
  return unknown === undefined ? null : `unknown role ${JSON.stringify(unknown)}`;
}

const isAt = (v) => typeof v === 'string' && !Number.isNaN(wallTime('2001-01-01', v));
const isDate = (v) => typeof v === 'string' && !Number.isNaN(wallTime(v));

/** The model names a config allows: `models.allowed`, or only `default` without one. */
export function allowedModels(config) {
  const allowed = isObject(config) && isObject(config.models) ? config.models.allowed : undefined;
  return Array.isArray(allowed) ? allowed : [DEFAULT_MODEL];
}

/** What is wrong with a map of models (`producer` or a role → an allowed name), or null. */
function modelsProblem(models, allowed) {
  if (!isObject(models)) return 'models is not an object';
  for (const [key, name] of Object.entries(models)) {
    if (!MODEL_KEYS.includes(key)) return `models: unknown role ${JSON.stringify(key)}`;
    if (!allowed.includes(name)) {
      return `models: ${key} asks for ${JSON.stringify(name)}, which is not in models.allowed`;
    }
  }
  return null;
}

/** What is wrong with an entry's own numbers, roles and models, or null. */
function ownProblem(entry, allowed) {
  for (const key of NUMBERS) {
    if (entry[key] !== undefined && !isCount(entry[key])) return `${key} is not a whole number ≥ 0`;
  }
  if (entry.roles !== undefined) {
    const bad = rolesProblem(entry.roles);
    if (bad) return bad;
  }
  return entry.models === undefined ? null : modelsProblem(entry.models, allowed);
}

/** Why a parsed config cannot be used, or null. */
function problem(config) {
  if (!isObject(config)) return 'the config is not a JSON object';
  if (config.schema !== SCHEMA)
    return `schema is ${JSON.stringify(config.schema)}, not "${SCHEMA}"`;
  if (typeof config.timezone !== 'string') return 'timezone is missing';
  try {
    new Intl.DateTimeFormat('en', { timeZone: config.timezone });
  } catch {
    return `timezone ${JSON.stringify(config.timezone)} is not a time zone`;
  }
  if (!isObject(config.presets)) return 'presets is missing';
  for (const [name, preset] of Object.entries(config.presets)) {
    if (!isObject(preset)) return `preset "${name}" is not an object`;
    for (const key of NUMBERS) {
      if (!isCount(preset[key])) return `preset "${name}": ${key} is not a whole number ≥ 0`;
    }
    const bad = rolesProblem(preset.roles);
    if (bad) return `preset "${name}": ${bad}`;
  }
  const known = (name) => typeof name === 'string' && Object.hasOwn(config.presets, name);

  if (config.models !== undefined) {
    const models = config.models;
    if (!isObject(models)) return 'models is not an object';
    if (
      !Array.isArray(models.allowed) ||
      !models.allowed.every((n) => typeof n === 'string' && /^[a-z0-9][a-z0-9.-]{0,39}$/.test(n))
    ) {
      return 'models.allowed is not a list of model names (a-z, 0-9, ., -)';
    }
    if (!models.allowed.includes(DEFAULT_MODEL)) return 'models.allowed does not name "default"';
    if (models.roles !== undefined) {
      const bad = modelsProblem(models.roles, models.allowed);
      if (bad) return bad.replace(/^models/, 'models.roles');
    }
  }
  const allowed = allowedModels(config);

  const sessions = config.sessions;
  if (!isObject(sessions)) return 'sessions is missing';
  for (const key of ['repeating', 'once', 'changed']) {
    if (sessions[key] !== undefined && !Array.isArray(sessions[key])) {
      return `sessions.${key} is not a list`;
    }
  }
  const repeating = new Map();
  for (const [i, r] of (sessions.repeating ?? []).entries()) {
    const where = `sessions.repeating[${i}]`;
    if (!isObject(r)) return `${where} is not an object`;
    if (typeof r.id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(r.id)) {
      return `${where}.id is not a short name (a-z, 0-9, -)`;
    }
    if (repeating.has(r.id)) return `${where}: the id "${r.id}" is used twice`;
    if (!DAYS.includes(r.day)) return `${where}: unknown day ${JSON.stringify(r.day)}`;
    if (!isAt(r.at)) return `${where}.at is not a time (HH:MM)`;
    if (!known(r.preset)) return `${where}: unknown preset ${JSON.stringify(r.preset)}`;
    const bad = ownProblem(r, allowed);
    if (bad) return `${where}: ${bad}`;
    repeating.set(r.id, r);
  }
  for (const [i, o] of (sessions.once ?? []).entries()) {
    const where = `sessions.once[${i}]`;
    if (!isObject(o)) return `${where} is not an object`;
    if (!isDate(o.date)) return `${where}.date is not a date (YYYY-MM-DD)`;
    if (!isAt(o.at)) return `${where}.at is not a time (HH:MM)`;
    if (!known(o.preset)) return `${where}: unknown preset ${JSON.stringify(o.preset)}`;
    const bad = ownProblem(o, allowed);
    if (bad) return `${where}: ${bad}`;
  }
  const changed = new Set();
  for (const [i, c] of (sessions.changed ?? []).entries()) {
    const where = `sessions.changed[${i}]`;
    if (!isObject(c)) return `${where} is not an object`;
    const of = repeating.get(c.repeating);
    if (of === undefined) {
      return `${where}: there is no repeating session ${JSON.stringify(c.repeating)}`;
    }
    if (!isDate(c.date)) return `${where}.date is not a date (YYYY-MM-DD)`;
    if (dayOfWall(wallTime(c.date)) !== of.day) {
      return `${where}: ${c.date} is not a ${of.day}, the day of "${of.id}"`;
    }
    const key = `${c.repeating} ${c.date}`;
    if (changed.has(key)) return `${where}: "${c.repeating}" on ${c.date} is changed twice`;
    changed.add(key);
    if (c.skip !== undefined && typeof c.skip !== 'boolean') {
      return `${where}.skip is not true or false`;
    }
    if (c.at !== undefined && !isAt(c.at)) return `${where}.at is not a time (HH:MM)`;
    if (c.preset !== undefined && !known(c.preset)) {
      return `${where}: unknown preset ${JSON.stringify(c.preset)}`;
    }
    const bad = ownProblem(c, allowed);
    if (bad) return `${where}: ${bad}`;
  }
  if (
    sessions.max_unreviewed !== undefined &&
    !(Number.isInteger(sessions.max_unreviewed) && sessions.max_unreviewed >= 1)
  ) {
    return 'sessions.max_unreviewed is not a whole number ≥ 1';
  }

  if (config.roles_disabled !== undefined) {
    const bad = rolesProblem(config.roles_disabled);
    if (bad) return `roles_disabled: ${bad}`;
  }
  if (config.pins !== undefined) {
    if (!Array.isArray(config.pins) || !config.pins.every((n) => Number.isInteger(n) && n > 0)) {
      return 'pins is not a list of issue numbers';
    }
  }
  if (!isObject(config.pixellab) || !isCount(config.pixellab.floor)) {
    return 'pixellab.floor is not a whole number ≥ 0';
  }
  const anchor = config.pixellab.billing_anchor_day;
  if (anchor !== undefined && !(Number.isInteger(anchor) && anchor >= 1 && anchor <= 31)) {
    return 'pixellab.billing_anchor_day is not a day of the month';
  }
  if (config.usage_week !== undefined) {
    const week = config.usage_week;
    if (!isObject(week) || !DAYS.includes(week.resets_day) || !isAt(week.resets_at)) {
      return 'usage_week needs resets_day (mon … sun) and resets_at (HH:MM)';
    }
  }
  return overlap(config);
}

/**
 * Two sessions that overlap, as a sentence, or null. A session's length is its `wall_minutes`
 * (before any hard ceiling); the check is on local times, on every day near a dated entry and on
 * a plain fortnight for the repeating pattern alone.
 */
function overlap(config) {
  const days = new Set();
  const near = (wall) => {
    const day = Math.floor(wall / DAY);
    for (let d = day - 8; d <= day + 8; d++) days.add(d);
  };
  for (const entry of [...(config.sessions.once ?? []), ...(config.sessions.changed ?? [])]) {
    near(wallTime(entry.date));
  }
  // 2001-01-01 was a Monday: two plain weeks.
  for (let d = 0; d < 15; d++) days.add(Math.floor(Date.UTC(2001, 0, 1) / DAY) + d);

  const all = [];
  for (const day of [...days].sort((a, b) => a - b)) all.push(...sessionsOn(config, day, {}));
  all.sort((a, b) => a.wall - b.wall);
  for (let i = 0; i < all.length; i++) {
    const a = all[i];
    const end = a.wall + Math.max(a.wall_minutes, 1) * MINUTE;
    for (let j = i + 1; j < all.length && all[j].wall < end; j++) {
      return `two sessions overlap: ${a.id} (${a.wall_minutes} minutes) and ${all[j].id}`;
    }
  }
  return null;
}

/**
 * A config's text, checked: `{ config, error }`, one of them null. The only way in: nothing
 * below is ever given a config this refused.
 * @param {string | null} text the config file's content, or null when it could not be read
 */
export function load(text) {
  if (typeof text !== 'string') return { config: null, error: 'no config could be read' };
  let config;
  try {
    config = JSON.parse(text);
  } catch (err) {
    return {
      config: null,
      error: `the config does not parse: ${err instanceof Error ? err.message : err}`,
    };
  }
  const error = problem(config);
  return error === null ? { config, error: null } : { config: null, error };
}

/** Why a config's text has no sessions, or null when it is valid. */
export function validate(text) {
  return load(text).error;
}

// --- the sessions ----------------------------------------------------------------------------

/** A hard ceiling from the environment: undefined when unset, 0 when set but not a whole number. */
function ceiling(env, name) {
  const raw = env[name];
  if (raw === undefined || raw.trim() === '') return undefined;
  return /^\d+$/.test(raw.trim()) ? Number(raw.trim()) : 0;
}

/** Applies the environment's hard ceilings to a session's numbers (in place) and returns it. */
function clamp(out, env) {
  const upper = [
    ['max_tasks', 'HARD_MAX_TASKS'],
    ['wall_minutes', 'HARD_WALL_MINUTES'],
    ['pixellab_cap', 'PIXELLAB_HARD_NIGHT_MAX'],
  ];
  for (const [key, name] of upper) {
    const max = ceiling(env, name);
    if (max !== undefined && out[key] > max) out[key] = max;
  }
  const floor = ceiling(env, 'PIXELLAB_HARD_FLOOR');
  if (floor !== undefined && out.pixellab_floor < floor) out.pixellab_floor = floor;
  return out;
}

/** The sessions of one local day (a day number: wall time / 24 h) of a valid config. */
function sessionsOn(config, day, env, skipped = false) {
  const wall0 = day * DAY;
  const date = dateOfWall(wall0);
  const weekday = dayOfWall(wall0);
  const disabled = config.roles_disabled ?? [];
  const standing = config.models?.roles ?? {};
  const out = [];

  const make = (at, presetName, own, extra) => {
    const preset = config.presets[presetName];
    const session = {
      id: sessionId(date, at),
      date,
      at,
      day: weekday,
      wall: wallTime(date, at),
      preset: presetName,
      ...extra,
      max_tasks: own.max_tasks ?? preset.max_tasks,
      wall_minutes: own.wall_minutes ?? preset.wall_minutes,
      pixellab_cap: own.pixellab_cap ?? preset.pixellab_cap,
      pixellab_floor: config.pixellab.floor,
      roles: (own.roles ?? preset.roles).filter((r) => !disabled.includes(r)),
      pins: [...(config.pins ?? [])],
      models: {},
      models_own: {},
      models_allowed: [...allowedModels(config)],
    };
    for (const key of MODEL_KEYS) {
      const mine = own.models?.[key] ?? DEFAULT_MODEL;
      if (mine !== DEFAULT_MODEL) session.models_own[key] = mine;
      session.models[key] = mine !== DEFAULT_MODEL ? mine : (standing[key] ?? DEFAULT_MODEL);
    }
    out.push(clamp(session, env));
  };

  for (const r of config.sessions.repeating ?? []) {
    if (r.day !== weekday) continue;
    const c = (config.sessions.changed ?? []).find((x) => x.repeating === r.id && x.date === date);
    if (c?.skip === true) {
      if (skipped) make(r.at, r.preset, r, { repeats: true, repeating: r.id, skip: true });
      continue;
    }
    const own = { ...r, ...(c ?? {}) };
    // One occurrence's models are laid over the repeating entry's, role by role.
    if (r.models !== undefined || c?.models !== undefined) {
      own.models = { ...(r.models ?? {}), ...(c?.models ?? {}) };
    }
    make(c?.at ?? r.at, c?.preset ?? r.preset, own, {
      repeats: true,
      repeating: r.id,
      ...(c === undefined ? {} : { changed: true }),
    });
  }
  for (const o of config.sessions.once ?? []) {
    if (o.date === date) make(o.at, o.preset, o, { repeats: false });
  }
  return out;
}

/** A config's text or the object `load` gave: the checked config, or null. */
function checked(config) {
  if (typeof config === 'string' || config === null) return load(config).config;
  return problem(config) === null ? config : null;
}

/**
 * Every session that starts at or after `from` and before `to`, oldest first: its `id`, `start`
 * and `end` (ISO instants), local `date`, `at` and `day`, `preset`, whether it `repeats` (and
 * which `repeating` entry it is, and whether that one occurrence was `changed`), and its resolved
 * `max_tasks`, `wall_minutes`, `pixellab_cap`, `pixellab_floor`, `roles`, `pins`, `branch` and
 * `report`; and its `models` (the model for the producer and for every role, `default` where
 * nothing is chosen), `models_own` (only what the session's own entry chooses) and
 * `models_allowed`. A config that does not validate has none.
 * @param {string | object | null} config the config's text, or the object `load` returned
 * @param {Date} from
 * @param {Date} to
 * @param {{ env?: Record<string, string | undefined>, skipped?: boolean }} [options]
 *   `skipped`: also list the occurrences a `changed` entry skips, marked `skip: true`.
 */
export function occurrences(config, from, to, { env = process.env, skipped = false } = {}) {
  const valid = checked(config);
  if (valid === null) return [];
  const zone = valid.timezone;
  const first = Math.floor(wallOf(zone, from.getTime()) / DAY) - 1;
  const last = Math.floor(wallOf(zone, to.getTime()) / DAY) + 1;
  const out = [];
  for (let day = first; day <= last; day++) {
    for (const s of sessionsOn(valid, day, env, skipped)) {
      const start = instantOf(zone, s.wall);
      if (start < from.getTime() || start >= to.getTime()) continue;
      const rest = { ...s };
      delete rest.wall;
      out.push({
        ...rest,
        start: new Date(start).toISOString(),
        end: new Date(start + s.wall_minutes * MINUTE).toISOString(),
        branch: `${BRANCH_PREFIX}${s.id}`,
        report: `docs/reports/${s.id}.md`,
      });
    }
  }
  return out.sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
}

/**
 * The session that is starting now: the one whose start is at most 20 minutes before `now`
 * (the newest, should two be that close). `{ session }`, or `{ session: null, reason }`.
 */
export function sessionFor(config, now, { env = process.env } = {}) {
  const { config: valid, error } =
    typeof config === 'string' || config === null
      ? load(config)
      : { config: checked(config), error: problem(config) };
  if (valid === null) {
    return { session: null, reason: `steering/config.json has no sessions: ${error}` };
  }
  const from = new Date(now.getTime() - START_WINDOW_MINUTES * MINUTE);
  const session = occurrences(valid, from, new Date(now.getTime() + 1), { env }).at(-1);
  if (session !== undefined) return { session };
  return {
    session: null,
    reason: `no session starts within the ${START_WINDOW_MINUTES} minutes before ${now.toISOString()}`,
  };
}

/**
 * The session with this id, as the config has it now, or null. For a run that knows which
 * session it is (the budget hook, hours after the start).
 */
export function sessionById(config, id, { env = process.env } = {}) {
  const m = ID_RE.exec(typeof id === 'string' ? id : '');
  const valid = checked(config);
  if (m === null || valid === null) return null;
  const wall = wallTime(`${m[1]}-${m[2]}-${m[3]}`, `${m[4]}:${m[5]}`);
  if (Number.isNaN(wall)) return null;
  const around = instantOf(valid.timezone, wall);
  return (
    occurrences(valid, new Date(around - DAY), new Date(around + DAY), { env }).find(
      (s) => s.id === id,
    ) ?? null
  );
}

/**
 * The model one task runs on: the one its issue asks for with a `model:<name>` label (exactly
 * one such label, its name in the session's `models_allowed`), else the session's model for the
 * role. `default` means no override: the agent's own file decides.
 * @param {{ models?: Record<string, string>, models_allowed?: string[] } | null} session
 * @param {string} role `producer` or a role agent's name
 * @param {readonly string[]} [labels] the issue's labels
 */
export function taskModel(session, role, labels = []) {
  const allowed = session?.models_allowed ?? [DEFAULT_MODEL];
  const asked = labels
    .filter((l) => typeof l === 'string' && l.startsWith(MODEL_LABEL_PREFIX))
    .map((l) => l.slice(MODEL_LABEL_PREFIX.length));
  if (asked.length === 1 && asked[0] !== DEFAULT_MODEL && allowed.includes(asked[0])) {
    return asked[0];
  }
  return session?.models?.[role] ?? DEFAULT_MODEL;
}

// --- the command line ------------------------------------------------------------------------

function main(argv) {
  let path;
  let nowArg;
  let field;
  let upcoming = false;
  let role;
  let labels = '';
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--now') nowArg = argv[++i];
    else if (arg === '--field') field = argv[++i];
    else if (arg === '--upcoming') upcoming = true;
    else if (arg === '--task-model') role = argv[++i];
    else if (arg === '--labels') labels = argv[++i] ?? '';
    else if (arg === '--session') continue;
    else path = arg;
  }
  let text = null;
  try {
    text = readFileSync(path === undefined || path === '-' ? 0 : path, 'utf8');
  } catch {
    // load() reports a missing config as its error.
  }
  if (role !== undefined) {
    // The file is a session as `--session` printed it (the producer's session.json).
    let session = null;
    try {
      session = JSON.parse(text ?? '');
    } catch {
      // No session: no choice.
    }
    const list = labels.split(',').map((l) => l.trim());
    console.log(taskModel(isObject(session) ? session : null, role, list));
    return;
  }
  let now = new Date();
  if (nowArg !== undefined) {
    now = new Date(nowArg);
    if (Number.isNaN(now.getTime())) {
      console.error(`steer-resolve: --now ${JSON.stringify(nowArg)} is not a time`);
      process.exit(2);
    }
  }
  if (upcoming) {
    const error = validate(text);
    const sessions = occurrences(text, now, new Date(now.getTime() + 7 * DAY));
    console.log(JSON.stringify(error === null ? { sessions } : { sessions, error }, null, 2));
    return;
  }
  const found = sessionFor(text, now);
  if (field === undefined) {
    console.log(JSON.stringify(found.session ?? found, null, 2));
    return;
  }
  const value = found.session === null ? found[field] : found.session[field];
  console.log(
    typeof value === 'string' || typeof value === 'number'
      ? String(value)
      : JSON.stringify(value ?? null),
  );
}

// Run as a script, not when imported (the hook imports it from a data: URL), nor when bundled
// into the steering server (dist/server/main.js is then both this module and argv[1]).
if (
  import.meta.url.startsWith('file:') &&
  fileURLToPath(import.meta.url) === process.argv[1] &&
  /steer-resolve\.mjs$/.test(process.argv[1])
) {
  main(process.argv.slice(2));
}
