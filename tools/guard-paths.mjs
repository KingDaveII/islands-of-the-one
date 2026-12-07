#!/usr/bin/env node
/**
 * The protected paths and the guard's path match (.github/workflows/guard.yml):
 * which of a PR's files fall under a protected path.
 *
 *   node tools/guard-paths.mjs < files.txt
 *   node tools/guard-paths.mjs --list
 *
 * stdin: the PR's files, one path per line (a rename gives both its old and its
 * new path). Prints the protected files it found and exits 1 if there are any;
 * exits 0 otherwise. `--list` prints the protected list, one entry per line.
 *
 * PROTECTED_LIST below is the one copy of the list: the guard workflow runs this
 * file from the base branch, and the nightly hook .claude/hooks/protect-paths.sh
 * imports it, so the two can never drift. No dependencies: the guard runs it
 * without installing anything.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * The protected paths, one entry per line. An entry ending in `/` covers
 * everything under that folder; any other entry is one file, matched exactly.
 * A `#` starts a comment.
 */
export const PROTECTED_LIST = `
.github/                  # the workflows (CI, the guard, deploy, release) and repo config
.claude/settings.json     # the session hooks Claude Code runs on start, resume and each tool call
.claude/hooks/            # hook scripts those settings call (the PixelLab budget, protect-paths)
.claude/agents/           # the role agents the nightly producer hands tasks to, and their tools
.claude/prompts/          # the nightly producer's prompt
scripts/cloud-setup.sh    # what every cloud session runs as it starts
scripts/steer-resolve.mjs # how a night's settings are read from steering/config.json
docker/                   # the staging compose stack, Caddy and the deploy script
apps/server/Dockerfile    # the server image staging runs
apps/client/Dockerfile    # the client image staging runs
apps/steering/Dockerfile  # the steering image staging runs (also under apps/steering/)
apps/steering/            # David's control panel; it holds his GitHub token at runtime
steering/                 # the nightly sessions' settings (the load dial)
docs/DEPLOY.md            # how staging is deployed and which secrets it uses
tools/guard-paths.mjs     # this list and the path match the guard runs
`;

/** The entries of a protected list: comments and blank lines dropped. */
export function parseProtected(text) {
  return text
    .split('\n')
    .map((line) => line.replace(/#.*/, '').trim())
    .filter((line) => line !== '');
}

/** Whether one path falls under one entry: a folder (`x/`) covers what is under it, a file matches only itself. */
export function covers(entry, path) {
  return entry.endsWith('/') ? path.startsWith(entry) : path === entry;
}

/** The paths (deduplicated, sorted) that fall under any entry. */
export function protectedHits(entries, paths) {
  const hits = new Set();
  for (const raw of paths) {
    const path = raw.trim();
    if (path === '') continue;
    if (entries.some((entry) => covers(entry, path))) hits.add(path);
  }
  return [...hits].sort();
}

/** The protected entries, comments dropped. */
export const PROTECTED = parseProtected(PROTECTED_LIST);

function main() {
  const entries = PROTECTED;
  if (process.argv.includes('--list')) {
    for (const entry of entries) console.log(entry);
    return;
  }
  const hits = protectedHits(entries, readFileSync(0, 'utf8').split('\n'));
  if (hits.length === 0) {
    console.log('No protected path changed.');
    return;
  }
  console.log('This PR changes protected paths:');
  for (const hit of hits) console.log(`  ${hit}`);
  process.exit(1);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
