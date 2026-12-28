# deep-canvas-input

## What it is for

The input module, `input@1` (#308; design: Control and input track): controls and the input track's handling, the `control@1` registry with its kit and its thirteen kinds, the drag grammar and the keys every pack inherits, seek versus edit, the tour and the parameter tool.

## Where new code goes

- `src/module.rs`: the module's manifest and what it registers; `src/session.rs`: a control session, its behaviors and the kinds.
- `src/track.rs`: the input track, its entries, samples and writers; `src/kit.rs`: `control@1`'s kit and its planted fills.
- `src/tour.rs`: the tour's keys, the entries they write and the tour pointer (#903), which hosts read through its `Layout`.
- `src/actions.rs`: the actions control (#541): its fields and check, contexts and bindings read through the column view, key repeat, the one machine every host drives, prompts and `prompt.agree`; `src/keys.rs`: the code table, a layout's labels and the pad families' glyphs; `src/pads.rs`: the pad mapping table's rows and a stick's and a trigger's shaping. The choices are in `docs/adr/0037-the-actions-control.md`.
- `src/look.rs`: mouse look (#543): the router's lock, which drops each lock's first motion, a look's motions rounded to 1/16 px and summed a step, and the check that refuses a look by budget class; `src/session/game.rs` and `src/kit/game.rs`: the point, actions, text and scroll kinds in the module's own session, and their `control@1` entries. The choices are in `docs/adr/0051-goto-edge-pan-and-mouse-look.md`. Held actions and the lock end (#291): `src/actions.rs`'s releases and Esc's lock end, with choices in `docs/adr/0048-held-actions-and-lock-end.md`. Fine sticks, the radial dead zone and raw look motion (#302): `src/pads.rs`'s `Stick` and `src/look.rs`'s `Motion`, with choices in `docs/adr/0086-fine-sticks-and-raw-look.md`.
- The proof binary is `crates/deep-input`, not here.

## What it may import

A canvas module crate. It reaches the core through `deep-canvas` and motion's follow and eases through `deep-canvas-motion`, which its manifest names as optional, by crate name only, plus `serde_json`. Its name puts it under `scripts/canvas-lint.mjs`. No GPU crate, no app.

## Deviations

None.
