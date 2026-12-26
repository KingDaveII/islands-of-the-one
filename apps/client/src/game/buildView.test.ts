import {
  BUILD_TEXT,
  defaultTuning,
  holdingLayout,
  holdingRoomTiles,
  measureText,
  tiny5Font,
  type LayoutPlot,
  type PlotView,
  type StandingPiece,
} from '@iot/shared';
import { describe, expect, it } from 'vitest';
import { glyphs, hintRowWidth, word } from '../render/hintItems.js';
import { displayable } from './drawable.js';
import { holdingPressOnHud } from './holdingView.js';
import {
  BUILD_PAD,
  buildHeader,
  buildFooterRows,
  buildListHeight,
  buildFingerRests,
  buildPhase,
  buildPressDoes,
  buildZoneTakes,
  cursorStart,
  footerAt,
  footerDrops,
  footerSays,
  footerWaiting,
  ghostAt,
  ghostFit,
  ghostFollowTile,
  ghostPointerOnHud,
  ghostRect,
  inStore,
  NO_FOOTER,
  materialLines,
  needsLine,
  pieceAt,
  pieceInitials,
  pieceRows,
  piecesLine,
  pieceWorldRect,
  plotPieceTiles,
  refundFloats,
  rotateGhost,
  stepCursor,
  tileOfSim,
  tileOfWorld,
  tileRectWorld,
  turnHintGlyphs,
  gearInTurnRow,
  turnSide,
  turnX,
  type Ghost,
} from './buildView.js';

/**
 * Build mode on the client (docs/design/holding.md "Build mode", M2 Task 6):
 * the side list's lines and locked states, the header, the ghost's colour
 * from the shared placement rule plus the Kindled's tile, the rotation, the
 * cursor stepping on a pad, the building moment's phases and the roam's
 * pillars with pieces.
 */
const layout = holdingLayout();
const plot1 = layout.plots[0] as LayoutPlot;
const channel: StandingPiece = { pieceId: 'clay-channel', col: 7, row: 7, rotation: 0 };
const jars: StandingPiece = { pieceId: 'seed-jars', col: 11, row: 12, rotation: 0 };
const skills = { woodcutting: { level: 1 }, mining: { level: 1 }, farming: { level: 1 } };
const store = (logs: number, stone: number, grain: number) => ({
  store: [
    { itemId: 'twisted-log', quantity: logs },
    { itemId: 'black-stone', quantity: stone },
    { itemId: 'pale-grain', quantity: grain },
  ].filter((e) => e.quantity > 0),
});
const field = (pieces: StandingPiece[]): Pick<PlotView, 'ground' | 'pieces'> => ({
  ground: 'adamah',
  pieces,
});

