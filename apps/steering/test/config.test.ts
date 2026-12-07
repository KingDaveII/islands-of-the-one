import { describe, expect, it } from 'vitest';
import { isLoopback, loadConfig } from '../src/server/config.js';

const TOKEN = 'github_pat_11TESTTOKENdoNotLeak_0123456789abcdefSECRET';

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

  it('refuses to start with a token on a non-loopback address', () => {
    for (const host of ['0.0.0.0', '::', '192.168.1.5', 'steering.wg']) {
      expect(() => loadConfig({ STEERING_GITHUB_TOKEN: TOKEN, STEERING_HOST: host }), host).toThrow(
        /not a loopback address.*STEERING_ALLOW_REMOTE=1/s,
      );
    }
    expect(() =>
      loadConfig({
        STEERING_GITHUB_TOKEN: TOKEN,
        STEERING_HOST: '0.0.0.0',
        STEERING_ALLOW_REMOTE: 'yes',
      }),
    ).toThrow();
  });

  it('the refusal does not quote the token', () => {
    try {
      loadConfig({ STEERING_GITHUB_TOKEN: TOKEN, STEERING_HOST: '0.0.0.0' });
    } catch (err) {
      expect(String(err)).not.toContain(TOKEN);
      return;
    }
    throw new Error('it started');
  });

  it('starts with a token on loopback, with STEERING_ALLOW_REMOTE=1 anywhere, and without a token anywhere', () => {
    expect(loadConfig({ STEERING_GITHUB_TOKEN: TOKEN }).host).toBe('127.0.0.1');
    expect(loadConfig({ STEERING_GITHUB_TOKEN: TOKEN, STEERING_HOST: '::1' }).token).toBe(TOKEN);
    expect(
      loadConfig({
        STEERING_GITHUB_TOKEN: TOKEN,
        STEERING_HOST: '0.0.0.0',
        STEERING_ALLOW_REMOTE: '1',
      }),
    ).toMatchObject({
      host: '0.0.0.0',
      allowRemote: true,
    });
    // The demo holds no token: nothing to protect.
    expect(loadConfig({ STEERING_HOST: '0.0.0.0' })).toMatchObject({
      token: null,
      host: '0.0.0.0',
    });
  });
});
