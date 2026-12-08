# Steering: the nightly load dial

`config.json` decides how much the nightly producer does and how many PixelLab generations it may
spend. The producer and the PixelLab budget hook read it **from `main` only**
(`git show origin/main:steering/config.json`), so a night's own branch can never change it, and the
guard fails any `claude/…` PR that touches this folder.

**How David changes it:** in the steering app's Nights tab (`apps/steering`): pause or bring back
a role, pin or unpin a task (also from its card on the Board), or change the PixelLab floor, then
**Set**. The app opens a PR on a `steer/config-<UTC time>` branch that changes only this file, turns
on auto-merge, and the PR lands once the required checks pass (usually under ten minutes; the tab
shows it pending, with its checks, and can withdraw it). The next night reads `main` at its start,
so a change set after about 01:30 Berlin may land too late for tonight. The fallback, for any other
field or without the app: edit the file on GitHub (the pencil icon), choose "Create a new branch
for this commit and start a pull request", and merge the PR once its checks pass. To check what a
night will get:

```bash
git fetch origin main && git show origin/main:steering/config.json | node scripts/steer-resolve.mjs
```

`--now 2026-12-12T02:07:00+01:00` resolves for another time, `--field max_tasks` prints one value.

## The fields

| Field | What it does |
| --- | --- |
| `schema` | Always `"steer-config/v1"`. Anything else and the night runs the safe fallback (below). |
| `presets` | Named sizes of a night. Each has `max_tasks` (tasks started), `wall_minutes` (no new task after this), `pixellab_night_cap` (generations tonight) and `roles` (agents allowed to work). |
| `weekday_profile` | The preset for each night, `mon` … `sun`. A night is named by the evening it starts: the run at 02:07 on Saturday is Friday's night (`fri`). A missing day uses `normal`. |
| `overrides` | One-night changes, newest last. Each needs `night` (`YYYY-MM-DD`, the evening's date) and `expires` (an ISO time); `preset`, `max_tasks`, `wall_minutes`, `pixellab_night_cap`, `roles` and `note` are optional and replace the preset's values. Expired ones are ignored; delete them whenever. |
| `skip_tonight` | `true`: the next night writes a one-line report and does nothing else. Set it back to `false` yourself. |
| `roles_disabled` | Agents taken out of every night's `roles`, whatever the preset says (e.g. `["art-director"]` to pause art). |
| `pins` | Issue numbers the producer takes first, before anything else, if their role works tonight. |
| `pixellab.floor` | PixelLab paid calls are blocked, nightly or not, once the remaining generations are at or below this. |
| `pixellab.billing_anchor_day` | The day of the month the plan renews (the 15th). The report uses it to say how much of the period is left. |

An override example (Friday night heavy, more art, expiring Saturday morning):

```json
{ "night": "2026-12-11", "preset": "heavy", "pixellab_night_cap": 200, "max_tasks": 6,
  "expires": "2026-12-12T09:00:00+01:00", "note": "end of the usage week" }
```

**Precedence:** `skip_tonight` → the newest unexpired override for tonight → the weekday profile →
`normal`; then `roles_disabled` is removed from `roles`.

**Hard ceilings** are environment variables of the scheduled task's cloud environment, set by David
there, and clamp whatever this file says: `HARD_MAX_TASKS`, `HARD_WALL_MINUTES`,
`PIXELLAB_HARD_NIGHT_MAX` (upper bounds) and `PIXELLAB_HARD_FLOOR` (a lower bound on the floor).

**A broken file** (does not parse, wrong `schema`, an unknown preset or role, a bad number) never
stops a night or lets it run big: it resolves to `light` with a PixelLab cap of 0, and the report
quotes the `error`.

## The weekday profile

Monday to Friday nights are `normal` (every role but `ops`), Saturday and Sunday nights are `heavy`
(the two nights before the weekly usage reset on Monday 17:00). `light` runs only `lead-dev` and
the reviewer, so it does nothing on a night whose approved tasks all belong to other roles: use it
for a quiet night, not as the default. The first nights (2026-12-07) ran on `light` as a trial.

## Playtest remarks: the issue body

Remarks are GitHub issues filed with the "Playtest remark" form (`.github/ISSUE_TEMPLATE/playtest.yml`),
labelled `steer:remark` and `triage:new`. The producer reads only issues opened by `KingDaveII`
(later also the steering app's bot). David writes freely: one remark may hold several things for
several roles. The producer splits it into points, gives each its area, and turns each into a task,
a book edit or a ticket for David; its comment on the remark lists every point and what became of
it. The answers are in the body, not in labels, in this exact shape (the steering app files the
same shape):

```markdown
### Build

a1b2c3d

### Remark

Free text, any number of lines and of things. "About the art, …" routes that part to art.

### Areas

art, lore

### Kind

auto (the producer decides)

### How bad

auto (the producer decides)

### Scope

auto (the producer decides)

### Where

holding, the field's basket
```

Parsing rules: split the body on lines that are exactly `### <label>`; a section's answer is its
text, trimmed. Only Build and Remark are required. For Kind, How bad and Scope the **first word**
is the value:

| Section | Values |
| --- | --- |
| Build | a commit's short hash (required) |
| Remark | free text (required) |
| Areas | none, one or several of `dev`, `art`, `design`, `lore`, `ops`, comma-separated; `_No response_` when left empty |
| Kind | `auto`, `bug`, `feel`, `idea`, `decision`, `direction` |
| How bad | `auto`, `p1` (blocks play), `p2` (noticeable), `p3` (polish) |
| Scope | `auto`, `one-off`, `standing` (a rule from now on) |
| Where | free text; `_No response_` when left empty |

`auto`, a missing section or an unknown value means the producer decides for each point, from the
text. A value that is set applies to every point of the remark.

**The area of a point**, in this order: what the text says about it ("About the art, …",
"lore: …"); else `Areas` if it names exactly one; else the owner of the thing the point is about
(`CLAUDE.md`'s table). The older section name `For` is read as `Areas` (`producer` meaning none).

The areas map to the agents and the `role:` labels: `dev` → `lead-dev` (`role:dev`), `art` →
`art-director` (`role:art`), `design` → `game-designer` (`role:design`), `lore` → `lore-writer`
(`role:lore`), `ops` → `ops` (`role:ops`).

## Tickets for David: the issue body

Everything that waits on David is a ticket: an issue labelled `ask:david`, opened by the producer.
One ticket holds one question or one action. The open tickets are David's inbox (on GitHub: the
issues filtered by the `ask:david` label; later the steering app's "Needs you" tab).

```markdown
### Needs

answer

### Ask

Should the room banner stay up while the first Husk is on screen?

### Context

Two or three lines: where it came from (remark #181, issue #166, tonight's report) and what each
answer would lead to.

### Blocks

#166, #170
```

| Section | Values |
| --- | --- |
| Needs | `answer` (a question or a decision) or `action` (something only David can do: a setting, a secret, a device check) |
| Ask | the one question, answerable in a line; or the one action |
| Context | free text |
| Blocks | the issues that wait for it (they carry `blocked:human`), comma-separated; `none` if it blocks nothing |

**Answering:** David comments on the ticket (for an action, "done"). The next night reads his
comment, does what it decides, takes `blocked:human` off the blocked issues, says in a comment what
it understood, and closes the ticket. If the answer leaves something open, the ticket stays open
with the one thing still missing. The producer's sessions post as `KingDaveII` too; its own
comments end with its signature line and are never read as answers. Closing a ticket without a
comment drops the question; what it blocked stays blocked.

## Labels

These exist in the repo already; the producer uses them as described.

| Label | Meaning |
| --- | --- |
| `steer:remark` | A playtest remark from David (set by the form). |
| `triage:new` → `triage:ack` | Not yet read by the producer → read and understood; swapped only after the commit that carries its effect is pushed. |
| `absorbed` | A remark with a point written into the book or a role file. |
| `planned` | A remark with a point turned into a task (the new issue is linked in the producer's comment). A remark can carry both. |
| `agent:ready` | Approved by David for the nightly agents (the producer sets it only for an unambiguous bug fix). |
| `agent:claimed` | An agent session is working on it tonight; removed when the night ends. |
| `blocked:human` | A task that waits on David. Its question or action is in a ticket (`ask:david`) that lists it under Blocks. |
| `ask:david` | A ticket for David: one question or one action (see above). Closed by the producer once answered. |
| `done` | Done in a build; waits for David to verify (the night's PR closes it with `Fixes #N` on merge). |
| `role:dev`, `role:art`, `role:design`, `role:lore`, `role:ops`, `role:producer` | The owner: `lead-dev`, `art-director`, `game-designer`, `lore-writer`, `ops`, the producer itself. |
| `size:s`, `size:m` | Fits well inside one session; about one session. Anything bigger is split, or `blocked:human`. |
