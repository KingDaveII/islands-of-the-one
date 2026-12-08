#!/usr/bin/env node
/**
 * The PixelLab budget: a PreToolUse hook (run by pixellab-budget.sh) on mcp__pixellab__.*.
 *
 * - A tool on FREE_TOOLS (it only reads or polls) passes at once, without a network call.
 * - Any other PixelLab tool is paid. Before it runs, the hook reads the balance from PixelLab's
 *   REST API (BALANCE_URL, the same bearer token the MCP uses) and:
 *     always:              blocks when the remaining generations are at or below the floor,
 *                          max(config pixellab.floor, PIXELLAB_HARD_FLOOR). USD credits never
 *                          count as available.
 *     only IOT_NIGHTLY=1:  blocks when the session's spend has reached its cap,
 *                          min(the session's pixellab_cap, PIXELLAB_HARD_NIGHT_MAX). Spend is
 *                          the balance at the session's first paid call minus the balance now,
 *                          kept in .claude/state/pixellab-start-<session id>.json. Every session
 *                          has its own cap; no session means a cap of 0.
 * - Which session this is: the id the producer wrote to .claude/state/session.json at its start
 *   (the output of `steer-resolve.mjs --session`), looked up again in the config on origin/main
 *   and accepted only within 24 hours of its start; without that file, the session that is
 *   starting now. The state file only names the session: its cap always comes from origin/main.
 * - The config and the resolver that reads it come from origin/main
 *   (`git show origin/main:steering/config.json`, `…:scripts/steer-resolve.mjs`), never from the
 *   working tree, so a session's branch cannot raise its own cap. If they cannot be read, the cap
 *   is 0; a config that cannot be read or parsed blocks every paid call.
 * - Fail closed: no token, no balance, no config, a parse error or a timeout (15 s) blocks.
 * - Each paid call it lets through rewrites .claude/state/pixellab-session.json (the session, the
 *   starting balance, the balance now, the spend, and every call so far) for the report and
 *   art/ledger.md. The balance is read before the call, so a call's own cost shows at the next
 *   one.
 *
 * What this is: a stop against a session overspending by accident. It can overshoot by at most
 * one call's cost (the last call that started under the cap). What it is not: proof against a
 * session that edits this hook or calls the API another way; protect-paths.sh and the guard make
 * that harder, and the plan's monthly quota with zero USD credit is the final ceiling.
 *
 * The balance endpoint, checked with a real call on 2026-12-07:
 *   GET https://api.pixellab.ai/v2/balance   Authorization: Bearer <PIXELLAB_API_TOKEN>
 *   200 {"credits":{"type":"usd","usd":0.0},
 *        "subscription":{"type":"generations","status":"active","plan":"…",
 *                        "generations":2000.0,"total":2000.0}}
 *   subscription.generations is what remains this period (a number, sent as a float);
 *   subscription.total is the period's allowance; credits.usd is ignored.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The balance endpoint; PIXELLAB_BALANCE_URL overrides it (tests point it at a local fake). */
export const BALANCE_URL = process.env.PIXELLAB_BALANCE_URL ?? 'https://api.pixellab.ai/v2/balance';

const PREFIX = 'mcp__pixellab__';
/** A session's id in .claude/state/session.json counts for this long after its start. */
const SESSION_MAX_AGE_MS = 24 * 3_600_000;
/** Seconds to wait for the balance: 15, or less with PIXELLAB_BALANCE_TIMEOUT_S (tests), never more. */
const TIMEOUT_S = Math.min(15, Math.max(1, Number(process.env.PIXELLAB_BALANCE_TIMEOUT_S) || 15));

/**
 * The PixelLab MCP tools that only read or poll, listed from the MCP on 2026-12-07. Everything
 * else (create_*, animate_*, edit_*, delete_*, the workbenches, …) counts as paid, including any
 * tool PixelLab adds later, until it is listed here.
 */
