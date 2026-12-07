# CI: a guard for agent branches and a headless smoke test

Read `CLAUDE.md` (all of it, "Public repo" above all), `.github/workflows/ci.yml`, `docs/DEPLOY.md`,
`tools/screenshots-m2-10.mjs` (how a script drives the client today) and the Playtesting note in
`CLAUDE.md` (`window.__iot`).

Work on the branch `ci-guard-smoke`, which already holds this file (`docs/tasks/ci-guard-smoke.md`).
Merge the latest `main` into it first. Open one PR, "CI: guard for agent branches, headless smoke
test", through the REST API (`gh api`, never `gh pr`). Re-read this file before you call the task
done.

## Why

From now on, scheduled Claude Code sessions work on this repo at night with nobody watching, on
branches named `claude/…`, and David merges one PR in the morning. Two things must be true before
that starts:

1. A night's branch cannot quietly change the things that keep the nights safe: the workflows, the
   deploy files, the session hooks and the steering settings.
2. A night's branch that breaks the client so it no longer starts is caught by CI, before David
   opens the game.

This task itself changes workflows. That is why its branch is not called `claude/…`.

## 1. The guard

A new workflow, `.github/workflows/guard.yml`, with one job whose **name is exactly `guard`** (David
adds it to the branch rule by that name).

- **Trigger:** `pull_request_target`, types opened, synchronize, reopened, edited. That event takes
  the workflow from the base branch, so a PR cannot rewrite its own guard.
- **Never check out or run the PR's code in this workflow.** No `actions/checkout` of the head, no
  install, no build. It only asks the API which files the PR changes
  (`gh api repos/{owner}/{repo}/pulls/{number}/files --paginate`).
- **Permissions:** `contents: read`, `pull-requests: read`, nothing else. It uses no secrets.
- **The rule:** if the PR's head branch starts with `claude/` and it changes, adds, renames or
  deletes a file under any protected path, the job fails and lists those files. Otherwise it
  passes. On every other branch it passes at once, so the required check always reports.
- **Protected paths:**
  - `.github/`
  - `.claude/settings.json`, `.claude/hooks/`
  - `scripts/cloud-setup.sh`
  - `docker/`, `apps/server/Dockerfile`, `apps/client/Dockerfile`
  - `steering/` (it does not exist yet; the nightly settings will live there)
  - `docs/DEPLOY.md`
- A renamed file counts under both its old and its new path.
- Keep the list in one place in the workflow, one path per line, with a comment saying what each
  protects.
- The job's failure message says what to do: move those changes to a branch that is not `claude/…`
  and have David review them.

Say plainly in the PR description what the guard is not: agent sessions act as David on GitHub, so
a session that pushes to a branch with another name is not stopped by it. It catches drift and
accidents; David's review of each PR is the real gate.

**Test it** without merging anything unsafe: add a small script the workflow calls for the path
match (for example `tools/guard-paths.mjs`, fed the file list on stdin, exit 1 on a hit) and unit
tests for it in the repo's Vitest setup: a protected file, a file that only starts with the same
letters (`docker-notes.md`, `.github-old/x`), a rename out of a protected path, an empty list.
`pull_request_target` runs the base branch's version, so the workflow itself first runs for real
on the PR after this one; say that in the PR description.

## 2. The smoke test

A new job in `ci.yml` whose **name is exactly `e2e-smoke`**, and a script that agents can run
locally as `pnpm test:e2e:smoke`.

**What it proves:** the built client and server start, a player can get from the start screen into
a run, the run plays, and nothing throws.

- Use `playwright-core` (already a dev dependency) with the Chrome that is already on the machine:
  `CHROME_PATH` if set, else the usual paths (`/usr/bin/google-chrome` on the Actions runner and in
  Claude Code cloud sessions). Do not download a browser.
- Start the server without `DATABASE_URL` (PGlite, in memory) and serve the client the way
  `pnpm dev` or a production preview does, on local ports. Wait for `/health`.
- Take the shortest real path into a run. Reuse what `tools/screenshots-m2-10.mjs` and its siblings
  already do to get past account creation and the start screen; if a helper is worth sharing, move
  it to one module both use.
- In the run: `window.__iot.startRun(seed)` with a fixed seed, `setAutopilot({})`, let it play for
  a fixed number of sim ticks or until the run ends, `record()`, then check that
  `replayHash(record)` equals `hash()`. That is the determinism check the sim already promises,
  done in a real browser.
- **Fail on:** any `pageerror`, any `console.error`, a failed request to our own origin, the canvas
  missing or blank (all one colour), `window.__iot` missing, the hashes differing, or a timeout.
- Keep a short allow-list for console noise that is known and harmless, each entry with a comment
  saying why. Start with it empty.
- **Screenshots:** save four fixed scenes as PNG (the start screen, the holding, a room mid-run,
  the end of the run) to a folder the job uploads as an artifact named `e2e-smoke`. The nightly
  report will link to them. Nothing in them may show a host name; they are local anyway.
- **Time:** the job must finish in under 5 minutes on the Actions runner, the script in under 2 on
  a warm machine. One browser, one page.
- **Stable, not flaky:** no sleeps for timing; wait on state (`__iot`, a tick count, a DOM or scene
  signal). If you need a hook the client does not expose, add it to `window.__iot` behind the same
  conditions as the existing ones and document it in `CLAUDE.md`'s Playtesting note.
- The job does not need Postgres. Give it `timeout-minutes: 10`.
- Do not rename the existing `check + build` job: the branch rule matches it by name.

**Show it catches a break:** in the PR description, describe one deliberate break you tried locally
(for example throwing in the scene's `create`) and that the script failed on it, with the message
it printed. Do not commit the break.

## 3. Documents

- `CLAUDE.md`: under Commands, add `pnpm test:e2e:smoke` and when to run it (after any client or
  server change, before declaring a task done). Under Rules → Workflow, add that `claude/…`
  branches cannot change the protected paths and what to do instead.
- `docs/design-book/engineering.md` (MAIN's file): a short section on the two jobs, and a row in
  the decision log in `workstreams.md`.
- The PR description ends with what David must do after merging: add `guard` and `e2e-smoke` as
  required status checks in the branch protection rule for `main` (the rule matches job names, and
  a cloud session cannot change repo settings).

## Done when

- `pnpm check` is green, and `pnpm test:e2e:smoke` passes locally three times in a row.
- The PR's own CI run shows `check + build`, `docker images` and `e2e-smoke` green.
- The guard's path tests pass, and the PR description covers: what the guard is not, the deliberate
  break, and David's two settings steps.
- Nothing printed or committed names the staging host or any address.
