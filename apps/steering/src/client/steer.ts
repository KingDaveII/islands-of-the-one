/**
 * What the page works out about steering/config.json for itself: the roles, pins and floor as
 * they will be once the pending change lands, and the toast after a Set. The server decides what
 * a Set writes (src/server/steer.ts).
 */
import type { SteerEdit } from '../shared/types';

export interface Dial {
  rolesDisabled: string[];
  pins: number[];
  floor: number;
}

/** The roles, pins and floor with these edits. */
export function project(base: Dial, edits: readonly SteerEdit[]): Dial {
  const out: Dial = {
    rolesDisabled: [...base.rolesDisabled],
    pins: [...base.pins],
    floor: base.floor,
  };
  for (const e of edits) {
    if (e.kind === 'pause-role' && !out.rolesDisabled.includes(e.role))
      out.rolesDisabled.push(e.role);
    if (e.kind === 'resume-role') out.rolesDisabled = out.rolesDisabled.filter((r) => r !== e.role);
    if (e.kind === 'pin' && !out.pins.includes(e.issue)) out.pins.push(e.issue);
    if (e.kind === 'unpin') out.pins = out.pins.filter((n) => n !== e.issue);
    if (e.kind === 'floor') out.floor = e.value;
  }
  return out;
}

/** The toast after a Set, in the game's voice. */
export function setSaid(r: {
  outcome: 'opened' | 'updated' | 'withdrawn' | 'unchanged';
  autoMerge: 'enabled' | 'merged' | 'not_allowed' | 'failed' | null;
}): string {
  if (r.outcome === 'withdrawn') return 'Nothing left to change. The pending change is withdrawn.';
  if (r.outcome === 'unchanged') return 'Nothing to change.';
  if (r.autoMerge === 'merged') return 'Set. It is on main now.';
  if (r.autoMerge === 'not_allowed') return 'Opened. Allow auto-merge is off: merge it by hand.';
  if (r.autoMerge === 'failed') return 'Opened, but auto-merge did not turn on: merge it by hand.';
  return 'Set. It lands in a few minutes.';
}
