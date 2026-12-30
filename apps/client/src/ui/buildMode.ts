import Phaser from 'phaser';
import { BUILD_TEXT, pieceDef } from '@iot/shared';
import type { Device } from '../game/activeDevice.js';
import {
  BUILD_LINE,
  BUILD_LIST_W,
  BUILD_PAD,
  BUILD_ROW_GAP,
  buildCardRow,
  buildFingerRests,
  buildFocusAway,
  buildFooterRows,
  buildListHeight,
  buildZoneTakes,
  footerAt,
  footerDrops,
  footerSays,
  footerWaiting,
  gearInTurnRow,
  NO_FOOTER,
  turnHintGlyphs,
  turnSide,
  turnX,
  type BuildFooter,
  type PieceRowLines,
} from '../game/buildView.js';
import { displayable } from '../game/drawable.js';
import { REFUSAL_LIFE_MS, refusalVisible } from '../game/inventoryView.js';
import type { Rect as ViewRect } from '../game/view.js';
import { Palette } from '../palette.js';
import { STILL_WAITING } from '../api.js';
import { button, type Button } from '../render/button.js';
import { DEPTH } from '../render/depth.js';
import { glyphs, HintRow, word } from '../render/hint.js';
import { padFamilyNow } from '../render/menus.js';
import { body, label, place, type Text } from '../render/text.js';
import { divider, panel } from '../render/ui.js';

/** The side list (UI px): on the right of the view, inset from its edge. */
const W = BUILD_LIST_W;
const INSET = 8;
const PAD = BUILD_PAD;
const INNER = W - 2 * PAD;
const ROW = BUILD_LINE;
/** The placeholder picture: a box with the footprint drawn as tiles inside it. */
const PICTURE = 26;
const PICTURE_TILE = 4;

export interface BuildModeHost {
  scene: Phaser.Scene;
  layer: Phaser.GameObjects.Layer;
  frame(): Readonly<ViewRect>;
  /** The pad or the keys moved the focus (the focus ring shows). */
  showFocus(): boolean;
  /** The device is touch (no focused row's card, readability.md §3). */
  touch(): boolean;
  /** The active device: TURN is touch's alone, the turn hint the others' (readability.md §3). */
  device(): Device;
  /** A ghost is up (the focused row's card is away while the keys or the pad aim it). */
  ghostUp(): boolean;
  /** The gear as drawn this frame (UI px, its drop shadow's row included), null without one: TURN keeps off it (readability.md §3, #560). */
  gearRect(): ViewRect | null;
  /** A pointer's place on the UI grid, where the list is laid out (UI px). */
  pointerUi(pointer: Phaser.Input.Pointer): { x: number; y: number };
  /** A piece's row pressed: it becomes the ghost. */
  pick(pieceId: string): void;
  /** A standing piece's row pressed: it is selected and highlighted in the world (GAME DESIGN 2026-10-19). */
  select(pieceId: string): void;
  /** MOVE on the selected standing piece: it becomes the ghost. */
  move(): void;
  /** TAKE DOWN on the selected standing piece. */
  takeDown(): void;
  /** The turn button beside the ghost (touch). */
  turn(): void;
}

/** What the focus is on: a row of the list, or one of the selected piece's buttons. */
type FocusItem = { row: number } | { button: 'move' | 'take-down' };

/**
 * Build mode's side list (docs/design/holding.md "Build mode", GAME
 * DESIGN's screen, M2 Task 6), a placeholder in the existing panel style
 * until ART's kit: the header ("Field, level 2", "Pieces 1/2"), a row per
 * piece this station can take (its placeholder picture, its name, its
 * materials against the store with short ones in the warning token, what it
 * needs, its effect line apart from the card, and LORE's card beside the
 * list: under the mouse, under a resting finger, or the focused row's with
 * no ghost up, `buildCardRow`, readability.md §3), the selected standing piece's name over MOVE and TAKE DOWN, the one
 * footer line (a refusal, the waiting line, "Tap again to build": under the rows, or in the selected piece's name
 * row while one is selected, so the list stays clear of the pack button, #564), the turn button beside the ghost for touch
 * and, for the others, the turn hint on the count row. A right button press
 * is never a row's or a button's here: the scene cancels for it
 * (`buildZoneTakes`). Mouse, keys, pad and touch; the scene feeds the key and pad events
 * in and sends the routes. Nothing here decides a placement: the server's
 * answer does.
 */
