/**
 * The write path for steering/config.json. `main` needs its checks, so nobody commits to it
 * directly: a change is a commit on the app's own branch `steer/config-<UTC timestamp>`, a pull
 * request to main and auto-merge (squash), and GitHub merges it once the checks pass. One change
 * waits at a time: a further Set rebuilds the same branch from current main plus all the edits
 * (kept in the PR's description), so a change made on main meanwhile is never overwritten.
 *
 * Every read here is fresh (not cached): a write is decided on GitHub's state as it is now.
 */
import type {
  ChangeRow,
  NightSettings,
  PreviewResponse,
  SetResponse,
  SteerEdit,
} from '../shared/types.js';
import {
  isNotFound,
  WriteRefused,
  type AutoMergeResult,
  type GitHub,
  type Pull,
} from './github.js';
import {
  applyEdits,
  BASE_BRANCH,
  BRANCH_PREFIX,
  branchName,
  changeBody,
  changeRows,
  changeTitle,
  CONFIG_PATH,
  ConfigInvalid,
  dropExpired,
  effectiveEdits,
  formatConfig,
  mergeEdits,
  parseChangeBody,
  parseConfig,
  resolveText,
  validate,
} from './steer.js';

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
    now: Date;
  },
): Promise<string> {
  if (input.path !== CONFIG_PATH) {
    throw new WriteRefused(`The app writes only ${CONFIG_PATH}, not ${input.path}.`);
  }
  if (!input.branch.startsWith(BRANCH_PREFIX)) {
    throw new WriteRefused(`The app writes only to its own ${BRANCH_PREFIX}… branches.`);
  }
  const why = validate(input.content, input.now);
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

async function readMain(gh: GitHub, now: Date): Promise<Main> {
  const sha = await gh.branchSha(BASE_BRANCH);
  if (sha === null) throw new Conflict('There is no main branch.');
  const text = await gh.getFile(CONFIG_PATH, sha);
  if (text === null) throw new Conflict(`There is no ${CONFIG_PATH} on main.`);
  try {
    return { sha, config: parseConfig(text, now) };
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
  let config: Record<string, unknown>;
  try {
    config = parseConfig(mainText, now);
  } catch (err) {
    if (err instanceof ConfigInvalid) {
      return { edits: [], rows: [], settings: null, error: err.reason };
    }
    throw err;
  }
  const pending = pendingOf(pulls);
  const all = mergeEdits(pending === null ? [] : (parseChangeBody(pending.body) ?? []), edits);
  const effective = effectiveEdits(dropExpired(config, now), all);
  const next = applyEdits(config, effective, now);
  const text = formatConfig(next);
  return {
    edits: effective,
    rows: effective.length === 0 ? [] : changeRows(config, next),
    settings: resolveText(text, now),
    error: validate(text, now),
  };
}

/**
 * Set: rebuilds the pending change (or opens it) from current main plus every edit, and turns
 * on auto-merge. With nothing left to change it withdraws the pending change.
 */
export async function setChange(
  gh: GitHub,
  edits: readonly SteerEdit[],
  now: Date,
): Promise<SetResponse> {
  const [main, pulls] = await Promise.all([readMain(gh, now), gh.listPulls('open')]);
  const pending = pendingOf(pulls);
  const all = mergeEdits(pending === null ? [] : editsOf(pending), edits);
  const effective = effectiveEdits(dropExpired(main.config, now), all);

  if (effective.length === 0) {
    if (pending === null) return { outcome: 'unchanged', autoMerge: null, pending: null };
    await gh.closePull(pending.number);
    await gh.deleteBranch(pending.head);
    return { outcome: 'withdrawn', autoMerge: null, pending: null };
  }

  const next = applyEdits(main.config, effective, now);
  const rows: ChangeRow[] = changeRows(main.config, next);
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
    now,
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

/** Withdraw: closes the pending change's PR and deletes its branch. */
export async function withdraw(gh: GitHub, number: number): Promise<void> {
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
  await gh.closePull(number);
  await gh.deleteBranch(pull.head);
}

/** Tonight with the pending change, for "what tonight resolves to" beside main's. */
export function settingsOf(text: string | null, now: Date): NightSettings | null {
  return text === null ? null : resolveText(text, now);
}
