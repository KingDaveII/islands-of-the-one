/**
 * The login (one user, David): the password hash from the environment, the sessions and the
 * brute-force limits. Nothing here logs; nothing here keeps a password, a token or an address
 * longer than a request, except the session tokens' SHA-256 and the failed-login counts.
 */
import { hash, verify } from '@node-rs/argon2';
import { createHash, randomBytes } from 'node:crypto';

/**
 * The same argon2id parameters as the game's accounts (apps/server/src/auth/passwords.ts):
 * OWASP's baseline, 19 MiB, 2 passes, 1 lane. The PHC string carries them, so a hash made with
 * other parameters still verifies.
 */
export const ARGON2_OPTIONS = {
  // Algorithm.Argon2id: the package exports a const enum, which isolatedModules can't inline.
  algorithm: 2,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

export const MIN_PASSWORD_LENGTH = 12;

const PHC =
  /^\$argon2id\$v=19\$m=\d{1,7},t=\d{1,3},p=\d{1,3}\$[A-Za-z0-9+/]{11,}\$[A-Za-z0-9+/]{16,}$/;

export function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2_OPTIONS);
}

/** Why a password is refused, or null. Length counts characters, not bytes. */
export function passwordProblem(password: string, again: string): string | null {
  if (password !== again) return 'The two passwords differ.';
  // Code points, not UTF-16 units or bytes: what "characters" means to whoever types it.
  if (Array.from(password).length < MIN_PASSWORD_LENGTH) {
    return `Use at least ${MIN_PASSWORD_LENGTH} characters (a long one from your password manager).`;
  }
  if (password.trim() !== password) return 'The password starts or ends with a space.';
  return null;
}

export async function envLine(password: string): Promise<string> {
  return `STEERING_PASSWORD_HASH_B64=${encodeHash(await hashPassword(password))}`;
}

/** The env file's form: compose expands `$`, and a PHC string is full of them. */
export function encodeHash(phc: string): string {
  return Buffer.from(phc, 'utf8').toString('base64url');
}

/**
 * STEERING_PASSWORD_HASH_B64 back to the argon2id PHC string, or an error that never quotes it.
 */
export function decodeHash(b64: string): string {
  const text = b64.trim();
  if (!/^[A-Za-z0-9_-]+={0,2}$/.test(text)) {
    throw new Error('STEERING_PASSWORD_HASH_B64 is not base64url');
  }
  const phc = Buffer.from(text, 'base64url').toString('utf8');
  if (!PHC.test(phc)) {
    throw new Error(
      'STEERING_PASSWORD_HASH_B64 does not hold an argon2id hash (make one with `pnpm --filter @iot/steering hash-password`)',
    );
  }
  return phc;
}

/** argon2's own comparison is constant-time; a malformed input is a plain failure. */
export async function checkPassword(phc: string, password: string): Promise<boolean> {
  try {
    return await verify(phc, password);
  } catch {
    return false;
  }
}

// --- sessions ----------------------------------------------------------------------------------

export const SESSION_DAYS = 30;
export const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;
export const MAX_SESSIONS = 5;
/** A session's cookie is sent again (and its end moved) at most once a day: sliding, not chatty. */
const SLIDE_AFTER_MS = 24 * 60 * 60 * 1000;

const sha256 = (s: string): string => createHash('sha256').update(s).digest('hex');

export interface SessionCheck {
  ok: boolean;
  /** The session's end moved: send the cookie again. */
  renewed: boolean;
}

/**
 * Live sessions, in memory, keyed by the token's SHA-256 (the token itself is only in the
 * cookie). A restart logs everyone out. At most MAX_SESSIONS; a new one drops the oldest.
 */
export class Sessions {
  private readonly live = new Map<string, { created: number; expires: number }>();

  constructor(private readonly now: () => number = Date.now) {}

  get size(): number {
    this.prune();
    return this.live.size;
  }

  /** A new session: returns the token for the cookie. */
  create(): string {
    this.prune();
    const token = randomBytes(32).toString('base64url');
    const t = this.now();
    this.live.set(sha256(token), { created: t, expires: t + SESSION_MS });
    while (this.live.size > MAX_SESSIONS) {
      let oldest: string | null = null;
      let oldestAt = Infinity;
      for (const [k, s] of this.live) {
        if (s.created < oldestAt) {
          oldest = k;
          oldestAt = s.created;
        }
      }
      if (oldest === null) break;
      this.live.delete(oldest);
    }
    return token;
  }