describe('the side list', () => {
  it("rows the pieces the field can take: the picture's initials, the materials against the store, what is needed, the effect and the card", () => {
    expect(pieceInitials('Clay channel')).toBe('CC');
    expect(pieceInitials('Saw-horse')).toBe('SH');
    expect(pieceInitials('Threshing floor')).toBe('TF');
    const rows = pieceRows('field', field([]), store(340, 100, 0), 1, skills);
    expect(rows.map((r) => r.pieceId)).toEqual(['clay-channel', 'seed-jars', 'threshing-floor']);
    expect(rows[0]).toEqual({
      pieceId: 'clay-channel',
      name: 'Clay channel',
      initials: 'CC',
      footprint: { cols: 1, rows: 4 },
      materials: [
        { itemId: 'twisted-log', text: 'Twisted log 340/300', short: false },
        { itemId: 'black-stone', text: 'Black stone 100/150', short: true },
      ],
      needs: null,
      effect: '+25% work speed',
      card: 'Fired clay troughs laid between the furrows, the way the Kingdom waters its fields. Dew gathers in them overnight, from nowhere you can find.',
      locked: false,
      built: false,
      affordable: false,
    });
    expect(rows[1]).toMatchObject({
      name: 'Seed jars',
      materials: [
        { text: 'Twisted log 340/200', short: false },
        { text: 'Pale grain 0/40', short: true },
      ],
      needs: null,
      locked: false,
    });
    // The threshing floor needs Writ line 2: locked, with what it needs.
    expect(rows[2]).toMatchObject({
      name: 'Threshing floor',
      needs: 'Needs Writ line 2',
      locked: true,
      built: false,
      footprint: { cols: 3, rows: 3 },
    });
    expect(pieceRows('field', field([]), store(1000, 1000, 100), 2, skills)[2]).toMatchObject({
      needs: null,
      locked: false,
      affordable: true,
    });
    // A standing piece's row is built: each kind once.
    // A piece already standing shows "Standing" in place of its cost (GAME DESIGN 2026-10-19).
    expect(pieceRows('field', field([channel]), null, 1, skills)[0]).toMatchObject({
      built: true,
      locked: false,
      needs: null,
      materials: [{ text: 'Standing', short: false }],
    });
    // Nothing for a kind without pieces yet.
    expect(pieceRows('lumber-camp', field([]), null, 1, skills)).toEqual([]);
    expect(inStore(store(5, 0, 0), 'twisted-log')).toBe(5);
    expect(inStore(null, 'twisted-log')).toBe(0);
  });

  it('needs the Writ line first, then the skill level', () => {
    const floor = {
      id: 'f',
      stationKind: 'field',
      name: 'F',
      card: 'c',
      available: true as const,
      cost: [],
      footprint: { cols: 1, rows: 1 },
      skill: { skill: 'farming' as const, level: 5 },
      writLine: 2,
      effect: { kind: 'cycle-speed' as const, permille: 250 },
    };
    expect(needsLine(floor, 1, skills)).toBe('Needs Writ line 2');
    expect(needsLine(floor, 2, skills)).toBe('Needs Farming 5');
    expect(needsLine(floor, 2, { ...skills, farming: { level: 5 } })).toBeNull();
    expect(needsLine(floor, 2, {})).toBe('Needs Farming 5');
    expect(
      materialLines({ ...floor, cost: [{ itemId: 'pale-grain', quantity: 40 }] }, store(0, 0, 40)),
    ).toEqual([{ itemId: 'pale-grain', text: 'Pale grain 40/40', short: false }]);
  });

  it('heads the list with the kind and level, the pieces against the limit; the sentence panel lists the pieces by name', () => {
    expect(buildHeader(field([]), 'Field', 1)).toEqual({
      title: 'Field, level 1',
      count: 'Pieces 0/2',
    });
    expect(buildHeader(field([channel]), 'Field', 1)).toEqual({
      title: 'Field, level 2',
      count: 'Pieces 1/2',
    });
    expect(buildHeader(field([channel, jars]), 'Field', 2)).toEqual({
      title: 'Field, level 3',
      count: 'Pieces 2/4',
    });
    expect(piecesLine([])).toBe('Pieces: none yet');
    expect(piecesLine([channel])).toBe('Pieces: Clay channel');
    expect(piecesLine([channel, jars])).toBe('Pieces: Clay channel, Seed jars');
    expect(refundFloats('clay-channel')).toEqual(['+300 twisted logs', '+150 black stone']);
    expect(refundFloats('seed-jars')).toEqual(['+200 twisted logs', '+40 pale grain']);
    expect(refundFloats('anvil')).toEqual([]);
  });
});

