import { ApiErrorCode, itemDef, pickupPackFullText, TOAST_MS, type InteractableType, type PickupsResponse, type PickupTakeResponse } from '@iot/shared';
import type { ApiResult } from '../api.js';
import type { Interactable } from './interact.js';

/**
 * A placed Pickup as the client shows it (docs/design/inventory.md "Pickups",
 * readability.md §2f; #377), pure so it is tested in node. The client decides
 * nothing: it reads which pickups have left this Kindled's world
 * (`GET /api/pickups`), sends the Take as an intent and shows the server's
 * answer.
 *
 * - Until the server has said what is gone, nothing of a pickup shows (no
 *   thing, no bare cell, no prompt): a Shell already taken never flashes up.
 *   The question is asked on every room entered until it is answered
 *   (`GoneAsk`).
 *   Without a server run (signed out, a run the server did not count) there
 *   is no Kindled whose world a pickup stands in and no open run for a Take,
 *   so it stays that way for the whole run.
 * - A pickup in `gone` is its bare cell: no prompt, no tooltip.
 * - A Take answered `no-pickup` takes the thing out quietly, with no bare
 *   cell (`absent`): the server says it is not here for this Kindled.
 */
export class PickupWorld {
  /** The definitions no longer in this Kindled's world, or null until the server has answered. */
  private gone: Set<string> | null = null;
  /** Definitions the server answered `no-pickup` for: not drawn at all. */
  private readonly absent = new Set<string>();
  /** Takes sent and not answered yet: a second press of the same thing waits. */
  private readonly pending = new Set<string>();

  /** Whether the server has said what is gone. */
  get known(): boolean {
    return this.gone !== null;
  }

  /** The server's `gone` list (`GET /api/pickups`). Takes answered before it stay gone. */
  setGone(ids: readonly string[]): void {
    this.gone = new Set([...(this.gone ?? []), ...ids]);
  }

  /** How a pickup shows: standing, its bare cell, or not at all. */
  look(id: string): PlacedLook | null {
    if (this.gone === null || this.absent.has(id)) return null;
    return this.gone.has(id) ? 'bare' : 'standing';
  }

  /** Whether a Take of `id` may be sent now: it stands, and no Take of it is on its way. Marks it sent. */
  begin(id: string): boolean {
    if (this.look(id) !== 'standing' || this.pending.has(id)) return false;
    this.pending.add(id);
    return true;
  }

  /** The server's answer to the Take of `id`: what the scene shows for it. */
  answer(id: string, result: ApiResult<PickupTakeResponse>): TakeOutcome {
    this.pending.delete(id);
    const outcome = takeOutcome(result);
    if (outcome.kind === 'taken' && outcome.gone) this.setGone([id]);
    else if (outcome.kind === 'gone') this.setGone([id]);
    else if (outcome.kind === 'absent') this.absent.add(id);
    return outcome;
  }
}

export type PlacedLook = 'standing' | 'bare';

/** What a Take's answer shows. */
export type TakeOutcome =
  /** Granted: the float's text; `gone` says the thing has left this Kindled's world (the bare cell shows at once). */
  | { kind: 'taken'; float: string; gone: boolean }
  /** Refused, the pack is full: LORE's line, shown on every refused press; the thing stands and the prompt stays. */
  | { kind: 'full'; line: string }
  /** Its claim is spent (`already-taken`): the bare cell, quietly. */
  | { kind: 'gone' }
  /** Not here for this Kindled (`no-pickup`): out of the room, quietly. */
  | { kind: 'absent' }
  /** Anything else (the rate limit, no answer, a session that ended): the thing stands and the press can be made again. */
  | { kind: 'stands' };

/** The float of a successful Take: `+1 GLOWING SHELL`, the item's name from items.json in capitals. */
export function takeFloat(itemId: string, quantity: number): string {
  const name = itemDef(itemId)?.name ?? itemId.replaceAll('-', ' ');
  return `+${quantity} ${name.toUpperCase()}`;
}

/** How a float over the world is drawn (`Fx.float`): sim px over the thing's point, its life, and its ink. */
export interface FloatDraw {
  rise: number;
  ms: number;
  /** A colour token for a coloured number with its drop shadow; absent, the word is the world's dark ink (`worldWord`), with no shadow. */
  color?: number;
}

/**
 * The Take float's drawing (readability.md §2f point 7, ART's ruling of 2026-12-16, #462/#475): 900 ms, rising from
 * 14 sim px over the thing's point, leaving by `blinkOut`, in dark ink with no shadow: no colour. It was spark-amber
 * with the shadow (#377), about 1.2:1 on the pale floor, and amber means Sparkglass; the words are a name, not a
 * coloured number. One ink for every placed pickup, whatever the thing.
 */
export const TAKE_FLOAT_DRAW: FloatDraw = { rise: 14, ms: 900 };

/**
 * What an answer to `POST /api/pickups/take` shows. A full pack shows the line the server answered with (LORE's
 * `packFull`); a `stack-limit` refusal shows the same line (GAME DESIGN, "The first Pickup": a stack-limit-1 item
 * already held is refused with the pack-full line until LORE gives a closer one).
 */
