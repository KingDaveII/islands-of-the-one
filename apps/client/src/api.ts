import {
  API_REQUEST_TIMEOUT_MS,
  ApiErrorCode,
  ApiRoute,
  HEALTH_ROUTE,
  isApiErrorBody,
  isHealthResponse,
  isHoldingResponse,
  isInventoryResponse,
  isKindledResponse,
  isMeResponse,
  isPickupsResponse,
  isPickupTakeResponse,
  isRunEndResponse,
  isRunStartResponse,
  PROTOCOL_HEADER,
  PROTOCOL_VERSION,
  type AwaySeenRequest,
  type CreateKindledRequest,
  type CredentialsRequest,
  type HealthResponse,
  type HoldingResponse,
  type HoldingStationRequest,
  type InventoryMoveRequest,
  type InventoryResponse,
  type InventorySlotRequest,
  type KindledView,
  type MeResponse,
  type PlotNameRequest,
  type PlotPieceRequest,
  type PlotSowRequest,
  type PlotTakeDownRequest,
  type RackChooseRequest,
  type RunEndRequest,
  type RunEndResponse,
  type RunStartRequest,
  type RunStartResponse,
  type WritFeedRequest,
  type WritNameRequest,
  type PickupsResponse,
  type PickupTakeRequest,
  type PickupTakeResponse,
} from '@iot/shared';

/**
 * The typed client of the server's JSON API (docs/design/accounts.md): same
 * origin, cookies included, routes and response guards from @iot/shared. A
 * response that fails its guard counts as a failure, like a network error.
 */
export type ApiResult<T> =
  | { ok: true; value: T }
  /** status 0: no answer (the network is down, or the request's timeout ran out); `unreachable` with a status: not the API's JSON. */
  | { ok: false; status: number; error: ApiErrorCode | 'unreachable'; message: string };

export const UNREACHABLE = "Can't reach the server. Try again in a moment.";
/**
 * The waiting line (Lore §14.3, #543): a request of the player's still unanswered after `waitingLineMs` shows it
 * where its refusal would show (game/waitingLine.ts, #544). Its neighbour above takes the place if the client gives up.
 */
export const STILL_WAITING = 'Still waiting for the server.';

type Fetch = (input: string, init: RequestInit) => Promise<Response>;

/**
 * Whether a failure is the server's own word (a refusal with its code: nothing was done) or no word at all
 * (`unreachable`: a network error, the timeout, an answer that is not the API's). After the second the client does
 * not know whether the server applied the request: a screen that sent a mutating one reads the state again instead
 * of taking it as not done (#530).
 */
export function unanswered<T>(res: ApiResult<T>): boolean {
  return !res.ok && res.error === 'unreachable';
}

/** One request and its answer, read to the end; `signal` is the timeout's (an aborted fetch rejects: no answer). */
async function answerOf<T>(
  fetchFn: Fetch,
  route: string,
  method: 'GET' | 'POST',
  body: unknown,
  guard: ((value: unknown) => value is T) | null,
  signal: AbortSignal,
): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetchFn(route, {
      method,
      credentials: 'include',
      signal,
      headers: { [PROTOCOL_HEADER]: String(PROTOCOL_VERSION), ...(method === 'POST' ? { 'content-type': 'application/json' } : {}) },
      ...(method === 'POST' ? { body: JSON.stringify(body ?? {}) } : {}),
    });
  } catch {
    return { ok: false, status: 0, error: 'unreachable', message: UNREACHABLE };
  }
  if (res.status === 204 && guard === null) return { ok: true, value: undefined as T };
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    return { ok: false, status: res.status, error: 'unreachable', message: UNREACHABLE };
  }
  if (res.ok && guard?.(json)) return { ok: true, value: json };
  if (!res.ok && isApiErrorBody(json))
    return { ok: false, status: res.status, error: json.error, message: json.message };
  return { ok: false, status: res.status, error: 'unreachable', message: UNREACHABLE };
}

/**
 * One request, answered once: by the server, or, when nothing has come after `timeoutMs` (`requestTimeoutMs` in
 * api.json; the answer's body counts), as a network error is (status 0, `unreachable`), so no screen waits for ever
 * on a connection that stalled (#530). The request is aborted then, and whatever the server still says to it is
 * never handed to anyone: the caller has had its one answer. The server may have applied the request all the same
 * (`unanswered`).
 */
