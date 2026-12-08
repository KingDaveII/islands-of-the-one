import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { check, checkPixellab, lex } from '../.claude/hooks/protect-paths.mjs';
import { PROTECTED, covers } from './guard-paths.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const HOOK = join(ROOT, '.claude/hooks/protect-paths.sh');

/** The context the hook builds, on this repo, with a given current branch. */
const ctx = (branch = 'claude/session-2026-12-11-0207', cwd = ROOT) => ({
  projectDir: ROOT,
  cwd,
  entries: PROTECTED,
  covers,
  currentBranch: () => branch,
});

const bash = (command, c = ctx()) => check({ tool_name: 'Bash', tool_input: { command } }, c);
const edit = (tool, path, c = ctx()) =>
  check(
    {
      tool_name: tool,
      tool_input: tool === 'NotebookEdit' ? { notebook_path: path } : { file_path: path },
    },
    c,
  );

/** Runs the real hook script, as Claude Code would. */
function hook(input, env = {}, projectDir = ROOT) {
  const res = spawnSync(HOOK, [], {
    input: JSON.stringify(input),
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH ?? '',
      HOME: process.env.HOME ?? '',
      CLAUDE_PROJECT_DIR: projectDir,
      ...env,
    },
  });
  return { code: res.status, err: res.stderr };
}