export class BuildMode {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly title: Text;
  private readonly count: Text;
  private readonly rows: {
    picture: Phaser.GameObjects.Graphics;
    initials: Text;
    name: Text;
    materials: Text[];
    needs: Text;
    effect: Text;
    zone: Phaser.GameObjects.Zone;
  }[] = [];
  private readonly selectedLine: Text;
  private readonly result: Text;
  private readonly tipG: Phaser.GameObjects.Graphics;
  private readonly tip: Text;
  private readonly moveButton: Button;
  private readonly takeDownButton: Button;
  private readonly turnButton: Button;
  private header = { title: '', count: '' };
  private lines: PieceRowLines[] = [];
  private selected: string | null = null;
  private focus: FocusItem = { row: 0 };
  /** The row the mouse is on (a finger never sets it: its card is `finger`'s). */
  private hoverRow: number | null = null;
  /** A finger down on a row since `at` (scene time), until the frame it lifts or leaves the row (#555). */
  private finger: { row: number; pointer: Phaser.Input.Pointer; at: number } | null = null;
  /** The focused row's card is away since a ghost was placed or dropped, until the focus moves. */
  private focusAway = false;
  private hadGhost = false;
  /** The footer row: empty, the waiting line (`setWaiting`) or a line with its time (`setResult`); `game/buildView.ts`. */
  private foot: BuildFooter = NO_FOOTER;
  /** The rows the footer's line takes as drawn (wrapped at the inner width); 0 without a line. */
  private footRows = 0;
  private readonly turnHint: HintRow;
  /** The anchored footprint on the UI grid (its left and right edges and TURN's top), with the anchor's name; null without a ghost. */
  private ghostUi: { left: number; right: number; top: number; anchor: string } | null = null;
  /** The side TURN stands on, chosen for `turnAnchor` and held until the anchor changes. */
  private turnAt: { anchor: string; side: 'right' | 'left' } | null = null;
  private placed = '';

  constructor(private readonly host: BuildModeHost) {
    const { scene, layer } = host;
    this.g = scene.add.graphics();
    this.title = label(scene, 0, 0, '', Palette.uiInk);
    this.count = body(scene, 0, 0, '', Palette.uiInkMuted);
    this.selectedLine = body(scene, 0, 0, '', Palette.uiInkMuted).setVisible(false);
    this.result = body(scene, 0, 0, '', Palette.uiError, INNER).setVisible(false);
    this.tipG = scene.add.graphics().setVisible(false);
    this.tip = body(scene, 0, 0, '', Palette.uiInkMuted, INNER - 8).setVisible(false);
    // In build mode the right button is cancel wherever it lands, never a control's press (`buildZoneTakes`).
    const takes = (pointer: Phaser.Input.Pointer): boolean => buildZoneTakes({ build: true, right: pointer.button === 2 });
    this.moveButton = button(scene, 0, 0, BUILD_TEXT.MOVE, true, (pointer) => {
      if (takes(pointer)) host.move();
    });
    this.takeDownButton = button(scene, 0, 0, BUILD_TEXT.TAKE_DOWN, false, (pointer) => {
      if (takes(pointer)) host.takeDown();
    });
    this.turnButton = button(scene, 0, 0, BUILD_TEXT.TURN, false, (pointer) => {
      if (takes(pointer)) host.turn();
    });
    this.turnHint = new HintRow(scene, { tint: Palette.uiInk, wordColor: Palette.uiInkMuted }).setVisible(false);
    const objects: (Phaser.GameObjects.GameObject & Phaser.GameObjects.Components.Depth)[] = [
      this.g,
      this.title,
      this.count,
      this.selectedLine,
      this.result,
      this.moveButton.container,
      this.takeDownButton.container,
      this.turnButton.container,
      this.turnHint.container,
      this.tipG,
      this.tip,
    ];
    layer.add(objects);
    for (const o of objects) o.setDepth(DEPTH.prompt);
    this.tipG.setDepth(DEPTH.cursor - 1);
    this.tip.setDepth(DEPTH.cursor - 1);
    this.moveButton.container.setVisible(false);
    this.takeDownButton.container.setVisible(false);
    this.turnButton.container.setVisible(false);
  }

