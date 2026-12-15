# Steering: the calendar of sessions

`config.json` holds the calendar: when the nightly producer runs, how much each session does and
how many PixelLab generations it may spend. The steering app, the producer and the PixelLab budget
hook read it **from `main` only** (`git show origin/main:steering/config.json`), so a session's
own branch can never change it, and the guard fails any `claude/…` PR that touches this folder.

**How David changes it:** in the steering app's Calendar tab (`apps/steering`): drag light, normal
or heavy onto a day to add a session, tap a session to change its weight, time or numbers (for a
repeating one: only this one, or every week), skip or remove one, pause or bring back a role, pin
or unpin a task (also from its card on the Board), choose a model for a role or for one session,
or change the PixelLab floor. Each edit joins
the one pending change: a PR on a `steer/config-<UTC time>` branch that changes only this file,
with auto-merge on, which lands once the required checks pass (usually under ten minutes; the tab
draws what is pending hatched, and can withdraw it). The app reads `main` when a session is due,
so a change made less than about 15 minutes before a session may land too late for it. The
fallback, without the app: edit the file on GitHub (the pencil icon), choose "Create a new branch
for this commit and start a pull request", and merge the PR once its checks pass. To check by
hand what is on the calendar:

```bash
git fetch origin main && git show origin/main:steering/config.json | node scripts/steer-resolve.mjs --upcoming
```

`--upcoming` prints the next seven days' sessions; `--session` prints the session that is starting
now (its start is at most 20 minutes ago), or `{"session": null, "reason": "…"}`;
`--now 2026-12-12T02:07:00+01:00` asks for another time, and `--field max_tasks` prints one value
of the session.

## The fields

| Field | What it does |
| --- | --- |
| `schema` | Always `"steer-config/v2"`. Anything else and no session runs (see "A broken file"). |
| `timezone` | The time zone every date and time below is in: `"Europe/Berlin"`. |
| `presets` | Named weights of a session: `off`, `light`, `normal`, `heavy`. Each has `max_tasks` (tasks started), `wall_minutes` (no new task after this; also the session's length on the calendar), `pixellab_cap` (generations this session may spend) and `roles` (agents allowed to work). |
| `sessions.repeating` | The standing pattern. Each entry has an `id` (a short name, e.g. `mon-0207`), `day` (`mon` … `sun`: the calendar day the session **starts** on, so the run at 02:07 on Tuesday is `tue`), `at` (`HH:MM`) and `preset`. |
| `sessions.once` | One-off sessions: `date` (`YYYY-MM-DD`), `at` and `preset`. |
| `sessions.changed` | One occurrence of a repeating session, altered or skipped: `repeating` (that session's `id`), `date` (the day of the occurrence; it must fall on the session's weekday), then `at` and/or `preset` to change it, or `"skip": true`. |
| `sessions.max_unreviewed` | How many session PRs may wait for David before the next session is skipped (default 7). |
| `models` | Which model works: `allowed` lists the names that may be chosen (`default`, `opus`, `sonnet`, `haiku`, `fable`), `roles` holds the standing choice per role (see "Models" below). |
| `roles_disabled` | Agents taken out of every session's `roles`, whatever the preset says (e.g. `["art-director"]` to pause art). |
| `pins` | Issue numbers the producer takes first, before anything else, if their role works in that session. |
| `pixellab.floor` | PixelLab paid calls are blocked, in a session or not, once the remaining generations are at or below this. |
| `pixellab.billing_anchor_day` | The day of the month the plan renews (the 15th). The calendar tags that day, and the report uses it to say how much of the period is left. |
| `usage_week` | When the weekly usage resets: `resets_day` (`mon` … `sun`) and `resets_at` (`HH:MM`). The calendar draws a line there; nothing else reads it. |

An entry in `repeating`, `once` or `changed` may also carry `max_tasks`, `wall_minutes`,
`pixellab_cap` and `roles` of its own; they replace its preset's values (the calendar's "options").
A one-off heavy session with more art, and Wednesday's session moved and made light for one week:

