# Blind redraft: #5816 criterion 2, as amended on 2026-12-16

| Criterion | Text (its ID is the first 8 hex digits of the SHA-256 of the text, trimmed, white space collapsed: `scripts/proof-change.mjs`) |
| --- | --- |
| `#5816.1b990ba6` (AC2) | "`exposure-doubles`, `surface-back` and the other relations of the full lane keep their results, and a frame the app shows keeps its pixel hash, except a frame with bloom at an exposure scale other than 1, which may take a new one (amended 2026-12-16 by the owner's call)" |

Written at base `ca92cdb4a4` (main's merge of #5770) by a job that saw no implementation, no other worktree, branch
or pull request, and not the issue's first draft of this criterion, which the issue's comment retires (AGENTS.md,
Proof; design: Dogfooding). The implementing agent doesn't edit this folder. Criterion 1 (`light-level`) is not this
folder's.

## What was read

- Issue #5816's body and its one comment (the amendment: the Karis average weighs each tap by its exposed luminance,
  so a bloom frame whose exposure scale isn't exactly 1 draws new pixels, and every other frame keeps its hash).
- The design section the issue links, through `node scripts/design-section.mjs --issue 5816`: How we know version 0
  works (Rendering relations; the parity suite: one machine, planted twins, golden blessing). AGENTS.md.
- At the base: `tests/acceptance/458/relations/` (README, helpers, the relation tests); `scripts/parity-suite.json`,
  `scripts/parity-suite.mjs` and `scripts/parity-runner.mjs` (the full lane runs `deep-gpu run`'s `full_lane` call);
  `crates/deep-gpu-layer/src/{full_lane,relation,view3d_reply,main}.rs` (the lane's eight fixtures, the `exposed`
  readback, `view3d`'s `pixel_hash`, the `--planted` table); `crates/deep-canvas-scene3d/src/look.rs` (a look with no
  `exposure` has scale 1); `tests/acceptance/3033/` and `2386-redraft-ac6-hashes/` (how a suite keeps the merge base's
  hashes); `tests/acceptance/214-redraft-5773/` (a redraft's `DEEP_BIN_DIR` and `lane.json`).

## What the base already does

This is a no-change criterion: its first test holds on the merge base by construction, and must, since it guards what
mustn't move. `BASE-RUN.txt` is the run at the base. The base's full lane holds eight relations
(`parity/relation/<name>.scene`): `exposure-doubles`, `lights-add`, `ortho-shift`, `sphere-turn`,
`occluder-never-brightens`, `instances-keep-hash`, `translation` and `light-level`. `surface-back` arrives with
#5803 and isn't in the lane at the base. Both planted programs the twin test uses exist at the base:
`exposure_after_tone_map` (#458's twin of `exposure-doubles`: the tone pass applies exposure after its curve, and the
`exposed` readback skips the scale) and `bloom_without_karis` (bloom's first downsample without the Karis average).

## Run it

```sh
export PATH=/opt/homebrew/opt/rustup/bin:$PATH
npm ci                                       # once, if node_modules is missing
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-gpu
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5816-redraft-ac2 --no-file-parallelism --testTimeout=3600000 --reporter=verbose
npx tsc -p tests/acceptance/5816-redraft-ac2/tsconfig.json
```

The file takes `deep-gpu` from `DEEP_BIN_DIR` when it is set, and otherwise builds it itself in this checkout's
`target/` with the flags above (so the build before it leaves cargo nothing to do), copying it to a temporary folder.
It draws on this Mac's Metal GPU, so it runs alone (`lane.json`). Each test writes into its own temporary folder and
deletes it. Off the machine the merge base's readings were taken on, each test fails with a message starting
`INCONCLUSIVE:`, never a pass: a pixel hash and a relation's result hold on one machine (design: the parity suite).

## The surface under test

No new call, field or planted name. One `deep-gpu run` per reading, with these calls in order:

- `{"call": "full_lane", "store": <dir>, "configured": {}}`, as `scripts/parity-runner.mjs` runs the full lane: each
  fixture's `result`, and the `adapter` the device reports.
- One `view3d` per frame shown: `{"call": "view3d", doc, look, size, fps, from, "frames": 1}`, the app's 3D view at
  its default class, reading the frame row's `pixel_hash`: the SHA-256 of the frame's shown BGRA bytes (`view3d.rs`,
  `frames.rs`'s `hex`).

`base-readings.json` holds the merge base's reading: its commit, the machine (`process.platform`, the kernel release,
and the lane's adapter name, driver and type), each lane fixture's result and each frame's pixel hash. It is this
file's own first test's reading at the base, printed on its `AC2 #5816.1b990ba6 reading:` line and copied in
unchanged. To take it again, check out the base, run the file, and copy that line's JSON. A changed entry is a
re-recorded golden, which the edit guard refuses.

## The frames shown

Every side of #458's relation fixtures without bloom, generated by `tests/acceptance/458/relations/helpers.ts`
(imported read only), and one bloom frame at exposure scale 1 written here:

| Frame | What it is | Bloom, exposure scale |
| --- | --- | --- |
| `exposure-doubles:base`, `:up` | #458's lit, shadowed room under a filmic tone map, at EV100 0 and −1 | off; 1 ÷ 1.2 and 1 ÷ 0.6 |
| `lights-add:a`, `:b`, `:ab` | two 120 lm point lights over a white floor, one, the other, both | off; 1 ÷ 1.2 |
| `ortho-shift:base`, `:moved` | unlit boxes and a ball under an orthographic camera, and the camera moved (7, −3) px | off; 1 ÷ 1.2 |
| `sphere-turn:base`, `:turned` | a 32-segment ball under a light on its axis, turned 45° | off; 1 ÷ 1.2 |
| `occluder-never-brightens:without`, `:with` | a floor and pedestal under a casting sun, with a slab added out of view | off; 1 ÷ 1.2 |
| `translation:base`, `:moved` | a filmic scene with velocity blur, frame 15 of 30 fps, and the same moved by (1e7, −3e6, 5e6) m | off; 1 ÷ 1.2 |
| `bloom-at-exposure-scale-1:shown` | an emissive box (strength 6) on a stone floor under a 0.5 lx casting sun, black sky, filmic, bloom `{intensity: 0.04, radius: 0.85}`, the look with no `exposure` and the camera setting none | on; exactly 1 |

Not drawn: #458's `light-level` sides (bloom on at EV100 7 and 0.356, scales other than 1, which the criterion lets
take new hashes) and `instances-keep-hash`'s (they need glTF assets; the frames above already cover the light paths the
issue touches).

## What the tests assert, and what fails each

1. **`… every relation of the full lane but light-level reads the merge base's result, surface-back passes where the
   lane holds it, and every frame shown without bloom or with bloom at exposure scale 1 has the merge base's pixel
   hash`.** Every fixture the merge base's lane listed, but `light-level` (criterion 1's), has the same result now;
   `parity/relation/surface-back.scene`, where the lane lists it, reads `PASS` (the Scope: it keeps passing); every
   frame above has the merge base's pixel hash. A failure names each fixture or frame that moved, with both values.
   Passes at the base.
2. **`… planted twins: …`.** The first test's check, run on two wrong programs that exist at the base, must find what
   each breaks: under `--planted exposure_after_tone_map`, `exposure-doubles` reads `FAIL` where the merge base read
   `PASS`, and `exposure-doubles:base`, shown without bloom, takes a new hash; under `--planted bloom_without_karis`,
   the bloom frame at exposure scale 1 takes a new hash. So the check sees the lane's result, the shown pixels of a
   frame without bloom at a scale other than 1, and bloom's pixels at scale 1, the boundary the amendment draws.

## Readings where the issue and design leave a choice

- **"Keep their results"** is against the merge base, the issue's Proof ("the full lane … on main before and
  after"). A relation's result is the full lane's own verdict for its fixture, from the `full_lane` call the lane's
  runner makes. `light-level` is left out: criterion 1 changes it. A fixture the lane lists only after the base is
  judged only if it is `surface-back`, which the Scope says keeps passing; the base has no result for it.
- **"A frame the app shows"** is a frame of the app's 3D view (`view3d`), and its pixel hash is the frame row's
  `pixel_hash`. The `exposed` target the relations read is no frame the app shows, so it isn't hashed here.
- **Exposure scale 1.** The scale is 1 ÷ (1.2 × 2^EV100) from the look's `exposure`, unless the camera sets its own.
  No finite EV100 gives exactly 1, so the bloom frame at scale 1 is a look with no `exposure`, which the base reads as
  scale 1, under a camera that sets none.
- **One machine.** Pixel hashes and float relations hold on one machine (design: the parity suite), so the readings
  name theirs, and another machine reads `INCONCLUSIVE`.

## Not asserted, because this criterion doesn't say so

What a bloom frame at a scale other than 1 draws. `light-level`'s result and the `exposed` target's precision
(criterion 1). The lane's planted twins as the parity suite runs them (`scripts/parity-suite.mjs run full`). 2D
frames, which no change to the 3D view's exposure or bloom reaches.
