import {
  ApiErrorCode,
  ApiRoute,
  DEFAULT_CLAY_TONE,
  DRAWABLE_CHARS,
  LABEL_LINE_PITCH,
  RACK_TEXT,
  REMEMBRANCES,
  RUN_MAX_TICKS,
  measureText,
  silkscreenFont,
  type MeResponse,
  type RunEndResponse,
  type RunStartRequest,
  type RunStartResponse,
} from '@iot/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  afterStart,
  RATION_LINE_DROP,
  RATION_LINE_ONE_ROW_MAX,
  beginOutcome,
  endAnswer,
  isRefusal,
  isUncounted,
  logToSend,
  notCountedLine,
  pickerStale,
  rationLine,
  rationLineDrop,
  serverRuns,
} from './serverRun.js';
import { accountStore, createApi, onSessionEnded, takeAccountNotice, UNREACHABLE, type ApiResult } from '../api.js';
import { UI_H, UI_W } from './view.js';

/** The server's line for a start naming an encounter while its picker is off (docs/design/combat.md §9). */
const PICKER_OFF = 'Picking an encounter is for development and testing.';

describe("a run start's answer (#272, #351)", () => {
  it('is the run when started; any refusal the server answered stops it, with its line; only no answer at all plays it on its own (#351)', () => {
    const run = { runId: 'r', slots: [] };
    expect(beginOutcome({ ok: true, value: run })).toBe(run);
    // The rack's refusals: the screen also reads the rack again.
    expect(beginOutcome({ ok: false, error: 'not-owned', message: RACK_TEXT.NOT_OWNED })).toEqual({ refused: RACK_TEXT.NOT_OWNED, rack: true, encounter: false, signIn: false });
    expect(beginOutcome({ ok: false, error: 'not-taken', message: RACK_TEXT.NOT_TAKEN })).toEqual({ refused: RACK_TEXT.NOT_TAKEN, rack: true, encounter: false, signIn: false });
    // Every other refusal keeps the player on the start screen too: no run that would settle nothing.
    expect(beginOutcome({ ok: false, error: 'bad-request', message: PICKER_OFF })).toEqual({ refused: PICKER_OFF, rack: false, encounter: false, signIn: false });
    expect(beginOutcome({ ok: false, error: 'rate-limited', message: 'Slow down.' })).toEqual({ refused: 'Slow down.', rack: false, encounter: false, signIn: false });
    expect(beginOutcome({ ok: false, error: 'not-signed-in', message: 'Not signed in.' })).toEqual({ refused: 'Not signed in.', rack: false, encounter: false, signIn: true });
    for (const code of Object.values(ApiErrorCode)) {
      const outcome = beginOutcome({ ok: false, error: code, message: 'x' });
      expect(isRefusal(outcome), code).toBe(true);
      expect(isUncounted(outcome), code).toBe(false);
    }
    // The server never answered: the run plays on its own, and the results screen says why.
    expect(beginOutcome({ ok: false, error: 'unreachable', message: 'down' })).toEqual({ uncounted: 'down' });
    expect(isRefusal({ refused: 'x', rack: true, encounter: false, signIn: false })).toBe(true);
    expect(isRefusal({ refused: 'x', rack: false, encounter: false, signIn: false })).toBe(true);
    expect(isRefusal(run)).toBe(false);
    expect(isRefusal(null)).toBe(false);
    expect(isRefusal({ uncounted: 'x' })).toBe(false);
    expect(isUncounted({ uncounted: 'x' })).toBe(true);
    expect(isUncounted({ refused: 'x', rack: false, encounter: false, signIn: false })).toBe(false);
    expect(isUncounted(run)).toBe(false);
    expect(isUncounted(null)).toBe(false);
  });

  it('a session that ended under an open page ("Not signed in.") goes to the sign-in form with that line: no run plays, no stale name (#488)', async () => {
    // The server's real answer to a start whose session is gone, through the client's API, with an account signed in.
    const me: MeResponse = { account: { username: 'tester', createdAt: '2026-01-01T00:00:00.000Z' }, kindled: null };
    accountStore.current = me;
    accountStore.notice = null;
    let toAccount = 0;
    onSessionEnded(() => {
      toAccount += 1;
    });
    const api = createApi(() =>
      Promise.resolve(new Response(JSON.stringify({ error: 'not-signed-in', message: 'Not signed in.' }), { status: 401, headers: { 'content-type': 'application/json' } })),
    );
    const req: RunStartRequest = { seed: 1, weapon: 'hookblade' };
    const answer = beginOutcome(await api.runStart(req), req);
    onSessionEnded(null);
    expect(answer).toEqual({ refused: 'Not signed in.', rack: false, encounter: false, signIn: true });
    // A refusal (no run plays), and the one that leaves the start screen: the sign-in form, with the server's line.
    expect(isRefusal(answer)).toBe(true);
    expect(afterStart(answer)).toEqual({ to: 'account', line: 'Not signed in.' });
    for (const ch of 'Not signed in.') expect(DRAWABLE_CHARS.has(ch), ch).toBe(true);

    // The API client has done what LOG OUT would, as for every screen's request (#506): nobody is signed in (no
    // name, no LOG OUT to claim a session that ended), the client is sent to the account screen, and that screen
    // takes the line once, so a later opening (LOG OUT itself) shows none.
    expect(accountStore.current).toBeNull();
    expect(toAccount).toBe(1);
    expect(takeAccountNotice()).toBe('Not signed in.');
    expect(takeAccountNotice()).toBeNull();
  });

  it('every other refusal keeps the start screen; the server\'s run, an unanswered start and a signed-out one play (#351, #457, #488)', () => {
    const run = { runId: 'r', slots: [] };
    expect(afterStart(run)).toEqual({ to: 'game', run: { serverRun: run } });
    expect(afterStart({ uncounted: 'down' })).toEqual({ to: 'game', run: { notCounted: 'down' } });
    expect(afterStart(null)).toEqual({ to: 'game', run: {} });
    for (const code of Object.values(ApiErrorCode)) {
      const refusal = beginOutcome({ ok: false, error: code, message: 'x' }, { encounter: 'nutshells' });
      // Only `not-signed-in` leaves the start screen; no refusal ever plays a run.
      expect(afterStart(refusal), code).toEqual(code === ApiErrorCode.NotSignedIn ? { to: 'account', line: 'x' } : { to: 'start', refusal });
    }
  });

  it('a refusal says whether it was of the encounter the start named (#457)', () => {
    const named = { encounter: 'nutshells' };
    expect(beginOutcome({ ok: false, error: 'bad-request', message: 'No such encounter.' }, named)).toEqual({ refused: 'No such encounter.', rack: false, encounter: true, signIn: false });
    expect(beginOutcome({ ok: false, error: 'bad-request', message: 'x' }, {})).toMatchObject({ encounter: false });
    expect(beginOutcome({ ok: false, error: 'not-signed-in', message: 'Not signed in.' }, named)).toMatchObject({ encounter: false });
    expect(beginOutcome({ ok: false, error: 'rate-limited', message: 'Slow down.' }, named)).toMatchObject({ encounter: false });
    expect(beginOutcome({ ok: false, error: 'not-taken', message: RACK_TEXT.NOT_TAKEN }, named)).toMatchObject({ rack: true, encounter: false, signIn: false });
  });

  it("the picker's refusal line can be drawn on the start screen, every character", () => {
    for (const ch of PICKER_OFF) expect(DRAWABLE_CHARS.has(ch), ch).toBe(true);
  });

  it("the results screen's line for it names the server's reason, every character drawable", () => {
    const line = notCountedLine(PICKER_OFF);
    expect(line).toBe('Not counted: Picking an encounter is for development and testing.');
    for (const ch of line) expect(DRAWABLE_CHARS.has(ch), ch).toBe(true);
  });

  it('a bad-request to a start that named an encounter makes the client ask the picker again; nothing else does', () => {
    expect(pickerStale({ encounter: 'nutshells' }, { ok: false, error: 'bad-request' })).toBe(true);
    // The default is never sent, so a bad-request without one is about something else.
    expect(pickerStale({}, { ok: false, error: 'bad-request' })).toBe(false);
    expect(pickerStale({ encounter: 'nutshells' }, { ok: false, error: 'rate-limited' })).toBe(false);
    expect(pickerStale({ encounter: 'nutshells' }, { ok: false, error: 'unreachable' })).toBe(false);
    expect(pickerStale({ encounter: 'nutshells' }, { ok: true })).toBe(false);
  });
});