describe('the ghost', () => {
  const ghost: Ghost = { ...channel, moving: false };

  it('follows a tile with its footprint centred on it, turns in 90-degree steps, and is green only where the shared rule and the Kindled allow', () => {
    expect(tileOfSim(16 * 7 + 3, 16 * 8)).toEqual({ col: 7, row: 8 });
    expect(tileOfWorld(32 * 7 + 3, 32 * 8 + 31)).toEqual({ col: 7, row: 8 });
    expect(ghostRect(ghost)).toEqual({ col: 7, row: 7, cols: 1, rows: 4 });
    expect(ghostRect({ ...ghost, pieceId: 'anvil' })).toBeNull();
    // A 1 × 4 centred on (9, 9): its top-left a row up; turned, 4 × 1 centred: two cols left.
    expect(ghostAt(ghost, { col: 9, row: 9 })).toMatchObject({ col: 9, row: 8 });
    expect(ghostAt({ ...ghost, rotation: 90 }, { col: 9, row: 9 })).toMatchObject({
      col: 8,
      row: 9,
    });
    expect(ghostAt({ ...ghost, pieceId: 'threshing-floor' }, { col: 9, row: 9 })).toMatchObject({
      col: 8,
      row: 8,
    });
    expect(ghostAt({ ...ghost, pieceId: 'anvil' }, { col: 9, row: 9 })).toMatchObject({
      col: 9,
      row: 9,
    });
    expect(rotateGhost(ghost).rotation).toBe(90);
    expect(rotateGhost({ ...ghost, rotation: 270 }).rotation).toBe(0);
    // L1 turns it back (GAME DESIGN 2026-10-19).
    expect(rotateGhost(ghost, -1).rotation).toBe(270);
    expect(rotateGhost({ ...ghost, rotation: 90 }, -1).rotation).toBe(0);
    expect(ghostRect(rotateGhost(ghost))).toEqual({ col: 7, row: 7, cols: 4, rows: 1 });
    // Fits; red over the signpost (the shared reason); red over the Kindled's own tile, which only the client knows.
    expect(ghostFit(layout, plot1, [], ghost, null)).toEqual({
      fits: true,
      problems: [],
      onKindled: false,
    });
    expect(ghostFit(layout, plot1, [], { ...ghost, col: 9 }, null)).toEqual({
      fits: false,
      problems: ['on-signpost'],
      onKindled: false,
    });
    expect(ghostFit(layout, plot1, [], ghost, { col: 7, row: 9 })).toEqual({
      fits: false,
      problems: [],
      onKindled: true,
    });
    expect(ghostFit(layout, plot1, [], ghost, { col: 8, row: 9 })).toMatchObject({
      fits: true,
      onKindled: false,
    });
    expect(
      ghostFit(
        layout,
        plot1,
        [jars],
        { ...ghost, pieceId: 'seed-jars', col: 11, row: 12, moving: true },
        null,
      ),
    ).toMatchObject({ fits: true });
    expect(
      ghostFit(layout, plot1, [channel], { ...ghost, pieceId: 'seed-jars', col: 7, row: 8 }, null),
    ).toMatchObject({ fits: false, problems: ['overlaps'] });
  });

  describe("the ghost's tile under the HUD (readability.md §3, #536; built in #538)", () => {
    const start = cursorStart(plot1);
    const base = {
      pad: false,
      cursor: { col: 9, row: 9 },
      tapTile: null,
      pointerTile: { col: 11, row: 10 },
      onHud: false,
      last: null,
      start,
    };

    it('follows the pointer over the world, and that tile is the one to remember', () => {
      expect(ghostFollowTile(base)).toEqual({ tile: { col: 11, row: 10 }, followed: true });
      // An older tile does not hold it back.
      expect(ghostFollowTile({ ...base, last: { col: 8, row: 8 } })).toEqual({ tile: { col: 11, row: 10 }, followed: true });
    });

    it('with the pointer on the purse, the side list, the gear or TURN it stays on the last world tile, not the tile under the pointer', () => {
      const last = { col: 10, row: 11 };
      const at = ghostFollowTile({ ...base, onHud: true, last, pointerTile: { col: 20, row: 3 } });
      expect(at).toEqual({ tile: last, followed: false });
      // Frame after frame on the element: the same tile, so Enter builds exactly there.
      expect(ghostFollowTile({ ...base, onHud: true, last: at.tile, pointerTile: { col: 21, row: 3 } }).tile).toEqual(last);
      // Back on the world it follows again.
      expect(ghostFollowTile({ ...base, last, pointerTile: { col: 12, row: 12 } })).toEqual({ tile: { col: 12, row: 12 }, followed: true });
    });

    it("a newly picked piece that has had no world tile starts on the plot's start tile; MOVE starts where the piece stands", () => {
      // The row was clicked or tapped: the pointer is on the list.
      expect(ghostFollowTile({ ...base, onHud: true, last: null })).toEqual({ tile: start, followed: false });
      // Touch, TURN before the first ground tap: the finger is on TURN, the ghost turns where it stands.
      expect(ghostFollowTile({ ...base, onHud: true, last: null, pointerTile: { col: 9, row: 7 } }).tile).toEqual(start);
      // MOVE: the scene gives the standing piece's tile as the last one.
      expect(ghostFollowTile({ ...base, onHud: true, last: { col: channel.col, row: channel.row } }).tile).toEqual({ col: channel.col, row: channel.row });
    });

    it('a pointer whose press went down on the HUD stays on the HUD though the element has since left it', () => {
      const off = { inside: false, wasTouch: false, downOnHud: false, moved: false };
      // Inside an element this frame: on the HUD, whatever came before.
      expect(ghostPointerOnHud({ ...off, inside: true })).toBe(true);
      expect(ghostPointerOnHud({ ...off, inside: true, moved: true })).toBe(true);
      // On the world, its last press on the world too (or none yet): the ghost follows it.
      expect(ghostPointerOnHud(off)).toBe(false);
      expect(ghostPointerOnHud({ ...off, wasTouch: true })).toBe(false);
      // A finger tapped TURN (or a row, or the chip) and lifted: still the HUD's, until the next touch.
      expect(ghostPointerOnHud({ ...off, wasTouch: true, downOnHud: true })).toBe(true);
      expect(ghostPointerOnHud({ ...off, wasTouch: true, downOnHud: true, moved: true })).toBe(true);
      // The mouse clicked the chip, which went, and has not moved: the ghost stays; once it moves onto the world, it follows.
      expect(ghostPointerOnHud({ ...off, downOnHud: true })).toBe(true);
      expect(ghostPointerOnHud({ ...off, downOnHud: true, moved: true })).toBe(false);
    });

    it('a pointer in the margin round the world view is on the HUD: the ghost stays on its last tile in the view (#554)', () => {
      const view = { x: 60, y: 34, w: 276, h: 202 };
      const off = { wasTouch: false, downOnHud: false, moved: true };
      const last = { col: 10, row: 11 };
      const follow = (x: number, y: number) =>
        ghostFollowTile({
          ...base,
          last,
          pointerTile: { col: 30, row: 2 },
          onHud: ghostPointerOnHud({ ...off, inside: holdingPressOnHud({ x, y }, [], [], view) }),
        });
      // In the dark band left of the view, and under it: the ghost does not go to the tile "under" the pointer.
      expect(follow(10, 120)).toEqual({ tile: last, followed: false });
      expect(follow(200, 250)).toEqual({ tile: last, followed: false });
      // Back over the world view it follows again.
      expect(follow(200, 120)).toEqual({ tile: { col: 30, row: 2 }, followed: true });
    });

    it("the pad's and a tapped ghost keep their own tile, on the HUD or off it", () => {
      for (const onHud of [false, true]) {
        expect(ghostFollowTile({ ...base, pad: true, onHud, last: { col: 8, row: 8 } })).toEqual({ tile: { col: 9, row: 9 }, followed: false });
        expect(ghostFollowTile({ ...base, tapTile: { col: 12, row: 9 }, onHud, last: { col: 8, row: 8 } })).toEqual({ tile: { col: 12, row: 9 }, followed: false });
      }
      // The pad wins over an old tap.
      expect(ghostFollowTile({ ...base, pad: true, tapTile: { col: 12, row: 9 } }).tile).toEqual({ col: 9, row: 9 });
    });
  });

  it("steps the pad's cursor inside the plot, and finds the standing piece under a tile", () => {
    expect(cursorStart(plot1)).toEqual({ col: 8, row: 8 });
    expect(stepCursor({ col: 8, row: 8 }, 1, 0, plot1)).toEqual({ col: 9, row: 8 });
    expect(stepCursor({ col: 12, row: 8 }, 1, 0, plot1)).toEqual({ col: 12, row: 8 });
    expect(stepCursor({ col: 7, row: 7 }, -1, -1, plot1)).toEqual({ col: 7, row: 7 });
    expect(stepCursor({ col: 9, row: 12 }, 0, 1, plot1)).toEqual({ col: 9, row: 12 });
    expect(pieceAt([channel, jars], { col: 7, row: 10 })).toBe(channel);
    expect(pieceAt([channel, jars], { col: 12, row: 12 })).toBe(jars);
    expect(pieceAt([channel, jars], { col: 8, row: 8 })).toBeUndefined();
  });
});

