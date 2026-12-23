# Design system (moved from claude.ai)

ART DIRECTION's design system "Islands of the One", moved here on 2026-12-07 from
https://claude.ai/artifact/RBtKRQ5gmdj76MLCM4fPAt (version `1796633358-f6b3`). That artifact is
frozen; this folder is the design system now. Start with
[README.md](README.md), the brand book; `tokens.json` holds the colours, type, spacing and shape
tokens; `components/` holds each UI component's guidelines and preview, with the reference
implementation in `components/bundle.js` and `bundle.css`; `assets/` holds icons and the scripts.

At the move all 70 files were copied byte for byte, except four text files where the banned names
were spelled in prose or comments. Those 8 lines use the glossary's wording instead
(`docs/design/glossary.md`); no code changed:

- `README.md`: lines 8, 45
- `components/bundle.js`: lines 11, 17, 26, 93 (comments)
- `components/index.d.ts`: line 41 (a doc comment)
- `components/Inscription/README.md`: line 5

The previews were written to run inside the design-system page, which loaded `tokens.css`, the
fonts and the bundle for them. Since 2026-12-14 each `components/<Name>/preview.html` links
`../../tokens.css`, `../bundle.css` and `../bundle.js` itself, so it opens straight from a checkout
(double-click it, or `file://` in any browser). `tokens.css` (the `@font-face` rules and one custom
property per token, aliases as `var(--x)`) is generated from `tokens.json` and committed; after
changing `tokens.json`, run `node docs/design-system/make-tokens-css.mjs` and commit both. No
dependencies. `pnpm check` fails when the two disagree (`tools/tokens-css.test.mjs`); the fix is that command and committing both. Inside the old design-system page the links only load the same files twice.

This folder is not linted or formatted (`eslint.config.js`, `.prettierignore`), and the game does
not import from it: the client's own tokens are in `apps/client/src/palette.ts`.
