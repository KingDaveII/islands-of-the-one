The Writ as UI: the seal word אמת (emet, "truth") and then the holding's Name, in the Old Letters, right to left. Lit letters glow (`writ-lit`), the outermost lit letter drains (`writ-draining`), empty letters go dark (`writ-dark`) but stay carved. When the Writ is empty, the seal's aleph goes dark too and the seal reads מת (met, "dead") in `writ-dead`: the golem's erased letter.

**Consumer provides:** `name` (the holding's Name in Old Letters) or `seed` (a generated Name), `letters` per line (4 or more; line 1 holds the seal plus the rest), `lines` (Writ tier, 1-4), `charge` (0-1).

- Letters drain from the end of the Name, the left end of the last line, matching outer plots fading first.
- Every Name passes `IslandsUI.safeLetters` together with the seal; a Name that fails renders as static. Generated Names are filtered as they are spelled.
- `writ-dark` is deliberately dim (2.1:1); wherever the exact charge matters, add a text readout beside it.