describe('the log a run sends', () => {
  it('is all of it under the cap', () => {
    expect(logToSend([1, 2, 3])).toEqual({ inputs: [1, 2, 3], cut: false });
  });

  it('stops at RUN_MAX_TICKS (20 minutes) and says it was cut, so the run settles as left there instead of being refused', () => {
    const long = new Array<number>(RUN_MAX_TICKS + 30).fill(7);
    const sent = logToSend(long);
    expect(sent.inputs).toHaveLength(RUN_MAX_TICKS);
    expect(sent.cut).toBe(true);
    expect(logToSend(new Array<number>(RUN_MAX_TICKS).fill(0)).cut).toBe(true);
    expect(logToSend(new Array<number>(RUN_MAX_TICKS - 1).fill(0)).cut).toBe(false);
  });
});

describe("the results screen's Rations line", () => {
  const ration = (used: number, found: number, pack: number, store: number) => [{ itemId: 'ration', used, found, pack, store }];
  it('shows USED, FOUND (credited) and TO STORE, each only when not 0, and nothing when nothing moved', () => {
    expect(rationLine(ration(2, 1, 0, 1))).toBe('USED 2  FOUND 1  TO STORE 1');
    expect(rationLine(ration(0, 2, 2, 0))).toBe('FOUND 2');
    expect(rationLine(ration(1, 0, -1, 0))).toBe('USED 1');
    expect(rationLine(ration(0, 0, 0, 0))).toBeNull();
    expect(rationLine([])).toBeNull();
  });

  it('shows LOST between FOUND and TO STORE, also as the only part; the line is as before when nothing was lost (#342)', () => {
    const lost = (used: number, found: number, n: number | undefined, store: number) => [
      { itemId: 'ration', used, found, pack: 0, store, ...(n !== undefined ? { lost: n } : {}) },
    ];
    expect(rationLine(lost(2, 1, 2, 1))).toBe('USED 2  FOUND 1  LOST 2  TO STORE 1');
    // A death with 3 finds and 1 eaten.
    expect(rationLine(lost(1, 0, 3, 0))).toBe('USED 1  LOST 3');
    // A death with the finds untouched: LOST is the only part.
    expect(rationLine(lost(0, 0, 3, 0))).toBe('LOST 3');
    // A cleared run over the tide cap: the surplus.
    expect(rationLine(lost(0, 1, 2, 0))).toBe('FOUND 1  LOST 2');
    // Nothing lost, or a server from before the field: unchanged.
    expect(rationLine(lost(2, 1, 0, 1))).toBe('USED 2  FOUND 1  TO STORE 1');
    expect(rationLine(lost(2, 1, undefined, 1))).toBe('USED 2  FOUND 1  TO STORE 1');
    expect(rationLine(lost(0, 0, 0, 0))).toBeNull();
  });

  it('stays on the RATIONS row up to 177 px drawn, and past that goes whole to its own row 12 px below (#372)', () => {
    const lost = (used: number, found: number, n: number, store: number) => [{ itemId: 'ration', used, found, pack: 0, store, lost: n }];
    const drawn = (items: Parameters<typeof rationLine>[0]): number => measureText(silkscreenFont, rationLine(items) ?? '');
    // The row: the panel's 228 px between cx-114 and cx+114, the label at its left, the line right-aligned.
    const cx = UI_W / 2;
    const labelRight = cx - 114 + measureText(silkscreenFont, 'RATIONS');
    expect(RATION_LINE_ONE_ROW_MAX).toBe(228 - measureText(silkscreenFont, 'RATIONS') - 12);
    expect(rationLineDrop(RATION_LINE_ONE_ROW_MAX)).toBe(0);
    expect(rationLineDrop(RATION_LINE_ONE_ROW_MAX + 1)).toBe(RATION_LINE_DROP);
    expect(RATION_LINE_DROP).toBe(12);
    // Today's lines keep their row, four parts or not: the test is the width.
    for (const items of [lost(1, 0, 2, 0), lost(2, 1, 0, 1), lost(0, 4, 0, 0), lost(4, 0, 4, 0), lost(1, 0, 0, 0)]) {
      const w = drawn(items);
      expect(rationLineDrop(w), rationLine(items) ?? '').toBe(0);
      expect(cx + 114 - w - labelRight, rationLine(items) ?? '').toBeGreaterThanOrEqual(12);
    }
    // The widest line, with two digits a part: two rows, the line inside the panel's width and above the continue hint.
    const widest = lost(12, 12, 12, 12);
    expect(rationLine(widest)).toBe('USED 12  FOUND 12  LOST 12  TO STORE 12');
    const w = drawn(widest);
    expect(rationLineDrop(w)).toBe(12);
    expect(cx + 114 - w).toBeGreaterThanOrEqual(cx - 128);
    // The lowest it gets: seven rows in the panel (SPARKGLASS STOLEN shown); the label is 8 px tall, the line pitch 10.
    const belowY = 78 + 7 * 14 + 14;
    expect(belowY + rationLineDrop(w)).toBeGreaterThanOrEqual(belowY + LABEL_LINE_PITCH);
    expect(belowY + rationLineDrop(w) + 8).toBeLessThanOrEqual(UI_H - 36);
  });

  it('a death shows no FOUND part: its finds are not credited (#209)', () => {
    // Died having eaten 2 (against the lost finds, so the pack is unchanged): only USED.
    expect(rationLine(ration(2, 0, 0, 0))).toBe('USED 2');
    // Died with nothing found: nothing moved, no line.
    expect(rationLine(ration(0, 0, 0, 0))).toBeNull();
  });
});

