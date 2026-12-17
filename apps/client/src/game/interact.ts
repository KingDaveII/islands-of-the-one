import { INTERACTABLES, interactableVerb, placementsIn, TILE_SIZE_PX, type InteractableType, type InteractablesData } from '@iot/shared';
import { SUB, type RunState } from '@iot/sim';

/**
 * The interact prompt (docs/design/controls.md): shown only in Calm, over the
 * nearest thing in reach that needs an interact press. Chests, loot and
 * traces open on contact in both contexts and never prompt.
 *
 * What stands in a room comes from data (packages/shared/data/interactables.json,
 * docs/design/content.md "Interactables"): `interactables(template)` reads the
 * placements for the room being played. The client only reads them to draw
 * the prompt; it decides nothing. What a press gives (a Pickup's item) is the
 * server's to grant. One thing is shipped, the Glowing Shell on its stand-in
 * cell in the Shell Gallery (#376); which pickups stand for this Kindled, the
 * Take and what its answer shows are game/pickupView.ts (#377). A thing only
 * prompts when the run scene has a handler for its type's press
 * (`promptable` in game/pickupView.ts, #464): `promptTarget` is given the
 * things left.
 */
export interface Interactable {
  /** The definition's id (interactables.json). */
  id: string;
  type: InteractableType;
  /** World position, sim units: the centre of the placement's cell. */
  x: number;
  y: number;
  /** The word next to the glyph, the type's verb in capitals ("TAKE", "LOOK"): from the type, never from the data. */
  label: string;
  /** The thing's tooltip (LORE's line, as written). */
  tooltip: string;
}

/** The prompt's word for a type: its verb, in capitals like the holding's USE and TALK. */
export function promptLabel(type: InteractableType): string {
  return interactableVerb(type).toUpperCase();
}

/**
 * The interactables placed in a room template, from `data`: each placement
 * with its definition, its cell converted to sim units here, once (the
 * centre of the tile).
 */
export function interactablesFrom(data: InteractablesData, template: string, tileSizePx: number = TILE_SIZE_PX): Interactable[] {
  return placementsIn(template, data).flatMap((placement) => {
    const def = data.definitions.find((d) => d.id === placement.id);
    if (!def) return [];
    return [
      {
        id: def.id,
        type: def.type,
        x: (placement.col * tileSizePx + tileSizePx / 2) * SUB,
        y: (placement.row * tileSizePx + tileSizePx / 2) * SUB,
        label: promptLabel(def.type),
        tooltip: def.tooltip.text,
      },
    ];
  });
}

const shipped = new Map<string, Interactable[]>();

/** Everything in the room template of this name that needs an interact press, from the shipped data (read once per template). */
export function interactables(template: string): readonly Interactable[] {
  let list = shipped.get(template);
  if (!list) {
    list = interactablesFrom(INTERACTABLES, template);
    shipped.set(template, list);
  }
  return list;
}

/**
 * The interactable to prompt for: the nearest of `targets` within
 * `rangeUnits` of the player, in Calm only, while the player is alive. Null
 * otherwise.
 */
export function promptTarget(s: RunState, rangeUnits: number, targets: readonly Interactable[]): Interactable | null {
  if (s.context !== 'calm' || s.player.action === 'dead') return null;
  let best: { target: Interactable; d: number } | null = null;
  for (const t of targets) {
    const d = Math.hypot(t.x - s.player.x, t.y - s.player.y);
    if (d <= rangeUnits && (!best || d < best.d)) best = { target: t, d };
  }
  return best ? best.target : null;
}
