/**
 * The write path for steering/config.json. `main` needs its checks, so nobody commits to it
 * directly: a change is a commit on the app's own branch `steer/config-<UTC timestamp>`, a pull
 * request to main and auto-merge (squash), and GitHub merges it once the checks pass. One change
 * waits at a time: a further Set rebuilds the same branch from current main plus all the edits
 * (kept in the PR's description), so a change made on main meanwhile is never overwritten.
 *
 * Every read here is fresh (not cached): a write is decided on GitHub's state as it is now.
 */
import type { ChangeRow, PreviewResponse, SetResponse, SteerEdit } from '../shared/types.js';
import {
  GitHubError,
  isNotFound,
  WriteRefused,
  type AutoMergeResult,
  type GitHub,
  type Pull,
} from './github.js';
import {
  applyEdit,
  applyEdits,
  BASE_BRANCH,
  BRANCH_PREFIX,
  branchName,
  changeBody,
  changesFrom,
  changeTitle,
  CONFIG_PATH,
  ConfigInvalid,
  dropOld,
  effectiveEdits,
  formatConfig,
  mergeEdits,
  parseChangeBody,
  parseConfig,
  refusal,
  validate,
} from './steer.js';

/** The most edits one pending change carries (they are kept in its description). */
export const MAX_EDITS = 60;
type Json = Record<string, unknown>;

/** A request the current state refuses (the API answers 409 with the message). */
export class Conflict extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'Conflict';
  }
}