describe('the world', () => {
  it('places a piece in world px, and makes its tiles pillars for the roam beside the named signposts', () => {
    expect(tileRectWorld({ col: 7, row: 7, cols: 1, rows: 4 })).toEqual({
      x: 224,
      y: 224,
      w: 32,
      h: 128,
    });
    expect(pieceWorldRect(jars)).toEqual({ x: 352, y: 384, w: 64, h: 32 });
    expect(pieceWorldRect({ ...jars, pieceId: 'anvil' })).toBeNull();
    const plots = [
      { ground: 'adamah', pieces: [channel] },
      { ground: null, pieces: [jars] },
    ];
    expect(plotPieceTiles(plots)).toEqual([
      { col: 7, row: 7 },
      { col: 7, row: 8 },
      { col: 7, row: 9 },
      { col: 7, row: 10 },
    ]);
    const tiles = holdingRoomTiles(layout, ['plot-1'], plotPieceTiles(plots));
    expect(tiles[7]?.[7]).toBe('o');
    expect(tiles[10]?.[7]).toBe('o');
    expect(tiles[11]?.[7]).toBe('.');
    expect(tiles[9]?.[9]).toBe('o');
  });
});

describe('the building moment', () => {
  it('scatters dust for the first quarter, then raises the box row by row, over plots.buildMs', () => {
    const t = defaultTuning.plots;
    expect(t.buildMs).toBe(400);
    expect(buildPhase(t, 0, 4)).toEqual({ dust: true, risen: 0, done: false });
    expect(buildPhase(t, 99, 4)).toEqual({ dust: true, risen: 0, done: false });
    expect(buildPhase(t, 100, 4)).toEqual({ dust: false, risen: 1, done: false });
    expect(buildPhase(t, 250, 4)).toEqual({ dust: false, risen: 3, done: false });
    expect(buildPhase(t, 399, 4)).toEqual({ dust: false, risen: 4, done: false });
    expect(buildPhase(t, 400, 4)).toEqual({ dust: false, risen: 4, done: true });
    expect(buildPhase(t, 5000, 1)).toEqual({ dust: false, risen: 1, done: true });
    expect(buildPhase({ buildMs: 0 }, 0, 2)).toEqual({ dust: false, risen: 2, done: true });
  });
});

