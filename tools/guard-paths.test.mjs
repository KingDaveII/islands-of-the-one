import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  PROTECTED,
  PROTECTED_LIST,
  covers,
  parseProtected,
  protectedHits,
} from './guard-paths.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, 'guard-paths.mjs');
const WORKFLOW = join(HERE, '../.github/workflows/guard.yml');

/** The script as the workflow runs it: the file list on stdin. */
function run(files, args = []) {
  const res = spawnSync(process.execPath, [SCRIPT, ...args], {
    input: files.join('\n'),
    encoding: 'utf8',
  });
  return { code: res.status, out: res.stdout };
}

describe('the protected list in guard-paths.mjs', () => {
  it('holds every path the guard protects, comments dropped', () => {
    expect(PROTECTED).toEqual([
      '.github/',
      '.claude/settings.json',
      '.claude/hooks/',
      '.claude/agents/',
      '.claude/prompts/',
      'scripts/cloud-setup.sh',
      'scripts/steer-resolve.mjs',
      'docker/',
      'apps/server/Dockerfile',
      'apps/client/Dockerfile',
      'apps/steering/Dockerfile',
      'apps/steering/',
      'steering/',
      'docs/DEPLOY.md',
      'tools/guard-paths.mjs',
    ]);
    expect(parseProtected(PROTECTED_LIST)).toEqual(PROTECTED);
  });

  it('is the only copy: the workflow holds no list of its own', () => {
    const workflow = readFileSync(WORKFLOW, 'utf8');
    expect(workflow).not.toMatch(/PROTECTED_PATHS:/);
    // No protected entry is spelled out in the workflow as a path of its own.
    for (const entry of PROTECTED) {
      if (entry === 'tools/guard-paths.mjs') continue; // the script it runs, named on purpose
      expect(workflow, entry).not.toContain(entry);
    }
  });

  it('--list prints the entries, one per line', () => {
    const { code, out } = run([], ['--list']);
    expect(code).toBe(0);
    expect(out.trim().split('\n')).toEqual(PROTECTED);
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
      'apps/steering/Dockerfile',
      'apps/steering/src/server/github.ts',
      'apps/steering/package.json',
      'steering/nightly.json',
      '.claude/agents/lead-dev.md',
      '.claude/prompts/nightly-producer.md',
      'scripts/steer-resolve.mjs',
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
      'apps/steering-notes.md',
      'apps/server/src/steering.ts',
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

  it('lists each hit once, sorted', () => {
    expect(protectedHits(['docker/'], ['docker/b', 'docker/a', 'docker/b'])).toEqual([
      'docker/a',
      'docker/b',
    ]);
  });
});