export const FREE_TOOLS = new Set([
  'get_balance',
  'get_character',
  'get_font',
  'get_image',
  'get_isometric_tile',
  'get_lip_sync',
  'get_map',
  'get_map_object',
  'get_music',
  'get_object',
  'get_portrait_character',
  'get_pro_flash_capabilities',
  'get_room',
  'get_sidescroller_tileset',
  'get_sound_effect',
  'get_tiles_pro',
  'get_topdown_tileset',
  'get_ui_asset',
  'get_vocal_animation',
  'list_characters',
  'list_images',
  'list_isometric_tiles',
  'list_jobs',
  'list_map_objects',
  'list_maps',
  'list_music',
  'list_objects',
  'list_projects',
  'list_rooms',
  'list_sidescroller_tilesets',
  'list_sound_effects',
  'list_tiles_pro',
  'list_topdown_tilesets',
  'list_ui_assets',
  'search_help',
  'search_knowledge',
  'view_map',
  'wait_for_jobs',
  'agent_list',
  'agent_inspect',
]);

class Block extends Error {}
const block = (why) => {
  throw new Block(`pixellab-budget: ${why}`);
};

function git(projectDir, args) {
  return execFileSync('git', ['-C', projectDir, ...args], {
    encoding: 'utf8',
    timeout: 5000,
    stdio: ['ignore', 'pipe', 'ignore'],
    maxBuffer: 4 * 1024 * 1024,
  });
}

/** A whole number ≥ 0 from the environment, undefined when unset; a bad value blocks. */
function envCount(name) {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return undefined;
  if (!/^\d+$/.test(raw.trim())) block(`${name} is set to something that is not a whole number.`);
  return Number(raw.trim());
}

/** The remaining subscription generations, read before a paid call. */
function readBalance() {
  const token = process.env.PIXELLAB_API_TOKEN;
  if (!token)
    block('PIXELLAB_API_TOKEN is not set, so the balance cannot be read; the call is blocked.');
  let text;
  try {
    // The header goes in on stdin (-H @-) so the token never shows in a process list.
    text = execFileSync(
      'curl',
      [
        '-sS',
        '--fail',
        '-m',
        String(TIMEOUT_S),
        '-H',
        '@-',
        '-H',
        'Accept: application/json',
        BALANCE_URL,
      ],
      {
        input: `Authorization: Bearer ${token}\n`,
        encoding: 'utf8',
        timeout: (TIMEOUT_S + 2) * 1000,
        stdio: ['pipe', 'pipe', 'pipe'],
      },
    );
  } catch (err) {
    const detail = String(err?.stderr ?? err?.message ?? err)
      .trim()
      .split('\n')[0];
    block(
      `the PixelLab balance could not be read (${detail || 'no answer'}); the call is blocked.`,
    );
  }
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    block('the PixelLab balance answer is not JSON; the call is blocked.');
  }
  const remaining = body?.subscription?.generations;
  if (typeof remaining !== 'number' || !Number.isFinite(remaining)) {
    block('the PixelLab balance answer has no subscription.generations; the call is blocked.');
  }
  return remaining;
}

