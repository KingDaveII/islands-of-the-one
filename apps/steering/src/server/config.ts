/**
 * The server's settings, read once from the environment at start (apps/steering/README.md).
 */
import { CHAT_LIMITS, CHAT_MODELS, DEFAULT_CHAT_MODELS } from '../shared/chat.js';
import { decodeHash } from './auth.js';
import { isFireUrl } from './fire.js';
import { isRepoName } from './github.js';

export const DEFAULT_REPO = 'KingDaveII/islands-of-the-one';
export const DEFAULT_HOST = '127.0.0.1';
export const DEFAULT_PORT = 5180;

/**
 * How the server runs, from the start-up rules (apps/steering/README.md):
 * - `local`: no password hash, a loopback bind address: no login (David's machine);
 * - `login`: a password hash: the login guards every route, any bind address;
 * - `unconfigured`: no (valid) password hash on any other address: the app does not start; the
 *   server answers one page saying so, and the health route, and never uses the token.
 */
export type Mode = 'local' | 'login' | 'unconfigured';

export interface Config {
  mode: Mode;
  /** Why the mode is `unconfigured` (never quotes a secret); null otherwise. */
  unconfiguredReason: string | null;
  /** David's fine-grained token; null runs the demo against fixtures (and always when unconfigured). */
  token: string | null;
  /** The argon2id PHC string (decoded from STEERING_PASSWORD_HASH_B64); set only in `login` mode. */
  passwordHash: string | null;
  repo: string;
  host: string;
  port: number;
  /** Where the app is served: `/` or `/steer/` (always starts and ends with `/`). */
  basePath: string;
  /** Host names the server answers to besides localhost (comma-separated in the variable). */
  allowedHosts: string[];
  /** Fastify's trustProxy: which peers may set X-Forwarded-For (the login limits' address). */
  trustProxy: boolean | string;
  /** The commit the image was built from (`dev` outside one), for the health route. */
  version: string;
  /** PixelLab's API token, for the balance; null: "balance unknown". */
  pixellabToken: string | null;
  /** The scheduled task's trigger, for starting sessions: its Fire URL and token, both or neither. */
  fire: { url: string; token: string } | null;
  /**
   * Further scheduled tasks that differ only in their model, by model name (lower case):
   * STEERING_FIRE_URL_<NAME> and STEERING_FIRE_TOKEN_<NAME>. Used only beside `fire`.
   */
  fires: Record<string, { url: string; token: string }>;
  /**
   * The chat beside a ticket: Anthropic's API key (STEERING_ANTHROPIC_KEY), the models David
   * may pick and the month's token budget. Null: no key, no "Start chat".
   */
  chat: { apiKey: string; models: string[]; monthlyTokens: number } | null;
  /** What was set but cannot be used (never quotes a secret), for the log at start. */
  warnings: string[];
}

/** Whether a bind address only accepts connections from this machine. */
export function isLoopback(host: string): boolean {
  const h = host
    .trim()
    .toLowerCase()
    .replace(/^\[(.*)\]$/, '$1');
  if (h === 'localhost' || h === '::1') return true;
  const v4 = h.startsWith('::ffff:') ? h.slice('::ffff:'.length) : h;
  return /^127(\.\d{1,3}){3}$/.test(v4) && v4.split('.').every((n) => Number(n) <= 255);
}

/** `/`, `/steer/`, `/a/b/`: segments of letters, digits, `-`, `_` and `.`, no `..`. */
export function normalizeBasePath(raw: string | undefined): string {
  const t = (raw ?? '').trim();
  if (t === '' || t === '/') return '/';
  const p = `/${t.replace(/^\/+|\/+$/g, '')}/`;
  const segments = p.slice(1, -1).split('/');
  if (!segments.every((s) => /^[A-Za-z0-9._-]+$/.test(s) && s !== '.' && s !== '..')) {
    throw new Error('STEERING_BASE_PATH must be a path like /steer/');
  }
  return p;
}

function parseTrustProxy(value: string | undefined): boolean | string {
  const v = value?.trim() ?? '';
  if (v === '' || v === 'false') return false;
  if (v === 'true') return true;
  return v;
}

/** `STEERING_FIRE_URL_FABLE`, `STEERING_FIRE_TOKEN_FABLE`: a further task, named by its model. */
export const FIRE_NAMED_RE = /^STEERING_FIRE_(URL|TOKEN)_([A-Z0-9][A-Z0-9_]*)$/;

