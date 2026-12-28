# Blind redraft of #451 criterion 2's refusal clause, as #3010's design lines amend it

Written blind from issue #451 (read live with `gh issue view 451 --repo windoliver/deepbuild`), the design at base commit
`3568465da1` ("Design: a logic-moved source is read from the logic bake, only a live drag is refused, and the
oldest-step rule (#3010)") and base code read only to find surfaces. No implementation change, diff or dispute was
read; nor `tests/acceptance/451/ac2-world-anchor.test.ts`, any other `*-redraft-3010*` folder, issue #3010's body, PRs
#3026 and #4783, or the known-failures lists.

## The clause

Criterion 2, `#451.6846b36f`: "A world-space emitter whose anchor a logic array or a live drag moves is refused at
check, naming the anchor, and a channel-driven anchor emits at the same bucket times on a 60 Hz and a 144 Hz display".
This suite redrafts only the refusal clause, the text before ", and a channel-driven anchor", as the owner amended it
through the design lines at the base:

- **Logic half.** A world-space emitter whose anchor a logic array moves is not refused; it is checked, and its anchor at
  each birth bucket is read from the logic item's bake, as drawing reads the array at that time, a read before the
  bake's oldest kept step holding that step.
- **Drag half, unchanged.** A world-space emitter whose anchor a live drag moves is refused at check, naming the anchor.

The channel-driven clause (60 Hz and 144 Hz displays) is not this suite's.

## What was read

- `docs/canvas-primitives.md`: Particles `particles@1` and its "space and paths" section (the earlier-time chain, birth
  buckets on whole multiples of the frame interval, the oldest-step rule, the live drag's refusal); Logic `logic@1`;
  Logic: interpolated writes (`linear` draws one step late, step k − 1 blended toward step k); Logic: checkpoints and
  bake; Control (`handle`, a live drag); Transport (`frame_rate`, the frame interval); the valid-rates rule.
  `node scripts/design-section.mjs --issue 451` answers BLOCKED (the issue is closed), so the sections were read from
  the file.
- AGENTS.md; `scripts/proof-runs.mjs` (twins as `lines.json`), `scripts/twins-lint.mjs`, `scripts/lanes-lists.mjs`
  (`lane.json`), `scripts/alone-lint.mjs`.
- Suites, for surfaces and helpers: `449/` (`deep-gpu run`, the `particles` call, `view3d`'s `particles` field, the
  evaluated-data hash, `STILL`), `265/` (logic programs as WebAssembly bytes, `view3d`'s `assets`, the drag fixture's
  spelling), `451/README.md` and `451/helpers.ts`.
- Base code, to find surfaces only: `crates/deep-gpu-layer` (`particles.rs`: the `particles` call, the view's host and
  `anchor_kept_from_frame`; `fed.rs`: a call's logic bake written into the document for earlier-time reads);
  `crates/deep-canvas-effects/src/particles/` (`rule.rs`: the live-drag refusal; `item.rs` and `eval.rs`: anchors at
  each bucket); `crates/deep-canvas-scene3d/src/trail.rs` (`places`); `crates/deep-canvas-motion/src/array.rs` (a
  driver var reading a logic array).

## Tests

One file, `world-anchor-refusal.test.ts`, two tests, each title starting `#451.6846b36f`.

1. **The logic half.** The walker: a logic item `walk` steps at 15 Hz (the document's frame rate is 60/1, so four birth
   buckets fall in each step) and writes `x` = k ÷ 16 with `interpolate: linear` and `z` = −1 + k² ÷ 1024 with `hold`;
   two drivers place the sphere `walker` (y = 0.5) from `walk.x` and `walk.z`. The world-space emitter `dust` is anchored
   on `walker`, 45 particles a second, each living 2 s with no motion of its own, so each sits where its anchor was at
   its birth bucket. Expected anchor at bucket j (t = j ÷ 60 s), as drawing reads the arrays then: with k = ⌊j ÷ 4⌋ and
   α = (j mod 4) ÷ 4, x = x(k − 1) + α (x(k) − x(k − 1)) and z = z(k), where x(−1), a read before the bake's oldest kept
   step, holds step 0. Every value is a short binary fraction, exact in f64 and f32, so any lerp gives the same bits.
   - The reference: the same document with `walker` moved instead by hold channels keyed at every bucket with those
     values, through `deep-gpu run`'s `particles` call (no device). Each live particle at the 12 sought frames must sit
     within 1e-9 m of the expected anchor at a bucket within one frame of its birth; at least 85 are live from 2 s.
   - The program under test: the logic document through `view3d` with the program in `assets`, each of the 12 frames
     (20, 45, 75, 100, 119, 130, 150, 170, 190, 210, 225, 239 at 60 fps) opened by a seek of its own (`from: n,
     frames: 1`). Each must be drawn, not refused at check, and its `particles.dust.hash` must equal the evaluated-data
     hash of the reference's places at that time, so every live particle sits where the logic bake had `walker` at its
     birth bucket.
2. **The drag half.** `glow`, a world-space emitter anchored on the sphere `knob`, which the document control `slide`
   (`drag_along`, `handle.item: knob`) drags live: the `particles` call refuses it at check with an error issue whose
   `ids` hold `knob`. The same document with no control is checked, so the refusal is the drag's.

"Naming the anchor" is read as the anchor's item among the error issue's `ids`, the issue's naming field.

### Readings where the design leaves a choice

- Births begin at t = 0, step 0's time, so no birth bucket reads at a time before the bake's oldest kept step. The only
  place a bucket's read reaches before step 0 is the `linear` blend's step k − 1 in the first step (buckets 0 to 3).
  The fixture's `x` is 0 at step 0, so those buckets read 0 whether step −1 holds step 0 (the oldest-step rule as the
  expected values above write it) or is the array as it stood before step 0 ran. This suite therefore does not choose
  between those two readings, and the oldest-step rule is exercised only where they agree.
- Which bucket a birth between two buckets reads is the program's: the reference is checked against a bucket within one
  frame of each birth, either side, and the hash comparison then holds the logic-moved emitter to the reference's own
  choice.

## Twins

`twins.json` names three line twins for `#451.6846b36f`, each a `lines.json` laid over the base:

| Twin | File | The wrong program | Test it fails |
|---|---|---|---|
| `refuses-logic-anchor` | `crates/deep-canvas-effects/src/particles/rule.rs` | the check also refuses a world-space emitter whose anchor a driver reading a logic item's array moves (the criterion's text before the amendment) | 1: `view3d` refuses the walker's document at check |
| `anchor-from-frames` | `crates/deep-gpu-layer/src/particles.rs` | the shipped program reads each birth bucket's anchor where the last frame the process drew at or before the bucket placed it, or where the current frame does, never the logic bake at the bucket (the existing `anchor_kept_from_frame` plant, made the default) | 1: the sought frames' hashes differ from the reference's |
| `names-no-anchor` | `crates/deep-canvas-effects/src/particles/rule.rs` | the live drag is still refused, but the issue names only the emitter: no `ids` entry, `actual` or sentence holds the anchor | 2: no error issue names `knob` |

`TWINS-RUN.txt` holds each twin's run with its failure line; `BASE-RUN.txt` the run at the base.

## Run

```sh
npm ci                                              # once, if node_modules is missing
export PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/451-redraft-3010-a --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/451-redraft-3010-a/tsconfig.json
```

The file builds `deep-gpu` once in `beforeAll` (`cargo build --locked --bin deep-gpu`, honoring `CARGO_TARGET_DIR`;
#449's `useBins`) and copies it into a temporary folder. Test 1 draws on Metal: off macOS, or where a reply says
`unsupported_platform`, it fails `INCONCLUSIVE:`, never passing. Test 2 needs no device (`--backend noop`). `lane.json`
keeps the folder alone, its reason `binary`. To run a twin, lay its `lines.json` over a copy of the tree (as
`scripts/proof-runs.mjs` does), build `deep-gpu` there into a target folder of its own, and run the file in that copy.
