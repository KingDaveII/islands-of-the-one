/**
 * The client's alpha rules, as `no-restricted-syntax` entries (eslint.config.js; tested by tools/alpha-lint.test.mjs).
 *
 * Nothing pulses or fades by alpha: it blends the ink off-palette (readability.md §4, #580). A rule cannot tell a
 * text from a sprite, so these ban every way the client could set an alpha on any object; a thing that leaves uses
 * blinkOut() (render/text.ts) or goes in one frame, and a thing that stays is solid. The client's two stated alphas
 * (readability.md §2, "The client has two alphas": the slow-mo dim in scenes/GameScene.ts and F3's overlay in
 * render/world.ts) each carry the one `eslint-disable-next-line no-restricted-syntax`.
 *
 * What these do not see: an alpha in a config object outside a tween (a particle emitter's, a `make.*` config), an
 * alpha set through `setTint`-like colour maths, and a method reached through a computed name. None is in the client.
 */

/**
 * "The literal 1, or left out": the alpha argument at `n` (1-based) of a call to `method`.
 * @param {string} method
 * @param {number} n
 */
const literalOne = (method, n) => `CallExpression[callee.property.name='${method}'] > .arguments:nth-child(${n}):not(Literal[value=1])`;

/**
 * The alpha arguments of the shape factories (`scene.add.rectangle(x, y, w, h, color, alpha)`, …), by 1-based
 * position (Phaser 3.90's `GameObjectFactory`). `isobox` and `isotriangle` take none.
 */
export const SHAPE_FACTORY_ALPHAS = {
  arc: [8],
  circle: [5],
  curve: [5],
  ellipse: [6],
  grid: [8, 10],
  line: [8],
  polygon: [5],
  rectangle: [6],
  star: [7],
  triangle: [10],
};

/**
 * The `.alpha =` rule. `thisAllowed` leaves `this.alpha = …` alone: the sessions in apps/client/src/game/ keep their
 * interpolation share in a field of that name (no game object lives there). Everywhere else a class that sets its own
 * alpha may be a GameObject subclass, so `this` is refused too (#585).
 * @param {boolean} thisAllowed
 */
const alphaAssignment = (thisAllowed) => ({
  selector: `AssignmentExpression[left.property.name='alpha']${thisAllowed ? "[left.object.type!='ThisExpression']" : ''}`,
  message: 'No alpha on a game object: an alpha blends off-palette. Solid, setVisible(), a dither or blinkOut() instead.',
});

/**
 * The alpha rules for the client's files; `thisAlpha: true` only for apps/client/src/game/.
 * @param {{ thisAlpha?: boolean }} [options]
 * @returns {{ selector: string, message: string }[]}
 */
export function alphaRules({ thisAlpha = false } = {}) {
  return [
    {
      selector:
        "CallExpression[callee.property.name=/^(add|addMultiple|addCounter|chain|create)$/][callee.object.property.name='tweens'] Property[key.name=/^alpha/]",
      message: 'No alpha tween: text and what holds it stay solid; use blinkOut() from render/text.ts where it leaves.',
    },
    {
      selector: "CallExpression[callee.property.name='setAlpha']",
      message: 'No setAlpha: an alpha blends off-palette. Solid, setVisible(), a dither or blinkOut() instead.',
    },
    alphaAssignment(thisAlpha),
    // The same for what a Graphics draws (#582, readability.md §3 "The sweep is solid"): the alpha of a fill or a
    // line style is the literal 1 (or left out, which is 1), never a lower number or a value a rule cannot read.
    {
      selector: literalOne('fillStyle', 2),
      message: 'No fill alpha: fillStyle(color, 1). An alpha blends off-palette; solid or a dither instead.',
    },
    {
      selector: literalOne('lineStyle', 3),
      message: 'No line alpha: lineStyle(width, color, 1). An alpha blends off-palette; solid or a dither instead.',
    },
    // And for a shape (a Rectangle, an Arc, …): its setters (ART's dev point on #585, readability.md §4).
    {
      selector: literalOne('setFillStyle', 2),
      message: 'No fill alpha: setFillStyle(color, 1). An alpha blends off-palette; solid or a dither instead.',
    },
    {
      selector: literalOne('setStrokeStyle', 3),
      message: 'No line alpha: setStrokeStyle(width, color, 1). An alpha blends off-palette; solid or a dither instead.',
    },
    // A Graphics' gradient styles: four corner alphas, or one for a line.
    ...[5, 6, 7, 8].map((n) => ({
      selector: literalOne('fillGradientStyle', n),
      message: 'No gradient alpha: fillGradientStyle(tl, tr, bl, br) with every alpha 1 or left out. An alpha blends off-palette.',
    })),
    {
      selector: literalOne('lineGradientStyle', 6),
      message: 'No gradient alpha: lineGradientStyle(width, tl, tr, bl, br, 1). An alpha blends off-palette.',
    },
    // A shape factory's alpha: 1 or left out, or the literal 0 (a shape that draws nothing until it is styled: it
    // blends nothing, and what styles it later is the setters' rule above).
    ...Object.entries(SHAPE_FACTORY_ALPHAS).flatMap(([shape, places]) =>
      places.map((n) => ({
        selector: `CallExpression[callee.property.name='${shape}'][callee.object.property.name='add'] > .arguments:nth-child(${n}):not(Literal[value=1]):not(Literal[value=0])`,
        message: `No shape alpha: add.${shape}(…) with its alpha 1, left out, or 0 for a shape that draws nothing. An alpha blends off-palette.`,
      })),
    ),
  ];
}