export function loadConfig(env: Record<string, string | undefined>): Config {
  const token = env.STEERING_GITHUB_TOKEN?.trim() ?? '';
  const repo = env.STEERING_REPO?.trim() || DEFAULT_REPO;
  if (!isRepoName(repo)) throw new Error('STEERING_REPO must be "owner/name"');
  const portText = env.STEERING_PORT?.trim() || String(DEFAULT_PORT);
  const port = Number(portText);
  if (!/^\d+$/.test(portText) || port < 1 || port > 65_535) {
    throw new Error('STEERING_PORT must be a port number');
  }
  const host = env.STEERING_HOST?.trim() || DEFAULT_HOST;
  const basePath = normalizeBasePath(env.STEERING_BASE_PATH);

  const hashText = env.STEERING_PASSWORD_HASH_B64?.trim() ?? '';
  let passwordHash: string | null = null;
  let unconfiguredReason: string | null = null;
  if (hashText !== '') {
    try {
      passwordHash = decodeHash(hashText);
    } catch (err) {
      // A broken hash never falls back to "no login": the app stays shut until it is fixed.
      unconfiguredReason =
        err instanceof Error ? err.message : 'STEERING_PASSWORD_HASH_B64 is not valid';
    }
  } else if (!isLoopback(host)) {
    unconfiguredReason = `STEERING_HOST=${host} is not a loopback address and STEERING_PASSWORD_HASH_B64 is not set: the app needs a login there`;
  }
  const mode: Mode =
    unconfiguredReason !== null ? 'unconfigured' : passwordHash !== null ? 'login' : 'local';

  const warnings: string[] = [];
  const pixellabToken = env.STEERING_PIXELLAB_TOKEN?.trim() ?? '';
  const fireUrl = env.STEERING_FIRE_URL?.trim() ?? '';
  const fireToken = env.STEERING_FIRE_TOKEN?.trim() ?? '';
  let fire: Config['fire'] = null;
  if (fireUrl !== '' || fireToken !== '') {
    if (fireUrl === '' || fireToken === '') {
      warnings.push(
        'starting sessions needs both STEERING_FIRE_URL and STEERING_FIRE_TOKEN: the app starts none',
      );
    } else if (!isFireUrl(fireUrl)) {
      warnings.push('STEERING_FIRE_URL is not an https URL: the app starts no sessions');
    } else {
      fire = { url: fireUrl, token: fireToken };
    }
  }
  // One scheduled task per producer model: STEERING_FIRE_URL_FABLE + STEERING_FIRE_TOKEN_FABLE.
  const fires: Config['fires'] = {};
  const named = new Set<string>();
  for (const key of Object.keys(env)) {
    const m = FIRE_NAMED_RE.exec(key);
    if (m?.[2] !== undefined && (env[key]?.trim() ?? '') !== '') named.add(m[2]);
  }
  for (const NAME of [...named].sort()) {
    const url = env[`STEERING_FIRE_URL_${NAME}`]?.trim() ?? '';
    const secret = env[`STEERING_FIRE_TOKEN_${NAME}`]?.trim() ?? '';
    const name = NAME.toLowerCase().replaceAll('_', '-');
    if (url === '' || secret === '') {
      warnings.push(
        `the ${name} task needs both STEERING_FIRE_URL_${NAME} and STEERING_FIRE_TOKEN_${NAME}: no session starts on ${name}`,
      );
    } else if (!isFireUrl(url)) {
      warnings.push(`STEERING_FIRE_URL_${NAME} is not an https URL: no session starts on ${name}`);
    } else if (name === 'default') {
      warnings.push(
        'the default task is STEERING_FIRE_URL and STEERING_FIRE_TOKEN, without _DEFAULT',
      );
    } else if (fire === null) {
      warnings.push(
        `the ${name} task is set without the default one (STEERING_FIRE_URL and STEERING_FIRE_TOKEN): the app starts no sessions`,
      );
    } else {
      fires[name] = { url, token: secret };
    }
  }

  // The chat: a key, the models (known ids only) and the month's budget.
  const chatKey = env.STEERING_ANTHROPIC_KEY?.trim() ?? '';
  let chat: Config['chat'] = null;
  if (chatKey !== '') {
    const asked = (env.STEERING_CHAT_MODELS ?? '')
      .split(',')
      .map((m) => m.trim())
      .filter((m) => m !== '');
    const models = [...new Set(asked.filter((m) => CHAT_MODELS[m] !== undefined))];
    for (const m of asked.filter((id) => CHAT_MODELS[id] === undefined)) {
      warnings.push(
        `STEERING_CHAT_MODELS names ${/^[A-Za-z0-9._-]{1,60}$/.test(m) ? m : 'a model'}, which the chat does not know: left out (the known ids are ${Object.keys(CHAT_MODELS).join(', ')})`,
      );
    }
    const budgetText = env.STEERING_CHAT_MONTHLY_TOKENS?.trim() ?? '';
    let monthlyTokens: number = CHAT_LIMITS.monthlyTokens;
    if (budgetText !== '') {
      if (/^\d{1,12}$/.test(budgetText)) monthlyTokens = Number(budgetText);
      else {
        warnings.push(
          'STEERING_CHAT_MONTHLY_TOKENS is not a whole number: the chat uses the default budget',
        );
      }
    }
    chat = {
      apiKey: chatKey,
      models: models.length > 0 ? models : [...DEFAULT_CHAT_MODELS],
      monthlyTokens,
    };
  }

  return {
    mode,
    unconfiguredReason,
    // A token without a login on a non-loopback address is impossible: unconfigured drops it.
    token: mode === 'unconfigured' || token === '' ? null : token,
    passwordHash: mode === 'login' ? passwordHash : null,
    repo,
    host,
    port,
    basePath,
    allowedHosts: (env.STEERING_ALLOWED_HOSTS ?? '')
      .split(',')
      .map((h) => h.trim().toLowerCase())
      .filter((h) => h !== ''),
    trustProxy: parseTrustProxy(env.STEERING_TRUST_PROXY),
    version: /^[0-9a-f]{7,40}$/.test(env.APP_VERSION?.trim() ?? '')
      ? (env.APP_VERSION?.trim() ?? 'dev')
      : 'dev',
    // Like the GitHub token: never used when the app does not start.
    pixellabToken: mode === 'unconfigured' || pixellabToken === '' ? null : pixellabToken,
    fire: mode === 'unconfigured' ? null : fire,
    fires: mode === 'unconfigured' ? {} : fires,
    chat: mode === 'unconfigured' ? null : chat,
    warnings,
  };
}
