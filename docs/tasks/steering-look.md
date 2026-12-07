# Task: give the steering app the game's look

The steering app (`apps/steering`) works but looks like a plain tool. David wants it in the style
and colours of the game, with motion. The design exists as a clickable prototype;
`docs/tasks/steering-look/reference.dc.html` is its source (one HTML file: the markup, the styles
in its `<helmet>` block, and sample data in a script). It is the **reference for the look**, not
code to copy in: it is written for a design tool, its data is sample data, and it loads fonts from
Google, which the app must not do. Open it in an editor and read the styles and the markup of each
tab; you cannot run it as is.

Read `docs/design-system/README.md` and `tokens.json` first: the app follows the design system's
rules, restated below where the app differs from the game.

This branch (`steering-look`) is not `claude/…`: `apps/steering/` is a protected path.

## What changes and what does not

- **Only the look, the copy and the motion change.** Every route, rule, test of behaviour, the
  login, the security headers and the body shapes stay as they are. No new feature: the reference
  shows controls the app does not have yet (the Nights tab's preset keys, skip, "run once more",
  taking in or turning away the night's work). Do not build them and do not draw them disabled;
  style what exists so that slice 2 can add them in the same language.
- The login page and the "not configured" page get the same look.

## The look (from the reference)

- **Scale:** 1 game pixel = 2 CSS px. Every length is a multiple of 2 px, borders and rims are
  2 px, text is 16 px or a multiple of 8 px.
- **Ground:** the Hollow. Pale bands (`hollow-light`, `hollow-lavender`, a thin line of
  `hollow-dusk`) with hard edges that drift slowly downward in steps. Text set directly on it is
  `hollow-deep`.
- **Surfaces:** every card, panel and bar is a fired clay tablet: `ui-panel` face, `ui-outline`
  outline and a hard 2 px drop shadow, a raised top-left `ui-bevel`, one notched pixel at each
  corner. The main panel of a tab carries the glowing `ui-rim`, cracked open at the corners;
  ordinary cards do not. Never more than two tablets deep.
- **Keys:** buttons are clay keys. One primary per panel (`spark-amber` face,
  `ui-ink-on-glow` label); the rest `ui-bevel` faces. Pressed moves down 2 px and loses its
  shadow. Selected tabs and chips take the amber face. Focus is a 2 px `ui-focus` ring, 2 px off.
- **Type:** Silkscreen for labels, headings, numbers and keys; Tiny5 for sentences. Self-host both
  from `docs/design-system/fonts/` (copy the two `.woff2` files into the app's assets; the app's
  Content-Security-Policy allows no outside host, keep it that way). No bold, no italic, no size
  that is not a multiple of 8 px.
- **Colour:** only the design system's palette, by token (a small CSS-variables file generated
  from, or checked against, `docs/design-system/tokens.json`, with a test that every colour in the
  app's CSS is one of the palette's). The reserved signal colours (`signal-*`) are never used.
  **Glow means done, lit or yours** (`spark-glow`: a read remark, an answered ticket, a passed
  check). **Ember means waiting or running out** (`spark-ember`: an unanswered ticket, the
  generations kept back, a skipped night).
- **Role chips:** dev `hollow-lavender`, art `spark-amber`, design `sleeper-soil`, lore
  `sleeper-flesh`, ops `husk-shell`, each with `hollow-deep` text.
- **No light and dark themes:** the app has this one look. Remove the `prefers-color-scheme`
  switch.
- **Readable first:** this is a tool David reads reports in. All text meets 4.5:1 (the reference's
  pairs do: `ui-ink` and `ui-ink-muted` on `ui-panel`, `hollow-deep` on the pale ground and on the
  amber and chip faces). Rendered markdown (remarks, replies, the report) is Tiny5 16/24 on a
  tablet, with headings in Silkscreen, code in a darker inset, links in `spark-amber`.
- **Phone:** everything works at 360 px wide; touch targets are at least 44 px; the header wraps;
  the board's columns stack.

## Motion

Pixel motion only: `steps()` timing, whole-pixel moves, and blinking by `visibility`. **Never an
opacity or colour fade, no blur, no easing curves.** All of it stops under
`prefers-reduced-motion: reduce`.

- the Hollow's bands drift (one slow loop);
- the small shard in the header bobs by a pixel or two;
- a card that appears drops in over four steps;
- an ember lamp blinks on what waits on David (the "Needs you" tab badge and unanswered tickets,
  the dot beside the next night's time);
- a toast is one tablet at the bottom left that blinks out after 3 s;
- under the remark box, a row of 16 small lamps lights as he writes (glow, with the newest one
  ember), purely decorative and hidden from screen readers;
- the PixelLab meter (when slice 2 adds it) is a row of cells with one ember cell for the floor;
  do not build it now.

## Copy

Use the reference's wording, which is in the game's voice (short, plain, no exclamation marks):
the tabs are **Word**, **Needs you**, **Board**, **Nights**; the remark panel is "Leave word" with
"Send word"; a remark's states are "Not read yet" and "Read"; an answered ticket says "The next
night reads it and lets the work go on." Keep the Board's action names as they are in the app
(Approve, Take back, Verified, Not fixed). Error messages stay plain and exact. No Old Letters and
no other script ornament in this task.

## Structure

- Keep it small: plain CSS with variables, no CSS framework, no component library. A handful of
  shared pieces (tablet, key, chip, lamp, toast) used by every tab.
- Real elements stay real: `button`, `a`, `input`, `textarea`, `label`, headings in order. The
  browser test's selectors may need updating; its assertions about behaviour must not weaken.

## Checks and the PR

- `pnpm check` green, the app's browser tests green, `pnpm test:e2e:smoke` once.
- A test that the built CSS and HTML reference no outside host (fonts included).
- In the PR description: screenshots of the login and every tab at desktop and phone width, with
  one of each tab's main states (an unread and a read remark, an open and an answered ticket), and
  a short list of anything in the reference you did not follow and why.
- Add one decision-log row in `workstreams.md` and a line in the app's README.
