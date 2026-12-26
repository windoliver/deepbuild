# Blind acceptance test for #2757's third criterion, `#2757.2c8609a6`: the bloom of a point light through a mapped lens

> A point light 45° off the axis blooms into a disk whose two axes agree within 2%. A planted pass order that blooms the
> flat view before the resample draws it 1.41 times as long across its spoke as along it and fails, naming the pass

Written blind, without sight of any implementation, from issue #2757, the design sections it links (`node
scripts/design-section.mjs --issue 2757`), Look `look@1`: bloom, and the base commit `6097de64ea`. No other branch, commit,
worktree or pull request was read. The implementer never edits these files; a dispute goes to this job's blind redraft
(AGENTS.md, Proof). It covers this criterion alone.

Read for patterns: `tests/acceptance/{2758,4010,178}/`. Read at the base for what its calls take and answer:
`crates/deep-gpu-layer/src/{view3d_args.rs,view3d_reply.rs,session3.rs}`, `crates/deep-scene3d-render/src/readback.rs`,
`crates/deep-effects-render/src/{glow.rs,frame.rs}` and `crates/deep-canvas-effects/src/shipped.rs`.

The ID is the first 8 hex digits of the SHA-256 of the criterion's text, its leading `- [ ] ` and last full stop dropped.
`twins.json` maps it to its planted program.

## Run it

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/2757-redraft-ac3-a \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/2757-redraft-ac3-a/tsconfig.json
```

It builds `deep-gpu` with the test seam (`cargo build --locked -p deep-gpu-layer --bin deep-gpu --features test-seam`)
through `scripts/lease`, into the checkout's own target folder. Off macOS it reads `BLOCKED`, and with no build grant
`INCONCLUSIVE`; neither is a pass.

## What it draws and reads

One lamp, an emissive ball of 1.2 cm radius (3 px across in the frame) on a black sky, 10 m from the camera, 45° off its axis
on a spoke 25° above the frame's right. The camera has `fov: 96` and `lens: {mapping: "stereographic"}`; the frame is
1920 × 1080. A ball stands for the point light because a `light.point@1` draws nothing of itself, and bloom spreads only
what the frame shows. On this spoke the light is 150 px from the nearest edge, so its whole bloom is in the frame.

`deep-gpu run` draws the frame twice in one run, with the look's `bloom` at `{intensity: 1, radius: 0.6, threshold: 0}` (four
levels of the mip chain) and with `bloom: "none"`, nothing else differing, and writes each one's `pre_tone`: the light the
tone map reads, as f32 RGBA. A threshold is given so that the mix takes nothing from the scene, and the first frame less the
second is exactly the light the bloom pass added.

- **The two axes** are the square roots of the eigenvalues of that light's second moments about its center, over the
  whole frame: its longest and shortest spread, whichever way they lie. Second moments and not a contour, since the chain's
  kernel is the same along x and y but not round, and its second moments are equal in every direction. They pass when the
  longer is at most 1.02 times the shorter. A bloom that reaches the frame's edge can't be read, and fails.
- **Across over along** is the same spread taken across the spoke, the line from the frame's center to the bloom's, over the
  spread along it.
- **The light is where the lens puts it.** In the frame without bloom, the lamp's center must lie within 1 px of 893.1 px
  along its spoke, the issue's own number for 45°. Without this a program that ignores `mapping` and draws a flat view would
  bloom a round disk and pass.
- **The pass** is named from the reply: the one entry of `passes` that the look's bloom adds, `effects.glow` at the base.

The twin must fail on the pass alone, its lamp being in the right place, and its across over along must be 1.41 within 0.05.
The issue gives no margin there; 0.05 is this suite's. A flat view resampled into the mapped frame shrinks by 0.828 across a
spoke and by 0.586 along it at 45°, 1.414 times apart, and the lamp's own 3 px and the flat view's grid take up to 0.02 off
that in made-up frames.

## The measurement, tried first

