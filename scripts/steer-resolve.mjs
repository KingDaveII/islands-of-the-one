#!/usr/bin/env node
/**
 * Tonight's settings for the nightly producer, from the load dial in steering/config.json
 * (steering/README.md explains every field).
 *
 *   git show origin/main:steering/config.json | node scripts/steer-resolve.mjs
 *   node scripts/steer-resolve.mjs steering/config.json --now 2026-12-12T02:07:00+01:00
 *   node scripts/steer-resolve.mjs steering/config.json --field max_tasks
 *
 * Prints the resolved settings as JSON, or one field (a string or number as it is, anything
 * else as JSON). It never throws on a bad config: a config that does not parse, has a wrong
 * `schema` or names an unknown preset resolves to the `light` fallback below with
 * `pixellab_night_cap` 0 and an `error` saying why.
 *
 * The night's key is the Europe/Berlin date of the start time minus 6 hours, so 02:07 on a
 * Saturday belongs to Friday night. Precedence: `skip_tonight`, then the newest unexpired
 * override for tonight (later in the list is newer), then the weekday profile, then `normal`;
 * then `roles_disabled` is taken out of `roles`. Hard ceilings from the environment clamp the
 * result last: HARD_MAX_TASKS, HARD_WALL_MINUTES, PIXELLAB_HARD_NIGHT_MAX (upper bounds) and
 * PIXELLAB_HARD_FLOOR (a lower bound on the floor). An unset ceiling does not clamp; one that is
 * set but not a whole number clamps to 0.
 *
 * Self-contained on purpose (no imports but node: built-ins): the PixelLab budget hook loads
 * this file from origin/main, so a night's branch cannot change how its own cap is read.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const SCHEMA = 'steer-config/v1';

/** The role agents in .claude/agents/ a preset may name. */
export const ROLES = [
  'lead-dev',
  'game-designer',
  'lore-writer',
  'art-director',
  'ops',
  'reviewer',
];

/** Used when the config cannot be trusted: a small night and no PixelLab spend. */
export const FALLBACK = {
  preset: 'light',
  max_tasks: 2,
  wall_minutes: 60,
  pixellab_night_cap: 0,
  pixellab_floor: 100,
  roles: ['lead-dev', 'reviewer'],
};

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const NUMBERS = ['max_tasks', 'wall_minutes', 'pixellab_night_cap'];
const SIX_HOURS = 6 * 60 * 60 * 1000;

const berlinDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Berlin',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** The night a start time belongs to: the Europe/Berlin date of (start − 6 h), as YYYY-MM-DD. */
export function nightKey(now) {
  return berlinDate.format(new Date(now.getTime() - SIX_HOURS));
}

