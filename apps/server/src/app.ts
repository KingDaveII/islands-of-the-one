import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createNodeMatchmakingMiddleware, matchMaker, Server as GameServer } from '@colyseus/core';
import { setTransport } from '@colyseus/core/Transport';
import { WebSocketTransport } from '@colyseus/ws-transport';
import {
  API_PREFIX,
  HEALTH_ROUTE,
  PROTOCOL_VERSION,
  RoomName,
  type HealthDownResponse,
  type HealthResponse,
  type InteractablesData,
} from '@iot/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import { apiRoutes, DEFAULT_RATE_LIMITS, type ApiOptions } from './api/routes.js';
import type { Clock } from './auth/sessions.js';
import { DEFAULT_LOGIN_THROTTLE } from './auth/throttle.js';
import type { DbHandle } from './db/client.js';
import { createDbProbe, HEALTH_DB_TIMEOUT_MS } from './health.js';
import { TestRoom } from './rooms/TestRoom.js';

export interface AppOptions {
  db: DbHandle;
  logger?: boolean;
  /** Add CORS headers to matchmaking responses (local dev only; see Config.devCors). */
  devCors?: boolean;
  /** Build identifier reported by /health. */
  version?: string;
  /** Mark the session cookie Secure (see Config.secureCookies). */
  secureCookies?: boolean;
  /** Fastify's trustProxy: which hops may set X-Forwarded-For (see Config.trustProxy). */
  trustProxy?: boolean | string;
  /** Rate limits of the account routes (tests lower them). */
  rateLimit?: ApiOptions['rateLimit'];
  /** The per-username login throttle (tests lower it). */
  loginThrottle?: ApiOptions['loginThrottle'];
  /** Wall clock for sessions (tests move it). */
  now?: Clock;
  /** Playtest runs: rooms from the client, no pace check (see Config.playtestRuns; off unless set). */
  playtestRuns?: boolean;
  /** The encounter picker: a run start may name a non-default encounter, and /health says so (see Config.encounterPicker; off unless set). */
  encounterPicker?: boolean;
  /** The interactables the pickup routes read (tests feed fixtures; default the shipped interactables.json). */
  interactables?: InteractablesData;
  /** How long /health waits for the database before it answers 503 (tests lower it; default HEALTH_DB_TIMEOUT_MS). */
  healthTimeoutMs?: number;
}

export interface App {
  http: FastifyInstance;
  game: GameServer;
  listen(port: number, host?: string): Promise<string>;
  close(): Promise<void>;
}

/**
 * Fastify owns the HTTP server. Colyseus shares it: its matchmaking routes
 * (`/matchmake/*`) are handled first, everything else falls through to Fastify,
 * and WebSocket upgrades go to the Colyseus transport.
 */
export async function createApp({
  db,
  logger = false,
  devCors = false,
  version = 'dev',
  secureCookies = false,
  trustProxy = false,
  rateLimit = DEFAULT_RATE_LIMITS,
  loginThrottle = DEFAULT_LOGIN_THROTTLE,
  now = () => new Date(),
  playtestRuns = false,
  encounterPicker = false,
  interactables,
  healthTimeoutMs = HEALTH_DB_TIMEOUT_MS,
}: AppOptions): Promise<App> {
  const matchmaking = createNodeMatchmakingMiddleware();
  const http = Fastify({
    logger,
    trustProxy,
    serverFactory: (handler) =>
      createServer((req: IncomingMessage, res: ServerResponse) => {
        if (devCors && req.url?.startsWith(`/${matchMaker.controller.matchmakeRoute}/`)) {
          setMatchmakeCorsHeaders(req, res);
        }
        void matchmaking(req, res, () => {
          handler(req, res);
        });
      }),
  });

  // A pooled connection the database dropped is the server's to log, in the log's own shape (#362, #384).
  db.logTo((message) => {
    http.log.error(message);
  });

  // Ok only while the database answers one cheap query in time (#362). The deploy job, the image's
  // HEALTHCHECK, the smoke test and the home server's uptime check all read "200 and status ok";
  // anything else is a 503 whose body says nothing about why (the reason goes to the log).
  const probeDb = createDbProbe(() => db.ping(), healthTimeoutMs);
  http.get(HEALTH_ROUTE, async (_req, reply) => {
    const probe = await probeDb();
    if (probe.ok) {
      // The client reads the build and the encounter picker's switch from here (signed in or not).
      const body: HealthResponse & { db: string; protocolVersion: number } = {
        status: 'ok',
        db: db.kind,
        version,
        protocolVersion: PROTOCOL_VERSION,
        encounterPicker,
      };
      return body;
    }
    if (probe.reason === 'timeout') http.log.error(`health check: the database did not answer within ${healthTimeoutMs} ms`);
    else http.log.error(probe.error, 'health check: database unreachable');
    const down: HealthDownResponse = { status: 'error', db: db.kind };
    return reply.code(503).header('cache-control', 'no-store').send(down);
  });

  await http.register(apiRoutes, {
    prefix: API_PREFIX,
    db: db.db,
    secureCookies,
    now,
    rateLimit,
    loginThrottle,
    playtestRuns,
    encounterPicker,
    ...(interactables ? { interactables } : {}),
  });

  const transport = new WebSocketTransport();
  transport.attachToServer(http.server);
  setTransport(transport);

  const game = new GameServer({ transport, greet: false, gracefullyShutdown: false });
  game.define(RoomName.Test, TestRoom);

  await http.ready();
  await matchMaker.accept();

  return {
    http,
    game,
    listen: (port, host = '0.0.0.0') => http.listen({ port, host }),
    async close() {
      await matchMaker.gracefullyShutdown();
      transport.shutdown();
      await http.close();
    },
  };
}

/**
 * The raw-node matchmaking adapter only adds CORS headers to preflight
 * responses (it was built for same-origin use under Vite). In local dev the
 * client is served from a different origin, so add them to every matchmake
 * response. Deployed builds are same-origin and leave this off.
 */
function setMatchmakeCorsHeaders(req: IncomingMessage, res: ServerResponse): void {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(', ') : value);
  }
  const cors = {
    ...matchMaker.controller.DEFAULT_CORS_HEADERS,
    ...matchMaker.controller.getCorsHeaders(headers),
  };
  for (const [key, value] of Object.entries(cors)) {
    res.setHeader(key, value);
  }
}
