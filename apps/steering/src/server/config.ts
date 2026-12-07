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
  return {
    token: token === '' ? null : token,
    repo,
    host: env.STEERING_HOST?.trim() || DEFAULT_HOST,
    port,
    allowedHosts: (env.STEERING_ALLOWED_HOSTS ?? '')
      .split(',')
      .map((h) => h.trim().toLowerCase())
      .filter((h) => h !== ''),
  };
}