describe("a run's end nobody answers is sent once more (#535)", () => {
  const SETTLED = { status: 'left', ticks: 90, hash: 7 };
  const NO_ANSWER: ApiResult<typeof SETTLED> = { ok: false, status: 0, error: 'unreachable', message: UNREACHABLE };
  /** `answers` in the order the server gives them; how many ends were sent. */
  const sender = (answers: ApiResult<typeof SETTLED>[]) => {
    const sent = { count: 0 };
    return {
      sent,
      send: () => {
        const res = answers[sent.count] ?? NO_ANSWER;
        sent.count += 1;
        return Promise.resolve(res);
      },
    };
  };

  it('an answered end is sent once, settled or refused', async () => {
    const ok = sender([{ ok: true, value: SETTLED }]);
    expect(await endAnswer(ok.send)).toEqual({ ok: true, value: SETTLED });
    expect(ok.sent.count).toBe(1);
    // The server's own refusal: nothing was done, and the same log would be refused the same.
    for (const error of [ApiErrorCode.RunTooFast, ApiErrorCode.NoRun, ApiErrorCode.RateLimited, ApiErrorCode.NotSignedIn, ApiErrorCode.BadRequest]) {
      const refused = sender([{ ok: false, status: 409, error, message: 'x' }, { ok: true, value: SETTLED }]);
      expect(await endAnswer(refused.send), error).toEqual({ ok: false, status: 409, error, message: 'x' });
      expect(refused.sent.count, error).toBe(1);
    }
  });

  it('an unanswered end is sent a second time, and that answer stands: the settle the first one made', async () => {
    // The timeout or a network error (status 0), and an answer that is not the API's (a proxy's page).
    for (const first of [NO_ANSWER, { ...NO_ANSWER, status: 502 }]) {
      const s = sender([first, { ok: true, value: SETTLED }]);
      expect(await endAnswer(s.send)).toEqual({ ok: true, value: SETTLED });
      expect(s.sent.count).toBe(2);
    }
    // The second end refused: the server's line is what the results screen shows.
    const refused = sender([NO_ANSWER, { ok: false, status: 409, error: ApiErrorCode.RunTooFast, message: 'That run is longer than the clock allows.' }]);
    expect(await endAnswer(refused.send)).toMatchObject({ ok: false, error: 'run-too-fast' });
    expect(refused.sent.count).toBe(2);
  });

  it('never a third time: two ends nobody answered are "can\'t reach the server"', async () => {
    const s = sender([NO_ANSWER, NO_ANSWER, { ok: true, value: SETTLED }]);
    expect(await endAnswer(s.send)).toEqual(NO_ANSWER);
    expect(s.sent.count).toBe(2);
  });
});

