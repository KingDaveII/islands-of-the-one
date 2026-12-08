# Nightly reports

One file per night, `<night>.md`, written by the nightly producer (`.claude/prompts/nightly-producer.md`)
on its branch `claude/nightly-<night>` and merged with that night's pull request. It is what David
reads in the morning: what was done and how to playtest it, what was not done and why, the PixelLab
spend, the decisions made and the questions for him. Screenshots go in `media/<night>/`.

**The night's key** is the Europe/Berlin date of the session's start time minus 6 hours. The run at
02:07 on Saturday 2026-12-12 writes `2026-12-11.md` (Friday night), and so does an extra session
started at 04:37 the same morning; a session at 06:00 or later belongs to the next night.
`scripts/steer-resolve.mjs` computes it (its `night` field). A further run in the same night, after
David merged or closed the earlier PR, writes `<night>-2.md` (then `-3`, …) on
`claude/nightly-<night>-2`.

The sections, in order: Summary (three lines), Your remarks, Tasks, Not done and why, Found on the way (each with the issue opened for it), PixelLab,
Decisions made, Questions for David (each with its ticket, an issue labelled `ask:david`), Checks,
Screenshots.