describe('buildListHeight', () => {
  // The header: padding, title, count line, gap, divider, gap.
  const head = 6 + 10 + 11 + 4 + 1 + 4;
  const rows = [38, 49];
  // The rows without the last one's gap: a divider or the padding follows 4 px or 6 px under the last row's content.
  const body = 38 + 49 - 6;

  it('with nothing selected and no line, ends its padding under the last row: no divider, no blank strip (#301)', () => {
    expect(buildListHeight(rows, false, 0)).toBe(head + body + 6);
    expect(buildListHeight([], false, 0)).toBe(head + 6);
  });

  it("a selected piece: a divider 4 px under the last row (its gap dropped, #560), its name's row and MOVE / TAKE DOWN, then the padding", () => {
    expect(buildListHeight(rows, true, 0)).toBe(head + body + 4 + 1 + 4 + 11 + 4 + 15 + 6);
  });

  it("with a selection a one-row line stands in the name's row: the list is no taller and no button moves (#560)", () => {
    expect(buildListHeight(rows, true, 1)).toBe(buildListHeight(rows, true, 0));
  });

  it('with a selection each further wrapped row adds a line of 11 (#560)', () => {
    expect(buildListHeight(rows, true, 2) - buildListHeight(rows, true, 1)).toBe(11);
    expect(buildListHeight(rows, true, 3) - buildListHeight(rows, true, 1)).toBe(22);
  });

  it('without a selection the line opens the divider for itself, a line of 11 per wrapped row', () => {
    expect(buildListHeight(rows, false, 1)).toBe(head + body + 4 + 1 + 4 + 11 + 6);
    expect(buildListHeight(rows, false, 2)).toBe(head + body + 4 + 1 + 4 + 22 + 6);
    expect(buildListHeight([], false, 1)).toBe(head + 4 + 1 + 4 + 11 + 6);
  });

  it("the field's tallest list ends above the pack button in the 270-high frame: 222 with a one-row line, 233 with two (ART, #560)", () => {
    // The field's three rows as the screen lays them out (`BuildMode.rowHeight`: the name's 10, then 11 a line): a
    // standing piece ("Standing" and its effect, 32), a piece with two materials (43) and one with two materials and
    // a need (54), each with its 6 px gap: 147 in all, the list `docs/screenshots/544/21-` shows at 245.
    const field = [32 + 6, 43 + 6, 54 + 6];
    expect(field.reduce((a, b) => a + b, 0)).toBe(147);
    expect(buildListHeight(field, true, 1)).toBe(222);
    expect(buildListHeight(field, true, 2)).toBe(233);
    // The list hangs 8 px under the frame's top; the pack button's top is at 246 there (5 px under the two-row list).
    expect(8 + buildListHeight(field, true, 2)).toBeLessThanOrEqual(246 - 5);
  });
});

describe("the footer line's wrapped rows (buildFooterRows; ART, readability.md §3, #560)", () => {
  it('the waiting line and "Tap again to build" are one row', () => {
    expect(buildFooterRows('Still waiting for the server.')).toBe(1);
    expect(buildFooterRows(BUILD_TEXT.TAP_AGAIN)).toBe(1);
  });

  it('"Can\'t reach the server…" is two rows at the list\'s inner width', () => {
    expect(buildFooterRows("Can't reach the server. Try again in a moment.")).toBe(2);
  });

  it('counts what the screen draws: a line per row of the wrapped text', () => {
    expect(buildFooterRows('')).toBe(1);
    expect(buildFooterRows('a\nb\nc')).toBe(3);
  });
});

describe('in build mode a right click is cancel wherever it lands (GAME DESIGN 2026-12-25, #549; built in #554)', () => {
  it("a control's zone does not take the right button while build mode is open", () => {
    expect(buildZoneTakes({ build: true, right: true })).toBe(false);
  });

  it('the left button and a tap are the control\'s, and outside build mode nothing changes', () => {
    expect(buildZoneTakes({ build: true, right: false })).toBe(true);
    expect(buildZoneTakes({ build: false, right: true })).toBe(true);
    expect(buildZoneTakes({ build: false, right: false })).toBe(true);
  });
});

