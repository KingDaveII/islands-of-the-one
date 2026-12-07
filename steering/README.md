# Steering: the nightly load dial

`config.json` decides how much the nightly producer does and how many PixelLab generations it may
spend. The producer and the PixelLab budget hook read it **from `main` only**
(`git show origin/main:steering/config.json`), so a night's own branch can never change it, and the
guard fails any `claude/…` PR that touches this folder.

**How David changes it:** edit `steering/config.json` on GitHub, on `main` (the pencil icon, then
"Commit directly to the main branch"). The next night reads it at its start. To check what a night
will get:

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

## First week

Every weekday is `light` for the first week of nights. The profile to switch to once the nights
look right:

```json
"weekday_profile": { "mon": "light", "tue": "light", "wed": "normal", "thu": "normal",
                     "fri": "normal", "sat": "heavy", "sun": "heavy" }
```

## Playtest remarks: the issue body

Remarks are GitHub issues filed with the "Playtest remark" form (`.github/ISSUE_TEMPLATE/playtest.yml`),
labelled `steer:remark` and `triage:new`. The producer reads only issues opened by `KingDaveII`
(later also the steering app's bot). The answers are in the body, not in labels, in this exact
shape (a later web page files the same shape):

```markdown
### Build

a1b2c3d

### For

dev

### Kind

bug

### How bad

p2 noticeable

### Scope

one-off

### Where

holding, the field's basket

### Remark

Free text, any number of lines.
```

Parsing rules: split the body on lines that are exactly `### <label>`; a section's answer is its
text, trimmed. For the dropdowns the **first word** is the value:

| Section | Values (first word) |
| --- | --- |
| Build | a commit's short hash (required) |
| For | `producer`, `dev`, `art`, `design`, `lore`, `ops` |
| Kind | `bug`, `feel`, `idea`, `decision`, `direction` |
| How bad | `p1` (blocks play), `p2` (noticeable), `p3` (polish) |
| Scope | `one-off`, `standing` (a rule from now on) |
| Where | free text; `_No response_` when left empty |
| Remark | free text (required) |

A missing section or an unknown value is read as: For `producer`, Kind `idea`, How bad `p2`,
Scope `one-off`; the producer says so when it acknowledges the remark.

`For` maps to the agents and the `role:` labels: `dev` → `lead-dev` (`role:dev`), `art` →
`art-director` (`role:art`), `design` → `game-designer` (`role:design`), `lore` → `lore-writer`
(`role:lore`), `ops` → `ops` (`role:ops`), `producer` → the producer decides (`role:producer`).

## Labels

These exist in the repo already; the producer uses them as described.

| Label | Meaning |
| --- | --- |
| `steer:remark` | A playtest remark from David (set by the form). |
| `triage:new` → `triage:ack` | Not yet read by the producer → read and understood; swapped only after the commit that carries its effect is pushed. |
| `absorbed` | A `standing` or `direction` remark written into the book or a role file. |
| `planned` | A `one-off` remark turned into a task (the new issue is linked in the producer's comment). |
| `agent:ready` | Approved by David for the nightly agents (the producer sets it only for an unambiguous bug fix). |
| `agent:claimed` | An agent session is working on it tonight; removed when the night ends. |
| `blocked:human` | Waits on David: a decision, access or a device. The issue says the one question, or the failure. |
| `done` | Done in a build; waits for David to verify (the night's PR closes it with `Fixes #N` on merge). |
| `role:dev`, `role:art`, `role:design`, `role:lore`, `role:ops`, `role:producer` | The owner: `lead-dev`, `art-director`, `game-designer`, `lore-writer`, `ops`, the producer itself. |
| `size:s`, `size:m` | Fits well inside one session; about one session. Anything bigger is split, or `blocked:human`. |