  check(token: string | null): SessionCheck {
    if (token === null || !/^[A-Za-z0-9_-]{43}$/.test(token)) return { ok: false, renewed: false };
    const key = sha256(token);
    const s = this.live.get(key);
    const t = this.now();
    if (s === undefined) return { ok: false, renewed: false };
    if (s.expires <= t) {
      this.live.delete(key);
      return { ok: false, renewed: false };
    }
    if (s.expires - t < SESSION_MS - SLIDE_AFTER_MS) {
      s.expires = t + SESSION_MS;
      return { ok: true, renewed: true };
    }
    return { ok: true, renewed: false };
  }

  drop(token: string | null): void {
    if (token !== null) this.live.delete(sha256(token));
  }

  private prune(): void {
    const t = this.now();
    for (const [k, s] of this.live) if (s.expires <= t) this.live.delete(k);
  }
}

// --- the brute-force limits --------------------------------------------------------------------

export interface LoginLimits {
  perAddress: { max: number; windowMs: number };
  global: { max: number; windowMs: number };
}

export const DEFAULT_LOGIN_LIMITS: LoginLimits = {
  perAddress: { max: 5, windowMs: 15 * 60 * 1000 },
  global: { max: 30, windowMs: 60 * 60 * 1000 },
};

/**
 * Failed logins, per client address and in all. An attempt is counted as a failure *before* the
 * password is checked (so parallel requests cannot all slip under the limit) and taken back if it
 * succeeds. Addresses are kept only as a SHA-256 with a per-process salt, for the window's length.
 */
export class LoginLimiter {
  private readonly perAddress = new Map<string, number[]>();
  private readonly all: { at: number; id: number }[] = [];
  private readonly salt = randomBytes(16).toString('hex');
  private nextId = 1;

  constructor(
    private readonly limits: LoginLimits = DEFAULT_LOGIN_LIMITS,
    private readonly now: () => number = Date.now,
  ) {}

  private key(address: string): string {
    return sha256(`${this.salt}:${address}`);
  }

  private prune(t: number): void {
    const { perAddress, global } = this.limits;
    while (this.all.length > 0 && (this.all[0]?.at ?? t) <= t - global.windowMs) this.all.shift();
    for (const [k, list] of this.perAddress) {
      const kept = list.filter((at) => at > t - perAddress.windowMs);
      if (kept.length === 0) this.perAddress.delete(k);
      else this.perAddress.set(k, kept);
    }
  }

  /**
   * Starts an attempt: null when a limit is reached (do not check the password), else a function
   * that takes the provisional failure back on success.
   */
  begin(address: string): { succeeded: () => void } | null {
    const t = this.now();
    this.prune(t);
    const key = this.key(address);
    const mine = this.perAddress.get(key) ?? [];
    if (mine.length >= this.limits.perAddress.max || this.all.length >= this.limits.global.max) {
      return null;
    }
    const id = this.nextId++;
    mine.push(t);
    this.perAddress.set(key, mine);
    this.all.push({ at: t, id });
    return {
      succeeded: () => {
        const list = this.perAddress.get(key);
        if (list !== undefined) {
          const i = list.indexOf(t);
          if (i >= 0) list.splice(i, 1);
          if (list.length === 0) this.perAddress.delete(key);
        }
        const j = this.all.findIndex((a) => a.id === id);
        if (j >= 0) this.all.splice(j, 1);
      },
    };
  }
}

// --- cookies -----------------------------------------------------------------------------------

/** One cookie's value from a Cookie header, or null. */
export function readCookie(header: string | undefined, name: string): string | null {
  if (header === undefined) return null;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return null;
}

export interface CookieSpec {
  name: string;
  path: string;
  secure: boolean;
}

/**
 * The cookie's name carries the strongest prefix its attributes allow: `__Host-` on the app's own
 * host at `/` (staging: Secure, Path=/, no Domain, so the browser never sends it to another host,
 * the game's included, and no other host can set it); `__Secure-` under a base path; none on
 * loopback, where it is not Secure.
 */
export function cookieSpec(basePath: string, secure: boolean): CookieSpec {
  return {
    name: !secure ? 'steering' : basePath === '/' ? '__Host-steering' : '__Secure-steering',
    // `/steer`, not `/steer/`: a cookie path matches itself and what is below it, never `/steerX`.
    path: basePath === '/' ? '/' : basePath.replace(/\/$/, ''),
    secure,
  };
}

export function sessionCookie(spec: CookieSpec, token: string): string {
  return [
    `${spec.name}=${token}`,
    `Path=${spec.path}`,
    `Max-Age=${SESSION_MS / 1000}`,
    'HttpOnly',
    'SameSite=Strict',
    ...(spec.secure ? ['Secure'] : []),
  ].join('; ');
}

export function clearedCookie(spec: CookieSpec): string {
  return [
    `${spec.name}=`,
    `Path=${spec.path}`,
    'Max-Age=0',
    'HttpOnly',
    'SameSite=Strict',
    ...(spec.secure ? ['Secure'] : []),
  ].join('; ');
}
