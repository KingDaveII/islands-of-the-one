/**
 * Starts the steering server: `pnpm --filter @iot/steering dev` (or `start` after a build).
 * Without STEERING_GITHUB_TOKEN it runs the read-only demo against in-memory fixtures.
 */
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createMemoryGitHub, demoSeed } from './fixtures.js';
import { createRestGitHub } from './github.js';

const config = loadConfig(process.env);
// Read once: the token lives on only in github.ts's closure, not in the environment.
delete process.env.STEERING_GITHUB_TOKEN;
const token = config.token;

// dist/server/main.js and src/server/main.ts both find the built client at ../../dist/client.
const here = dirname(fileURLToPath(import.meta.url));
const clientDir = [join(here, '../client'), join(here, '../../dist/client')].find((d) =>
  existsSync(join(d, 'index.html')),
);

const github =
  token === null
    ? createMemoryGitHub(demoSeed(new Date(), config.repo))
    : createRestGitHub({ repo: config.repo, token: () => Promise.resolve(token) });

const app = buildApp({
  github,
  demo: token === null,
  allowedHosts: config.allowedHosts,
  logger: { level: 'info' },
  ...(clientDir === undefined ? {} : { clientDir }),
});

await app.listen({ host: config.host, port: config.port });
app.log.info(
  token === null
    ? 'demo mode: no STEERING_GITHUB_TOKEN, showing fixtures; nothing reaches GitHub'
    : `steering ${config.repo}`,
);
if (clientDir === undefined) app.log.warn('no built client found: run `vite build` first');