/** The one pending change: the newest open PR from a `steer/config-…` branch into main. */
export function pendingOf(pulls: readonly Pull[]): Pull | null {
  return (
    pulls
      .filter(
        (p) => p.state === 'open' && p.head.startsWith(BRANCH_PREFIX) && p.base === BASE_BRANCH,
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null
  );
}

/**
 * The only way the app writes a file: steering/config.json, with content the resolver accepts,
 * as a commit on top of `parent`, put on one of the app's own branches. Anything else is refused
 * before GitHub is asked (github.ts refuses it again).
 */
export async function writeConfig(
  gh: GitHub,
  input: {
    path: string;
    content: string;
    parent: string;
    branch: string;
    mode: 'create' | 'move';
    message: string;
  },
): Promise<string> {
  if (input.path !== CONFIG_PATH) {
    throw new WriteRefused(`The app writes only ${CONFIG_PATH}, not ${input.path}.`);
  }
  if (!input.branch.startsWith(BRANCH_PREFIX)) {
    throw new WriteRefused(`The app writes only to its own ${BRANCH_PREFIX}… branches.`);
  }
  const why = validate(input.content);
  if (why !== null) throw new ConfigInvalid(why);
  const sha = await gh.commitFile({
    parent: input.parent,
    path: CONFIG_PATH,
    content: input.content,
    message: input.message,
  });
  await gh.setBranch(input.branch, sha, input.mode);
  return sha;
}

interface Main {
  sha: string;
  config: Record<string, unknown>;
}

async function readMain(gh: GitHub): Promise<Main> {
  const sha = await gh.branchSha(BASE_BRANCH);
  if (sha === null) throw new Conflict('There is no main branch.');
  const text = await gh.getFile(CONFIG_PATH, sha);
  if (text === null) throw new Conflict(`There is no ${CONFIG_PATH} on main.`);
  try {
    return { sha, config: parseConfig(text) };
  } catch (err) {
    if (err instanceof ConfigInvalid) {
      throw new Conflict(
        `${CONFIG_PATH} on main is broken (${err.reason}); fix it on GitHub first: the app changes only a config the resolver accepts.`,
      );
    }
    throw err;
  }
}

/** The edits a pending PR carries; Conflict if its description cannot be read. */
function editsOf(pull: Pull): SteerEdit[] {
  const edits = parseChangeBody(pull.body);
  if (edits === null) {
    throw new Conflict(
      `The pending change #${String(pull.number)} does not say what it changes; withdraw it first.`,
    );
  }
  return edits;
}

/** The resolver's refusal of two sessions in one slot, in the tab's words. */
const slotTaken = (why: string | null): boolean => why?.startsWith('two sessions overlap') === true;

/**
 * The pending edits and the new ones as the one change they make on main: the edits that count,
 * the config they give, and why a new edit is refused now (a time that has passed, a session
 * that has started, a slot that is taken), if one is.
 */
function plan(
  main: Json,
  earlier: readonly SteerEdit[],
  edits: readonly SteerEdit[],
  now: Date,
): { effective: SteerEdit[]; next: Json; refused: string | null } {
  const base = dropOld(main, now);
  let refused: string | null = null;
  let current = effectiveEdits(base, earlier, now).reduce((c, e) => applyEdit(c, e, now), base);
  const taken: SteerEdit[] = [];
  for (const edit of edits) {
    const why = refusal(current, edit, now);
    if (why !== null) {
      refused ??= why;
      continue;
    }
    const after = applyEdit(current, edit, now);
    if (slotTaken(validate(formatConfig(after)))) {
      refused ??= 'That slot is taken.';
      continue;
    }
    current = after;
    taken.push(edit);
  }
  const effective = effectiveEdits(base, mergeEdits(earlier, taken), now);
  return { effective, next: applyEdits(main, effective, now), refused };
}

/** What a Set with these edits would write: main → main + pending + these. */
export async function preview(
  gh: GitHub,
  edits: readonly SteerEdit[],
  now: Date,
): Promise<PreviewResponse> {
  const [mainText, pulls] = await Promise.all([
    gh.getFile(CONFIG_PATH, BASE_BRANCH),
    gh.listPulls('open'),
  ]);
  if (mainText === null) throw new Conflict(`There is no ${CONFIG_PATH} on main.`);
  let config: Json;
  try {
    config = parseConfig(mainText);
  } catch (err) {
    if (err instanceof ConfigInvalid) return { edits: [], rows: [], error: err.reason };
    throw err;
  }
  const pending = pendingOf(pulls);
  const earlier = pending === null ? [] : (parseChangeBody(pending.body) ?? []);
  const { effective, next, refused } = plan(config, earlier, edits, now);
  return {
    edits: effective,
    rows: effective.length === 0 ? [] : changesFrom(config, next, now),
    error: refused ?? validate(formatConfig(next)),
  };
}

/**
 * Set: rebuilds the pending change (or opens it) from current main plus every edit, and turns
 * on auto-merge. With nothing left to change it withdraws the pending change. A new edit the
 * calendar refuses now (the time has passed, the slot is taken) is a Conflict: nothing is written.
 */
export async function setChange(
  gh: GitHub,
  edits: readonly SteerEdit[],
  now: Date,
): Promise<SetResponse> {
  const [main, pulls] = await Promise.all([readMain(gh), gh.listPulls('open')]);
  const pending = pendingOf(pulls);
  const { effective, next, refused } = plan(
    main.config,
    pending === null ? [] : editsOf(pending),
    edits,
    now,
  );
  if (refused !== null) throw new Conflict(refused);
  if (effective.length > MAX_EDITS) {
    throw new Conflict('Too many changes wait at once. Let them land first.');
  }

  if (effective.length === 0) {
    if (pending === null) return { outcome: 'unchanged', autoMerge: null, pending: null };
    await gh.closePull(pending.number);
    await gh.deleteBranch(pending.head);
    return { outcome: 'withdrawn', autoMerge: null, pending: null };
  }

  const rows: ChangeRow[] = changesFrom(main.config, next, now);
  const title = changeTitle(effective);
  const body = changeBody(rows, effective);
  const branch = pending?.head ?? branchName(now);
  const sha = await writeConfig(gh, {
    path: CONFIG_PATH,
    content: formatConfig(next),
    parent: main.sha,
    branch,
    mode: pending === null ? 'create' : 'move',
    message: title,
  });

  let pull: Pull;
  if (pending === null) {
    pull = await gh.createPull({ title, body, head: branch, base: BASE_BRANCH });
  } else {
    await gh.updatePull(pending.number, { title, body });
    pull = pending;
  }
  const outcome = pending === null ? 'opened' : 'updated';

  // A force-push by the same account keeps auto-merge on; ask only when it is off.
  const result: AutoMergeResult = pull.autoMerge
    ? 'enabled'
    : await gh.enableAutoMerge(pull.nodeId);
  if (result === 'clean') {
    // Nothing to wait for (no required checks): GitHub refuses auto-merge, so merge now.
    await gh.mergePull(pull.number, { method: 'squash', sha });
    await gh.deleteBranch(branch);
    return { outcome, autoMerge: 'merged', pending: null };
  }
  return { outcome, autoMerge: result, pending: { number: pull.number, url: pull.url } };
}

/** One of the app's own changes, still open; Conflict otherwise. */
async function ownOpenPull(gh: GitHub, number: number): Promise<Pull> {
  let pull: Pull;
  try {
    pull = await gh.getPull(number);
  } catch (err) {
    if (isNotFound(err)) throw new Conflict(`There is no pull request #${String(number)}.`);
    throw err;
  }
  if (!pull.head.startsWith(BRANCH_PREFIX) || pull.base !== BASE_BRANCH) {
    throw new Conflict(`#${String(number)} is not a change the steering app made.`);
  }
  if (pull.state !== 'open') throw new Conflict(`#${String(number)} is no longer open.`);
  return pull;
}

/** Withdraw: closes the pending change's PR and deletes its branch. */
export async function withdraw(gh: GitHub, number: number): Promise<void> {
  const pull = await ownOpenPull(gh, number);
  await gh.closePull(number);
  await gh.deleteBranch(pull.head);
}

/**
 * Run the check again: the failed jobs of the change's failed checks start again on the same
 * commit (a check that failed for no fault of the change, a flaky test, need not cost a
 * withdraw and a new change). Auto-merge stays on, so it lands once they pass. The number of
 * workflow runs started again.
 */
export async function rerunChecks(gh: GitHub, number: number): Promise<number> {
  const pull = await ownOpenPull(gh, number);
  const runs = await gh.listChecks(pull.headSha);
  if (runs === null) {
    throw new Conflict('The checks cannot be read: the token has no Checks permission.');
  }
  if (!runs.some((r) => r.state === 'failure')) {
    throw new Conflict(`No check of #${String(number)} has failed.`);
  }
  let started: number;
  try {
    started = await gh.rerunFailedChecks(pull.headSha);
  } catch (err) {
    // 403: the token may not (no Actions write), or the run has not finished; 404/409/422 alike.
    if (err instanceof GitHubError && [403, 404, 409, 422].includes(err.status)) {
      throw new Conflict(
        'GitHub would not start the checks again: the run may not have finished, or the token lacks Actions: Read and write. See it on GitHub.',
      );
    }
    throw err;
  }
  if (started === 0) {
    throw new Conflict('No failed check is a GitHub Actions run the app can start again.');
  }
  return started;
}