describe('TURN keeps off the side list (ART, readability.md §3, #556)', () => {
  const turnW = 34;
  const listX = 316;

  it('stands right of the ghost, 3 px off the footprint, while its right edge keeps 4 px from the list', () => {
    // right + 3 + 34 = 312 = listX - 4: exactly at the limit is still right.
    expect(turnSide({ right: 275, turnW, listX })).toBe('right');
    expect(turnX('right', { left: 243, right: 275, turnW, listX })).toBe(278);
  });

  it('stands left of the ghost where its right edge would come within 4 px of the list or past it', () => {
    expect(turnSide({ right: 276, turnW, listX })).toBe('left');
    expect(turnSide({ right: 400, turnW, listX })).toBe('left');
    // Its right edge 3 px left of the footprint.
    expect(turnX('left', { left: 244, right: 276, turnW, listX })).toBe(244 - 3 - turnW);
  });

  it('with the ghost partly under the list, its right edge is 4 px left of the list instead', () => {
    const x = turnX('left', { left: 330, right: 362, turnW, listX });
    expect(x).toBe(listX - 4 - turnW);
    expect(x + turnW).toBeLessThanOrEqual(listX - 4);
  });

  it('on either side it never stands on the list or its padding', () => {
    for (let left = 60; left <= 420; left += 7)
      for (const w of [16, 32, 48]) {
        const c = { left, right: left + w, turnW, listX };
        expect(turnX(turnSide(c), c) + turnW, JSON.stringify(c)).toBeLessThanOrEqual(listX - 4);
      }
  });

  it('a side that is held through a turn keeps its x from the anchored footprint', () => {
    // The screen asks for the side once per tile; the held side gives the same x whatever the list's height is.
    const c = { left: 200, right: 232, turnW, listX };
    const side = turnSide(c);
    expect(turnX(side, c)).toBe(turnX(side, { ...c }));
  });
});

describe('TURN keeps off the gear (ART, readability.md §3 "TURN never stands on the gear either", #560)', () => {
  const turnW = 34;
  const turnH = 16;
  const listX = 316;
  // The touch gear at 480 x 270 in build mode: left of the list, under the top-centre band (as on `554/13-`).
  const gear = { x: 254, y: 82, w: 56, h: 57 };

  it("the gear takes part only where its drawn rectangle meets TURN's row", () => {
    expect(gearInTurnRow(gear, 100, turnH)).toBe(gear);
    // TURN's last row is the gear's first; one higher and they only touch.
    expect(gearInTurnRow(gear, 82 - turnH + 1, turnH)).toBe(gear);
    expect(gearInTurnRow(gear, 82 - turnH, turnH)).toBeNull();
    expect(gearInTurnRow(gear, 82 + 57 - 1, turnH)).toBe(gear);
    expect(gearInTurnRow(gear, 82 + 57, turnH)).toBeNull();
    expect(gearInTurnRow(null, 100, turnH)).toBeNull();
  });

  it('a gear that is not in the row changes nothing', () => {
    const c = { left: 190, right: 222, turnW, listX };
    expect(turnSide({ ...c, gear: null })).toBe(turnSide(c));
    expect(turnX('right', { ...c, gear: null })).toBe(turnX('right', c));
    expect(turnX('left', { ...c, gear: null })).toBe(turnX('left', c));
  });

  it('the place right of the ghost fails where it would meet the gear, or come within 4 px of it', () => {
    // right + 3 + 34 = 250 = gear.x - 4: exactly at the limit is still right.
    expect(turnSide({ right: 213, turnW, listX, gear })).toBe('right');
    expect(turnSide({ right: 214, turnW, listX, gear })).toBe('left');
    // Clear of the list by the list's own test (222 + 37 = 259 <= 312), but on the gear.
    expect(turnSide({ right: 222, turnW, listX })).toBe('right');
    expect(turnSide({ right: 222, turnW, listX, gear })).toBe('left');
  });

  it('left of the ghost where that is clear of the gear: 3 px off the footprint, as without one', () => {
    const c = { left: 190, right: 222, turnW, listX, gear };
    expect(turnX('left', c)).toBe(190 - 3 - turnW);
  });

  it("where the place left of the ghost still meets the gear, TURN's right edge goes 4 px left of the gear", () => {
    // `554/13-`: the ghost under the gear, the footprint x 240 to 272; left of it TURN would be x 203 to 237, clear.
    // A ghost farther right (x 272 to 304): left of it TURN would be x 235 to 269, on the gear.
    const c = { left: 272, right: 304, turnW, listX, gear };
    expect(turnSide(c)).toBe('left');
    expect(turnX('left', c)).toBe(gear.x - 4 - turnW);
    // And a ghost partly under the list, whose left place is 4 px off the list: on the gear too.
    const under = { left: 330, right: 362, turnW, listX, gear };
    expect(turnX(turnSide(under), under)).toBe(gear.x - 4 - turnW);
  });

  it('for any ghost, in any row, TURN meets neither the list nor the gear', () => {
    for (let top = 20; top <= 200; top += 3)
      for (let left = 60; left <= 420; left += 5)
        for (const w of [16, 32, 48, 64]) {
          const inRow = gearInTurnRow(gear, top, turnH);
          const c = { left, right: left + w, turnW, listX, gear: inRow };
          const x = turnX(turnSide(c), c);
          const what = JSON.stringify({ top, left, w, x });
          expect(x + turnW, what).toBeLessThanOrEqual(listX - 4);
          const onGear = x < gear.x + gear.w && gear.x < x + turnW && top < gear.y + gear.h && gear.y < top + turnH;
          expect(onGear, what).toBe(false);
        }
  });
});

