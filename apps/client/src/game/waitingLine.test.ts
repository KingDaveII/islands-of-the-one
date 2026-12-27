import { API_REQUEST_TIMEOUT_MS, API_WAITING_LINE_MS, DRAWABLE_CHARS } from '@iot/shared';
import { describe, expect, it } from 'vitest';
import { STILL_WAITING, UNREACHABLE } from '../api.js';
import { type BuildFooter, footerSays, footerWaiting, NO_FOOTER } from './buildView.js';
import { REFUSAL_LIFE_MS } from './inventoryView.js';
import { WaitingLine, waitingLineHasRow, waitingLineShows } from './waitingLine.js';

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

/**
 * A panel's refusal row as the panels keep it (build mode's footer, the station, rack, Writ and plot panels): one
 * text, a flag for the waiting line, and a line of the panel's own that lives `REFUSAL_LIFE_MS` from `setResult`.
 */
function panelRow(): { setWaiting: (on: boolean) => void; setResult: (line: string, now: number) => void; update: (now: number) => void; shows: () => string } {
  let text = '';
  let waiting = false;
  let resultAt = -1;
  return {
    setWaiting: (on) => {
      if (on === waiting) return;
      waiting = on;
      if (on) {
        text = STILL_WAITING;
        resultAt = -1;
      } else text = '';
    },
    setResult: (line, now) => {
      waiting = false;
      text = line;
      resultAt = now;
    },
    update: (now) => {
      if (resultAt >= 0 && now - resultAt >= REFUSAL_LIFE_MS) {
        text = '';
        resultAt = -1;
      }
    },
    shows: () => text,
  };
}

describe("a line of the screen's own in the waiting line's row (#552)", () => {
  const TAP_AGAIN = 'Tap again to build';

  it('the rule: the waiting line has the row when it shows and no local line is in its life', () => {
    expect(waitingLineHasRow(0, 6_000, null)).toBe(true);
    expect(waitingLineHasRow(0, 4_999, null)).toBe(false);
    expect(waitingLineHasRow(null, 6_000, null)).toBe(false);
    // A local line that lives until 8 300: the row is its own to the last frame before, the waiting line's from then.
    expect(waitingLineHasRow(0, 6_000, 8_300)).toBe(false);
    expect(waitingLineHasRow(0, 8_299, 8_300)).toBe(false);
    expect(waitingLineHasRow(0, 8_300, 8_300)).toBe(true);
    // A local line never brings the waiting line early.
    expect(waitingLineHasRow(0, 3_000, 2_000)).toBe(false);
  });

  it('a local line set while a request is over 5 s out keeps its row for its own life, then the waiting line is back', () => {
    const wait = new WaitingLine();
    const row = panelRow();
    // The scene's frame: the wait's tick, then the panel's own update.
    const frame = (now: number): string => {
      wait.tick(now);
      row.update(now);
      return row.shows();
    };
    wait.begin(0, row.setWaiting);
    expect(frame(6_000)).toBe(STILL_WAITING);
    // A tap on a new tile in build mode, the build request still out: the footer says "Tap again to build".
    row.setResult(TAP_AGAIN, 6_010);
    wait.yieldRow(6_010, REFUSAL_LIFE_MS);
    expect(row.shows()).toBe(TAP_AGAIN);
    // It used to be gone on the very next frame.
    for (const now of [6_016, 6_032, 7_000, 6_010 + REFUSAL_LIFE_MS - 1]) expect(frame(now), `at ${now}`).toBe(TAP_AGAIN);
    // Its life over and the request still out: the waiting line takes the row back in that frame, with no empty one between.
    expect(frame(6_010 + REFUSAL_LIFE_MS)).toBe(STILL_WAITING);
    expect(frame(20_000)).toBe(STILL_WAITING);
    expect(wait.end()).toBe(true);
    expect(row.shows()).toBe('');
  });

  it('the answer takes the row from the local line: the wait ends, then the refusal is written', () => {
    const wait = new WaitingLine();
    const row = panelRow();
    wait.begin(0, row.setWaiting);
    wait.tick(6_000);
    row.setResult(TAP_AGAIN, 6_010);
    wait.yieldRow(6_010, REFUSAL_LIFE_MS);
    wait.tick(6_500);
    // Ending the wait leaves the local line alone (it is not the waiting line's to take away)...
    expect(wait.end()).toBe(true);
    expect(row.shows()).toBe(TAP_AGAIN);
    // ...and the answer's own line then has the row for its life: no waiting line comes back over it.
    row.setResult(UNREACHABLE, 6_500);
    for (const now of [6_516, 8_000, 6_010 + REFUSAL_LIFE_MS]) {
      wait.tick(now);
      expect(row.shows()).toBe(UNREACHABLE);
    }
  });

  it('a local line set before the 5 s keeps its row through them; the next request starts clean', () => {
    const wait = new WaitingLine();
    const row = panelRow();
    const frame = (now: number): string => {
      wait.tick(now);
      row.update(now);
      return row.shows();
    };
    wait.begin(0, row.setWaiting);
    row.setResult(TAP_AGAIN, 4_000);
    wait.yieldRow(4_000, REFUSAL_LIFE_MS);
    expect(frame(5_000)).toBe(TAP_AGAIN);
    // The request has reached its wait all the same.
    expect(wait.showing).toBe(true);
    expect(frame(4_000 + REFUSAL_LIFE_MS - 1)).toBe(TAP_AGAIN);
    expect(frame(4_000 + REFUSAL_LIFE_MS)).toBe(STILL_WAITING);
    // A second local line while the first is alive: the row is held for the later one's life.
    row.setResult(TAP_AGAIN, 7_000);
    wait.yieldRow(7_000, REFUSAL_LIFE_MS);
    row.setResult(TAP_AGAIN, 8_000);
    wait.yieldRow(8_000, REFUSAL_LIFE_MS);
    expect(frame(7_000 + REFUSAL_LIFE_MS)).toBe(TAP_AGAIN);
    expect(frame(8_000 + REFUSAL_LIFE_MS)).toBe(STILL_WAITING);
    // The next request owes that line nothing: its waiting line comes at its own 5 s.
    row.setResult(TAP_AGAIN, 12_000);
    wait.yieldRow(12_000, 60_000);
    wait.end();
    wait.begin(12_100, row.setWaiting);
    expect(frame(12_000 + REFUSAL_LIFE_MS)).toBe('');
    expect(frame(17_099)).toBe('');
    expect(frame(17_100)).toBe(STILL_WAITING);
  });

  it('with no request out a local line is nobody\'s to take: yielding then does nothing to the next request', () => {
    const wait = new WaitingLine();
    const row = panelRow();
    wait.yieldRow(0, 60_000);
    wait.begin(100, row.setWaiting);
    wait.tick(5_100);
    expect(row.shows()).toBe(STILL_WAITING);
    // After a drop too.
    wait.yieldRow(5_200, 60_000);
    wait.drop();
    wait.begin(6_000, row.setWaiting);
    wait.tick(11_000);
    expect(row.shows()).toBe(STILL_WAITING);
  });
});