```json
{ "date": "2026-12-10", "at": "14:00", "preset": "heavy", "pixellab_cap": 200 }
{ "repeating": "wed-0207", "date": "2026-12-09", "at": "03:00", "preset": "light" }
```

An entry may also carry `models`, a map of its own (see "Models").

**A session's id** is its scheduled start in the config's time zone, `YYYY-MM-DD-HHMM`
(`2026-12-10-1400`). It names everything: the branch `claude/session-<id>`, the report
`docs/reports/<id>.md`, the PR "Session <id>".

**The rules** (`scripts/steer-resolve.mjs` checks them; the app never writes a file that breaks
one):

- Known presets, roles and days; a model only from `models.allowed`, for `producer` or a role;
  dates and times that exist. Any minute is accepted (02:07
  stays); the app makes new sessions on a 15-minute grid.
- No two sessions overlap. A session's length is its `wall_minutes`.
- A `changed` entry names an existing repeating session and a date on its weekday, once.
- Whenever the app writes the file it drops `once` and `changed` entries older than 14 days.

**Daylight saving:** a time that does not exist on a day (the spring change) runs at the next valid
minute, keeping the id of its scheduled time; a time that happens twice (the autumn change) runs
the first time only.

**A session's numbers:** the entry's own, else its preset's; then `roles_disabled` is removed from
`roles`. **Hard ceilings** are environment variables of the scheduled task's cloud environment,
set by David there, and clamp whatever this file says: `HARD_MAX_TASKS`, `HARD_WALL_MINUTES`,
`PIXELLAB_HARD_NIGHT_MAX` (upper bounds; the last keeps its old name, it caps a session's
`pixellab_cap`) and `PIXELLAB_HARD_FLOOR` (a lower bound on the floor).

**A broken file** (does not parse, wrong `schema`, an unknown preset, role, day or model, a bad number,
two sessions that overlap) has no sessions at all: nothing runs, `--session` gives the reason, the
app's Calendar shows it, and the PixelLab cap is 0.

## Models

Who runs on which model. The keys are `producer` (the session itself) and the six role agents;
the names are those in `models.allowed`. `default` means "no choice here", at every level.

```json
"models": {
  "allowed": ["default", "opus", "sonnet", "haiku", "fable"],
  "roles": { "lore-writer": "fable" }
},
"sessions": {
  "once": [
    { "date": "2026-12-13", "at": "14:00", "preset": "heavy",
      "models": { "producer": "fable", "lore-writer": "fable" } }
  ]
}
```

For one task, the first of these that makes a choice decides:

1. **The task's label.** An issue labelled `model:opus`, `model:sonnet` or `model:fable` (set it
   on the card on the Board) asks for that model for that task. Honoured only on an issue opened
   by David, only for a name in `models.allowed`, and only when it is the issue's one `model:`
   label.
2. **The session's own `models`** (a repeating, one-off or changed entry). A changed occurrence's
   map is laid over its repeating entry's, role by role; `default` there takes the entry's choice
   back for that one occurrence.
3. **The standing choice**, `models.roles`.
4. **The agent's own file** (`.claude/agents/<role>.md`: `lead-dev` and `reviewer` inherit the
   producer's model, the others name Sonnet). For the producer: the default scheduled task's model.

The resolver gives each session its `models` (all seven keys, after steps 2 and 3), `models_own`
(step 2 alone) and `models_allowed`; `--task-model <role> --labels <a,b>` on a saved session
prints the answer for one task. The producer passes a role's model with each call to that agent
(the Agent tool's `model` parameter, which takes `opus`, `sonnet`, `haiku` or `fable`; checked
against Claude Code's documentation on 2026-12-08). It cannot change its own: the steering app
starts the scheduled task that has the producer's model (one task per model; `docs/DEPLOY.md` →
"A session on another model"), and a session that asks for a producer model with no task is
skipped, never run on another.