  /** The latest answer: the header, the rows and which standing piece is selected (null for none). */
  sync(header: { title: string; count: string }, lines: PieceRowLines[], selected: string | null): void {
    this.header = header;
    this.lines = lines;
    this.selected = selected;
    this.title.setText(header.title);
    this.count.setText(header.count);
    while (this.rows.length < lines.length) {
      const i = this.rows.length;
      const zone = this.host.scene.add.zone(0, 0, INNER, ROW).setOrigin(0, 0).setInteractive({ useHandCursor: true });
      zone.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        // The right button is cancel (the scene's), not this row's press.
        if (!buildZoneTakes({ build: true, right: pointer.button === 2 })) return;
        this.focus = { row: i };
        // A finger's card waits for the finger to rest here; the pick is on the way down as ever.
        if (pointer.wasTouch) this.finger = { row: i, pointer, at: this.host.scene.time.now };
        this.pressRow(i);
      });
      zone.on('pointerover', (pointer: Phaser.Input.Pointer) => {
        // Phaser sends a finger's touch as an over too (and an out when it lifts): only the mouse hovers.
        if (pointer.wasTouch) return;
        this.hoverRow = i;
        this.placed = '';
      });
      zone.on('pointerout', () => {
        if (this.hoverRow === i) this.hoverRow = null;
        this.placed = '';
      });
      const row = {
        picture: this.host.scene.add.graphics(),
        initials: label(this.host.scene, 0, 0, '', Palette.uiInkOnGlow),
        name: label(this.host.scene, 0, 0, '', Palette.uiInk),
        materials: [body(this.host.scene, 0, 0, '', Palette.uiInkMuted), body(this.host.scene, 0, 0, '', Palette.uiInkMuted)],
        needs: body(this.host.scene, 0, 0, '', Palette.uiInkMuted),
        effect: body(this.host.scene, 0, 0, '', Palette.spark),
        zone,
      };
      this.rows.push(row);
      const objects = [row.picture, row.initials, row.name, ...row.materials, row.needs, row.effect, row.zone];
      this.host.layer.add(objects);
      for (const o of objects) o.setDepth(DEPTH.prompt);
    }
    lines.forEach((l, i) => {
      const row = this.rows[i];
      if (!row) return;
      row.initials.setText(l.initials);
      row.name.setText(l.name);
      l.materials.forEach((m, j) => {
        row.materials[j]?.setText(m.text).setTint(m.short ? Palette.uiWarning : Palette.uiInkMuted);
      });
      row.needs.setText(l.needs ?? '');
      row.effect.setText(l.effect);
    });
    const name = selected ? displayable(pieceDef(selected)?.name ?? selected) : '';
    this.selectedLine.setText(name);
    if ('button' in this.focus && !selected) this.focus = { row: 0 };
    this.placed = '';
  }

  /**
   * The waiting line in the refusal's row (readability.md §4, "The waiting line", #544): "Still waiting for the
   * server." in `uiInkMuted`, solid, there from the call with `true` to the call with `false`, one frame each way,
   * no blink. A refusal (`setResult`) takes the row from it. Called every frame while a request is out and never
   * after that request's answer: the scene ends the wait (the call with `false`) before it writes the refusal, and
   * with no request out nothing calls this (`HoldingScene.request`, `WaitingLine.tick`), so the waiting line cannot
   * take the row back from the refusal of the request it waited for. No line of the screen's own is written while a
   * request is out either ("Tap again to build" is not said then, #557). The next request's waiting line, 5 s into
   * that request, does take the row from a refusal still up (pinned in game/waitingLine.test.ts, #569).
   */
  setWaiting(on: boolean): void {
    this.setFoot(footerWaiting(this.foot, on));
  }

  /** The footer's new state, drawn at once: the waiting line muted and solid, a line in the error ink on its blink. */
  private setFoot(next: BuildFooter): void {
    if (next === this.foot) return;
    this.foot = next;
    this.placed = '';
    if (next.kind === 'waiting') this.result.setText(STILL_WAITING).setTint(Palette.uiInkMuted).setVisible(true);
    else if (next.kind === 'line') this.result.setText(next.line).setTint(Palette.uiError).setVisible(true);
    else this.result.setVisible(false);
    this.footRows = next.kind === 'none' ? 0 : buildFooterRows(this.result.text);
  }

  /** A refusal's line from the server, with the inventory's blink-and-hold timing. */
  setResult(line: string): void {
    this.setFoot(footerSays(line, this.host.scene.time.now));
  }

  /**
   * Drop the footer's line if it is `line` (the scene's own "Tap again to build" when the second tap sends the
   * build: it must not outlive the send and invite a third tap, #557). Any other line, a refusal's, stays.
   */
  dropResult(line: string): void {
    this.setFoot(footerDrops(this.foot, line));
  }

  /**
   * Where TURN is anchored on the UI grid this frame, null without a ghost: the footprint's left and right edges and
   * TURN's top, as they were when the ghost came to its tile, and that anchor's name (`anchor`: it changes when the
   * ghost gets a new tile or a new ghost starts, never on a turn). The scene keeps the anchor; here the side is
   * chosen once per anchor (`turnSide`) and held, so TURN keeps its place through a turn (GAME DESIGN, #549; ART, #556).
   */
  setGhostUi(at: { left: number; right: number; top: number; anchor: string } | null): void {
    const name = (g: typeof at): string => (g ? `${Math.round(g.left)},${Math.round(g.right)},${Math.round(g.top)},${g.anchor}` : '');
    if (name(at) === name(this.ghostUi)) return;
    this.ghostUi = at;
    this.placed = '';
  }

  // --- Keys and the pad -----------------------------------------------------

  private items(): FocusItem[] {
    const items: FocusItem[] = this.lines.map((_, i) => ({ row: i }));
    if (this.selected) items.push({ button: 'move' }, { button: 'take-down' });
    return items;
  }

  /** Up and down: the rows, then the selected piece's buttons. */
  moveFocus(delta: number): void {
    const items = this.items();
    if (items.length === 0) return;
    const at = items.findIndex((it) => JSON.stringify(it) === JSON.stringify(this.focus));
    const next = items[(((Math.max(0, at) + delta) % items.length) + items.length) % items.length];
    if (next) this.focus = next;
    this.trackGhost(true);
    this.placed = '';
  }

  /** The focus onto the selected piece's MOVE (a standing piece just selected). */
  focusButtons(): void {
    if (this.selected) this.focus = { button: 'move' };
    this.placed = '';
  }

  /** Enter or Cross: a row picks its piece (a standing one is selected instead; a locked one does nothing); a button presses. */
  press(): void {
    if ('row' in this.focus) this.pressRow(this.focus.row);
    else if (this.focus.button === 'move') this.host.move();
    else this.host.takeDown();
  }

  private pressRow(i: number): void {
    const l = this.lines[i];
    if (!l) return;
    if (l.built) this.host.select(l.pieceId);
    else if (!l.locked) this.host.pick(l.pieceId);
  }

  // --- Drawing ---------------------------------------------------------------

  /** The list's rectangle (UI px). */
  rect(): ViewRect {
    const frame = this.host.frame();
    return { x: frame.x + frame.w - INSET - W, y: frame.y + INSET, w: W, h: this.height() };
  }

  /**
   * The TURN button as drawn beside the ghost (UI px, its drop shadow's row included), null while it is not up: a
   * press or the pointer inside it is on the HUD, not on the ground under it (#538).
   */
  turnRect(): ViewRect | null {
    const c = this.turnButton.container;
    if (!c.visible) return null;
    return { x: c.x, y: c.y, w: this.turnButton.width, h: this.turnButton.height + 1 };
  }

  private rowHeight(l: PieceRowLines): number {
    const textRows = 10 + ROW * (l.materials.length + (l.needs ? 1 : 0) + 1);
    return Math.max(PICTURE, textRows) + BUILD_ROW_GAP;
  }

  private height(): number {
    return buildListHeight(
      this.lines.map((l) => this.rowHeight(l)),
      this.selected !== null,
      this.footRows,
    );
  }

  /** Whether the refusal's row is there: from a refusal's arrival until its line has gone (#301). */
  private footer(): boolean {
    return this.foot.kind !== 'none';
  }

  /** The focused row's card goes away when a ghost that was up is gone, and comes back when the focus moves (`moved`). */
  private trackGhost(moved: boolean): void {
    const ghost = this.host.ghostUp();
    this.focusAway = buildFocusAway({ away: this.focusAway, hadGhost: this.hadGhost, ghost, moved });
    this.hadGhost = ghost;
  }

  /** The resting finger is dropped in the frame it lifts or is no longer on its row. */
  private trackFinger(): void {
    const f = this.finger;
    if (!f) return;
    const zone = this.rows[f.row]?.zone;
    const there = zone !== undefined && this.lines[f.row] !== undefined ? { x: zone.x, y: zone.y, w: zone.width, h: zone.height } : null;
    if (!buildFingerRests({ down: f.pointer.isDown, at: this.host.pointerUi(f.pointer), zone: there })) this.finger = null;
  }

  /** The row whose card shows this frame (`buildCardRow`). */
  private cardRow(focused: boolean): number | null {
    return buildCardRow({
      touch: this.host.touch(),
      fingerRow: this.finger?.row ?? null,
      fingerMs: this.finger ? this.host.scene.time.now - this.finger.at : 0,
      hoverRow: this.hoverRow,
      focusRow: focused && 'row' in this.focus ? this.focus.row : null,
      ghost: this.hadGhost,
      focusAway: this.focusAway,
    });
  }

  private layout(): void {
    const r = this.rect();
    const focused = this.host.showFocus();
    const footer = this.footer();
    const tipRow = this.cardRow(focused);
    const device = this.host.device();
    const hint = turnHintGlyphs({ ghost: this.ghostUi !== null, device });
    // The pad's family is part of the key: another pad's glyphs come in the frame the pad does.
    const family = hint?.pad ? padFamilyNow() : 'keyboard';
    // The gear only where TURN shows (touch, a ghost up): elsewhere its place moves nothing here.
    const gear = this.ghostUi !== null && device === 'touch' ? this.host.gearRect() : null;
    const key = JSON.stringify([r, this.header, this.lines, this.selected, this.focus, focused, tipRow, this.ghostUi, footer, this.footRows, device, hint && family, gear]);
    if (key === this.placed) return;
    this.placed = key;
    const g = this.g;
    g.clear();
    panel(g, r.x, r.y, r.w, r.h);
    const x = r.x + PAD;
    let ly = r.y + PAD;
    place(this.title, x, ly);
    ly += 10;
    place(this.count, x, ly);
    // The turn hint on the count row, flush right, its top 2 px above the count's: the list never changes size for it.
    this.turnHint.setVisible(hint !== null);
    if (hint) this.turnHint.setItems([...glyphs(hint.labels, family), word(BUILD_TEXT.TURN_HINT)]).place(x + INNER, ly - 2, 1, 0);
    ly += ROW + 4;
    divider(g, x, ly, INNER);
    ly += 1 + 4;
    this.rows.forEach((row, i) => {
      const l = this.lines[i];
      const visible = l !== undefined;
      for (const o of [row.picture, row.initials, row.name, ...row.materials, row.needs, row.effect]) o.setVisible(visible);
      if (!l) {
        if (row.zone.input?.enabled) row.zone.disableInteractive();
        return;
      }
      const h = this.rowHeight(l);
      const isFocused = focused && 'row' in this.focus && this.focus.row === i;
      // The picture: a box with the footprint's tiles, the initials over it; muted while locked or standing.
      const pg = row.picture;
      pg.clear();
      pg.setPosition(x, ly);
      const boxFill = l.locked || l.built ? Palette.uiBevel : Palette.pieceFace;
      pg.fillStyle(isFocused ? Palette.uiFocus : Palette.uiOutline, 1).fillRect(-1, -1, PICTURE + 2, PICTURE + 2);
      pg.fillStyle(Palette.uiPanel, 1).fillRect(0, 0, PICTURE, PICTURE);
      const fw = l.footprint.cols * PICTURE_TILE;
      const fh = l.footprint.rows * PICTURE_TILE;
      const fx = Math.floor((PICTURE - fw) / 2);
      const fy = Math.floor((PICTURE - fh) / 2);
      for (let tr = 0; tr < l.footprint.rows; tr++)
        for (let tc = 0; tc < l.footprint.cols; tc++) {
          pg.fillStyle(Palette.pieceShade, 1).fillRect(fx + tc * PICTURE_TILE, fy + tr * PICTURE_TILE, PICTURE_TILE, PICTURE_TILE);
          pg.fillStyle(boxFill, 1).fillRect(fx + tc * PICTURE_TILE, fy + tr * PICTURE_TILE, PICTURE_TILE - 1, PICTURE_TILE - 1);
        }
      row.initials.setTint(l.locked || l.built ? Palette.uiInkMuted : Palette.uiInk);
      place(row.initials, x + PICTURE / 2, ly + PICTURE - 9, 0.5);
      // The text beside it.
      const tx = x + PICTURE + 5;
      let ty = ly;
      row.name.setTint(isFocused ? Palette.uiFocus : l.locked || l.built ? Palette.uiInkMuted : Palette.uiInk);
      place(row.name, tx, ty);
      ty += 10;
      l.materials.forEach((_, j) => {
        const t = row.materials[j];
        if (!t) return;
        place(t, tx, ty);
        ty += ROW;
      });
      for (let j = l.materials.length; j < row.materials.length; j++) row.materials[j]?.setVisible(false);
      row.needs.setVisible(l.needs !== null);
      if (l.needs !== null) {
        place(row.needs, tx, ty);
        ty += ROW;
      }
      place(row.effect, tx, ty);
      row.zone.setPosition(x, ly).setSize(INNER, h - 2);
      const area: unknown = row.zone.input?.hitArea;
      if (area instanceof Phaser.Geom.Rectangle) area.setSize(INNER, h - 2);
      if (!row.zone.input?.enabled) row.zone.setInteractive({ useHandCursor: true });
      ly += h;
    });
    const showButtons = this.selected !== null;
    // Under the rows, a divider, then the selected piece's buttons and the footer's line, each only while there is
    // one. The divider is 4 px under the last row (its gap dropped), as the header's is over the first (#560).
    if (showButtons || footer) {
      if (this.lines.length > 0) ly -= BUILD_ROW_GAP;
      ly += 4;
      divider(g, x, ly, INNER);
      ly += 1 + 4;
    }
    // With a piece selected the footer's line stands in the name's row, above the buttons: the name is away for the
    // line's whole life (through its blinks) and back in the frame it goes, so a one-row line moves no button; each
    // further wrapped row pushes the buttons down a line (ART, readability.md §3, #560).
    this.selectedLine.setVisible(showButtons && !footer);
    this.moveButton.container.setVisible(showButtons);
    this.takeDownButton.container.setVisible(showButtons);
    if (footer) place(this.result, x, ly);
    if (showButtons) {
      place(this.selectedLine, x, ly);
      ly += Math.max(1, this.footRows) * ROW + 4;
      this.moveButton.container.setPosition(x, ly);
      this.moveButton.setFocused(focused && 'button' in this.focus && this.focus.button === 'move');
      this.takeDownButton.container.setPosition(x + this.moveButton.width + 6, ly);
      this.takeDownButton.setFocused(focused && 'button' in this.focus && this.focus.button === 'take-down');
    }
    // The card (LORE) beside the row `buildCardRow` names: the mouse's, a resting finger's, or the focused one's.
    const card = tipRow === null ? null : (this.lines[tipRow]?.card ?? null);
    this.tipG.clear();
    if (card !== null) {
      this.tip.setText(card);
      const tw = Math.min(INNER, Math.round(this.tip.width) + 8);
      const th = Math.round(this.tip.height) + 4;
      const tipX = r.x - tw - 4;
      const tipY = Math.min(r.y + r.h - th, Math.max(r.y, this.rows[tipRow ?? 0]?.zone.y ?? r.y));
      panel(this.tipG, tipX, tipY, tw, th, { plain: true });
      place(this.tip, tipX + 4, tipY + 2);
    }
    this.tipG.setVisible(card !== null);
    this.tip.setVisible(card !== null);
    // The turn button beside the ghost, touch's alone: right of it at its top, or left of it where the list or the
    // gear is in the way (and left of the gear where that place meets it too); the side is chosen when the anchor
    // changes (a new tile, a new ghost, another view, the gear moved) and held through a turn.
    const ghost = this.ghostUi;
    const turn = ghost !== null && device === 'touch';
    this.turnButton.container.setVisible(turn);
    if (!ghost) this.turnAt = null;
    else if (turn) {
      const top = Math.round(ghost.top);
      const inRow = gearInTurnRow(gear, top, this.turnButton.height + 1);
      const c = { left: ghost.left, right: ghost.right, turnW: this.turnButton.width, listX: r.x, gear: inRow };
      const anchor = `${ghost.anchor}|${r.x}|${inRow ? `${inRow.x},${inRow.y},${inRow.w},${inRow.h}` : ''}`;
      if (this.turnAt?.anchor !== anchor) this.turnAt = { anchor, side: turnSide(c) };
      this.turnButton.container.setPosition(Math.round(turnX(this.turnAt.side, c)), top);
    }
  }

  /** Every frame: the result line's timing, then the layout (so the line's row leaves in the frame the line does). */
  update(): void {
    const now = this.host.scene.time.now;
    this.setFoot(footerAt(this.foot, now, REFUSAL_LIFE_MS));
    if (this.foot.kind === 'line') this.result.setVisible(refusalVisible(now - this.foot.at));
    this.trackGhost(false);
    this.trackFinger();
    this.layout();
  }

  /** What the playtests read. */
  snapshot(): {
    title: string;
    count: string;
    rows: { pieceId: string; name: string; materials: string[]; needs: string | null; effect: string; locked: boolean; built: boolean }[];
    selected: string | null;
    focus: FocusItem;
    result: string;
    /** Whether the footer's line has its row, the rows it takes as drawn, and the list's height as laid out (UI px). */
    footer: boolean;
    footerRows: number;
    height: number;
    /** The selected piece's name shows (it is away while a footer line stands in its row). */
    selectedName: boolean;
    tip: string | null;
    turn: boolean;
    /** The turn hint as drawn: its rectangle (UI px) and what it holds, null while it is away. */
    turnHint: { x: number; y: number; w: number; h: number } | null;
    /** The count text's corner (UI px), for the hint's place against it. */
    countAt: { x: number; y: number };
  } {
    return {
      title: this.header.title,
      count: this.header.count,
      rows: this.lines.map((l) => ({ pieceId: l.pieceId, name: l.name, materials: l.materials.map((m) => m.text), needs: l.needs, effect: l.effect, locked: l.locked, built: l.built })),
      selected: this.selected,
      focus: this.focus,
      result: this.result.visible ? this.result.text : '',
      footer: this.footer(),
      footerRows: this.footRows,
      height: this.height(),
      selectedName: this.selectedLine.visible,
      tip: this.tip.visible ? this.tip.text : null,
      turn: this.turnButton.container.visible,
      turnHint: this.turnHint.container.visible
        ? { x: this.turnHint.container.x, y: this.turnHint.container.y, w: this.turnHint.width, h: this.turnHint.height }
        : null,
      countAt: { x: this.count.x, y: this.count.y },
    };
  }

  destroy(): void {
    for (const o of [this.g, this.title, this.count, this.selectedLine, this.result, this.tipG, this.tip]) o.destroy();
    for (const row of this.rows) for (const o of [row.picture, row.initials, row.name, ...row.materials, row.needs, row.effect, row.zone]) o.destroy();
    this.moveButton.container.destroy(true);
    this.takeDownButton.container.destroy(true);
    this.turnButton.container.destroy(true);
    this.turnHint.destroy();
  }
}