On frames made up outside this folder, 1920 × 1080, through this folder's `shape.ts`:

| Made-up light | Longer over shorter axis | Across over along | What the check says |
|---|---|---|---|
| A round spot at the lamp's place, 11 px spread | 1.000 | 1.000 | nothing wrong |
| Axes 1% apart | 1.010 | 1.010 | nothing wrong |
| Axes 3% apart | 1.030 | 1.030 | fails, naming the pass |
| The issue's wrong shape, 1.41 times as long across its spoke | 1.410 | 1.410 | fails, naming the pass |
| 1.41 times as long along its spoke | 1.410 | 0.709 | fails, naming the pass |
| 1.41 times as long, halfway between the two | 1.410 | 1.000 | fails, naming the pass |
| A round spot where a flat 96° view draws 45°, 864.4 px out | 1.000 | 1.000 | fails, 28.7 px from its place |
| A round spot cut by the frame's edge | 1.085 | 1.074 | fails |
| Nothing lit | none | none | fails |

And on frames made by a copy of the base's bloom chain (its taps, weights and four levels, written from the source), with the
lamp drawn by the issue's formulas, rounded to half floats, written as the program writes them and read by `drawnFrom`:

| Frame | Longer over shorter axis | Across over along | What the check says |
|---|---|---|---|
| Bloom on the mapped frame: the right order | 1.005 | 0.996 | nothing wrong |
| Bloom on a 2598 × 1462 flat view, then the resample: the planted order | 1.412 | 1.412 | fails, naming the pass |
| `mapping` ignored: a flat 96° view and its bloom | 1.002 | 1.000 | fails, the lamp 28.7 px from its place |

Flat views of 2600 × 1464, 2624 × 1476 and 5196 × 2924 give 1.410, 1.409 and 1.396 for the planted order.

And on the base's own output. `deep-gpu`, built from the base for this job, drew the suite's document without its `lens`, so
through a flat 96° view; `drawnFrom` and `shape.ts` read its two frames. The issue's formulas put a flat view's 45° at
864.4 px and leave its bloom round, and that bloom resampled into the mapped frame 1.41 times as long across its spoke:

| What was read | Center | Longer over shorter axis | Across over along | What the check says |
|---|---|---|---|---|
| The base's bloom in its flat frame, held to 864.4 px | 0.1 px off | 1.002 | 1.000 | nothing wrong |
| The base's lamp in its flat frame, held to the mapped place, 893.1 px | 28.7 px off | not judged | not judged | fails, 28.7 px from its place |
| The same bloom, resampled by the issue's formulas outside this folder, held to 893.1 px | 0.2 px off | 1.413 | 1.413 | fails, naming the pass |

The base's reply lists `effects.glow` with bloom and not without, and no other pass differs.

**The two tests themselves have not run**, at the base or anywhere: nothing was built through `scripts/lease`. The calls they
make were given to the base's program by hand, and it refuses both, as it should: the mapped lens as `out_of_range` at
`items/cam/params/fov`, and the planted name as `bad_input`. No bloom drawn through a mapped lens by a real program has been
read. `BASE-FAILURE.txt` holds the output.

## Assumed surfaces

Beyond the issue's text, the tests read only these:

1. The field as the document writes it: `lens: {mapping: "stereographic"}` in a `camera@1` item's `params`, beside `fov`, with
   no `focal_length`, taken by `deep-gpu run`'s `view3d`.
2. `view3d`'s `pre_tone` target stays what it is at the base, the light the tone map reads: with a mapped lens that is the
   mapped frame, at the frame's own size and after bloom; in the planted program, after its bloom and its resample.
3. The reply's `passes` still names the bloom pass `effects.glow`, and lists it in the planted program too. A resample pass may
   be listed or not, as long as it is listed with bloom and without.
4. `deep-gpu run --planted lens_blooms_flat_view`: the look's bloom runs on the flat view, and the resample then draws the
   bloomed flat view into the frame. Everything else is the right program's.
