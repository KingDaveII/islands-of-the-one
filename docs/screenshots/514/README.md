# #514 Hookblade cord cells

`before-cells-and-strips.png` and `after-cells-and-strips.png`: each row is one cell (`chain_link` slack, then
`chain_link_taut`) at 16x, and to its right seven copies laid straight along the line every `chain.spacing` (14
sheet px) at 4x, the way the client tiles them. The engine rotates each cell to the line's angle.

The cell is 7 px wide and the spacing 14, so a length of cord is followed by a 7 px gap; the contract (sizes,
spacing) was kept, so the line reads as a dashed cord. In-play before/after pictures: lead-dev's screenshot scripts.
