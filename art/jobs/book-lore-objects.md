# Art job book-lore-objects: the lore objects (Writ, seal band, tiles, cloth, glass, weapons, materials, codex)

Book art (#413, session 2026-12-14-1415, ART DIRECTION). Raw PixelLab results, nothing cleaned, in `art/raw/book/lore-objects/` (`contact.png`, `manifest.json`: seed, job id and placement per picture). Tools and wording follow `art/jobs/book-art-costs.md`. Limit: 40 generations (producer's brief; the issue says 55).

Sources: `docs/design-book/lore-and-setting.md` 16.1 Lore objects, 16.2 Sparkglass, 16.3 Materials, 16.5 Weapons, 16.6 Codex and journal.

**Lettering rule.** No prompt asks for letters, script or inscriptions; tablets, tiles, pages, charts and seals are "blank" or "plain". Every picture was looked at at 3-4x. Pictures with script-like marks are `do not place`.

**Parameters.** `create_image_pixen`, `no_background=true`, `view="low top-down"`, `direction="south"`, `outline="single color outline"`, 128x128, 1 generation each, seed per shot (4101 to 4140). The codex shelf and the tablet in hands: 256x256, `no_background=false`, `view="side"`, `detail="highly detailed"`. Prompts end "No text, no letters."

## Shot table (ordered by how much the shot helps a reader)

| # | Shot | Source | Prompt (short) | Size | Pictures (gen) |
|---|---|---|---|---|---|
| 1 | writ-tablet, writ-tablet-in-clay-hands | 16.1 Writ | blank palm-sized fired clay tablet, raised border, gap top right, rim glow; second: clay-statue hands holding it | 128; 256 | 2 |
| 2 | writ-post | 16.1 | chest-high black stone post, blank tablet, warm crack to the ground | 128 | 1 |
| 3 | writ-back-seal-band | 16.1 Concord seal band | tablet back with a band of tiny pictures: tower, ten bowls, cupped hands, circle | 128 | 1 |
| 4 | cylinder-seal | 16.1 | stone cylinder seal with tiny bulls and wings, rolled clay strip | 128 | 1 |
| 5 | word-tile, plot-seal (a, b) | 16.1 | blank clay tile; ring of ochre light on ground, plain band, sigil | 128 | 3 |
| 6 | tablet-scrap, rubbing, raft-trace (a, planks b) | 16.1 | broken blank corner; charcoal rubbing; raft planks with tally notches | 128 | 4 |
| 7 | unpicked-veil-strip, shamur-cloak | 16.1 | half-stitched sailcloth strip; grey patched cloak with stitched hem | 128 | 2 |
| 8 | odd catches: bell, shoe; glowing-shell | 16.1 | tongueless bronze bell; one worn shoe; amber-lit shell | 128 | 3 |
| 9 | counting-bead, rim-band (a, b) | 16.1 | clay bead on a cord with tally notches; clay band round a blank tablet | 128 | 3 |
| 10 | cipher-leaf (a), cipher-page (b), kallistos-chart | 16.1 | blank parchment page; oiled paper with one island dot | 128 | 3 |
| 11 | sparkglass: wild sliver, humming, deep (a, b), sealed gin, mana, talent | 16.2 | glass items as the card text says | 128 | 7 |
| 12 | weapons: hookblade (a, b), sling, keelmaul | 16.5 | per the cards | 128 | 4 |
| 13 | materials: twisted log, streaked stone, grey seeds, pale grain, ration | 16.3 | per the cards | 128 | 5 |
| 14 | codex-shelf-tablets | 16.6 | shelf of many small blank clay tablets in a lamp glow | 256 | 1 |

## Results

Every prompt in the manifest is exact (copied from the calls as sent). Planned 14 shot groups; made all, 40 pictures, **40 generations** (40 pixen at 1 each; no pro call). Balance before 962 (other tasks spent alongside, so differences are not this job's). Contact sheet `art/raw/book/lore-objects/contact.png` (every picture at 1x, the shot's name under each; the files are raw).

Best two: `writ-tablet-in-clay-hands-pixen-256-a.png` (the tablet scene), `writ-back-seal-band-pixen-128-a.png` (tower, bowls, hands, circle, no letters). Also good: codex-shelf-tablets, kallistos-chart, talent-strongbox, hookblade b, plot-seal b, rim-band b, odd-catch-shoe, twisted-log.

**Do not place (10):** cylinder-seal a (script-like glyph rows on the seal and its rolled strip), plot-seal a (script-like ring and a six-pointed star), unpicked-veil-strip a (two rounded glyph-like marks mid-strip, seen at 4x), cipher-leaf a (drew a tree leaf; banned word), rubbing a (a grey box, not a rubbing), and the five that contradict the text: deep-glass a (a fist), hookblade a (no hook), raft-trace-plank a (stone slab, no notches), rim-band a (tray with stylus, no band), keelmaul a (double claws not in the text).
**Check before use (7):** tablet-scrap a (faint rows of washed marks), counting-bead a (rivets, hint of ticks), sealed-gin a (the band is a tiny photograph-like strip of scenes, not the seal's pictures), writ-post a (a ring-and-dot symbol on the top face), plot-seal b (a small hexagon sigil at the centre), odd-catch-bell a (small five-pointed stars on the body), writ-back-seal-band a (under the band two mirrored curled ornaments with small hooked figures, cupped-hand-like but unclear; the band is two rows of lens-shaped bowls with a post mid-band, not exactly tower, bowls, hands, circle). None of these is lettering.

Old Letters: no prompt asked for letters; no picture marked "place" shows a letter-like shape. The tower-bowls-hands-circle band reads as pictures, not script.

What the tools did: pixen read "wedge marks" nowhere (not used); "bulls and wings" and "ring round the band" still drew script-like rows (the seal, the plot seal). "Leaf" drew a tree leaf. "Fist-sized" drew a fist. A scene-like strip appears when "tiny pressed pictures" is asked on a bead.

What the text did not say enough to draw (for LORE): how the Concord seal's pictures look carved (tower tiers, bowl shapes, the cupped hands); what a Writ post looks like; what a raft trace looks like in its own hand (not drawn); what a rubbing looks like on the stele; what the shell's turning light does; how a keelmaul is shaped (haft length, head); what a codex tablet shows on its face.