function request<T>(
  fetchFn: Fetch,
  route: string,
  method: 'GET' | 'POST',
  body: unknown,
  guard: ((value: unknown) => value is T) | null,
  timeoutMs: number,
): Promise<ApiResult<T>> {
  const abort = new AbortController();
  return new Promise<ApiResult<T>>((resolve) => {
    const timer = setTimeout(() => {
      resolve({ ok: false, status: 0, error: 'unreachable', message: UNREACHABLE });
      abort.abort();
    }, timeoutMs);
    void answerOf(fetchFn, route, method, body, guard, abort.signal).then((res) => {
      clearTimeout(timer);
      resolve(res);
    });
  });
}

export interface Api {
  /** The signed-in account and its Kindled; `not-signed-in` without a session. */
  me(): Promise<ApiResult<MeResponse>>;
  register(body: CredentialsRequest): Promise<ApiResult<MeResponse>>;
  login(body: CredentialsRequest): Promise<ApiResult<MeResponse>>;
  logout(): Promise<ApiResult<undefined>>;
  createKindled(body: CreateKindledRequest): Promise<ApiResult<KindledView>>;
  /** The signed-in Kindled's items by place, each in items.json order; `no-kindled` before creation. */
  inventory(): Promise<ApiResult<InventoryResponse>>;
  /** Move items between two places; answers the new inventory, or `pack-full`, `stack-limit`, `insufficient`, `wrong-place`, `bad-request`. */
  move(body: InventoryMoveRequest): Promise<ApiResult<InventoryResponse>>;
  /** The server's build (its /health, same origin); `unreachable` when the page's origin doesn't serve it. */
  health(): Promise<ApiResult<HealthResponse>>;
  /** The holding (docs/design/holding.md), settled: the baskets, the active action, the server's clock, the skills. */
  holding(): Promise<ApiResult<HoldingResponse>>;
  /** Start or switch to working a station; `unknown-station`, `no-action` (the post). */
  holdingWork(body: HoldingStationRequest): Promise<ApiResult<HoldingResponse>>;
  /** Settle and clear the active action. */
  holdingStop(): Promise<ApiResult<HoldingResponse>>;
  /** Take all: what fits of a station's basket into the store; the answer's `take` says what moved and what stayed. */
  holdingTake(body: HoldingStationRequest): Promise<ApiResult<HoldingResponse>>;
  /** The away card seen (M2 Task 7): dismiss the card drawn with this `to`; 204 either way. */
  awaySeen(body: AwaySeenRequest): Promise<ApiResult<undefined>>;
  /** Name the island (once): the typed Name; the server hears its letters. `name-refused`, `already-named`. */
  writName(body: WritNameRequest): Promise<ApiResult<HoldingResponse>>;
  /** Feed the Writ: a count of a kind, or `fill` (wild slivers). `unnamed`, `not-sparkglass`, `insufficient`, `full`, `too-much`. */
  writFeed(body: WritFeedRequest): Promise<ApiResult<HoldingResponse>>;
  /** Ask Kesh for the sliver that is due (his first, else this tide's): one wild sliver into the pack. `not-due`, `pack-full`. */
  keshSliver(): Promise<ApiResult<HoldingResponse>>;
  /** Ask Kesh for his word tile (once the island has a Name, while the word isn't known). `not-due`. */
  keshWord(): Promise<ApiResult<HoldingResponse>>;
  /** Ask Kesh for his seeds (once a plot has been named, once): into the pack. `not-due`, `pack-full`. */
  keshSeeds(): Promise<ApiResult<HoldingResponse>>;
  /** Name a plot with a plot sentence (M2 Task 5). `unknown-plot`, `unnamed`, `faded`, `unknown-word`, `wrong-slot`, `no-ground`, `unchanged`, `sentence-refused`, `insufficient`. */
  plotsName(body: PlotNameRequest): Promise<ApiResult<HoldingResponse>>;
  /** Sow a named field with its seed (M2 Task 5). `unknown-plot`, `unnamed-plot`, `faded`, `already-sown`, `insufficient`. */
  plotsSow(body: PlotSowRequest): Promise<ApiResult<HoldingResponse>>;
  /** Build a piece in a named plot (M2 Task 6). `unknown-plot`, `unnamed-plot`, `faded`, `unknown-piece`, `already-built`, `needs-line`, `needs-skill`, `limit`, `blocked`, `insufficient`. */
  plotsBuild(body: PlotPieceRequest): Promise<ApiResult<HoldingResponse>>;
  /** Move a standing piece, free. `unknown-plot`, `unnamed-plot`, `faded`, `not-built`, `blocked`. */
  plotsMove(body: PlotPieceRequest): Promise<ApiResult<HoldingResponse>>;
  /** Take a standing piece down, every material back into the store. `unknown-plot`, `unnamed-plot`, `faded`, `not-built`, `store-full`. */
  plotsTakeDown(body: PlotTakeDownRequest): Promise<ApiResult<HoldingResponse>>;
  /** Choose the weapon a run takes, at the rack (M2 Task 8). `not-owned`, `not-ready`. */
  rackChoose(body: RackChooseRequest): Promise<ApiResult<HoldingResponse>>;
  /** Assign a consumable to a slot (0 is Q, 1 is F) or clear it (null); answers the inventory. `bad-request`. */
  inventorySlot(body: InventorySlotRequest): Promise<ApiResult<InventoryResponse>>;
  /** Start a run: the server records it and fills the slots from the pack. `bad-request`. */
  runStart(body: RunStartRequest): Promise<ApiResult<RunStartResponse>>;
  /** End a run with its input log: the server replays it and settles the consumables. `no-run`, `bad-request`. */
  runEnd(body: RunEndRequest): Promise<ApiResult<RunEndResponse>>;
  /** The pickups no longer in this Kindled's world (docs/design/inventory.md "Pickups"): drawn as their bare cells, never prompted. */
  pickups(): Promise<ApiResult<PickupsResponse>>;
  /** The Take of a placed pickup, in an open run: what went into the pack. `no-pickup`, `already-taken`, `pack-full`, `stack-limit`, `rate-limited`. */
  pickupTake(body: PickupTakeRequest): Promise<ApiResult<PickupTakeResponse>>;
}

