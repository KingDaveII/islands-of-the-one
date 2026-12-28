/**
 * The client's alpha rules, as `no-restricted-syntax` entries (eslint.config.js; tested by tools/alpha-lint.test.mjs).
 *
 * Nothing pulses or fades by alpha: it blends the ink off-palette (readability.md §4, #580). A rule cannot tell a
 * text from a sprite, so these refuse the ways listed here of setting an alpha on any object; a thing that leaves uses
 * blinkOut() (render/text.ts) or goes in one frame, and a thing that stays is solid. The client's two stated alphas
 * (readability.md §2, "The client has two alphas": the slow-mo dim in scenes/GameScene.ts and F3's overlay in
 * render/world.ts) each carry the one `eslint-disable-next-line no-restricted-syntax`.
 *
 * What is refused (each with a snippet in tools/alpha-lint.test.mjs):
 *
 * - a tween of an alpha property (`ALPHA_PROPERTIES`: a game object's `alpha` and its four corners, a shape's
 *   `fillAlpha` and `strokeAlpha`, a Grid's two, a Graphics' two defaults), the key bare or quoted;
 * - `setAlpha(…)`;
 * - writing one of those properties: `o.alpha = …`, `o.fillAlpha -= …`, `o.alpha--`, `o['alpha'] = …`;
 * - an alpha that is not the literal 1 (or left out) in a Graphics' `fillStyle`, `lineStyle`, `fillGradientStyle`
 *   and `lineGradientStyle`, in a shape's `setFillStyle` and `setStrokeStyle`, and in a Grid's `setAltFillStyle` and
 *   `setOutlineStyle`;
 * - the same in a shape factory (`this.add.rectangle(…)`, or `add.rectangle(…)` on a destructured `add`) and in a
 *   shape's constructor written `new Phaser.GameObjects.Rectangle(…)` (or `new GameObjects.Rectangle(…)`), which may
 *   also take the literal 0;
 * - an `alpha` key that is not the literal 1 in the config of `add.graphics({ fillStyle: { color, alpha } })`, of
 *   `setDefaultStyles(…)` and of any `make.<thing>({ … })`.
 *
 * What these do not see (#589; none is in the client):
 *
 * - **an argument a rule cannot count to**: a spread before the alpha (`add.rectangle(...args)`,
 *   `g.fillStyle(...style)`; a spread standing at the alpha's own place is refused), and `.call` / `.apply` / `.bind`;
 * - **a name a rule cannot follow**: a factory or method held in a variable (`const make = this.add.rectangle`,
 *   `const { rectangle } = this.add`, `const f = this.add; f.rectangle(…)`), a shape class imported or destructured
 *   and constructed by its bare name (`new Rectangle(scene, …, 0.5)`), a subclass's own constructor arguments, and a
 *   method or property reached through a computed name that is not a string literal (`o[name] = 0.5`,
 *   `` o[`alpha`] ``);
 * - **a write that is not an assignment**: `Object.assign(o, { alpha: 0.5 })`, `Object.defineProperty`,
 *   `Reflect.set`, a destructuring target (`({ a: o.alpha } = x)`), `setData`-like setters by name;
 * - **a tween not made through `<x>.tweens.add / addMultiple / addCounter / chain / create`**: a config built
 *   elsewhere and passed in as a variable, a `tweens` manager held in a variable, a timeline; and a counter tween
 *   whose `onUpdate` passes its value on (the write there is refused if it is one of the forms above);
 * - **a config object outside `add.graphics`, `setDefaultStyles` and `make.*`**: a particle emitter's `alpha`, a
 *   group's `createMultiple({ setAlpha })`, a config built elsewhere and passed in as a variable;
 * - **a blend that is not called alpha**: a camera's `fade` / `flash` effects, a blend mode (`setBlendMode`), an FX
 *   (`preFX` / `postFX`), a tint or colour maths, a texture or a canvas drawn with its own alpha (`globalAlpha`), a
 *   CSS opacity on a DOM element, and a colour given with an alpha channel (`rgba(…)`);
 * - **`this.alpha` under apps/client/src/game/** (allowed there on purpose, see `alphaAssignment`): a GameObject
 *   subclass put in that folder could set its own alpha.
 */

/**
 * The properties that hold an alpha (Phaser 3.90): a game object's own and its four corners (components/Alpha), a
 * shape's fill and stroke (Shape), a Grid's alternate cells and outline, a Graphics' default styles.
 */
export const ALPHA_PROPERTIES = [
  'alpha',
  'alphaTopLeft',
  'alphaTopRight',
  'alphaBottomLeft',
  'alphaBottomRight',
  'fillAlpha',
  'strokeAlpha',
  'altFillAlpha',
  'outlineFillAlpha',
  'defaultFillAlpha',
  'defaultStrokeAlpha',
];
/** `ALPHA_PROPERTIES` as an esquery regex that matches a whole name. */
const ALPHA_NAME = `/^(${ALPHA_PROPERTIES.join('|')})$/`;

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

