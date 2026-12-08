/**
 * Changing steering/config.json, without I/O so the tests can pin every rule: the edits the
 * Nights tab and the Board make, each a pure function from (config, edit, now) to config; the
 * resolver's own validation (a config it would reject is never written); the file's formatting;
 * and the pending change's pull request (its title, its description and the edits kept in it,
 * so the one pending change can be rebuilt from current main plus all its edits).
 *
 * The write path that uses these is pending.ts; github.ts refuses any other file or branch.
 */
// The producer's own resolver, never a copy of it.
import { ROLES, resolve as resolveNight } from '../../../../scripts/steer-resolve.mjs';
import { AGENTS, type ChangeRow, type NightSettings, type SteerEdit } from '../shared/types.js';

export const CONFIG_PATH = 'steering/config.json';
/** The pending change's branch: `steer/config-<UTC timestamp>`. */
export const BRANCH_PREFIX = 'steer/config-';
export const BASE_BRANCH = 'main';
export const MAX_FLOOR = 100_000;
const MAX_ISSUE = 999_999_999;

type Json = Record<string, unknown>;

/** A config the resolver refuses: never written. */
export class ConfigInvalid extends Error {
  constructor(readonly reason: string) {
    super(`steering/config.json would be refused by the resolver: ${reason}`);
    this.name = 'ConfigInvalid';
  }
}

// The client's list must be the resolver's: a role it does not know would break the night.
if (JSON.stringify(AGENTS) !== JSON.stringify(ROLES)) {
  throw new Error('src/shared/types.ts AGENTS is not scripts/steer-resolve.mjs ROLES');
}

const isObject = (v: unknown): v is Json =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Tonight's settings for a config's text, by the resolver, without the environment's ceilings. */
export function resolveText(text: string | null, now: Date): NightSettings {
  return resolveNight(text, { now, env: {} }) as NightSettings;
}

/** The resolver's verdict on a config's text: why it would refuse it, or null. */
export function validate(text: string, now: Date): string | null {
  const out = resolveText(text, now);
  return out.error ?? null;
}

/** The config as an object, if the resolver accepts it; else ConfigInvalid. */
export function parseConfig(text: string, now: Date): Json {
  const why = validate(text, now);
  if (why !== null) throw new ConfigInvalid(why);
  return JSON.parse(text) as Json;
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
      return (
        keys === 'kind,value' &&
        Number.isInteger(v.value) &&
        (v.value as number) >= 0 &&
        (v.value as number) <= MAX_FLOOR
      );
    default:
      return false;
  }
}

const list = (v: unknown): unknown[] => (Array.isArray(v) ? [...(v as unknown[])] : []);

/** One edit, as a new config (the input is not changed). */
export function applyEdit(config: Json, edit: SteerEdit): Json {
  const out = structuredClone(config);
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
  }
  return out;
}

/** Overrides whose `expires` has passed, dropped (whenever the app writes the file). */
export function dropExpired(config: Json, now: Date): Json {
  if (!Array.isArray(config.overrides)) return config;
  const out = structuredClone(config);
  out.overrides = (config.overrides as unknown[]).filter(
    (o) =>
      !(isObject(o) && typeof o.expires === 'string' && Date.parse(o.expires) <= now.getTime()),
  );
  return out;
}

/** The config the app would write: expired overrides dropped, then each edit in order. */
export function applyEdits(config: Json, edits: readonly SteerEdit[], now: Date): Json {
  return edits.reduce(applyEdit, dropExpired(config, now));
}

/** Edits on the same thing replace each other: a role, a pin, the floor. */
export function editKey(edit: SteerEdit): string {
  switch (edit.kind) {
    case 'pause-role':
    case 'resume-role':
      return `role:${edit.role}`;
    case 'pin':
    case 'unpin':
      return `pin:${String(edit.issue)}`;
    case 'floor':
      return 'floor';
  }
}

/** The pending edits plus new ones: a later edit on the same thing replaces the earlier. */
export function mergeEdits(
  earlier: readonly SteerEdit[],
  later: readonly SteerEdit[],
): SteerEdit[] {
  let out = [...earlier];
  for (const edit of later) {
    const key = editKey(edit);
    out = out.filter((e) => editKey(e) !== key);
    out.push(edit);
  }
  return out;
}

/** The edits that change something on this config (pausing a paused role does not). */
export function effectiveEdits(config: Json, edits: readonly SteerEdit[]): SteerEdit[] {
  const before = JSON.stringify(config);
  return edits.filter((e) => JSON.stringify(applyEdit(config, e)) !== before);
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

/** What differs between two configs, in the tab's words: old (main) → new. */
export function changeRows(before: Json, after: Json): ChangeRow[] {
  const rows: ChangeRow[] = [];
  const add = (field: string, old: string, now: string) => {
    if (old !== now) rows.push({ field, old, new: now });
  };
  add('Paused roles', names(before.roles_disabled), names(after.roles_disabled));
  add('Pins', pins(before.pins), pins(after.pins));
  add('PixelLab floor', floorOf(before), floorOf(after));
  const was = list(before.overrides).length;
  const is = list(after.overrides).length;
  if (is < was) {
    rows.push({ field: 'Expired overrides', old: String(was - is), new: 'dropped' });
  }
  return rows;
}

/** One edit in a few words: "pause ops", "pin #170", "PixelLab floor 150". */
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

/** Tonight's roles before `roles_disabled` is taken out, and as if not skipped. */
export function rolesBeforeDisabled(config: Json, now: Date): string[] {
  const text = JSON.stringify({ ...config, roles_disabled: [], skip_tonight: false });
  return resolveText(text, now).roles;
}

// --- time (Europe/Berlin) -------------------------------------------------------------------

const berlinParts = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Berlin',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function berlin(now: Date): { y: number; m: number; d: number; minutes: number } {
  const p = Object.fromEntries(berlinParts.formatToParts(now).map((x) => [x.type, x.value]));
  return {
    y: Number(p.year),
    m: Number(p.month),
    d: Number(p.day),
    minutes: Number(p.hour) * 60 + Number(p.minute),
  };
}

/** The night reads main at 02:07 Berlin time; from 01:30 a pending change may not land before. */
export function isLate(now: Date): boolean {
  const { minutes } = berlin(now);
  return minutes >= 90 && minutes < 127;
}

/** The next renewal on the anchor day (clamped to the month's length) and the days until it. */
export function renewal(
  anchorDay: number | null,
  now: Date,
): { renewsOn: string | null; daysLeft: number | null } {
  if (anchorDay === null || !Number.isInteger(anchorDay) || anchorDay < 1 || anchorDay > 31) {
    return { renewsOn: null, daysLeft: null };
  }
  const { y, m, d } = berlin(now);
  const day = (yy: number, mm: number) =>
    Math.min(anchorDay, new Date(Date.UTC(yy, mm, 0)).getUTCDate());
  let ry = y;
  let rm = m;
  if (d >= day(y, m)) {
    rm = m === 12 ? 1 : m + 1;
    ry = m === 12 ? y + 1 : y;
  }
  const rd = day(ry, rm);
  const daysLeft = Math.round((Date.UTC(ry, rm - 1, rd) - Date.UTC(y, m - 1, d)) / 86_400_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return { renewsOn: `${String(ry)}-${pad(rm)}-${pad(rd)}`, daysLeft };
}