/**
 * Build mode's footer (`BuildMode.setWaiting` / `setResult`, by the real footer rules) under the scene's `request`:
 * the wait begins with the send and is ticked every frame; the answer ends the wait first, then writes the refusal.
 * Whether `setWaiting(true)` can come after a refusal while that request is still out, and take the row back (#569).
 */
describe("build mode's footer: the waiting line never takes the row back from its own request's refusal (#569)", () => {
  const footer = (): { calls: boolean[]; setWaiting: (on: boolean) => void; setResult: (line: string, now: number) => void; foot: () => BuildFooter } => {
    let foot: BuildFooter = NO_FOOTER;
    const calls: boolean[] = [];
    return {
      calls,
      setWaiting: (on) => {
        calls.push(on);
        foot = footerWaiting(foot, on);
      },
      setResult: (line, now) => {
        foot = footerSays(line, now);
      },
      foot: () => foot,
    };
  };
  /** The scene's `request` when the answer comes: the wait ends, then the refusal is written. */
  const refuse = (wait: WaitingLine, row: ReturnType<typeof footer>, line: string, now: number): void => {
    wait.end();
    row.setResult(line, now);
  };

  it('a refusal is written only after the wait has ended, and no frame after it calls the place again', () => {
    const wait = new WaitingLine();
    const row = footer();
    wait.begin(0, row.setWaiting);
    for (const now of [16, 4_999, 5_000, 6_000]) wait.tick(now);
    expect(row.foot()).toEqual({ kind: 'waiting' });
    refuse(wait, row, 'The plot is full.', 6_500);
    const refusal = row.foot();
    expect(refusal).toEqual({ kind: 'line', line: 'The plot is full.', at: 6_500 });
    // The scene ticks the wait every frame, request or none: with none out the place is not called at all.
    const before = row.calls.length;
    expect(row.calls[before - 1]).toBe(false);
    for (const now of [6_516, 8_000, 20_000, 60_000]) wait.tick(now);
    expect(row.calls.length).toBe(before);
    expect(row.foot()).toBe(refusal);
    expect(wait.out).toBe(false);
  });

  it('answered before the 5 s: the place was only ever called with false', () => {
    const wait = new WaitingLine();
    const row = footer();
    wait.begin(0, row.setWaiting);
    for (const now of [16, 1_000]) wait.tick(now);
    refuse(wait, row, UNREACHABLE, 1_200);
    for (const now of [1_216, 9_000]) wait.tick(now);
    expect(row.calls).not.toContain(true);
    expect(row.foot()).toEqual({ kind: 'line', line: UNREACHABLE, at: 1_200 });
  });

  it("the next request's waiting line does take the row, 5 s into that request, from a refusal still up", () => {
    const wait = new WaitingLine();
    const row = footer();
    wait.begin(0, row.setWaiting);
    refuse(wait, row, 'The plot is full.', 1_000);
    // The next confirm, a second later: its send leaves the refusal up...
    wait.begin(2_000, row.setWaiting);
    wait.tick(2_016);
    wait.tick(6_999);
    expect(row.foot()).toEqual({ kind: 'line', line: 'The plot is full.', at: 1_000 });
    // ...and its own wait, once reached, has the row.
    wait.tick(7_000);
    expect(row.foot()).toEqual({ kind: 'waiting' });
  });
});