/** `timeoutMs`: how long each request waits for its answer (tests shorten it; the game's is api.json's). */
export function createApi(fetchFn: Fetch = (input, init) => fetch(input, init), timeoutMs: number = API_REQUEST_TIMEOUT_MS): Api {
  /**
   * Every request but the account's own (log in, register, log out) and /health: a `not-signed-in` answer to it
   * ends the session on the client (`watched`).
   */
  const ask = <T>(
    route: string,
    method: 'GET' | 'POST',
    body: unknown,
    guard: ((value: unknown) => value is T) | null,
  ): Promise<ApiResult<T>> => watched(() => request(fetchFn, route, method, body, guard, timeoutMs));
  return {
    me: () => ask(ApiRoute.Me, 'GET', undefined, isMeResponse),
    register: (body) => request(fetchFn, ApiRoute.Register, 'POST', body, isMeResponse, timeoutMs),
    login: (body) => request(fetchFn, ApiRoute.Login, 'POST', body, isMeResponse, timeoutMs),
    logout: () => {
      // The log-out counts from the moment it is sent, not from its answer: nobody is signed in any more, so a
      // request still on its way that is answered `not-signed-in` first is no news (`watched`), and the form opens
      // with no line. Whatever the server answers, the screen that asked goes to the form.
      accountStore.current = null;
      return request<undefined>(fetchFn, ApiRoute.Logout, 'POST', {}, null, timeoutMs);
    },
    createKindled: async (body) => {
      const res = await ask(ApiRoute.Kindled, 'POST', body, isKindledResponse);
      return res.ok ? { ok: true, value: res.value.kindled } : res;
    },
    inventory: () => ask(ApiRoute.Inventory, 'GET', undefined, isInventoryResponse),
    move: (body) => ask(ApiRoute.InventoryMove, 'POST', body, isInventoryResponse),
    health: () => request(fetchFn, HEALTH_ROUTE, 'GET', undefined, isHealthResponse, timeoutMs),
    holding: () => ask(ApiRoute.Holding, 'GET', undefined, isHoldingResponse),
    holdingWork: (body) => ask(ApiRoute.HoldingWork, 'POST', body, isHoldingResponse),
    holdingStop: () => ask(ApiRoute.HoldingStop, 'POST', {}, isHoldingResponse),
    holdingTake: (body) => ask(ApiRoute.HoldingTake, 'POST', body, isHoldingResponse),
    awaySeen: (body) => ask<undefined>(ApiRoute.HoldingAwaySeen, 'POST', body, null),
    writName: (body) => ask(ApiRoute.WritName, 'POST', body, isHoldingResponse),
    writFeed: (body) => ask(ApiRoute.WritFeed, 'POST', body, isHoldingResponse),
    keshSliver: () => ask(ApiRoute.KeshSliver, 'POST', {}, isHoldingResponse),
    keshWord: () => ask(ApiRoute.KeshWord, 'POST', {}, isHoldingResponse),
    keshSeeds: () => ask(ApiRoute.KeshSeeds, 'POST', {}, isHoldingResponse),
    plotsName: (body) => ask(ApiRoute.PlotsName, 'POST', body, isHoldingResponse),
    plotsSow: (body) => ask(ApiRoute.PlotsSow, 'POST', body, isHoldingResponse),
    plotsBuild: (body) => ask(ApiRoute.PlotsBuild, 'POST', body, isHoldingResponse),
    plotsMove: (body) => ask(ApiRoute.PlotsMove, 'POST', body, isHoldingResponse),
    plotsTakeDown: (body) => ask(ApiRoute.PlotsTakeDown, 'POST', body, isHoldingResponse),
    rackChoose: (body) => ask(ApiRoute.RackChoose, 'POST', body, isHoldingResponse),
    inventorySlot: (body) => ask(ApiRoute.InventorySlot, 'POST', body, isInventoryResponse),
    runStart: (body) => ask(ApiRoute.RunStart, 'POST', body, isRunStartResponse),
    runEnd: (body) => ask(ApiRoute.RunEnd, 'POST', body, isRunEndResponse),
    pickups: () => ask(ApiRoute.Pickups, 'GET', undefined, isPickupsResponse),
    pickupTake: (body) => ask(ApiRoute.PickupTake, 'POST', body, isPickupTakeResponse),
  };
}