describe('the turn hint on the count row (ART, readability.md §3, #556)', () => {
  it('keys and mouse read the R key, the pad L1 then R1', () => {
    expect(turnHintGlyphs({ ghost: true, device: 'keyboard' })).toEqual({ labels: ['R'], pad: false });
    expect(turnHintGlyphs({ ghost: true, device: 'gamepad' })).toEqual({ labels: ['L1', 'R1'], pad: true });
  });

  it('none on touch (TURN is its control), and none without a ghost', () => {
    expect(turnHintGlyphs({ ghost: true, device: 'touch' })).toBeNull();
    for (const device of ['keyboard', 'gamepad', 'touch'] as const) expect(turnHintGlyphs({ ghost: false, device })).toBeNull();
  });

  it('every glyph is a cell of the sheet in its family, and the word is drawable', () => {
    expect(glyphs(['R'], 'keyboard')).toEqual([{ cell: 'key_r' }]);
    expect(glyphs(['L1', 'R1'], 'ps')).toEqual([{ cell: 'ps_l1' }, { cell: 'ps_r1' }]);
    expect(glyphs(['L1', 'R1'], 'xb')).toEqual([{ cell: 'xb_lb' }, { cell: 'xb_rb' }]);
    expect(BUILD_TEXT.TURN_HINT).toBe('turn');
    expect(displayable(BUILD_TEXT.TURN_HINT)).toBe(BUILD_TEXT.TURN_HINT);
    // It fits the count row beside the longest count the limit gives ("Pieces 12/12"), inside the list's inner width.
    const hint = hintRowWidth([...glyphs(['L1', 'R1'], 'ps'), word(BUILD_TEXT.TURN_HINT)]);
    expect(measureText(tiny5Font, BUILD_TEXT.PIECES_COUNT(12, 12)) + 4 + hint).toBeLessThanOrEqual(156 - 2 * BUILD_PAD);
  });
});

describe("a press on the ground in build mode (buildPressDoes; the scene's buildPointer, #561)", () => {
  const press = { onHud: false, ghost: false, touch: false, sameTile: false, busy: false, standing: false };

  it("a press that went down on the HUD or in the margin is never the ground's, whatever is up", () => {
    for (const ghost of [false, true])
      for (const touch of [false, true])
        for (const sameTile of [false, true])
          for (const busy of [false, true])
            for (const standing of [false, true])
              expect(buildPressDoes({ onHud: true, ghost, touch, sameTile, busy, standing })).toBe('nothing');
  });

  it('with a ghost up the mouse confirms it; a tap places it and only the second tap on that tile confirms', () => {
    expect(buildPressDoes({ ...press, ghost: true })).toBe('confirm');
    expect(buildPressDoes({ ...press, ghost: true, touch: true })).toBe('place-say');
    expect(buildPressDoes({ ...press, ghost: true, touch: true, sameTile: true })).toBe('confirm');
    // A standing piece under the ghost is not selected: the press is the ghost's.
    expect(buildPressDoes({ ...press, ghost: true, standing: true })).toBe('confirm');
    expect(buildPressDoes({ ...press, ghost: true, touch: true, standing: true })).toBe('place-say');
  });

  it('with a request still out a first tap moves the ghost and says nothing: "Tap again to build" would invite a dropped tap (#557)', () => {
    expect(buildPressDoes({ ...press, ghost: true, touch: true, busy: true })).toBe('place');
    // The second tap there is still a confirm: the scene's confirm drops it while the request is out.
    expect(buildPressDoes({ ...press, ghost: true, touch: true, sameTile: true, busy: true })).toBe('confirm');
    expect(buildPressDoes({ ...press, ghost: true, busy: true })).toBe('confirm');
  });

  it('with no ghost a standing piece under the press is selected, by the mouse or a tap; bare ground does nothing', () => {
    for (const touch of [false, true]) {
      expect(buildPressDoes({ ...press, touch, standing: true })).toBe('select');
      expect(buildPressDoes({ ...press, touch })).toBe('nothing');
      // No ghost: an old tapped tile counts for nothing.
      expect(buildPressDoes({ ...press, touch, sameTile: true })).toBe('nothing');
    }
  });
});

