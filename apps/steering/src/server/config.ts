/**
 * The server's settings, read once from the environment at start (apps/steering/README.md).
 */
import { isRepoName } from './github.js';

export const DEFAULT_REPO = 'KingDaveII/islands-of-the-one';
export const DEFAULT_HOST = '127.0.0.1';
export const DEFAULT_PORT = 5180;

export interface Config {
  /** David's fine-grained token; null runs the read-only demo against fixtures. */
  token: string | null;
  repo: string;
  host: string;
  port: number;
  /** Host names the server answers to besides localhost (comma-separated in the variable). */
  allowedHosts: string[];
  /** STEERING_ALLOW_REMOTE=1: bind a non-loopback address with a token anyway. */
  allowRemote: boolean;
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
  const allowRemote = env.STEERING_ALLOW_REMOTE?.trim() === '1';
  // No login of its own and a write token: never reachable from another machine by accident.
  if (token !== '' && !isLoopback(host) && !allowRemote) {
    throw new Error(
      `STEERING_HOST=${host} is not a loopback address, and the server has no login but holds a write token. ` +
        'Bind to 127.0.0.1, or set STEERING_ALLOW_REMOTE=1 if something in front of it (WireGuard, Caddy basic auth) guards it.',
    );
  }
  return {
    token: token === '' ? null : token,
    repo,
    host,
    port,
    allowedHosts: (env.STEERING_ALLOWED_HOSTS ?? '')
      .split(',')
      .map((h) => h.trim().toLowerCase())
      .filter((h) => h !== ''),
    allowRemote,
  };
}
