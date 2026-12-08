# Task: the steering app, slice 2 (the Nights controls)

The steering app (`apps/steering`, live on staging) shows the nights read-only. This slice lets
David steer them from the app: tonight's load and the PixelLab cap, skipping a night, taking in or
turning away the night's work, pinning tasks, and starting one more run. Read
`apps/steering/README.md`, `steering/README.md` (every config field and the precedence),
`scripts/steer-resolve.mjs` and `.claude/prompts/nightly-producer.md` first. The look is fixed by
`docs/tasks/steering-look.md` and `docs/tasks/steering-look/reference.dc.html` (its Nights tab
shows these controls); follow both.

This branch (`steering-slice-2`) is not `claude/…`: `apps/steering/` and `steering/` are protected.

## 1. Changing the settings: through a pull request the app merges

`main` requires three passing checks, so nobody, the app included, can commit
`steering/config.json` to it directly. The app changes it the only way the rules allow:

1. David changes settings in the Nights tab and presses **Set**. Nothing is written before that;
   the tab shows what would change (old → new, and what tonight resolves to with the change).
2. The server reads the current `steering/config.json` from `main`, applies the change, validates
   the result with the resolver's own validation (import it from `scripts/steer-resolve.mjs`; a
   config the resolver would reject is never written), and commits it to a new branch
   `steer/config-<UTC timestamp>` with the message "Steering: <what changed>".
