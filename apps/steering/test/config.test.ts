import { describe, expect, it } from 'vitest';
import { encodeHash, hashPassword } from '../src/server/auth.js';
import { isLoopback, loadConfig, normalizeBasePath } from '../src/server/config.js';

const TOKEN = 'github_pat_11TESTTOKENdoNotLeak_0123456789abcdefSECRET';
const PHC = await hashPassword('a test password, long enough');
const HASH_B64 = encodeHash(PHC);

describe('the bind address', () => {
  it('knows the loopback addresses', () => {
    for (const h of [
      '127.0.0.1',
      '127.1.2.3',
      'localhost',
      'LOCALHOST',
      '::1',
      '[::1]',
      '::ffff:127.0.0.1',
    ]) {
      expect(isLoopback(h), h).toBe(true);
    }
    for (const h of [
      '0.0.0.0',
      '::',
      '[::]',
      '192.168.1.5',
      '10.0.0.2',
      'steering.wg',
      '127.0.0.256',
      '128.0.0.1',
      '127.0.0.1.nip.io',
    ]) {
      expect(isLoopback(h), h).toBe(false);
    }
  });
});

describe('the start-up rules', () => {
  it('no password hash, loopback host: local use, no login', () => {
    for (const host of [undefined, '127.0.0.1', '::1', 'localhost']) {
      const c = loadConfig({ STEERING_GITHUB_TOKEN: TOKEN, STEERING_HOST: host });
      expect(c, host).toMatchObject({ mode: 'local', token: TOKEN, passwordHash: null });
    }
  });

  it('no password hash, any other host: the app does not start, and the token is dropped', () => {
    for (const host of ['0.0.0.0', '::', '192.168.1.5', 'steering.wg']) {
      const c = loadConfig({ STEERING_GITHUB_TOKEN: TOKEN, STEERING_HOST: host });
      expect(c, host).toMatchObject({ mode: 'unconfigured', token: null, passwordHash: null });
      expect(c.unconfiguredReason).toMatch(/not a loopback address/);
      expect(JSON.stringify(c)).not.toContain(TOKEN);
    }
    // The old escape hatch is gone: it changes nothing.
    expect(
      loadConfig({
        STEERING_GITHUB_TOKEN: TOKEN,
        STEERING_HOST: '0.0.0.0',
        STEERING_ALLOW_REMOTE: '1',
      }),
    ).toMatchObject({ mode: 'unconfigured', token: null });
    // Without a token too: the demo is never served publicly either.
    expect(loadConfig({ STEERING_HOST: '0.0.0.0' }).mode).toBe('unconfigured');
  });

  it('a password hash: login required, any host', () => {
    for (const host of ['127.0.0.1', '0.0.0.0', 'steering.wg']) {
      const c = loadConfig({
        STEERING_GITHUB_TOKEN: TOKEN,
        STEERING_PASSWORD_HASH_B64: HASH_B64,
        STEERING_HOST: host,
      });
      expect(c, host).toMatchObject({ mode: 'login', token: TOKEN, passwordHash: PHC });
    }
    // A hash but no token: the login, then the demo.
    expect(
      loadConfig({ STEERING_PASSWORD_HASH_B64: HASH_B64, STEERING_HOST: '0.0.0.0' }),
    ).toMatchObject({ mode: 'login', token: null });
  });

  it('a broken hash never falls back to no login, anywhere, and the reason never quotes it', () => {
    const broken = [
      'not base64 at all!',
      encodeHash('$argon2i$v=19$m=19456,t=2,p=1$c2FsdHNhbHRzYWx0$aGFzaGhhc2hoYXNoaGFzaGhhc2g'),
      encodeHash('$2b$12$abcdefghijklmnopqrstuuABCDEFGHIJKLMNOPQRSTUVWXYZ01234'),
      // The raw PHC string, as if pasted without the CLI: compose would have mangled it anyway.
      PHC,
    ];
    for (const value of broken) {
      for (const host of ['127.0.0.1', '0.0.0.0']) {
        const c = loadConfig({
          STEERING_GITHUB_TOKEN: TOKEN,
          STEERING_PASSWORD_HASH_B64: value,
          STEERING_HOST: host,
        });
        expect(c, `${value} ${host}`).toMatchObject({ mode: 'unconfigured', token: null });
        expect(c.unconfiguredReason ?? '').not.toContain(value);
        expect(c.unconfiguredReason).toMatch(/STEERING_PASSWORD_HASH_B64/);
      }
    }
  });

  it('the trusted proxy and the build’s commit', () => {
    expect(loadConfig({}).trustProxy).toBe(false);
    expect(loadConfig({ STEERING_TRUST_PROXY: 'uniquelocal' }).trustProxy).toBe('uniquelocal');
    expect(loadConfig({ STEERING_TRUST_PROXY: 'true' }).trustProxy).toBe(true);
    const sha = '0123456789abcdef0123456789abcdef01234567';
    expect(loadConfig({ APP_VERSION: sha }).version).toBe(sha);
    expect(loadConfig({ APP_VERSION: 'v1 <script>' }).version).toBe('dev');
  });
});

describe('the base path', () => {
  it('is normalized to start and end with a slash', () => {
    expect(normalizeBasePath(undefined)).toBe('/');
    expect(normalizeBasePath('')).toBe('/');
    expect(normalizeBasePath('/')).toBe('/');
    expect(normalizeBasePath('/steer/')).toBe('/steer/');
    expect(normalizeBasePath('steer')).toBe('/steer/');
    expect(normalizeBasePath('/steer')).toBe('/steer/');
    expect(normalizeBasePath('/a/b/')).toBe('/a/b/');
    expect(loadConfig({ STEERING_BASE_PATH: '/steer/' }).basePath).toBe('/steer/');
  });

  it('refuses anything but plain segments', () => {
    for (const bad of ['/../x/', '/a//b/', '/a b/', '/steer?x/', '/%2e%2e/', '/./']) {
      expect(() => normalizeBasePath(bad), bad).toThrow(/STEERING_BASE_PATH/);
    }
  });
});