export const api = createApi();

/** The sign-in the client is in: a count that moves whenever who is signed in is set, so a request knows its own. */
let signIn = 0;
let signedIn: MeResponse | null = null;

/**
 * Who is signed in, kept between scenes (null until /api/me answers, or after logging out), and `notice`: the one
 * line the account screen shows when it next opens (why the player is back on it), taken once.
 */
export const accountStore = {
  get current(): MeResponse | null {
    return signedIn;
  },
  set current(me: MeResponse | null) {
    signedIn = me;
    signIn += 1;
  },
  notice: null as string | null,
};

/**
 * The server said the session is gone while the page stayed open (#488): nobody is signed in any more, and the
 * account screen says so with the server's line when it opens next. Nothing is sent: there is no session left to
 * end. `watched` is its one caller in the game.
 */
export function sessionEnded(line: string): void {
  accountStore.current = null;
  accountStore.notice = line;
}

/** The account screen's line for this opening, or null; read once, so a later opening (LOG OUT) shows none. */
export function takeAccountNotice(): string | null {
  const line = accountStore.notice;
  accountStore.notice = null;
  return line;
}

let leave: (() => void) | null = null;

/**
 * What takes the player to the account screen when the session has ended (main.ts: it stops the scenes that run and
 * starts the account scene). Called once per ended session, after the account was forgotten, and before the request
 * that found out resolves for its caller.
 */
export function onSessionEnded(go: (() => void) | null): void {
  leave = go;
}

/**
 * The one place a session that ended under the open page is acted on (GAME DESIGN, "A start the server refuses":
 * one rule for every screen; #488, #506). A request sent while an account was signed in and answered
 * `not-signed-in` (the code decides, not the words) forgets the account, leaves the server's line for the account
 * screen and goes there, as LOG OUT would; the screen that asked is stopped before it sees the answer. Not a
 * request sent with nobody signed in (the page's first `me()`, a signed-out run: that answer is no news), and not
 * the answer to a request of an earlier sign-in: it arrives after a log-out was sent (`logout` forgets the account
 * as it leaves, before its own answer), or after the session's end was already acted on, perhaps with the player
 * signed in again, and says nothing about the sign-in there is now.
 */
function watched<T>(send: () => Promise<ApiResult<T>>): Promise<ApiResult<T>> {
  const sent = signedIn === null ? null : signIn;
  return send().then((res) => {
    if (!res.ok && res.error === ApiErrorCode.NotSignedIn && sent !== null && sent === signIn) {
      sessionEnded(res.message);
      leave?.();
    }
    return res;
  });
}
