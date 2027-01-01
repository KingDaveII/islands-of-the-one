import { describe, expect, it } from 'vitest';
import { DEV_BASE, stackAnswers, stackOwner } from './lib/dev-stack.mjs';

/**
 * Whose dev stack a screenshot script plays on (#628): a script stops only the stack it started, and never leaves
 * that one up. The start and the stop themselves are played, not tested here: tools/screenshots-628.mjs uses them.
 */
describe('stackOwner', () => {
  it("a named base URL is the caller's stack, whether it answers yet or not", () => {
    expect(stackOwner('http://localhost:5174', true)).toBe('caller');
    expect(stackOwner('http://localhost:5174', false)).toBe('caller');
  });

  it('none named and one already up: found, so it is left up', () => {
    expect(stackOwner(undefined, true)).toBe('found');
    expect(stackOwner('', true)).toBe('found');
  });

  it("none named and none up: the script's own, to start and to stop", () => {
    expect(stackOwner(undefined, false)).toBe('own');
    expect(stackOwner('', false)).toBe('own');
  });
});

describe('stackAnswers', () => {
  it('an address nothing listens on does not answer (no throw)', async () => {
    // Port 9 (discard) on loopback: nothing serves HTTP there.
    expect(await stackAnswers('http://127.0.0.1:9', 500)).toBe(false);
  });

  it("the default is the client's dev address", () => {
    expect(DEV_BASE).toBe('http://localhost:5173');
  });
});