/** The weekday (`mon` … `sun`) of a night key. */
export function weekdayOf(night) {
  const [y, m, d] = night.split('-').map(Number);
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

const isCount = (v) => Number.isInteger(v) && v >= 0;
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Why a parsed config cannot be used, or null. */
function problem(config) {
  if (!isObject(config)) return 'the config is not a JSON object';
  if (config.schema !== SCHEMA)
    return `schema is ${JSON.stringify(config.schema)}, not "${SCHEMA}"`;
  if (!isObject(config.presets)) return 'presets is missing';
  for (const [name, preset] of Object.entries(config.presets)) {
    if (!isObject(preset)) return `preset "${name}" is not an object`;
    for (const key of NUMBERS) {
      if (!isCount(preset[key])) return `preset "${name}": ${key} is not a whole number ≥ 0`;
    }
    const bad = rolesProblem(preset.roles);
    if (bad) return `preset "${name}": ${bad}`;
  }
  const known = (name) => Object.hasOwn(config.presets, name);
  if (config.weekday_profile !== undefined) {
    if (!isObject(config.weekday_profile)) return 'weekday_profile is not an object';
    for (const [day, name] of Object.entries(config.weekday_profile)) {
      if (!WEEKDAYS.includes(day)) return `weekday_profile: unknown day "${day}"`;
      if (!known(name)) return `weekday_profile.${day}: unknown preset ${JSON.stringify(name)}`;
    }
  }
  if (!known('normal')) return 'there is no "normal" preset';
  if (config.overrides !== undefined && !Array.isArray(config.overrides)) {
    return 'overrides is not a list';
  }
  for (const [i, o] of (config.overrides ?? []).entries()) {
    if (!isObject(o)) return `overrides[${i}] is not an object`;
    if (typeof o.night !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.night)) {
      return `overrides[${i}].night is not a date (YYYY-MM-DD)`;
    }
    if (typeof o.expires !== 'string' || Number.isNaN(Date.parse(o.expires))) {
      return `overrides[${i}].expires is not a time`;
    }
    if (o.preset !== undefined && !known(o.preset)) {
      return `overrides[${i}]: unknown preset ${JSON.stringify(o.preset)}`;
    }
    for (const key of NUMBERS) {
      if (o[key] !== undefined && !isCount(o[key])) {
        return `overrides[${i}].${key} is not a whole number ≥ 0`;
      }
    }
    if (o.roles !== undefined) {
      const bad = rolesProblem(o.roles);
      if (bad) return `overrides[${i}]: ${bad}`;
    }
  }
  if (config.skip_tonight !== undefined && typeof config.skip_tonight !== 'boolean') {
    return 'skip_tonight is not true or false';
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
  return null;
}

function rolesProblem(roles) {
  if (!Array.isArray(roles)) return 'roles is not a list';
  const unknown = roles.find((r) => !ROLES.includes(r));
  return unknown === undefined ? null : `unknown role ${JSON.stringify(unknown)}`;
}

/** A hard ceiling from the environment: undefined when unset, 0 when set but not a whole number. */
function ceiling(env, name) {
  const raw = env[name];
  if (raw === undefined || raw.trim() === '') return undefined;
  return /^\d+$/.test(raw.trim()) ? Number(raw.trim()) : 0;
}

/** Applies the environment's hard ceilings to resolved settings (in place) and returns them. */
function clamp(out, env) {
  const upper = [
    ['max_tasks', 'HARD_MAX_TASKS'],
    ['wall_minutes', 'HARD_WALL_MINUTES'],
    ['pixellab_night_cap', 'PIXELLAB_HARD_NIGHT_MAX'],
  ];
  for (const [key, name] of upper) {
    const max = ceiling(env, name);
    if (max !== undefined && out[key] > max) out[key] = max;
  }
  const floor = ceiling(env, 'PIXELLAB_HARD_FLOOR');
  if (floor !== undefined && out.pixellab_floor < floor) out.pixellab_floor = floor;
  return out;
}

/**
 * Tonight's settings from a config's text.
 * @param {string | null} text the config file's content, or null when it could not be read
 * @param {{ now?: Date, env?: Record<string, string | undefined> }} [options]
 */
export function resolve(text, { now = new Date(), env = process.env } = {}) {
  const night = nightKey(now);
  const weekday = weekdayOf(night);
  const base = { night, weekday };

  if (typeof text !== 'string') return fallback(base, 'no config could be read', env);
  let config;
  try {
    config = JSON.parse(text);
  } catch (err) {
    return fallback(
      base,
      `the config does not parse: ${err instanceof Error ? err.message : err}`,
      env,
    );
  }
  const why = problem(config);
  if (why) return fallback(base, why, env);

  const floor = config.pixellab.floor;
  const pins = config.pins ?? [];
  if (config.skip_tonight === true) {
    return clamp(
      {
        ...base,
        source: 'skip_tonight',
        preset: 'off',
        skip: true,
        max_tasks: 0,
        wall_minutes: 0,
        pixellab_night_cap: 0,
        pixellab_floor: floor,
        roles: [],
        pins,
      },
      env,
    );
  }

  const live = (config.overrides ?? []).filter(
    (o) => o.night === night && Date.parse(o.expires) > now.getTime(),
  );
  const override = live.at(-1);
  const profiled = config.weekday_profile?.[weekday];
  const presetName = override?.preset ?? profiled ?? 'normal';
  const preset = config.presets[presetName];
  const source = override ? 'override' : profiled ? 'weekday_profile' : 'default';

  const out = {
    ...base,
    source,
    preset: presetName,
    skip: false,
    max_tasks: override?.max_tasks ?? preset.max_tasks,
    wall_minutes: override?.wall_minutes ?? preset.wall_minutes,
    pixellab_night_cap: override?.pixellab_night_cap ?? preset.pixellab_night_cap,
    pixellab_floor: floor,
    roles: [...(override?.roles ?? preset.roles)],
    pins,
  };
  const disabled = config.roles_disabled ?? [];
  out.roles = out.roles.filter((r) => !disabled.includes(r));
  if (override?.note !== undefined) out.note = String(override.note);
  return clamp(out, env);
}

function fallback(base, error, env) {
  return clamp(
    {
      ...base,
      source: 'fallback',
      skip: false,
      ...FALLBACK,
      roles: [...FALLBACK.roles],
      pins: [],
      error,
    },
    env,
  );
}

function main(argv) {
  let path;
  let nowArg;
  let field;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--now') nowArg = argv[++i];
    else if (arg === '--field') field = argv[++i];
    else path = arg;
  }
  let text = null;
  try {
    text = readFileSync(path === undefined || path === '-' ? 0 : path, 'utf8');
  } catch {
    // resolve() reports a missing config as its error.
  }
  let now = new Date();
  if (nowArg !== undefined) {
    now = new Date(nowArg);
    if (Number.isNaN(now.getTime())) {
      console.error(`steer-resolve: --now ${JSON.stringify(nowArg)} is not a time`);
      process.exit(2);
    }
  }
  const out = resolve(text, { now });
  if (field === undefined) {
    console.log(JSON.stringify(out, null, 2));
    return;
  }
  const value = out[field];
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
