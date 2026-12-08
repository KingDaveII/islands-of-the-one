# Task: sessions on a calendar (steering app, slice 3)

Today a "night" is the unit: one run a day at 02:07, sized by a weekday pattern, started by Claude
Code's own timer. David wants a **calendar of sessions** instead: repeating sessions for the
standing pattern, one-off sessions dragged onto any time slot, each with its own weight, all
edited in the steering app, and the app starts each one. This also removes the confusion of
several runs sharing one "night".

Do this after slice 2 (`docs/tasks/steering-slice-2.md`) is merged; merge `main` into this branch
first. It builds on slice 2's settings changes through an auto-merged PR and on its call that
starts the scheduled task. Read `steering/README.md`, `scripts/steer-resolve.mjs` and its tests,
`.claude/prompts/nightly-producer.md`, `.claude/hooks/pixellab-budget.sh`, and the Calendar tab in
`docs/tasks/steering-look/reference.dc.html` (the reference for the look and the interactions).

This branch (`steering-calendar`) is not `claude/…`: it changes protected paths.

## 1. The settings file: `steer-config/v2`

`steering/config.json` becomes:

```json
{
  "schema": "steer-config/v2",
  "timezone": "Europe/Berlin",
  "presets": { "off": {}, "light": {}, "normal": {}, "heavy": {} },
  "sessions": {
    "repeating": [
      { "id": "mon-0207", "day": "mon", "at": "02:07", "preset": "heavy" },
      { "id": "tue-0207", "day": "tue", "at": "02:07", "preset": "normal" }
    ],
    "once": [
      { "date": "2026-12-10", "at": "14:00", "preset": "heavy" }
    ],
    "changed": [
      { "repeating": "wed-0207", "date": "2026-12-09", "at": "03:00", "preset": "light" },
      { "repeating": "thu-0207", "date": "2026-12-10", "skip": true }
    ]
  },
  "roles_disabled": [],
  "pins": [],
  "pixellab": { "floor": 100, "billing_anchor_day": 15 },
  "usage_week": { "resets_day": "mon", "resets_at": "17:00" }
}
```