/** A shape's class for each factory (`circle` makes an Arc with other arguments, so it has no constructor rule). */
const shapeClass = (/** @type {string} */ shape) => (shape === 'circle' ? null : shape.charAt(0).toUpperCase() + shape.slice(1));

/**
 * The `.alpha =` rules: a write to one of `ALPHA_PROPERTIES`, as an assignment (`=`, `-=`, …) or an update (`--`),
 * by a dotted name or a string in brackets. `thisAllowed` leaves `this.alpha` (that one name) alone: the sessions in
 * apps/client/src/game/ keep their interpolation share in a field of that name (no game object lives there).
 * Everywhere else a class that sets its own alpha may be a GameObject subclass, so `this` is refused too (#585).
 * @param {boolean} thisAllowed
 */
const alphaAssignment = (thisAllowed) => {
  const message = 'No alpha on a game object: an alpha blends off-palette. Solid, setVisible(), a dither or blinkOut() instead.';
  return ['AssignmentExpression > MemberExpression.left', 'UpdateExpression > MemberExpression.argument'].flatMap((target) => [
    { selector: `${target}[computed=false][property.name=${ALPHA_NAME}]${thisAllowed ? ":not([object.type='ThisExpression'][property.name='alpha'])" : ''}`, message },
    { selector: `${target}[computed=true][property.value=${ALPHA_NAME}]`, message },
  ]);
};

/**
 * The alpha rules for the client's files; `thisAlpha: true` only for apps/client/src/game/.
 * @param {{ thisAlpha?: boolean }} [options]
 * @returns {{ selector: string, message: string }[]}
 */
export function alphaRules({ thisAlpha = false } = {}) {
  return [
    // A tween's key: one of the alpha properties, or any name that starts with `alpha` (as before #589).
    {
      selector: `CallExpression[callee.property.name=/^(add|addMultiple|addCounter|chain|create)$/][callee.object.property.name='tweens'] Property:matches([key.name=${ALPHA_NAME}], [key.value=${ALPHA_NAME}], [key.name=/^alpha/], [key.value=/^alpha/])`,
      message: 'No alpha tween: text and what holds it stay solid; use blinkOut() from render/text.ts where it leaves.',
    },
    {
      selector: "CallExpression[callee.property.name='setAlpha']",
      message: 'No setAlpha: an alpha blends off-palette. Solid, setVisible(), a dither or blinkOut() instead.',
    },
    ...alphaAssignment(thisAlpha),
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
    // A Grid's alternate cells and its outline (#589).
    {
      selector: literalOne('setAltFillStyle', 2),
      message: 'No fill alpha: setAltFillStyle(color, 1). An alpha blends off-palette; solid or a dither instead.',
    },
    {
      selector: literalOne('setOutlineStyle', 2),
      message: 'No line alpha: setOutlineStyle(color, 1). An alpha blends off-palette; solid or a dither instead.',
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
    // `add` may be the scene's (`this.add.rectangle`) or a destructured one (`add.rectangle`).
    ...Object.entries(SHAPE_FACTORY_ALPHAS).flatMap(([shape, places]) =>
      places.map((n) => ({
        selector: `CallExpression[callee.property.name='${shape}']:matches([callee.object.property.name='add'], [callee.object.name='add']) > .arguments:nth-child(${n}):not(Literal[value=1]):not(Literal[value=0])`,
        message: `No shape alpha: add.${shape}(…) with its alpha 1, left out, or 0 for a shape that draws nothing. An alpha blends off-palette.`,
      })),
    ),
    // The same shape made by its constructor, which takes the scene first: `new Phaser.GameObjects.Rectangle(scene, …)`.
    ...Object.entries(SHAPE_FACTORY_ALPHAS).flatMap(([shape, places]) => {
      const name = shapeClass(shape);
      if (name === null) return [];
      return places.map((n) => ({
        selector: `NewExpression[callee.property.name='${name}']:matches([callee.object.property.name='GameObjects'], [callee.object.name='GameObjects']) > .arguments:nth-child(${n + 1}):not(Literal[value=1]):not(Literal[value=0])`,
        message: `No shape alpha: new GameObjects.${name}(…) with its alpha 1, left out, or 0 for a shape that draws nothing. An alpha blends off-palette.`,
      }));
    }),
    // An `alpha` key in a config: a Graphics' default styles (`add.graphics({ fillStyle: { color, alpha } })`,
    // `setDefaultStyles`) and what `make.<thing>({ … })` takes.
    {
      selector: `:matches(CallExpression[callee.property.name=/^(graphics|setDefaultStyles)$/], CallExpression[callee.object.property.name='make'], CallExpression[callee.object.name='make']) Property:matches([key.name=${ALPHA_NAME}], [key.value=${ALPHA_NAME}]) > :not(Literal[value=1]).value`,
      message: 'No alpha in a config: leave it out or give the literal 1. An alpha blends off-palette; solid or a dither instead.',
    },
  ];
}
