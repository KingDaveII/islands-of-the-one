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
import { isLoopback, loadConfig } from './config.js';
import { createMemoryGitHub, demoSeed } from './fixtures.js';
import { createRestGitHub } from './github.js';

const config = loadConfig(process.env);
// Read once: the token and the hash live on only in this process's closures, not its environment.
delete process.env.STEERING_GITHUB_TOKEN;
delete process.env.STEERING_PASSWORD_HASH_B64;
const token = config.token;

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
            ? createMemoryGitHub(demoSeed(new Date(), config.repo))
            : createRestGitHub({ repo: config.repo, token: () => Promise.resolve(token) }),
        demo: token === null,
        auth:
          config.passwordHash === null
            ? null
            : { passwordHash: config.passwordHash, secureCookie: !isLoopback(config.host) },
        ...(clientDir === undefined ? {} : { clientDir }),
      });

await app.listen({ host: config.host, port: config.port });
if (process.env.STEERING_ALLOW_REMOTE !== undefined) {
  app.log.warn('STEERING_ALLOW_REMOTE is gone and ignored: set STEERING_PASSWORD_HASH_B64 instead');
}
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
  if (clientDir === undefined) app.log.warn('no built client found: run `vite build` first');
}