export function takeOutcome(result: ApiResult<PickupTakeResponse>): TakeOutcome {
  if (result.ok) return { kind: 'taken', float: takeFloat(result.value.itemId, result.value.quantity), gone: result.value.gone };
  switch (result.error) {
    case ApiErrorCode.PackFull:
      return { kind: 'full', line: result.message || (pickupPackFullText() ?? '') };
    case ApiErrorCode.StackLimit:
      return { kind: 'full', line: pickupPackFullText() ?? result.message };
    case ApiErrorCode.AlreadyTaken:
      return { kind: 'gone' };
    case ApiErrorCode.NoPickup:
      return { kind: 'absent' };
    default:
      return { kind: 'stands' };
  }
}

/** A placed pickup to draw: where (sim units, the centre of its cell) and how. */
export interface PlacedPickup {
  id: string;
  x: number;
  y: number;
  look: PlacedLook;
}

/** The pickups of a room to draw, from its interactables: each standing or as its bare cell; none until `world` is known. */
export function placedPickups(things: readonly Interactable[], world: PickupWorld): PlacedPickup[] {
  return things.flatMap((t) => {
    const look = t.type === 'pickup' ? world.look(t.id) : null;
    return look ? [{ id: t.id, x: t.x, y: t.y, look }] : [];
  });
}

/**
 * The things of a room the prompt may be for: those whose press does something (`pressed` says whether the scene has
 * a handler for the type), less the pickups that do not stand (gone, absent, not known yet). A thing of a type with
 * no handler never prompts, so no prompt is shown whose press does nothing (#464).
 */
export function promptable(things: readonly Interactable[], world: PickupWorld, pressed: (type: InteractableType) => boolean): Interactable[] {
  return things.filter((t) => pressed(t.type) && (t.type !== 'pickup' || world.look(t.id) === 'standing'));
}

/**
 * Asking the server what is gone (`GET /api/pickups`), for one run's `world` (#464). `want()` asks unless the answer
 * is in or a question is on its way; the scene calls it on every room entered, the first included. A question that
 * got no answer (the network, a 5xx, no JSON) is asked again once, at once; if that fails too, the next room entered
 * asks afresh. So a failure at the start of a run no longer hides the pickups for the whole run, and nothing is ever
 * asked on a timer.
 *
 * A refusal is not a failure (#483). The server answered, and asking again at once would get the same answer, so a
 * 4xx is never asked twice in a row: the rate limit waits for the next room entered, and "not signed in" or "no
 * Kindled" (`401`, `404`) ends the asking for the run, since nothing in a run brings the session or the Kindled back.
 */
export class GoneAsk {
  private asking = false;
  /** The server said this run has nobody to ask for: no more questions. */
  private refused = false;

  constructor(
    private readonly world: PickupWorld,
    private readonly ask: () => Promise<ApiResult<PickupsResponse>>,
  ) {}

  want(): void {
    if (this.world.known || this.asking || this.refused) return;
    this.asking = true;
    void this.tryTwice().finally(() => {
      this.asking = false;
    });
  }

  private async tryTwice(): Promise<void> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await this.ask().catch(() => null);
      if (res?.ok) {
        this.world.setGone(res.value.gone);
        return;
      }
      if (res && res.error !== 'unreachable' && res.status >= 400 && res.status < 500) {
        this.refused = res.error === ApiErrorCode.NotSignedIn || res.error === ApiErrorCode.NoKindled;
        return;
      }
    }
  }
}

/**
 * The answer line of a refused Take (GAME DESIGN, "Claims and what the player sees": shown on every refused press,
 * it replaces the line on screen and never stacks): one line at a time, held `holdMs` (the toasts' hold, holding.json
 * `toastMs`), then gone in one frame. A new line, or the same one again, replaces it and starts its hold afresh.
 */
export class AnswerLine {
  private line: { text: string; x: number; y: number; life: number } | null = null;

  constructor(private readonly holdMs: number = TOAST_MS) {}

  /** Show `text` for the thing at (x, y) sim units, in place of whatever line shows. */
  show(text: string, x: number, y: number): void {
    this.line = text === '' ? null : { text, x, y, life: this.holdMs };
  }

  update(dtMs: number): void {
    if (!this.line) return;
    this.line.life -= dtMs;
    if (this.line.life <= 0) this.line = null;
  }

  clear(): void {
    this.line = null;
  }

  /** The line showing, and the thing it answers for, or null. */
  get current(): { text: string; x: number; y: number } | null {
    return this.line ? { text: this.line.text, x: this.line.x, y: this.line.y } : null;
  }
}

/** The one tip drawn over a thing: a refused Take's answer line while it holds, else the prompted thing's tooltip. */
export interface Tip {
  kind: 'answer' | 'tooltip';
  text: string;
  /** The thing it is drawn over, sim units. */
  x: number;
  y: number;
}

export function tipNow(prompted: Interactable | null, answer: AnswerLine): Tip | null {
  const line = answer.current;
  if (line) return { kind: 'answer', ...line };
  return prompted ? { kind: 'tooltip', text: prompted.tooltip, x: prompted.x, y: prompted.y } : null;
}