Nothing can see how much usage of a model is left. A session on a model with none left fails or
stalls; its report, or its absence, is how David finds out.

## The calendar it ships with

One session a day at 02:07: `heavy` on Sunday and Monday (the two runs before the weekly usage
reset on Monday 17:00), `normal` (every role but `ops`) on the other five. `light` runs only
`lead-dev` and the reviewer, so it does nothing when the approved tasks all belong to other roles:
use it for a quiet session, not as the default.

## Who starts a session

The steering app's scheduler (`apps/steering`), not a timer in Claude Code. When a session's time
has come it:

1. **claims it** by creating the branch `claude/session-<id>`: from `main`, or, when earlier
   sessions' PRs are still open, from the newest of those branches, so the new session builds on
   top of work David has not taken in yet. A branch that already exists means the session was
   already started; that makes a start happen exactly once;
2. starts the scheduled task through its API trigger. If that fails it releases the claim and
   tries again once a minute.

A slot missed by more than 10 minutes (the app was down, the trigger kept failing) is skipped,
never run late; the calendar shows it as missed. With `sessions.max_unreviewed` session PRs open,
the next session is skipped and one ticket is filed (the open PRs of the older
`claude/nightly-…` runs count too); a session also does not start while the earlier one is still
running, which means: it was claimed and has no PR yet, or only a draft one, and its minutes plus
30 have not passed. Without the trigger's two variables the app starts nothing and the
Calendar says so. The producer, once started, asks `--session` which session it is, checks out the
claimed branch and never creates one; started by hand with nothing on the calendar, it writes one
line and stops.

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

## Notes from the Book: in a remark

The steering app's Book tab lets David comment on what he reads: a selection, a heading or a
picture. Notes sent "with my word" stand at the end of the remark's `### Remark` section, after
the line `From the book:` (his free text, if any, comes before it). Each note is three parts with
a blank line between them: his text, the quote as a `> ` line (300 characters at most), and the
source: the chat's marker with the commit the note was made on.

```markdown
### Build

a1b2c3d

### Remark

The basket jumps.

From the book:

Too kind. A Husk should not get a sentence of pity.

> A Husk is a shell that kept walking.

[[docs/design-book/lore-and-setting.md → The Unwritten → Husk:11]] at a1b2c3d4e5f60718293a4b5c6d7e8f9012345678

Pick this picture. Place it under Husk.

> art/raw/book/husks/husk-walking-pixen-64-b.png

[[art/raw/book/husks/husk-walking-pixen-64-b.png]] at a1b2c3d4e5f60718293a4b5c6d7e8f9012345678

### Areas

art, lore

### Kind

auto (the producer decides)

### How bad

auto (the producer decides)

### Scope

auto (the producer decides)

### Where

_No response_
```

Parsing rules: in the Remark section, everything after a line that is exactly `From the book:` is
notes. A note ends at its source line, `[[<path> → <heading> → <sub-heading>:<from>-<to>]] at
<commit>` (headings and lines are optional: a picture has neither); the `> ` lines right above it
are the quote; what is above those is his text. A note on a picture quotes the picture's path. The
keys of the Pictures shelf write fixed first words, and his own words may follow them:

| First words                        | Meaning                                                      |
| ---------------------------------- | ------------------------------------------------------------ |
| `Pick this picture.`               | an instruction to place that candidate in the book           |
| `Not this picture.`                | that candidate is turned down                                |
| `None of these pictures is right.` | the shot has no usable candidate (the source is one of them) |