/** The resolver as it is on origin/main, or null. */
async function loadResolver(projectDir) {
  try {
    const src = git(projectDir, ['show', 'origin/main:scripts/steer-resolve.mjs']);
    const mod = await import(`data:text/javascript;base64,${Buffer.from(src).toString('base64')}`);
    return typeof mod.sessionById === 'function' && typeof mod.sessionFor === 'function'
      ? mod
      : null;
  } catch {
    return null;
  }
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

function writeJson(path, value) {
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`);
  renameSync(tmp, path);
}

/**
 * Decides one call. Returns a short note when it passes; throws Block when it must not run.
 * @param {{ tool_name?: unknown }} input the hook's input
 */
export async function decide(input, projectDir) {
  const tool = typeof input?.tool_name === 'string' ? input.tool_name : '';
  if (!tool.startsWith(PREFIX)) return 'not a PixelLab tool';
  const name = tool.slice(PREFIX.length);
  if (FREE_TOOLS.has(name)) return `${name} is free`;

  const nightly = process.env.IOT_NIGHTLY === '1';

  // The config, from origin/main only.
  let configText;
  try {
    configText = git(projectDir, ['show', 'origin/main:steering/config.json']);
  } catch {
    block(
      'steering/config.json could not be read from origin/main (run `git fetch origin main`); the call is blocked.',
    );
  }
  let config;
  try {
    config = JSON.parse(configText);
  } catch {
    block('steering/config.json on origin/main does not parse; the call is blocked.');
  }
  const configFloor = config?.pixellab?.floor;
  if (!Number.isInteger(configFloor) || configFloor < 0) {
    block('steering/config.json on origin/main has no pixellab.floor; the call is blocked.');
  }
  const hardFloor = envCount('PIXELLAB_HARD_FLOOR');
  const floor = Math.max(configFloor, hardFloor ?? 0);
  const hardNightMax = envCount('PIXELLAB_HARD_NIGHT_MAX');

  // This session, with the resolver from origin/main too.
  const stateDir = join(projectDir, '.claude/state');
  const now = new Date();
  const resolver = await loadResolver(projectDir);
  let session = null;
  if (resolver) {
    const claimed = readJson(join(stateDir, 'session.json'))?.id;
    if (typeof claimed === 'string') {
      const found = resolver.sessionById(configText, claimed, { env: process.env });
      const age = found ? now.getTime() - Date.parse(found.start) : -1;
      if (age >= 0 && age <= SESSION_MAX_AGE_MS) session = found;
    } else {
      session = resolver.sessionFor(configText, now, { env: process.env }).session;
    }
  }
  const id = typeof session?.id === 'string' ? session.id : null;
  // Outside a session (a manual run), spend is counted by UTC day.
  const key = id ?? `day-${now.toISOString().slice(0, 10)}`;

  const remaining = readBalance();
  if (remaining <= floor) {
    block(
      `${remaining} PixelLab generations remain, at or below the floor of ${floor}; paid calls are ` +
        'blocked until the plan renews. USD credits are never counted.',
    );
  }

  mkdirSync(stateDir, { recursive: true });

  // The balance at the session's first paid call. A higher balance now means the plan renewed.
  const startFile = join(stateDir, `pixellab-start-${key}.json`);
  const saved = readJson(startFile);
  let start = typeof saved?.start === 'number' ? saved.start : null;
  if (start === null || remaining > start) {
    start = remaining;
    writeJson(startFile, { session: id, start, at: now.toISOString() });
  }
  const spend = start - remaining;

  let cap = null;
  if (nightly) {
    if (id === null) {
      cap = 0;
    } else {
      const resolved = Number.isInteger(session.pixellab_cap) ? session.pixellab_cap : 0;
      cap = Math.max(0, Math.min(resolved, hardNightMax ?? resolved));
    }
    if (spend >= cap) {
      const why = !resolver
        ? 'the session could not be resolved from origin/main, so the cap is 0'
        : id === null
          ? 'no session on the calendar is running here, so the cap is 0'
          : `session ${id} has spent ${spend} of its cap of ${cap} generations`;
      block(`${why}. PixelLab generation stops for this session; say in the report what remains.`);
    }
  }

  // The record for the report and art/ledger.md.
  const recordFile = join(stateDir, 'pixellab-session.json');
  const previous = readJson(recordFile);
  const calls = previous?.key === key && Array.isArray(previous?.calls) ? previous.calls : [];
  calls.push({ at: now.toISOString(), tool: name, balance_before: remaining });
  writeJson(recordFile, {
    session: id,
    key,
    nightly,
    start_balance: start,
    balance_now: remaining,
    spend,
    cap,
    floor,
    calls,
  });
  return (
    `${name} allowed: ${remaining} remaining, floor ${floor}` +
    (nightly ? `, spent ${spend} of ${cap}` : '')
  );
}

async function main() {
  let input;
  try {
    input = JSON.parse(readFileSync(0, 'utf8'));
  } catch {
    console.error('pixellab-budget: the hook input is not JSON, so the call is blocked.');
    process.exit(2);
  }
  const here = fileURLToPath(new URL('.', import.meta.url));
  const projectDir = process.env.CLAUDE_PROJECT_DIR ?? join(here, '../..');
  if (!existsSync(projectDir)) {
    console.error('pixellab-budget: the project folder is missing, so the call is blocked.');
    process.exit(2);
  }
  try {
    await decide(input, projectDir);
  } catch (err) {
    console.error(
      err instanceof Block
        ? err.message
        : `pixellab-budget: the hook failed (${err?.message ?? err}), so the call is blocked.`,
    );
    process.exit(2);
  }
}

if (fileURLToPath(import.meta.url) === process.argv[1]) await main();
