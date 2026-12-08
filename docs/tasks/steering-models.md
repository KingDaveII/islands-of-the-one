# Task: choose the model per session, per role and per task

Every session runs the producer on the scheduled task's default model (Opus), and the role agents
on the models in their files (`lead-dev` and `reviewer` inherit the producer's, the other four use
Sonnet). David sometimes has spare usage of another model (Fable, late in the usage week) and
wants to spend it deliberately: schedule a Fable session, or have the producer or the lore writer
use Fable for a while, or ask for it on one task.

Do this after the calendar slice (`docs/tasks/steering-calendar.md`) is merged; merge `main`
first. It builds on `steer-config/v2` and the Calendar tab. Read `steering/README.md`,
`.claude/prompts/nightly-producer.md`, `.claude/agents/` and the Claude Code documentation for
subagents (the `model` field and the per-call model override) and for scheduled tasks and their
API trigger.

This branch (`steering-models`) is not `claude/…`: it changes protected paths.

## 1. The settings

In `steering/config.json`:

```json
"models": {
  "allowed": ["default", "opus", "sonnet", "haiku", "fable"],
  "roles": { "lore-writer": "default", "art-director": "default" }
},
"sessions": {
  "once": [ { "date": "2026-12-13", "at": "14:00", "preset": "heavy",
              "models": { "producer": "fable", "lore-writer": "fable" } } ]
}
```

- `models.roles` is the standing choice per role; `default` (or no entry) means what the agent's
  own file says. A session (repeating, once or a changed occurrence) may carry its own `models`
  map, which wins for that session. Keys: `producer` and the six role names.
- The validator accepts only names in `models.allowed`; the resolver's occurrence gains
  `models` (the resolved map for that session, every role present).
- Check the model names against the current documentation when you write this, and say in the PR
  which names the subagent override accepts and the date you checked.

## 2. The roles: the producer passes the model

In `.claude/prompts/nightly-producer.md`: whenever the producer hands a task to a role agent, it
passes the session's model for that role as the per-call model override; `default` means no
override. The report's Summary says which model each role ran on when any differs from its file.
No change to `.claude/agents/*.md`.

## 3. One task: a label

A label `model:fable` (create `model:opus`, `model:sonnet`, `model:fable`; documented in
`steering/README.md`) on an issue asks for that model for that task, over the session's and the
role's choice. The producer honours it only on issues opened by David and only for names in
`models.allowed`. The Board's card detail gets a small "Model" select that sets or clears the
label.

## 4. The producer's own model

A running session cannot change its own model, so the choice has to be made when the session is
started.

- First find out from the documentation whether the API trigger accepts a model for the run. If
  it does, the app sends the session's `models.producer` with the start call, and this section is
  done.
- If it does not: one scheduled task per producer model. `STEERING_FIRE_URL` and
  `STEERING_FIRE_TOKEN` stay the default task's; `STEERING_FIRE_URL_<NAME>` and
  `STEERING_FIRE_TOKEN_<NAME>` (for example `_FABLE`) name further tasks that differ only in their
  model. The scheduler starts the task that matches the session's `models.producer`. A session
  that asks for a producer model with no task configured is not started on another model: the
  Calendar marks it "no task for this model" as soon as it is scheduled, and at its time it is
  skipped with that reason. The secrets follow the same rules as the existing ones (compose with
  empty defaults, the leak test).
- Document David's steps: create the second scheduled task in Claude Code (same repository,
  environment and prompt, no timer, the other model, an API trigger), add the two lines on the
  VPS.

## 5. The app

- **Calendar:** a session's panel gains "Models" under its options: producer, then the roles
  working in that session, each a select of the allowed names (shown as "as usual" for
  `default`). A session with any non-default model carries a small mark on its block, and its
  panel line names them ("producer and lore-writer on fable").
- **Who works** (the standing side panel): each role's standing model, the same select.
- All of it goes through the pending settings change, like every other edit.
- The Work tab's entry for a session shows the models it actually ran on, from its report.

## 6. Limits to state plainly

The app cannot see how much usage of any model is left; nothing can. A session on a model with no
usage left will fail or stall, and its report (or its absence) is how David finds out. Say this
under the Models selects in one line.

## 7. Tests, docs, the PR

- Resolver and validator: the maps, precedence (issue label over session over role over file),
  unknown names refused.
- Scheduler: picks the matching task, skips with the reason when there is none.
- Browser, demo mode: set a role's standing model, give one session a Fable producer, set a
  card's model label.
- `steering/README.md`, the app's README, `CLAUDE.md`, `engineering.md`, one decision-log row.
  `pnpm check` green; `pnpm test:e2e:smoke` once.
- In the PR: what the documentation said about models for the API trigger and the subagent
  override, David's steps, and what could not be verified without a live run.
