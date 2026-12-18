import {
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
  type ApiErrorCode,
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
  /** status 0: no answer (network down, or not JSON from the API). */
  | { ok: false; status: number; error: ApiErrorCode | 'unreachable'; message: string };

export const UNREACHABLE = "Can't reach the server. Try again in a moment.";

type Fetch = (input: string, init: RequestInit) => Promise<Response>;

async function request<T>(
  fetchFn: Fetch,
  route: string,
  method: 'GET' | 'POST',
  body: unknown,
  guard: ((value: unknown) => value is T) | null,
): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetchFn(route, {
      method,
      credentials: 'include',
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

export function createApi(fetchFn: Fetch = (input, init) => fetch(input, init)): Api {
  return {
    me: () => request(fetchFn, ApiRoute.Me, 'GET', undefined, isMeResponse),
    register: (body) => request(fetchFn, ApiRoute.Register, 'POST', body, isMeResponse),
    login: (body) => request(fetchFn, ApiRoute.Login, 'POST', body, isMeResponse),
    logout: () => request<undefined>(fetchFn, ApiRoute.Logout, 'POST', {}, null),
    createKindled: async (body) => {
      const res = await request(fetchFn, ApiRoute.Kindled, 'POST', body, isKindledResponse);
      return res.ok ? { ok: true, value: res.value.kindled } : res;
    },
    inventory: () => request(fetchFn, ApiRoute.Inventory, 'GET', undefined, isInventoryResponse),
    move: (body) => request(fetchFn, ApiRoute.InventoryMove, 'POST', body, isInventoryResponse),
    health: () => request(fetchFn, HEALTH_ROUTE, 'GET', undefined, isHealthResponse),
    holding: () => request(fetchFn, ApiRoute.Holding, 'GET', undefined, isHoldingResponse),
    holdingWork: (body) => request(fetchFn, ApiRoute.HoldingWork, 'POST', body, isHoldingResponse),
    holdingStop: () => request(fetchFn, ApiRoute.HoldingStop, 'POST', {}, isHoldingResponse),
    holdingTake: (body) => request(fetchFn, ApiRoute.HoldingTake, 'POST', body, isHoldingResponse),
    awaySeen: (body) => request<undefined>(fetchFn, ApiRoute.HoldingAwaySeen, 'POST', body, null),
    writName: (body) => request(fetchFn, ApiRoute.WritName, 'POST', body, isHoldingResponse),
    writFeed: (body) => request(fetchFn, ApiRoute.WritFeed, 'POST', body, isHoldingResponse),
    keshSliver: () => request(fetchFn, ApiRoute.KeshSliver, 'POST', {}, isHoldingResponse),
    keshWord: () => request(fetchFn, ApiRoute.KeshWord, 'POST', {}, isHoldingResponse),
    keshSeeds: () => request(fetchFn, ApiRoute.KeshSeeds, 'POST', {}, isHoldingResponse),
    plotsName: (body) => request(fetchFn, ApiRoute.PlotsName, 'POST', body, isHoldingResponse),
    plotsSow: (body) => request(fetchFn, ApiRoute.PlotsSow, 'POST', body, isHoldingResponse),
    plotsBuild: (body) => request(fetchFn, ApiRoute.PlotsBuild, 'POST', body, isHoldingResponse),
    plotsMove: (body) => request(fetchFn, ApiRoute.PlotsMove, 'POST', body, isHoldingResponse),
    plotsTakeDown: (body) => request(fetchFn, ApiRoute.PlotsTakeDown, 'POST', body, isHoldingResponse),
    rackChoose: (body) => request(fetchFn, ApiRoute.RackChoose, 'POST', body, isHoldingResponse),
    inventorySlot: (body) => request(fetchFn, ApiRoute.InventorySlot, 'POST', body, isInventoryResponse),
    runStart: (body) => request(fetchFn, ApiRoute.RunStart, 'POST', body, isRunStartResponse),
    runEnd: (body) => request(fetchFn, ApiRoute.RunEnd, 'POST', body, isRunEndResponse),
    pickups: () => request(fetchFn, ApiRoute.Pickups, 'GET', undefined, isPickupsResponse),
    pickupTake: (body) => request(fetchFn, ApiRoute.PickupTake, 'POST', body, isPickupTakeResponse),
  };
}

export const api = createApi();

/**
 * Who is signed in, kept between scenes (null until /api/me answers, or after logging out), and `notice`: the one
 * line the account screen shows when it next opens (why the player is back on it), taken once.
 */
export const accountStore = {
  current: null as MeResponse | null,
  notice: null as string | null,
};

/**
 * The server said the session is gone while the page stayed open (#488): nobody is signed in any more, and the
 * account screen says so with the server's line when it opens next. The caller then goes to the account screen, as
 * LOG OUT does. Nothing is sent: there is no session left to end.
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