3. It opens a PR to `main` (title the same, body: the change as a small table and "Opened by the
   steering app for David.") and turns on **auto-merge (squash)** for it, so GitHub merges it when
   the checks pass. Auto-merge is GraphQL only (`enablePullRequestAutoMerge`); add the one GraphQL
   call to `github.ts` behind the same interface.
4. The tab shows the change as **pending** ("Waits for the checks, usually under ten minutes")
   with the PR's checks, until it is merged; then the settings on `main` are the new ones. A
   pending change can be **withdrawn** (closes the PR, deletes the branch).
5. **One pending change at a time.** While one is pending, a new Set updates the same branch (the
   server rebuilds it from current `main` plus all pending edits) instead of opening a second PR.
   If `main`'s config changed underneath, rebuild from the new `main`; never overwrite another
   change.
6. If the checks fail, the tab says so with a link, and offers Withdraw. If auto-merge is not
   enabled in the repo's settings, GitHub refuses step 3: show "Allow auto-merge is off in the
   repository settings" and leave the PR open for David to merge by hand.
7. After the merge, delete the branch.

The branch prefix `steer/` is the app's own. The app never touches a `claude/…` branch except to
merge or close the nightly PR (below), and never writes any file but `steering/config.json`. Test
that the write path refuses any other path and any content that is not a valid config.

**Late changes:** the night reads `main` when it starts. A change still pending at 02:07 does not
count. The tab says this beside the pending state after 01:30 Berlin time ("May not land before
tonight's run").

## 2. What the Nights tab can set

**Scope change (2026-12-08): build only "Who works" and "Pins" from this section.** The next
slice replaces the weekday pattern with a calendar of sessions (`docs/tasks/steering-look/reference.dc.html`
now has its Calendar tab), so tonight's size, tonight's numbers, skip tonight and the week are
**not built** here. The read-only "what tonight resolves to" stays as it is today. Everything in
section 1 is still needed, exercised by "Who works", "Pins" and the PixelLab floor.

All of these are edits to `steering/config.json`, in the file's documented shape. Tonight means
the night the resolver names for "now" (`night`), shown with its date and weekday.

- **Tonight's size:** the preset keys (off, light, normal, heavy). Choosing one that differs from
  the weekday profile writes an **override** for tonight's `night`, expiring at 09:00 Berlin time
  the next morning. Choosing the profile's own preset removes tonight's override.
- **Tonight's numbers:** tasks, minutes and the PixelLab cap, each a stepper under the preset keys;
  a changed number goes into tonight's override. Show the hard ceilings the tab cannot exceed as
  plain text ("the environment allows at most …" is not known to the app: say "the cloud
  environment may clamp these").
- **Skip tonight:** sets `skip_tonight`. The producer does not reset it, so the tab shows a
  standing reminder while it is on, and "The night is back on" turns it off.
- **The week:** the weekday profile as seven small selects, under a disclosure. A change here is a
  permanent edit, and the confirmation says so.
- **Who works:** a role can be paused for every night (`roles_disabled`) or brought back.
- **Pins:** on a Board card, "Pin" adds the issue to `pins`, "Unpin" removes it; the Nights tab
  lists the pins in order with Unpin. A pinned card shows a small pin mark on the Board.
- Old overrides whose `expires` has passed are dropped whenever the app writes the file.

The tab always shows **what tonight resolves to** (preset, tasks, minutes, cap, roles, and why:
skip, override or weekday), computed by the resolver, for the config on `main` and, when a change
is pending, for the pending one beside it.

## 3. The night's work

For the open nightly PR (`claude/nightly-…`):

- **Take it in** merges it (merge commit, like the PRs so far), only when GitHub reports it
  mergeable and all required checks passed; otherwise the key is disabled with the reason. Then
  the branch is deleted. After the merge the tab says "Taken in. Staging is building it."
- **Turn it away** closes it without merging, after a confirm that asks for one optional line
  (posted as a comment, so the next night's report can read why).
- Show the PR's changed files as a count by top-level folder, the report rendered, and a link to
  the diff on GitHub. The app does not render diffs.
- If several nightly PRs are open (a second run), list each.

## 4. PixelLab

- If `STEERING_PIXELLAB_TOKEN` is set, the server reads the balance (`GET
  https://api.pixellab.ai/v2/balance`, `Authorization: Bearer …`; the fields are
  `subscription.generations` remaining, `subscription.total`, `credits.usd`), cached for five
  minutes, and the tab shows the meter from the reference: one row of cells, the floor as an ember
  cell, "N of M left", and the days until the renewal (`pixellab.billing_anchor_day`). Without the
  variable, or if the call fails, the tab shows the floor and the renewal date and "balance
  unknown". The token follows every rule the GitHub token does (never logged, never sent to the
  browser, removed from the environment after reading; extend the leak test).
- The floor (`pixellab.floor`) is editable under a disclosure, with a confirm.
- The Content-Security-Policy does not change: the browser never talks to PixelLab.

## 5. Run once more

- If `STEERING_FIRE_URL` and `STEERING_FIRE_TOKEN` are set, **Run once more now** starts the
  scheduled task through its API trigger: one POST from the server, the token as the bearer.
  Find the exact request in Claude Code's current documentation for scheduled tasks (routines)
  and their API trigger before writing it, and say in the PR what you found and its date; if the
  documentation is unclear, implement the plain POST, keep it behind the two variables, and list
  it under "not verified". Without the variables the key is not drawn.
- At most one start per 30 minutes (server-side), and a confirm that says what a second run does:
  it uses tonight's settings again, starts only when the earlier PR of the night is merged or
  closed, and makes no paid PixelLab call.
- The fire token follows the same secret rules.

## 6. Hosting

- `docker/compose.staging.yml`: pass the three new optional variables to the `steering` service
  with empty defaults (`${STEERING_PIXELLAB_TOKEN:-}` and the two fire variables), from
  `/opt/islands/.env`. Nothing else in the stack changes.
- `docs/DEPLOY.md` → The steering app: the three lines David may add on the VPS, and that the
  repository setting "Allow auto-merge" must be on.

## 7. Docs that change with it

- `steering/README.md`: "How David changes it" now says the app (a PR it merges when the checks
  pass), with editing the file in a PR by hand as the fallback. The sentence about committing
  directly to `main` is wrong under the branch rule: remove it.
- `apps/steering/README.md`, `CLAUDE.md` → Steering app, `engineering.md`, one decision-log row.

## 8. Tests

- Unit: every edit in section 2 as a pure function from (config, action, now) to config, each
  checked through the resolver; expired overrides dropped; the one-pending-change rebuild.
- API against the fake GitHub: the whole pending flow (branch, commit, PR, auto-merge call,
  withdraw, merged, checks failed, auto-merge refused), take it in, turn it away, pins, the write
  path's refusals, the rate limit on run once more, both secrets in the leak test.
- Browser, demo mode: pause a role and see it pending then applied (the fake merges on a test
  hook), pin from the Board, take the night's work in.
- `pnpm check` green; `pnpm test:e2e:smoke` once.

## 9. The PR

Screenshots of the Nights tab in its main states (nothing pending, a change pending, checks
failed, skip on, a nightly PR ready, a nightly PR not mergeable) at desktop and phone width; what
you could not verify without the live repo, PixelLab and the fire endpoint; David's steps (turn on
"Allow auto-merge", the optional lines on the VPS); anything you changed from this brief and why.

## Not in this task

The Book tab; a GitHub App in place of David's token; a PixelLab cap shared across runs of one
night; any change to the producer prompt or the hooks.