describe("the run queue: an unanswered end's second send goes before the next start (#535)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    accountStore.current = null;
  });

  const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  it('serverRuns.end with a begin queued behind it: end, end, start, and the settle is the second end\'s', async () => {
    const remembrance = REMEMBRANCES[0];
    if (remembrance === undefined) throw new Error('no remembrance in creation.json');
    accountStore.current = {
      account: { username: 'tester', createdAt: '2026-01-01T00:00:00.000Z' },
      kindled: { name: 'Mira', remembrance, clayTone: DEFAULT_CLAY_TONE, createdAt: '2026-01-01T00:00:00.000Z' },
    };
    const settled: RunEndResponse = { status: 'left', ticks: 3, hash: 7, items: [], inventory: { purse: [], pack: [], store: [], baskets: {}, slots: [] } };
    const started: RunStartResponse = { runId: 'run-2', slots: [] };
    // What reached the server, in order, and the first end's answer held back until the test lets it fail.
    const calls: { route: string; body: unknown }[] = [];
    let failFirstEnd: () => void = () => undefined;
    const firstEndOut = new Promise<void>((resolve) => {
      vi.stubGlobal('fetch', (route: string, init: RequestInit) => {
        calls.push({ route, body: typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : null });
        if (route === ApiRoute.RunStart) return Promise.resolve(json(started));
        if (calls.filter((c) => c.route === ApiRoute.RunEnd).length === 1) {
          // The first end: nobody answers (the connection drops), but only once the next start is already queued.
          return new Promise<Response>((_, reject) => {
            failFirstEnd = () => {
              reject(new TypeError('network down'));
            };
            resolve();
          });
        }
        return Promise.resolve(json(settled));
      });
    });

    const inputs = [1, 2, 3];
    const end = serverRuns.end('run-1', inputs);
    // The player starts the next run while the first end is still out.
    const begin = serverRuns.begin({ seed: 2, weapon: 'hookblade' });
    await firstEndOut;
    // Nothing overtakes the end: the start has not been sent.
    expect(calls.map((c) => c.route)).toEqual([ApiRoute.RunEnd]);
    failFirstEnd();

    expect(await end).toEqual(settled);
    expect(await begin).toEqual(started);
    // The same end twice, then the start: a start between them would close run-1 as abandoned.
    expect(calls.map((c) => c.route)).toEqual([ApiRoute.RunEnd, ApiRoute.RunEnd, ApiRoute.RunStart]);
    expect(calls[0]?.body).toEqual({ runId: 'run-1', inputs });
    expect(calls[1]?.body).toEqual({ runId: 'run-1', inputs });
    expect(calls[2]?.body).toEqual({ seed: 2, weapon: 'hookblade' });
    // The second end's answer stands: the run is settled, not "not counted".
    expect(serverRuns.settle('run-1')).toEqual(settled);
    expect(serverRuns.refusal('run-1')).toBeNull();
    expect(serverRuns.last()).toEqual(settled);
  });

  it('two ends nobody answers: still end, end, start, and the run is "not counted" with the line', async () => {
    accountStore.current = {
      account: { username: 'tester', createdAt: '2026-01-01T00:00:00.000Z' },
      kindled: { name: 'Mira', remembrance: REMEMBRANCES[0] ?? 'ash', clayTone: DEFAULT_CLAY_TONE, createdAt: '2026-01-01T00:00:00.000Z' },
    };
    const routes: string[] = [];
    vi.stubGlobal('fetch', (route: string) => {
      routes.push(route);
      return route === ApiRoute.RunStart ? Promise.resolve(json({ runId: 'run-4', slots: [] })) : Promise.reject(new TypeError('network down'));
    });
    const end = serverRuns.end('run-3', [4]);
    const begin = serverRuns.begin({ seed: 4, weapon: 'hookblade' });
    expect(await end).toBeNull();
    expect(await begin).toEqual({ runId: 'run-4', slots: [] });
    expect(routes).toEqual([ApiRoute.RunEnd, ApiRoute.RunEnd, ApiRoute.RunStart]);
    expect(serverRuns.refusal('run-3')).toBe(UNREACHABLE);
    expect(serverRuns.settle('run-3')).toBeNull();
  });
});

