import { describe, expect, it } from 'vitest';
import {
  CONSUMABLE_SLOT_COUNT,
  fillSlots,
  isInventoryResponse,
  clientProtocol,
  isRunEndRequest,
  isRunEndResponse,
  isRunSettledItem,
  PROTOCOL_HEADER,
  RUN_LOST_PROTOCOL,
  isRunStartRequest,
  isSlotItem,
  normalizeSlots,
  PROTOCOL_VERSION,
  RUN_MAX_TICKS,
  runItems,
  runPaceOk,
  slotCap,
} from '../src/index.js';

/** The consumable slots and the run protocol (#204, docs/design/inventory.md "The consumable slots", "Runs"). */
describe('the consumable slots', () => {
  it('are two, take only consumables the run knows, capped at 5', () => {
    expect(CONSUMABLE_SLOT_COUNT).toBe(2);
    expect(slotCap('ration')).toBe(5);
    expect(slotCap('black-stone')).toBe(0);
    expect(isSlotItem('ration')).toBe(true);
    expect(isSlotItem('pale-grain')).toBe(false);
    expect(normalizeSlots(null)).toEqual([null, null]);
    expect(normalizeSlots(['ration', 'black-stone', 'ration'])).toEqual(['ration', null]);
  });

  it('fill from the pack in slot order, sharing one item between two slots', () => {
    const pack = [{ itemId: 'ration', quantity: 7 }];
    expect(fillSlots(['ration', 'ration'], pack)).toEqual([
      { itemId: 'ration', count: 5 },
      { itemId: 'ration', count: 2 },
    ]);
    expect(fillSlots([null, 'ration'], [])).toEqual([
      { itemId: null, count: 0 },
      { itemId: 'ration', count: 0 },
    ]);
    expect(runItems([{ itemId: null, count: 3 }, { itemId: 'ration', count: 2 }])).toEqual([
      { id: '', count: 0 },
      { id: 'ration', count: 2 },
    ]);
  });
});

describe('the run protocol', () => {
  it('slots in the inventory answer, the slot and run routes made it protocol 9', () => {
    expect(isInventoryResponse({ purse: [], pack: [], store: [], baskets: {}, slots: [null, null] })).toBe(true);
  });

  it('is protocol 10: the client names its protocol in a header, and a run end answers `lost` to those that know it (#342)', () => {
    expect(PROTOCOL_VERSION).toBe(10);
    expect(RUN_LOST_PROTOCOL).toBe(10);
    expect(PROTOCOL_HEADER).toBe('x-iot-protocol');
    expect(clientProtocol(String(PROTOCOL_VERSION))).toBe(PROTOCOL_VERSION);
    expect(clientProtocol('9')).toBe(9);
    // Absent or malformed: an older client.
    for (const bad of [undefined, '', '0', '-1', '1.5', '10 ', 'ten', '1e3', '9999999', ['10'], 10]) expect(clientProtocol(bad), String(bad)).toBe(0);
    const item = { itemId: 'ration', used: 1, found: 0, pack: 0, store: 0 };
    const answer = (items: unknown[]) => ({ status: 'dead', ticks: 1, hash: 1, items, inventory: { purse: [], pack: [], store: [], baskets: {}, slots: [null, null] } });
    // With the field, and without it (an older server, a run settled before it).
    expect(isRunSettledItem({ ...item, lost: 3 })).toBe(true);
    expect(isRunSettledItem({ ...item, lost: 0 })).toBe(true);
    expect(isRunSettledItem(item)).toBe(true);
    expect(isRunEndResponse(answer([{ ...item, lost: 3 }, item]))).toBe(true);
    for (const lost of [-1, 1.5, '3', null]) expect(isRunSettledItem({ ...item, lost }), String(lost)).toBe(false);
    expect(isRunSettledItem({ ...item, lost: 3, more: 1 })).toBe(false);
  });

  it('guards a run start and a run end', () => {
    expect(isRunStartRequest({ seed: 1, weapon: 'hookblade' })).toBe(true);
    expect(isRunStartRequest({ seed: 2 ** 32, weapon: 'hookblade' })).toBe(false);
    expect(isRunStartRequest({ seed: 1, weapon: 'hookblade', rooms: [] })).toBe(false);
    expect(isRunStartRequest({ seed: 1, weapon: 'hookblade', encounter: 'nutshells' })).toBe(true);
    expect(isRunStartRequest({ seed: 1, weapon: 'hookblade', encounter: '' })).toBe(false);
    expect(isRunStartRequest({ seed: 1, weapon: 'hookblade', encounter: 3 })).toBe(false);
    expect(isRunEndRequest({ runId: 'x', inputs: [0, 4294967295] })).toBe(true);
    expect(isRunEndRequest({ runId: 'x', inputs: new Array<number>(RUN_MAX_TICKS + 1).fill(0) })).toBe(false);
  });

  it('a log fits the time since the start, with a 1.25 factor and a second of slack', () => {
    expect(runPaceOk(60, 1000)).toBe(true);
    expect(runPaceOk(60 * 2, 0)).toBe(false);
    expect(runPaceOk(60, 0)).toBe(true);
    expect(runPaceOk(60 * 101, 80_000)).toBe(true);
    expect(runPaceOk(60 * 102, 80_000)).toBe(false);
  });
});
