#!/usr/bin/env node
/**
 * The guard's path match (.github/workflows/guard.yml): which of a PR's files
 * fall under a protected path.
 *
 *   PROTECTED_PATHS="<list>" node tools/guard-paths.mjs < files.txt
 *
 * stdin: the PR's files, one path per line (a rename gives both its old and its
 * new path). PROTECTED_PATHS: the protected list, one entry per line; a `#`
 * starts a comment, blank lines are skipped. An entry ending in `/` covers
 * everything under that folder; any other entry is one file, matched exactly.
 *
 * Prints the protected files it found and exits 1 if there are any; exits 0
 * otherwise; exits 2 if the protected list is empty (a broken workflow must
 * not pass quietly). No dependencies: the guard runs it from the base branch
 * without installing anything.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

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

function main() {
  const entries = parseProtected(process.env.PROTECTED_PATHS ?? '');
  if (entries.length === 0) {
    console.error('guard-paths: PROTECTED_PATHS is empty');
    process.exit(2);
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