Each note is one point. A point with a source is read **at that source first** (the file at that
commit, those lines), and its area is the owner of that file (`CLAUDE.md`'s table) unless the note
itself says otherwise.

## Tasks made from the Book tab: the issue body

"Make a task" in the Book tab opens one issue as David, labelled with the role that owns the file
and `agent:ready` (he made it himself, so it is approved; it has no `size:` label). Its body is
the notes in the shape above, then the line `Made from the Book tab`:

```markdown
The telegraph is 30 ticks here and 24 in combat.md. Which one?

> Its telegraph lasts 30 ticks.

[[docs/design-book/game-design.md → Combat → Enemies → Husk:22-23]] at a1b2c3d4e5f60718293a4b5c6d7e8f9012345678

Made from the Book tab
```

A task made from several picks ("Make a task from my picks") holds one note per pick and is
titled `Book pictures: my picks from <batch>`.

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

**Answering:** David comments on the ticket (for an action, "done"). The next session reads his
comment, does what it decides, takes `blocked:human` off the blocked issues, says in a comment what
it understood, and closes the ticket. If the answer leaves something open, the ticket stays open
with the one thing still missing. The producer's sessions post as `KingDaveII` too; its own
comments end with its signature line and are never read as answers. Closing a ticket without a
comment drops the question; what it blocked stays blocked.

**A record from the chat.** The steering app's chat beside a ticket ends with a record that David
reads, edits and posts as his comment on the ticket (on the task issue, for a chat on a Board
card). Nothing else of the chat is posted. Its body:

```markdown
### What David decided

- The room banner goes after 2 s, as now; it does not wait for the first hit.

### What David did

- Nothing.

### Still open

- Nothing.
```

| Heading | Value |
| --- | --- |
| What David decided | the decisions, one per line, each complete in itself; `- Nothing.` if none |
| What David did | actions he took himself (a setting, a secret, a check on a device); `- Nothing.` if none |
| Still open | what the chat did not settle; `- Nothing.` if nothing |

The next session reads it like any answer. With anything but "Nothing." under **Still open** the
ticket stays open and the issues that wait on the open points stay blocked; the app shows such a
ticket as "answered in part". A decision is written where it belongs by the role that owns the
file, with a row in the decision log. The repo is public: the app refuses a record that holds the
staging domain, its own host name, an IP address, a private key or anything shaped like a token.

**Every blocked task has a ticket.** An open issue labelled `blocked:human` that no open ticket
lists under Blocks gets a ticket from the next session. Until then the Board says "No ticket yet;
the next session files one", and what David says there is a comment on the issue that the next
session reads like an answer.

## Labels

These exist in the repo already; the producer uses them as described.

| Label | Meaning |
| --- | --- |
| `steer:remark` | A playtest remark from David (set by the form). |
| `triage:new` → `triage:ack` | Not yet read by the producer → read and understood; swapped only after the commit that carries its effect is pushed. |
| `absorbed` | A remark with a point written into the book or a role file. |
| `planned` | A remark with a point turned into a task (the new issue is linked in the producer's comment). A remark can carry both. |
| `agent:ready` | Approved for the sessions' agents. The producer approves tasks itself when they carry out something already decided and need no decision of David's; David approves or takes back on the Board, and an issue he took back is never re-approved by the producer. |
| `agent:claimed` | An agent session is working on it; removed when the session ends. |
| `blocked:human` | A task that waits on David. Its question or action is in a ticket (`ask:david`) that lists it under Blocks. |
| `ask:david` | A ticket for David: one question or one action (see above). Closed by the producer once answered. |
| `done` | Done in a build; waits for David to verify (the session's PR closes it with `Fixes #N` on merge). |
| `role:dev`, `role:art`, `role:design`, `role:lore`, `role:ops`, `role:producer` | The owner: `lead-dev`, `art-director`, `game-designer`, `lore-writer`, `ops`, the producer itself. |
| `model:opus`, `model:sonnet`, `model:fable` | Asks for that model for this one task, over the session's and the role's choice (see "Models"). At most one; set or cleared from the card on the Board. |
| `size:s`, `size:m` | Fits well inside one session; about one session. Anything bigger is split, or `blocked:human`. |
