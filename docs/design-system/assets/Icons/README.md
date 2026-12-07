16 × 16 pixel icons at 4× (64px), multi-ink, drawn from palette tokens with resolved hex values: sparkglass (tier 3 look), hookblade, ration, tonic, bomb, lunge, lock, reticle. In live UI use `IslandsUI.Icon(name)`, which draws the same pixels from tokens. The reticle is world-space; the lock appears only on locked ability slots.


## Engine sheets (working rule 8)

- `controller-glyphs-12px.png` + `controller-glyphs.json`: 44 cells of 12×12, white on transparent. Families `key_` (keyboard caps), `mouse`, `mouse_left`, `mouse_right`, `ps_` (DualSense: r1 r2 l1 l2, cross circle square triangle, dpad_neutral/up/down/left/right, options), `xb_` (Xbox: rb rt lb lt, a b x y, menu), `stick_left`, `stick_right`. The JSON lists every cell (name, x, y, w, h). Tint with the UI ink; ×1 in the interact prompt, ×2 on the controls screen.
- `hookblade-fx.png` + `hookblade-fx.json`: `chain_link` 3×3, `chain_link_taut` 3×3, `hook` 4×4 (pointing right, rotate to the throw), `hook_set` 4×4, `spark_0..2` 5×5; the JSON carries the `charge_spark` anim (12 fps, no loop, hold the last frame while armored) and the chain spacing (one link per 16 px). Tint: link ui-ink-muted, hook hollow-light, spark spark-amber and husk-core on the last frame.
