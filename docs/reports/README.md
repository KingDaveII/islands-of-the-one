# Session reports

One file per session, `<id>.md`, written by the nightly producer (`.claude/prompts/nightly-producer.md`)
on its branch `claude/session-<id>` and taken in with that session's pull request, "Session <id>".
It is what David reads afterwards: what was done and how to playtest it, what was not done and
why, the PixelLab spend, the decisions made and the questions for him. Screenshots go in
`media/<id>/`.

**A session's id** is its scheduled start in the time zone of `steering/config.json`
(Europe/Berlin), `YYYY-MM-DD-HHMM`: the session at 14:00 on Thursday 2026-12-10 writes
`2026-12-10-1400.md`, and the one at 02:07 that morning `2026-12-10-0207.md`.
`scripts/steer-resolve.mjs --session` computes it (its `id` field). Each session on the calendar
runs once, so there are no run numbers.

The title is `# Session <id>`; the line under it says the weight and whether the session repeats
or was set this once. A session whose predecessors David has not taken in yet builds on top of
them: its report then says "Builds on #N (session <id>), not yet taken in." and covers only its
own work. A session with nothing to pick writes the one line `# Session <id>: nothing to pick`.

When anyone ran on a model other than its agent's own file names, the Summary carries one more
line, in exactly this shape: `Models: producer fable, lore-writer fable, lore-writer opus (#170).`
(`<who> <model>`, comma-separated, `(#<n>)` after an entry that held for one task). The steering
app's Work tab reads it; without the line it says "as usual".

The sections, in order: Summary (three lines), Your remarks, Tasks, Not done and why, Found on the way (each with the issue opened for it), PixelLab,
Decisions made, Approved by the producer (the issues it approved itself), Questions for David (each with its ticket, an issue labelled `ask:david`), Checks,
Screenshots.

Reports from before the calendar (up to 2026-12-08) are named by their night, `<night>.md` (the
Europe/Berlin date of the start minus six hours), with `<night>-2.md` for a further run; they keep
their names.
