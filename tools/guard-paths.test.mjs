import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { covers, parseProtected, protectedHits } from './guard-paths.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, 'guard-paths.mjs');
const WORKFLOW = join(HERE, '../.github/workflows/guard.yml');

/** The protected list exactly as the guard workflow passes it (its PROTECTED_PATHS block). */
function workflowList() {
  const lines = readFileSync(WORKFLOW, 'utf8').split('\n');
  const start = lines.findIndex((l) => /^\s*PROTECTED_PATHS: \|\s*$/.test(l));
  if (start < 0) throw new Error('no PROTECTED_PATHS block in guard.yml');
  const indent = /^(\s*)/.exec(lines[start + 1])[1].length;
  const block = [];
  for (const line of lines.slice(start + 1)) {
    if (line.trim() !== '' && /^(\s*)/.exec(line)[1].length < indent) break;
    block.push(line.slice(indent));
  }
  return block.join('\n');
}

/** The script as the workflow runs it: the file list on stdin, the list in the environment. */
function run(files, list = workflowList()) {
  const res = spawnSync(process.execPath, [SCRIPT], {
    input: files.join('\n'),
    env: { ...process.env, PROTECTED_PATHS: list },
    encoding: 'utf8',
  });
  return { code: res.status, out: res.stdout };
}

describe('the protected list in guard.yml', () => {
  it('holds every path the guard protects, comments dropped', () => {
    expect(parseProtected(workflowList())).toEqual([
      '.github/',
      '.claude/settings.json',
      '.claude/hooks/',
      'scripts/cloud-setup.sh',
      'docker/',
      'apps/server/Dockerfile',
      'apps/client/Dockerfile',
      'steering/',
      'docs/DEPLOY.md',
      'tools/guard-paths.mjs',
    ]);
  });
});

describe('covers', () => {
  it('a folder covers what is under it, not names that only start the same', () => {
    expect(covers('docker/', 'docker/Caddyfile')).toBe(true);
    expect(covers('docker/', 'docker/a/b.yml')).toBe(true);
    expect(covers('docker/', 'docker-notes.md')).toBe(false);
    expect(covers('docker/', 'docs/docker/x')).toBe(false);
    expect(covers('.github/', '.github-old/x')).toBe(false);
  });

  it('a file matches only itself', () => {
    expect(covers('docs/DEPLOY.md', 'docs/DEPLOY.md')).toBe(true);
    expect(covers('docs/DEPLOY.md', 'docs/DEPLOY.md.bak')).toBe(false);
    expect(covers('.claude/settings.json', '.claude/settings.local.json')).toBe(false);
  });
});

describe('guard-paths.mjs', () => {
  it('fails on a protected file and lists it', () => {
    const { code, out } = run(['README.md', '.github/workflows/ci.yml']);
    expect(code).toBe(1);
    expect(out).toContain('.github/workflows/ci.yml');
    expect(out).not.toContain('README.md');
  });

  it('fails on each kind of protected path', () => {
    for (const path of [
      '.claude/settings.json',
      '.claude/hooks/start.sh',
      'scripts/cloud-setup.sh',
      'docker/compose.staging.yml',
      'apps/server/Dockerfile',
      'apps/client/Dockerfile',
      'steering/nightly.json',
      'docs/DEPLOY.md',
      'tools/guard-paths.mjs',
    ]) {
      expect(run([path]).code, path).toBe(1);
    }
  });

  it('passes files that only start with the same letters', () => {
    const { code } = run([
      'docker-notes.md',
      '.github-old/x',
      'scripts/cloud-setup.sh.md',
      'steering-wheel.png',
      '.claude/settings.local.json',
    ]);
    expect(code).toBe(0);
  });

  it('fails on a rename out of a protected path (its old path is on the list)', () => {
    // The workflow feeds both paths of a rename: the new one here is unprotected, the old one is not.
    const { code, out } = run(['notes/Caddyfile', 'docker/Caddyfile']);
    expect(code).toBe(1);
    expect(out).toContain('docker/Caddyfile');
  });

  it('passes an empty list of files', () => {
    expect(run([]).code).toBe(0);
    expect(run(['', '  ']).code).toBe(0);
  });

  it('refuses to run with an empty protected list', () => {
    expect(run(['.github/workflows/ci.yml'], '# only a comment\n\n').code).toBe(2);
  });

  it('lists each hit once, sorted', () => {
    expect(protectedHits(['docker/'], ['docker/b', 'docker/a', 'docker/b'])).toEqual([
      'docker/a',
      'docker/b',
    ]);
  });
});