- `presets` keep their four fields. `day` is the **calendar day the session starts on** (so
  today's "Monday night" at 02:07 on Tuesday is `tue-0207`). Ship the current pattern: 02:07 every
  day, `heavy` on Sunday and Monday, `normal` on the other five.
- `once` entries may also carry `max_tasks`, `wall_minutes`, `pixellab_cap` and `roles` to differ
  from their preset. `changed` alters or skips one occurrence of a repeating session.
- **A session's id** is its scheduled start in the config's timezone, `YYYY-MM-DD-HHMM`
  (`2026-12-10-1400`). It names everything: the branch `claude/session-<id>`, the report
  `docs/reports/<id>.md`, the PR "Session <id>".
- **Rules the validator enforces:** times on a 15-minute grid, except that `:07` style minutes
  already in the file stay valid (accept any minute; the app only produces multiples of 15 for new
  sessions and keeps 02:07); no two sessions overlap, a session's length being its
  `wall_minutes`; known presets, roles and days; `once` and `changed` entries older than 14 days
  are dropped whenever the app writes the file.
- **Daylight saving:** a time that does not exist on a day runs at the next valid minute; a time
  that happens twice runs the first time only. Test both.
- The safe fallback stays: a file that does not validate means no session runs, the resolver says
  why, and the app shows it.
- `pixellab_night_cap` becomes `pixellab_cap` everywhere (presets, resolver output, hook, tests,
  docs).

## 2. The resolver (`scripts/steer-resolve.mjs`)

- `occurrences(config, from, to)`: every session between two instants, each with its id, start,
  length, preset, the resolved numbers and roles (after `roles_disabled` and the hard ceilings),
  and whether it repeats. The app's calendar and scheduler and the producer all use this one
  function; nobody else computes a schedule.
- `sessionFor(config, now)`: the occurrence whose start is at most 20 minutes before `now`, or
  none. The command line gains `--session` (prints that occurrence as JSON, or
  `{"session": null, "reason": "…"}`) and keeps `--field`.
- Remove the night key (Berlin time minus six hours) and the weekday profile.
- Replay-style tests: a fixed config and clock give the same occurrences; the shipped config
  yields exactly one session a day at 02:07 with the weights above.

## 3. The producer and the hooks

In `.claude/prompts/nightly-producer.md` (keep the file name; say "session" in the text):

- Step 1 resolves `--session`. **No session now** (someone pressed Run now in Claude Code with
  nothing on the calendar): write one line to the session log, "Nothing is scheduled now. Add a
  session in the steering app's calendar.", and stop. No branch, no PR, no report.
- The branch `claude/session-<id>` **already exists**: the app created it from `main` as its
  claim before starting the run. Check it out; never create it. If it does not exist, the run was
  not started by the app: stop as above.
- **Another run has it:** if a PR from that branch already exists (draft or not), stop. Remove the
  old rules about finishing a dead session's draft and about run numbers.
- **Earlier work still waiting:** the branch may start from an earlier session's branch, not
  from `main` (section 6). Record the base and treat only `base..HEAD` as this session's work.
- Everything else (trusted input, tickets and answers, splitting remarks, picking tasks, the
  reviewer, the report's sections, never merging) is unchanged. The report's title is "Session
  <id>" and says the weight and whether the session repeats.
- `.claude/hooks/pixellab-budget.sh`: the cap is the current session's `pixellab_cap` from
  `--session`; no session means cap 0. The floor is unchanged. The rule that a later run of a
  night makes no paid call is gone: every session has its own cap.
- `.claude/hooks/protect-paths.sh`: unchanged apart from names.
- `docs/reports/README.md`, `steering/README.md`, `CLAUDE.md` → Nightly sessions,
  `engineering.md`: rewritten for sessions. Old reports keep their names.

## 4. The app starts the sessions

- A scheduler in the server wakes every 20 seconds, reads the config on `main` (cached, refreshed
  at least every minute and after each settings change lands) and asks `occurrences` for the next
  hour.
- When a session's start has come (and is not more than 10 minutes past):
  1. the checks of section 6;
  2. **claim it** by creating the branch `claude/session-<id>` from `main`'s head. Creating a
     branch that exists fails, which makes the start exactly-once across restarts and double
     clicks; a failed claim means it was already started;
  3. start the scheduled task through its API trigger (slice 2's call);
  4. if the start call fails, delete the branch, retry once a minute until 10 minutes past the
     start, then give up.
- **A missed slot is skipped, never run late.** A session more than 10 minutes past its start
  with no branch is "missed", and the calendar says so.
- Without `STEERING_FIRE_URL` and `STEERING_FIRE_TOKEN` the scheduler is off, and the Calendar tab
  carries a standing line: "The app cannot start sessions: the trigger is not set."
- The scheduler never runs in demo mode or without a login configured. It logs each decision in
  one line (session id and outcome; never a token or an address).
- The app's own rule changes to: it creates `claude/session-<id>` branches as claims and
  otherwise touches `claude/…` branches only to merge or close a session's PR.
- Health: `GET api/health` gains `scheduler: "on" | "off"`; nothing else.

## 5. The Calendar tab

Build it as the reference shows it, in the existing look. Tabs: Word, Needs you, Board,
**Calendar**, and "Nights" renamed **Work**.

- **A week:** seven day columns, 24 hours tall, an hour 24 px, sessions as blocks whose height is
  their length (at least 24 px). Light is `hollow-lavender`, normal `spark-amber`, heavy
  `spark-ember`, each with `ui-outline` text. A hollow mark means it repeats, a full mark means
  once. Earlier and later weeks with the arrow keys; "today" jumps back.
- **Adding:** drag light, normal or heavy from the top onto a day; on touch, tap a weight and
  then tap a time. New sessions snap to 15 minutes. Refuse a past time and an overlap with a
  one-line reason. Pointer and touch both work; no drag library unless it is small and has no
  dependencies.
- **Editing:** tap a session for its panel: weight, 15 earlier / 15 later, and the numbers under
  an "options" disclosure (tasks, minutes, PixelLab cap, roles). For a repeating session, "Only
  this one" (writes a `changed` entry) or "Every <day>" (edits the repeating entry). A one-off can
  be dragged to another slot. Remove, "Skip this one", or "Stop repeating on <day>" (with a
  confirm).
- **Run now** is a key that adds a one-off session at the next 15-minute mark that is at least
  10 minutes away, and says when it will start.
- **History in the same view:** from the session PRs and reports. A past session is outlined and
  its panel says what came of it (work taken in, turned away, waiting for David, nothing to pick,
  missed, skipped and why) with a link to its report under Work. The running one blinks. Runs from
  before this slice (`claude/nightly-…`) appear at their real start times.
- **Markers:** a line at the weekly usage reset (`usage_week`), a tag on the day PixelLab renews
  (`pixellab.billing_anchor_day`), a line for now.
- **Still to come this week:** sessions, hours at most, PixelLab at most.
- **Changes** go through slice 2's pending change: each edit joins the one pending PR, the tab
  shows "pending" blocks hatched (hard-edged stripes, no gradient blend) until they land, and
  warns when a session starts in less than 15 minutes that the change may not land in time.
- Phone: the week scrolls sideways inside its panel; everything else stacks.
- The header's "Night at 02:07" becomes "Next session <day> <time>, <weight>".

The **Work** tab lists the sessions' reports and PRs, newest first, with slice 2's "Take it in" and
"Turn it away". The read-only "tonight" block and the scope-reduced controls from slice 2 go.
"Who works" (pausing a role) and the pins move under the Calendar tab's side panel.

## 6. When earlier work is still waiting: build on top

David reviews like a reviewer who may be away for days; the sessions must keep going meanwhile. So
a session whose predecessors are not yet taken in **builds on top of them**.

- **The claim's starting point:** if session PRs are open, the app creates `claude/session-<id>`
  from the head of the **newest open session branch**; otherwise from `main`'s head. The app
  passes nothing else to the run.
- **The producer** records `git rev-parse HEAD` at its start as the session's base
  (`.claude/state/session-base`). "This session's work" is `base..HEAD` everywhere: the reviewer's
  diff, the report, the PR body's list. Checks still run on the whole branch.
- **The PR** targets `main`. Its body starts with "Builds on #N (session <id>), not yet taken in."
  when it does, and lists only this session's tasks. The report says the same.
- **Taking in** (slice 2's key): taking in a session takes in everything it builds on; the confirm
  lists them ("This also takes in sessions …"). After the merge, the app closes nothing by hand:
  GitHub marks the earlier PRs merged because their commits are in `main`. Taking in an earlier
  one alone is allowed; the later ones stay open.
- **Turning away** a session also turns away every session built on it; the confirm lists them.
  For each turned-away PR the app closes it, deletes its branch, and resets its issues (the
  `Fixes #n` lines): remove `done` and `agent:claimed`, add `agent:ready` back, and comment one
  line saying which session's work was turned away. Remarks it acknowledged stay acknowledged; the
  tasks they became are open again.
- **A limit on the pile:** with `sessions.max_unreviewed` (default 7) open session PRs, the next
  session is skipped ("skipped: seven sessions wait for you") and one ticket is filed if none is
  open. This is the brake for a long absence, not the normal case.
- **A session does not start while another is still running** (its branch exists with no PR yet,
  and it began less than its length plus 30 minutes ago): "skipped: the earlier session was still
  running".
- **Staging** still deploys only from `main`, so stacked work is playable only once taken in. The
  Work tab shows the pile oldest first, each with what it adds.
- If a stacked branch no longer merges into `main` cleanly (David changed `main` by hand), the
  producer's first step in the next session on top is to merge `origin/main` into its branch, fix
  what conflicts in files its agents own, and say so in the report; a conflict it cannot resolve
  becomes a ticket and the session does no other work.

## 7. Switching over

- Convert the shipped `steering/config.json` to v2 in this PR. The resolver reads only v2.
- In the PR description, David's steps, in order: add the two trigger lines on the VPS if they
  are not there; merge; check that Calendar shows "scheduler on"; **then switch off the 02:07
  timer of the scheduled task in Claude Code** (keep the task and its API trigger). Until he does,
  the timer's run and the app's run are harmless together: the second one finds the first one's PR
  or no claim and stops.
- The scheduled task's prompt does not change.

## 8. Tests

- Resolver: occurrences across a week, `changed` and skipped occurrences, overlap refusal, both
  daylight-saving cases, the 20-minute window, the fallback.
- Scheduler, with a fake clock and the fake GitHub: starts once at the time, never twice after a
  restart, skips a missed slot, a failed start releases its claim, nothing in demo mode; section
  6: claims from the newest open session branch, the pile limit, the still-running rule.
- Taking in a stacked session, turning one away with those built on it, and the label resets.
- Calendar edits as pure functions from (config, action) to config, each validated.
- Browser, demo mode with a fake clock: drag a heavy session onto a day, change one occurrence of
  a repeating session, skip one, see a pending change land, see history.
- The hook tests for the session cap. `pnpm check` green; `pnpm test:e2e:smoke` once.

## 9. The PR

Screenshots of the Calendar at desktop and phone width (a plain week, a pending change, a session
picked, history, the renewal marker); what could not be verified without the live trigger;
David's steps; anything changed from this brief and why.
