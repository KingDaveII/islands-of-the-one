/**
 * The Nights tab's draft: edits made in the page and not set yet. The server decides what a Set
 * writes (src/server/steer.ts); this only shows the roles, pins and floor as they would be.
 */
import type { SteerEdit } from '../shared/types';

const key = (e: SteerEdit): string =>
  e.kind === 'pause-role' || e.kind === 'resume-role'
    ? `role:${e.role}`
    : e.kind === 'floor'
      ? 'floor'
      : `pin:${String(e.issue)}`;

/** A later edit on the same thing replaces the earlier (as the server merges them). */
export function mergeEdits(
  earlier: readonly SteerEdit[],
  later: readonly SteerEdit[],
): SteerEdit[] {
  let out = [...earlier];
  for (const e of later) {
    out = out.filter((x) => key(x) !== key(e));
    out.push(e);
  }
  return out;
}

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
  return r.outcome === 'updated'
    ? 'Added to the pending change. It lands once the checks pass.'
    : 'Set. It lands once the checks pass.';
}