describe("a run's end still unanswered: the results screen's waiting line (#544)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    accountStore.current = null;
  });

  const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  /** Long enough for every promise callback already due to run. */
  const turn = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

  it('counts from the first send through both sends, and goes with the answer', async () => {
    const settled: RunEndResponse = { status: 'left', ticks: 3, hash: 7, items: [], inventory: { purse: [], pack: [], store: [], baskets: {}, slots: [] } };
    // Each end waits until the test answers it.
    const outs: { fail: () => void; answer: () => void }[] = [];
    vi.stubGlobal('fetch', () =>
      new Promise<Response>((resolve, reject) => {
        outs.push({
          fail: () => {
            reject(new TypeError('network down'));
          },
          answer: () => {
            resolve(json(settled));
          },
        });
      }),
    );
    // The test's own clock: no waiting, and nothing read from the wall.
    let clock = 100_000;
    expect(serverRuns.endWaiting('run-w1', clock)).toBe(false);
    const end = serverRuns.end('run-w1', [1, 2], () => clock);
    await turn();
    expect(outs.length).toBe(1);
    // Under 5 s: nothing.
    expect(serverRuns.endWaiting('run-w1', 100_000)).toBe(false);
    expect(serverRuns.endWaiting('run-w1', 104_999)).toBe(false);
    // At 5 s: the line, for this run only.
    expect(serverRuns.endWaiting('run-w1', 105_000)).toBe(true);
    expect(serverRuns.endWaiting('run-other', 105_000)).toBe(false);
    // The first send is given up at 25 s and the end goes out again: one wait, still counted from the first send, so
    // the line never leaves and does not start over.
    clock = 125_000;
    outs[0]?.fail();
    await turn();
    expect(outs.length).toBe(2);
    expect(serverRuns.endWaiting('run-w1', 125_001)).toBe(true);
    expect(serverRuns.endWaiting('run-w1', 149_999)).toBe(true);
    // The answer: the line goes, and the settle is what the screen shows.
    outs[1]?.answer();
    expect(await end).toEqual(settled);
    expect(serverRuns.endWaiting('run-w1', 150_000)).toBe(false);
    expect(serverRuns.settle('run-w1')).toEqual(settled);
  });

  it('goes when the client gives up on both sends: "Not counted" has the place', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('network down')));
    const end = serverRuns.end('run-w2', [1], () => 0);
    expect(await end).toBeNull();
    expect(serverRuns.endWaiting('run-w2', 50_000)).toBe(false);
    expect(serverRuns.refusal('run-w2')).toBe(UNREACHABLE);
  });

  it('an end queued behind another counts from its own first send, not from the queueing', async () => {
    const answers: (() => void)[] = [];
    vi.stubGlobal('fetch', () =>
      new Promise<Response>((resolve) => {
        answers.push(() => {
          resolve(json({ error: 'no-run', message: 'No such run.' }, 404));
        });
      }),
    );
    let clock = 0;
    const first = serverRuns.end('run-w3', [1], () => clock);
    const second = serverRuns.end('run-w4', [1], () => clock);
    await turn();
    // Only the first is with the server: the second has not been sent, so it is not waiting for an answer yet.
    expect(answers.length).toBe(1);
    expect(serverRuns.endWaiting('run-w3', 6_000)).toBe(true);
    expect(serverRuns.endWaiting('run-w4', 6_000)).toBe(false);
    clock = 6_000;
    answers[0]?.();
    await first;
    await turn();
    expect(answers.length).toBe(2);
    expect(serverRuns.endWaiting('run-w4', 10_999)).toBe(false);
    expect(serverRuns.endWaiting('run-w4', 11_000)).toBe(true);
    answers[1]?.();
    await second;
    expect(serverRuns.endWaiting('run-w4', 20_000)).toBe(false);
  });
});
