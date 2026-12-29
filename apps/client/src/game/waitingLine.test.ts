import { API_REQUEST_TIMEOUT_MS, API_WAITING_LINE_MS, DRAWABLE_CHARS } from '@iot/shared';
import { describe, expect, it } from 'vitest';
import { STILL_WAITING, UNREACHABLE } from '../api.js';
import { WaitingLine, waitingLineShows } from './waitingLine.js';

/** A refusal's place as a screen has one: what it shows now, and every change made to it, in order. */
function placeOf(): { place: (on: boolean) => void; shows: () => string; changes: string[] } {
  let line = '';
  const changes: string[] = [];
  const set = (next: string): void => {
    if (next === line) return;
    line = next;
    changes.push(next);
  };
  return {
    place: (on) => {
      // As the panels do: the waiting line comes, and going it leaves the row empty for whoever takes it next.
      if (on) set(STILL_WAITING);
      else if (line === STILL_WAITING) set('');
    },
    shows: () => line,
    changes,
  };
}

describe('"Still waiting for the server." (#544)', () => {
  it("is LORE's line (§14.3), in characters the atlases draw", () => {
    expect(STILL_WAITING).toBe('Still waiting for the server.');
    for (const ch of STILL_WAITING) expect(DRAWABLE_CHARS).toContain(ch);
    expect(STILL_WAITING).not.toBe(UNREACHABLE);
  });

  it('shows nothing before the wait, shows at the wait exactly, and nothing with no request out', () => {
    expect(API_WAITING_LINE_MS).toBe(5_000);
    expect(waitingLineShows(1_000, 1_000)).toBe(false);
    expect(waitingLineShows(1_000, 5_999)).toBe(false);
    expect(waitingLineShows(1_000, 6_000)).toBe(true);
    expect(waitingLineShows(1_000, 1_000 + API_REQUEST_TIMEOUT_MS - 1)).toBe(true);
    expect(waitingLineShows(null, 1_000_000)).toBe(false);
    // A clock that went backwards shows nothing.
    expect(waitingLineShows(1_000, 0)).toBe(false);
    // The wait is the caller's when it names one.
    expect(waitingLineShows(0, 99, 100)).toBe(false);
    expect(waitingLineShows(0, 100, 100)).toBe(true);
  });
});

describe("one request's wait on a screen (#544)", () => {
  it('no line before 5 s, the line at 5 s in the request\'s place, gone with the answer', () => {
    const wait = new WaitingLine();
    const at = placeOf();
    wait.begin(10_000, at.place);
    expect(wait.out).toBe(true);
    for (const now of [10_000, 10_016, 12_500, 14_999]) {
      wait.tick(now);
      expect(at.shows()).toBe('');
      expect(wait.showing).toBe(false);
    }
    wait.tick(15_000);
    expect(at.shows()).toBe(STILL_WAITING);
    expect(wait.showing).toBe(true);
    // It stays, solid: every later frame says the same and changes nothing.
    for (const now of [15_016, 20_000, 34_999]) wait.tick(now);
    expect(at.changes).toEqual([STILL_WAITING]);
    // The answer: the line goes in that call, and says it had been showing.
    expect(wait.end()).toBe(true);
    expect(at.shows()).toBe('');
    expect(wait.out).toBe(false);
    expect(at.changes).toEqual([STILL_WAITING, '']);
    // Nothing more comes of it.
    wait.tick(60_000);
    expect(at.changes).toEqual([STILL_WAITING, '']);
  });

  it('an answer under 5 s never shows the line', () => {
    const wait = new WaitingLine();
    const at = placeOf();
    wait.begin(0, at.place);
    wait.tick(4_999);
    expect(wait.end()).toBe(false);
    wait.tick(5_000);
    wait.tick(30_000);
    expect(at.changes).toEqual([]);
  });

  it("goes when the client gives up, and the refusal's place then holds \"can't reach the server\"", () => {
    const wait = new WaitingLine();
    let row = '';
    wait.begin(0, (on) => {
      if (on) row = STILL_WAITING;
      else if (row === STILL_WAITING) row = '';
    });
    wait.tick(API_WAITING_LINE_MS);
    expect(row).toBe(STILL_WAITING);
    wait.tick(API_REQUEST_TIMEOUT_MS - 1);
    expect(row).toBe(STILL_WAITING);
    // The request's timeout answers it: the screen ends the wait, then writes its line, in the same frame.
    wait.end();
    expect(row).toBe('');
    row = UNREACHABLE;
    wait.tick(API_REQUEST_TIMEOUT_MS + 16);
    expect(row).toBe(UNREACHABLE);
  });

  it('a request whose refusal shows nowhere shows no line (no place, no line)', () => {
    const wait = new WaitingLine();
    wait.begin(0, null);
    wait.tick(API_WAITING_LINE_MS);
    // It has waited as long, and there is nowhere to say so.
    expect(wait.showing).toBe(true);
    expect(wait.end()).toBe(true);
  });

  it('each request counts from its own sending: the next one starts again at nothing', () => {
    const wait = new WaitingLine();
    const first = placeOf();
    const second = placeOf();
    wait.begin(0, first.place);
    wait.tick(6_000);
    expect(first.shows()).toBe(STILL_WAITING);
    // The read after an unanswered feed is such a second wait: it begins when it is sent.
    wait.begin(25_000, second.place);
    expect(first.shows()).toBe('');
    wait.tick(29_999);
    expect(second.shows()).toBe('');
    wait.tick(30_000);
    expect(second.shows()).toBe(STILL_WAITING);
    expect(first.changes).toEqual([STILL_WAITING, '']);
  });

  it('a new opening of the screen forgets the wait without touching the old place', () => {
    const wait = new WaitingLine();
    const at = placeOf();
    wait.begin(0, at.place);
    wait.tick(5_000);
    wait.drop();
    expect(wait.out).toBe(false);
    expect(wait.showing).toBe(false);
    wait.tick(10_000);
    expect(wait.end()).toBe(false);
    // The old place was not called again: its objects are gone with the old opening.
    expect(at.changes).toEqual([STILL_WAITING]);
  });
});
