import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      '**/coverage/**',
      'apps/server/drizzle/**',
      // An imported copy of the design system (docs/design-system/IMPORT.md), kept as exported.
      'docs/design-system/**',
      // The sessions' state (git-ignored): the agents' scratch files are not the repo's code.
      '.claude/state/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      globals: { ...globals.node },
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  {
    // Determinism: the sim must produce bit-identical results in every engine.
    files: ['packages/sim/src/**/*.ts'],
    rules: {
      'no-restricted-properties': [
        'error',
        ...['random', 'sin', 'cos', 'tan', 'atan', 'atan2', 'asin', 'acos', 'exp', 'log', 'pow', 'hypot', 'cbrt', 'sqrt'].map(
          (property) => ({
            object: 'Math',
            property,
            message: 'Not deterministic across engines: use the sim helpers (trig.ts, fixed.ts, rng.ts).',
          }),
        ),
        { object: 'Date', property: 'now', message: 'No wall-clock time in the sim: use ticks.' },
        { object: 'performance', property: 'now', message: 'No wall-clock time in the sim: use ticks.' },
      ],
      'no-restricted-globals': [
        'error',
        { name: 'Date', message: 'No wall-clock time in the sim: use ticks.' },
        { name: 'setTimeout', message: 'No timers in the sim: use ticks.' },
        { name: 'setInterval', message: 'No timers in the sim: use ticks.' },
        { name: 'Map', message: 'Use arrays: iteration order must never affect results.' },
        { name: 'Set', message: 'Use arrays: iteration order must never affect results.' },
      ],
      'no-restricted-syntax': [
        'error',
        { selector: "BinaryExpression[operator='**']", message: 'Use integer multiplication.' },
      ],
    },
  },
  {
    // Items and currency: every change goes through inventory.apply(), which writes the ledger
    // in the same transaction. Only the inventory module may reach the item tables
    // (docs/design/inventory.md; test/inventory-boundary.test.ts also checks raw SQL).
    files: ['apps/server/**/*.ts'],
    ignores: ['apps/server/src/inventory/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/inventory/tables', '**/inventory/tables.js'],
              message:
                'Only the inventory module touches the item tables (item_stacks, item_ledger, the retired items): use inventory.apply() and its readers.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['apps/client/**/*.ts'],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    // One text path: every piece of text is a BitmapText from the pixel atlases, made by
    // label()/body() in render/text.ts. Phaser Text is rasterized by the browser's font engine,
    // which differs per OS and browser (readability.md §4).
    files: ['apps/client/src/**/*.ts'],
    ignores: ['apps/client/src/render/text.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression[callee.property.name='text'][callee.object.property.name='add']",
          message: 'No Phaser Text (browser-rasterized): use label()/body() from render/text.ts.',
        },
        {
          selector: "CallExpression[callee.property.name='bitmapText'][callee.object.property.name='add']",
          message: 'Create text through label()/body() in render/text.ts, the one text path.',
        },
        {
          selector: "NewExpression[callee.property.name=/^(Text|BitmapText)$/][callee.object.property.name='GameObjects']",
          message: 'Create text through label()/body() in render/text.ts, the one text path.',
        },
        // Nothing pulses or fades by alpha: it blends the ink off-palette (readability.md §4, #580). A rule cannot
        // tell a text from a sprite, so it bans the three ways to set an alpha on any object; a thing that leaves
        // uses blinkOut() (render/text.ts) or goes in one frame, and a thing that stays is solid.
        {
          selector:
            "CallExpression[callee.property.name=/^(add|addMultiple|addCounter|chain|create)$/][callee.object.property.name='tweens'] Property[key.name=/^alpha/]",
          message: 'No alpha tween: text and what holds it stay solid; use blinkOut() from render/text.ts where it leaves.',
        },
        {
          selector: "CallExpression[callee.property.name='setAlpha']",
          message: 'No setAlpha: an alpha blends off-palette. Solid, setVisible(), a dither or blinkOut() instead.',
        },
        {
          selector: "AssignmentExpression[left.property.name='alpha'][left.object.type!='ThisExpression']",
          message: 'No alpha on a game object: an alpha blends off-palette. Solid, setVisible(), a dither or blinkOut() instead.',
        },
        // The same for what a Graphics draws (#582, readability.md §3 "The sweep is solid"): the alpha of a fill or a
        // line style is the literal 1 (or left out, which is 1), never a lower number or a value a rule cannot read.
        {
          selector: "CallExpression[callee.property.name='fillStyle'] > .arguments:nth-child(2):not(Literal[value=1])",
          message: 'No fill alpha: fillStyle(color, 1). An alpha blends off-palette; solid or a dither instead.',
        },
        {
          selector: "CallExpression[callee.property.name='lineStyle'] > .arguments:nth-child(3):not(Literal[value=1])",
          message: 'No line alpha: lineStyle(width, color, 1). An alpha blends off-palette; solid or a dither instead.',
        },
      ],
    },
  },
  {
    files: ['**/*.js', '**/*.mjs'],
    extends: [tseslint.configs.disableTypeChecked],
  },
  {
    // Playtest tooling drives the client in a browser: page scripts use browser globals.
    files: ['tools/**/*.mjs'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
);
