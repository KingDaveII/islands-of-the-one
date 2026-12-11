/**
 * Starts the steering server: `pnpm --filter @iot/steering dev` (or `start` after a build).
 * The start-up rules are config.ts's: no password hash on loopback runs without a login, a hash
 * runs with one anywhere, and no (valid) hash elsewhere serves only a "not configured" page.
 * Without STEERING_GITHUB_TOKEN the app runs the demo against in-memory fixtures.
 */
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp, buildUnconfiguredApp, type BaseOptions } from './app.js';
import { FIRE_NAMED_RE, isLoopback, loadConfig } from './config.js';
import { createFire, type Fire } from './fire.js';
import { DEFAULT_MODEL } from '../shared/types.js';
import { createMemoryGitHub, demoSeed } from './fixtures.js';
import { createRestGitHub } from './github.js';
import { createPixelLab } from './pixellab.js';
import type { Scheduler } from './scheduler.js';

const config = loadConfig(process.env);
// Read once: the token and the hash live on only in this process's closures, not its environment.
delete process.env.STEERING_GITHUB_TOKEN;
delete process.env.STEERING_PASSWORD_HASH_B64;
delete process.env.STEERING_PIXELLAB_TOKEN;
delete process.env.STEERING_FIRE_TOKEN;
delete process.env.STEERING_FIRE_URL;
delete process.env.STEERING_ANTHROPIC_KEY;
for (const key of Object.keys(process.env)) {
  if (FIRE_NAMED_RE.test(key)) Reflect.deleteProperty(process.env, key);
}
const token = config.token;
const pixellabToken = config.pixellabToken;
// The scheduled tasks, by producer model: the default one, then one per further model.
const fires: Map<string, Fire> | null =
  config.fire === null
    ? null
    : new Map([
        [DEFAULT_MODEL, createFire(config.fire)],
        ...Object.entries(config.fires).map(([name, f]): [string, Fire] => [name, createFire(f)]),
      ]);

// dist/server/main.js finds the built client at ../client, src/server/main.ts at
// ../../dist/client. A built client has an assets folder: src/client (the sources) has none.
const here = dirname(fileURLToPath(import.meta.url));
const clientDir = [join(here, '../client'), join(here, '../../dist/client')].find(
  (d) => existsSync(join(d, 'index.html')) && existsSync(join(d, 'assets')),
);

const base: BaseOptions = {
  basePath: config.basePath,
  allowedHosts: config.allowedHosts,
  trustProxy: config.trustProxy,
  version: config.version,
  logger: { level: 'info' },
};

const app =
  config.mode === 'unconfigured'
    ? buildUnconfiguredApp({ ...base, ...(clientDir === undefined ? {} : { clientDir }) })
    : buildApp({
        ...base,
        github:
          token === null
            ? // The demo's checks pass after 20 s and its changes then merge, as on GitHub.
              createMemoryGitHub(demoSeed(new Date(), config.repo), () => new Date(), {
                checksAfterMs: 20_000,
              })
            : createRestGitHub({ repo: config.repo, token: () => Promise.resolve(token) }),
        demo: token === null,
        auth:
          config.passwordHash === null
            ? null
            : { passwordHash: config.passwordHash, secureCookie: !isLoopback(config.host) },
        pixellab: pixellabToken === null ? null : createPixelLab({ token: pixellabToken }),
        fire: fires,
        chat: config.chat,
        ...(clientDir === undefined ? {} : { clientDir }),
      });

await app.listen({ host: config.host, port: config.port });
const scheduler = 'scheduler' in app ? (app.scheduler as Scheduler | null) : null;
scheduler?.start();
app.log.info(
  scheduler === null
    ? 'the calendar: this server starts no sessions'
    : 'the calendar: this server starts the sessions',
);
if (process.env.STEERING_ALLOW_REMOTE !== undefined) {
  app.log.warn('STEERING_ALLOW_REMOTE is gone and ignored: set STEERING_PASSWORD_HASH_B64 instead');
}
for (const w of config.warnings) app.log.warn(w);
if (config.mode === 'unconfigured') {
  app.log.error(`not configured, serving only a notice: ${config.unconfiguredReason ?? ''}`);
} else {
  app.log.info(
    `${config.mode === 'login' ? 'login required' : 'no login (loopback only)'}; ` +
      (token === null
        ? 'demo mode: no STEERING_GITHUB_TOKEN, showing fixtures; nothing reaches GitHub'
        : `steering ${config.repo}`) +
      ` at ${config.basePath}`,
  );
  app.log.info(
    config.chat === null
      ? 'the chat: off (no STEERING_ANTHROPIC_KEY)'
      : `the chat: on, models ${config.chat.models.join(', ')}`,
  );
  if (clientDir === undefined) app.log.warn('no built client found: run `vite build` first');
}