describe("the side list's footer row (#557, #561)", () => {
  const LIFE = 2000;
  const tapAgain = footerSays(BUILD_TEXT.TAP_AGAIN, 100);
  const refusal = footerSays('Not enough twisted logs.', 100);

  it('"Tap again to build" goes in the frame the second tap sends; a refusal and the waiting line stay', () => {
    expect(footerDrops(tapAgain, BUILD_TEXT.TAP_AGAIN)).toEqual(NO_FOOTER);
    expect(footerDrops(refusal, BUILD_TEXT.TAP_AGAIN)).toBe(refusal);
    expect(footerDrops({ kind: 'waiting' }, BUILD_TEXT.TAP_AGAIN)).toEqual({ kind: 'waiting' });
    expect(footerDrops(NO_FOOTER, BUILD_TEXT.TAP_AGAIN)).toEqual(NO_FOOTER);
  });

  it('the waiting line takes the row from a line and gives it back empty; a line said since keeps it', () => {
    expect(footerWaiting(NO_FOOTER, true)).toEqual({ kind: 'waiting' });
    expect(footerWaiting(refusal, true)).toEqual({ kind: 'waiting' });
    expect(footerWaiting({ kind: 'waiting' }, false)).toEqual(NO_FOOTER);
    // Asked every frame while a request is out: the same state, the same object (the list is not laid out again).
    const waiting = footerWaiting(NO_FOOTER, true);
    expect(footerWaiting(waiting, true)).toBe(waiting);
    // The refusal took the row from the waiting line; the request's end does not take it away.
    expect(footerWaiting(refusal, false)).toBe(refusal);
    expect(footerWaiting(NO_FOOTER, false)).toBe(NO_FOOTER);
  });

  it('a line takes the row from the waiting line, and a newer line from an older', () => {
    expect(footerSays('No.', 700)).toEqual({ kind: 'line', line: 'No.', at: 700 });
  });

  it('a line lives its life from when it was said, then its row goes; the waiting line has no life', () => {
    expect(footerAt(refusal, 100, LIFE)).toBe(refusal);
    expect(footerAt(refusal, 100 + LIFE - 1, LIFE)).toBe(refusal);
    expect(footerAt(refusal, 100 + LIFE, LIFE)).toEqual(NO_FOOTER);
    expect(footerAt({ kind: 'waiting' }, 1e9, LIFE)).toEqual({ kind: 'waiting' });
    expect(footerAt(NO_FOOTER, 1e9, LIFE)).toEqual(NO_FOOTER);
  });

  it('the second tap while nothing is out: said, dropped with the send, then the waiting line, then the refusal', () => {
    let f = footerSays(BUILD_TEXT.TAP_AGAIN, 0);
    f = footerDrops(f, BUILD_TEXT.TAP_AGAIN);
    expect(f.kind).toBe('none');
    f = footerWaiting(f, true);
    expect(f.kind).toBe('waiting');
    f = footerSays('The plot is full.', 6000);
    f = footerWaiting(f, false);
    expect(f).toEqual({ kind: 'line', line: 'The plot is full.', at: 6000 });
    // The send of the next build does not drop a refusal.
    expect(footerDrops(f, BUILD_TEXT.TAP_AGAIN)).toBe(f);
  });
});

describe("a finger resting on a row (the card's finger, #555; buildFingerRests, #561)", () => {
  const zone = { x: 330, y: 60, w: 144, h: 40 };
  const on = { x: 400, y: 80 };

  it('rests while it is down inside the row it went down on', () => {
    expect(buildFingerRests({ down: true, at: on, zone })).toBe(true);
    expect(buildFingerRests({ down: true, at: { x: zone.x, y: zone.y }, zone })).toBe(true);
    expect(buildFingerRests({ down: true, at: { x: zone.x + zone.w - 1, y: zone.y + zone.h - 1 }, zone })).toBe(true);
  });

  it('is dropped in the frame it lifts, slides off the row, or the row goes', () => {
    expect(buildFingerRests({ down: false, at: on, zone })).toBe(false);
    for (const at of [
      { x: zone.x - 1, y: 80 },
      { x: zone.x + zone.w, y: 80 },
      { x: 400, y: zone.y - 1 },
      { x: 400, y: zone.y + zone.h },
    ])
      expect(buildFingerRests({ down: true, at, zone }), JSON.stringify(at)).toBe(false);
    expect(buildFingerRests({ down: true, at: on, zone: null })).toBe(false);
  });
});
