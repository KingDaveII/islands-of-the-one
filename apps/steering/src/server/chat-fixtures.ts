/**
 * The demo's library: a few documents and one picture, so a chat in demo mode (and the tests)
 * has something to read. Small stand-ins in the shape of the real files, not copies of them.
 */

/** A 16×16 Husk in the palette's colours, as base64 (the memory GitHub keeps pictures so). */
export const DEMO_PICTURE =
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAYUlEQVR42mNgoBWQUXT/j4xJ1vzi0TUUTLQh2DQTbQiy5pXzj2Bl4zUEn+0kGXCy2Oo/smHIfNq6AFs4EO1/qscCyYYga0Y3CF0OrwEwBdg04Y0J9DSPy1ai8wa6JprlWgB//kNBQbqb7wAAAABJRU5ErkJggg==';

export const DEMO_PICTURE_PATH = 'docs/design-book/media/art-09-husk-concept-sheet.png';

const GAME_DESIGN = `# Game design

## Vision & pillars

A co-op action game with an idle holding. Runs are short and readable.

## Combat

Rooms are fought one at a time. Rules in detail: docs/design/combat.md.

### The room banner

When a room starts, its name is shown on a banner over the play field. The banner goes after
2 s. It never covers a telegraph.

### Enemies

#### Husk

The first enemy of every run: a slow shell that walks at the Kindled and swings once. Its
telegraph lasts 30 ticks. The first Husk of a room enters from the far edge 1 s after the room
starts, so it is on screen while the room banner is still up.

![Husk concept sheet: a pale shell on two short legs, front view, 16×16.](media/art-09-husk-concept-sheet.png)

#### Scratcher

A fast thief of the Unwritten. It takes up to 2 wild glass from the field and runs for the
nearest edge; if it reaches the edge it escapes.

## Open questions

- Whether the room banner should wait for the first hit.
`;

const LORE = `# Lore and setting

## The Unwritten

Things the One never finished writing. They have shells but no Names.

### Husk

A Husk is a shell that kept walking. It does not know the room has a name.
`;

const LORE_AHEAD = `${LORE}
### The haze-bank

Where escaped Scratchers go. Nothing that enters the haze-bank has come back yet.
`;

const GLOSSARY = `# Glossary

## The world

| Term | Meaning | In code |
| --- | --- | --- |
| the Hollow | The void-sea. | \`hollow\` |
| Husk | An enemy of the Unwritten, the first of every run. | \`husk\` |
`;

const COMBAT = `# Combat rules

## Rooms

A room starts with its banner (\`roomBannerTicks\` in tuning.json) and ends when its last enemy
falls.
`;

const TUNING = `${JSON.stringify({ roomBannerTicks: 120, husk: { hp: 3, telegraphTicks: 30 } }, null, 2)}\n`;

/** A second Husk, 16×16: a candidate picture that is not in the book yet. */
export const DEMO_CANDIDATE =
  'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAMUlEQVR42mO4eeklSYiBvhpePLqGFQ24hk/botAYQ88PJGgAIi1VByDCZA+gBuonPgCG832nki9JtQAAAABJRU5ErkJggg==';
/** A batch's contact sheet, 32×16. */
export const DEMO_CONTACT =
  'iVBORw0KGgoAAAANSUhEUgAAACAAAAAQCAIAAAD4YuoOAAAAKklEQVR42mN48egaVnTz0kusiFT1DKMWjFowBCyglkG41I9aMGrBELAAAJSqNExKRvkvAAAAAElFTkSuQmCC';

export const DEMO_BATCH = 'art/raw/book/husks/';

const BOOK_README = `# The Game Design Book

What the game should be. Start with [the game design](game-design.md), then
[the lore](lore-and-setting.md#the-unwritten). The rules are in
[the glossary](../design/glossary.md).
`;

const DESIGN_SYSTEM = `# Islands of the One: the design system

## Colour

The palette is capped at 32 colours. The tokens are in [tokens.json](tokens.json).

## Type

Silkscreen for labels, Tiny5 for running text.
`;

const BUTTON = `# Button

A clay key. One primary per panel.

## States

Raised, pressed, disabled.
`;

const TOKENS = `${JSON.stringify(
  {
    name: 'Islands of the One',
    color: {
      tokens: [
        { name: 'hollow-light', value: '#f4efe6', usage: 'The pale ground.' },
        { name: 'hollow-deep', value: '#2a2540', usage: 'The panel.' },
        { name: 'spark-amber', value: '#f2b65a', usage: 'The rim.' },
      ],
    },
  },
  null,
  2,
)}\n`;

/** A shot table as the art sessions wrote them: two good rows, one that does not parse. */
const HUSK_JOB = `# Art job book-husks: the Husks

Raw results in \`art/raw/book/husks/\`. Sources: \`docs/design-book/lore-and-setting.md\` (L),
\`docs/design-book/game-design.md\` (G).

## Shot table

| # | Shot | Source | Tool, size | Files | Verdict |
|---|---|---|---|---|---|
| 1 | husk-walking | L The Unwritten → Husk; G Husk | pixen 64 | \`husk-walking-pixen-64-a/b.png\` | a is the one in the book |
| 2 | husk-shell | L Husk | pixen 64 | see manifest | |
| 3 | broken row | pixen 64 |
`;

const HUSK_MANIFEST = `${JSON.stringify(
  {
    job: 'book-husks',
    pictures: [
      { file: 'husk-walking-pixen-64-a.png', placement: 'ok', verdict: 'the shell reads' },
      { file: 'husk-walking-pixen-64-b.png', placement: 'check before use', verdict: 'two eyes' },
      { file: 'husk-shell-pixen-64-a.png', placement: 'do not place', verdict: 'a walnut' },
    ],
  },
  null,
  2,
)}\n`;

/** The documents on the demo's main. */
export function demoLibraryFiles(): Record<string, string> {
  return {
    'CLAUDE.md': '# CLAUDE.md\n\nBrowser multiplayer game.\n',
    'steering/README.md':
      '# Steering\n\n## Tickets for David: the issue body\n\nOne question each.\n',
    'docs/design-book/README.md': BOOK_README,
    'docs/design-book/game-design.md': GAME_DESIGN,
    'docs/design-system/README.md': DESIGN_SYSTEM,
    'docs/design-system/components/Button/README.md': BUTTON,
    'docs/design-system/tokens.json': TOKENS,
    'art/jobs/book-husks.md': HUSK_JOB,
    [`${DEMO_BATCH}manifest.json`]: HUSK_MANIFEST,
    [`${DEMO_BATCH}contact.png`]: DEMO_CONTACT,
    [`${DEMO_BATCH}husk-walking-pixen-64-a.png`]: DEMO_PICTURE,
    [`${DEMO_BATCH}husk-walking-pixen-64-b.png`]: DEMO_CANDIDATE,
    [`${DEMO_BATCH}husk-shell-pixen-64-a.png`]: DEMO_CONTACT,
    'docs/design-book/lore-and-setting.md': LORE,
    'docs/design/glossary.md': GLOSSARY,
    'docs/design/combat.md': COMBAT,
    'packages/shared/data/tuning.json': TUNING,
    [DEMO_PICTURE_PATH]: DEMO_PICTURE,
  };
}

/** What the demo's first waiting session adds: lore that is ahead of main. */
export function demoLibraryAhead(): Record<string, string> {
  return { 'docs/design-book/lore-and-setting.md': LORE_AHEAD };
}