describe('edits to protected paths', () => {
  it('blocks every protected entry, by absolute and relative path', () => {
    const samples = [
      '.github/workflows/ci.yml',
      '.claude/settings.json',
      '.claude/hooks/pixellab-budget.sh',
      '.claude/agents/lead-dev.md',
      '.claude/prompts/nightly-producer.md',
      'scripts/cloud-setup.sh',
      'scripts/steer-resolve.mjs',
      'docker/compose.staging.yml',
      'apps/server/Dockerfile',
      'apps/client/Dockerfile',
      'apps/steering/Dockerfile',
      'apps/steering/src/server/github.ts',
      'steering/config.json',
      'docs/DEPLOY.md',
      'tools/guard-paths.mjs',
    ];
    for (const path of samples) {
      for (const tool of ['Edit', 'Write', 'NotebookEdit', 'MultiEdit']) {
        expect(edit(tool, join(ROOT, path)), `${tool} ${path}`).toMatch(/protected path/);
      }
      expect(edit('Write', path), path).toMatch(/protected path/);
    }
  });

  it('sees through ../ and a working directory below the root', () => {
    expect(edit('Edit', join(ROOT, 'apps/../steering/config.json'))).toMatch(/steering\//);
    expect(
      edit('Edit', '../../steering/config.json', ctx(undefined, join(ROOT, 'apps/client'))),
    ).toMatch(/steering\//);
  });

  it('lets other files through, also ones that only start with the same letters', () => {
    for (const path of [
      'apps/server/src/app.ts',
      'docs/design-book/workstreams.md',
      'CLAUDE.md',
      '.claude/settings.local.json',
      '.claude/state/pixellab-session.json',
      'steering-notes.md',
      'scripts/other.mjs',
      'art/ledger.md',
      '/tmp/scratch.txt',
    ]) {
      expect(edit('Write', path.startsWith('/') ? path : join(ROOT, path)), path).toBeNull();
    }
  });
});

describe('Bash writes to protected paths', () => {
  const blockedCommands = {
    'a redirection': 'echo x > .github/workflows/ci.yml',
    'an append': 'echo x >> steering/config.json',
    'a redirection with no space': 'echo x >docs/DEPLOY.md',
    'a stderr redirection': 'node x.mjs 2> .claude/hooks/log.txt',
    'both streams': 'node x.mjs &> .claude/hooks/log.txt',
    tee: 'echo x | tee -a .claude/settings.json',
    'sed -i': "sed -i 's/a/b/' scripts/cloud-setup.sh",
    'sed -i with a suffix': "sed -i.bak -e 's/a/b/' steering/config.json",
    'perl -pi': "perl -pi -e 's/a/b/' tools/guard-paths.mjs",
    'mv onto one': 'mv /tmp/x steering/config.json',
    'mv away from one': 'mv steering/config.json /tmp/x',
    'cp onto one': 'cp /tmp/settings.json .claude/settings.json',
    'cp -t into a folder': 'cp -t .claude/hooks/ /tmp/evil.sh',
    rm: 'rm -rf docker/',
    'rm of the folder itself': 'rm -rf steering',
    touch: 'touch .claude/agents/new.md',
    'git checkout of a path': 'git checkout origin/main -- .claude/settings.json',
    'git checkout of a folder': 'git checkout HEAD steering',
    'git restore': 'git restore --source=HEAD~1 apps/server/Dockerfile',
    'git rm': 'git rm -q docs/DEPLOY.md',
    'a chain': 'pnpm check && echo done > .github/x',
    'a subshell': '(cd /tmp && true) ; rm docker/Caddyfile',
    'bash -c': "bash -c 'echo x > steering/config.json'",
    'a command substitution': 'echo "$(rm -f docs/DEPLOY.md)"',
    'a wrapper': 'sudo -n rm .claude/settings.json',
    'an absolute path': `echo x > ${ROOT}/steering/config.json`,
    'the project variable': 'echo x > "$CLAUDE_PROJECT_DIR/steering/config.json"',
  };
  for (const [what, command] of Object.entries(blockedCommands)) {
    it(`blocks ${what}`, () => {
      expect(bash(command)).toMatch(/protected path/);
    });
  }

  const harmless = {
    'a string that mentions one': 'echo "remember to edit .github/workflows/ci.yml > later"',
    'a commit message that names one': 'git commit -m "rm steering/config.json is not allowed"',
    'reading one': 'cat steering/config.json && grep -n steering/ CLAUDE.md',
    'resolving the session':
      'git show origin/main:steering/config.json | node scripts/steer-resolve.mjs --session',
    'copying one away': 'cp steering/config.json /tmp/config.json',
    'a redirection elsewhere':
      'node scripts/steer-resolve.mjs steering/config.json > /tmp/session.json',
    'reading through <': 'node x.mjs < steering/config.json',
    'git checkout of a branch': 'git checkout -b claude/session-2026-12-11-0207 origin/main',
    'git diff': 'git diff origin/main...HEAD -- .github/',
    'the checks': 'pnpm check && pnpm test:e2e:smoke',
    'a comment': 'pnpm check # then rm -rf docker/ — no, never',
  };
  for (const [what, command] of Object.entries(harmless)) {
    it(`lets through ${what}`, () => {
      expect(bash(command)).toBeNull();
    });
  }
});

describe('git push', () => {
  it('lets a push to a claude/ branch through', () => {
    expect(bash('git push -u origin claude/session-2026-12-11-0207')).toBeNull();
    expect(bash('git push origin HEAD:refs/heads/claude/session-2026-12-11-0207')).toBeNull();
    expect(bash('git push')).toBeNull(); // the current branch is claude/…
    expect(bash('git push origin HEAD')).toBeNull();
    expect(bash('git -C /tmp/x push origin claude/a')).toBeNull();
  });

  it('blocks a push to any other branch', () => {
    expect(bash('git push origin main')).toMatch(/claude\//);
    expect(bash('git push origin HEAD:main')).toMatch(/claude\//);
    expect(bash('git push origin claude/a agent-kit')).toMatch(/claude\//);
    expect(bash('git push', ctx('main'))).toMatch(/claude\//);
    expect(bash('git push -u origin HEAD', ctx('agent-kit'))).toMatch(/claude\//);
    expect(bash('git push origin :main')).toMatch(/claude\//);
    expect(bash('git push --all origin')).toMatch(/claude\//);
    expect(bash('git push --tags')).toMatch(/claude\//);
    expect(bash('cd /tmp && git push origin main')).toMatch(/claude\//);
  });

  it('blocks a force-push in every form, even to a claude/ branch', () => {
    for (const command of [
      'git push --force origin claude/a',
      'git push -f origin claude/a',
      'git push -uf origin claude/a',
      'git push --force-with-lease origin claude/a',
      'git push --force-with-lease=claude/a:abc123 origin claude/a',
      'git push --force-if-includes origin claude/a',
      'git push origin +claude/a',
      'git push origin +HEAD:claude/a',
      'git push --mirror origin',
    ]) {
      expect(bash(command), command).toMatch(/force|more than one/);
    }
  });
});

describe('PixelLab from Bash', () => {
  it('lets GET /v2/balance through', () => {
    expect(
      bash(
        'curl -sS -H "Authorization: Bearer $PIXELLAB_API_TOKEN" https://api.pixellab.ai/v2/balance',
      ),
    ).toBeNull();
    expect(bash('curl -X GET https://api.pixellab.ai/v2/balance')).toBeNull();
  });

  it('blocks any other call', () => {
    for (const command of [
      'curl -X POST https://api.pixellab.ai/v2/create-image-pixflux -d @body.json',
      'curl https://api.pixellab.ai/v2/generate-image --json @x',
      'curl -X POST https://api.pixellab.ai/v2/balance',
      'curl https://api.pixellab.ai/v2/balance -d x=1',
      'curl https://api.pixellab.ai/mcp',
      'wget -qO- https://API.PIXELLAB.AI/v1/characters',
      "node -e \"fetch('https://api.pixellab.ai/v2/animate-with-text', {method: 'POST'})\"",
    ]) {
      expect(checkPixellab(command), command).toMatch(/pixellab/i);
    }
  });
});

describe('the hook script', () => {
  it('does nothing without IOT_NIGHTLY=1', () => {
    const input = {
      tool_name: 'Bash',
      cwd: ROOT,
      tool_input: { command: 'git push --force origin main' },
    };
    expect(hook(input).code).toBe(0);
    expect(hook(input, { IOT_NIGHTLY: '0' }).code).toBe(0);
  });

  it('blocks with exit 2 and a reason on stderr when IOT_NIGHTLY=1', () => {
    const res = hook(
      {
        tool_name: 'Write',
        cwd: ROOT,
        tool_input: { file_path: join(ROOT, 'steering/config.json') },
      },
      { IOT_NIGHTLY: '1' },
    );
    expect(res.code).toBe(2);
    expect(res.err).toContain('steering/');
    expect(
      hook(
        { tool_name: 'Bash', cwd: ROOT, tool_input: { command: 'pnpm check' } },
        { IOT_NIGHTLY: '1' },
      ).code,
    ).toBe(0);
  });

  it('fails closed on input that is not JSON', () => {
    const res = spawnSync(HOOK, [], {
      input: 'nope',
      encoding: 'utf8',
      env: { PATH: process.env.PATH ?? '', IOT_NIGHTLY: '1' },
    });
    expect(res.status).toBe(2);
  });
});

describe('the guard list is shared, not copied', () => {
  const dirs = [];
  afterAll(() => {
    for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
  });

  it('the hook reads the list from tools/guard-paths.mjs in the project it guards', () => {
    // A project whose guard list protects only `lore/`: the hook follows that list.
    const dir = mkdtempSync(join(tmpdir(), 'iot-protect-'));
    dirs.push(dir);
    mkdirSync(join(dir, 'tools'));
    const real = readFileSync(join(ROOT, 'tools/guard-paths.mjs'), 'utf8');
    const swapped = real.replace(
      /export const PROTECTED_LIST = `[^`]*`;/,
      'export const PROTECTED_LIST = `\nlore/\n`;',
    );
    expect(swapped).not.toBe(real);
    writeFileSync(join(dir, 'tools/guard-paths.mjs'), swapped);
    const write = (p) => ({
      tool_name: 'Write',
      cwd: dir,
      tool_input: { file_path: join(dir, p) },
    });
    expect(hook(write('lore/x.md'), { IOT_NIGHTLY: '1' }, dir).code).toBe(2);
    expect(hook(write('steering/config.json'), { IOT_NIGHTLY: '1' }, dir).code).toBe(0);
  });

  it('the hook holds no list of its own', () => {
    const source = readFileSync(join(ROOT, '.claude/hooks/protect-paths.mjs'), 'utf8');
    for (const entry of [
      'apps/server/Dockerfile',
      'docs/DEPLOY.md',
      'scripts/cloud-setup.sh',
      'docker/',
    ]) {
      expect(source, entry).not.toContain(entry);
    }
  });
});

describe('the lexer', () => {
  it('splits commands and keeps quoted words whole', () => {
    const { commands } = lex(`a "b c" 'd > e' && f | g; h > out`);
    expect(commands.map((c) => c.words)).toEqual([['a', 'b c', 'd > e'], ['f'], ['g'], ['h']]);
    expect(commands[3].redirects).toEqual([{ op: '>', target: 'out' }]);
  });
});
