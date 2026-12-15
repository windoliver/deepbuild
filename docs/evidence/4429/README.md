# #4429 evidence: the key-light map is kept, and fused passes run in chain order

These were recorded from the real `deep-gpu run` on this Mac's GPU, with two builds of the same tree:

- **Before**: merge base `380206f64`.
- **After**: this PR's head.

Each still puts before and after side by side, with the readings in strips outside the frames. Recorded under the owner's delegation.

## Orbit: 10,000 painted solids, 4 s at 30 fps

The camera orbits 60° the whole time. At 2.00 s the sun turns 35°, and at 3.00 s the teal tower moves 5 m.

| | Before | After |
|---|---|---|
| frames that drew the key-light shadow pass | all 120 | 0, 60, 90 |
| worst pixel change, before → after | | 0/255 on every frame |

- [orbit-0000-first-draw.png](https://github.com/windoliver/deepbuild/blob/218b175a7fa67ebbbf72561d29d63b3a54706a4c/docs/evidence/4429/orbit-0000-first-draw.png?raw=true): both builds draw the map.
- [orbit-0059-kept.png](https://github.com/windoliver/deepbuild/blob/218b175a7fa67ebbbf72561d29d63b3a54706a4c/docs/evidence/4429/orbit-0059-kept.png?raw=true): the camera has moved, but the light and solids have not. Before draws the map again; after keeps it, and the frame is identical.
- [orbit-0060-sun-turns.png](https://github.com/windoliver/deepbuild/blob/218b175a7fa67ebbbf72561d29d63b3a54706a4c/docs/evidence/4429/orbit-0060-sun-turns.png?raw=true): the sun turns, so both builds draw the map, and the shadows swing.
- [orbit-0090-tower-moves.png](https://github.com/windoliver/deepbuild/blob/218b175a7fa67ebbbf72561d29d63b3a54706a4c/docs/evidence/4429/orbit-0090-tower-moves.png?raw=true): the tower moves, so both draw the map, and its shadow follows.
- [orbit.mp4](https://github.com/windoliver/deepbuild/blob/218b175a7fa67ebbbf72561d29d63b3a54706a4c/docs/evidence/4429/orbit.mp4?raw=true): all 120 frames.

My call on the pictures: the after frames match the before frames on every frame (worst 0/255). Shadows redraw exactly when the light or a solid changes. The curved bands on the ground are rows of box shadows from the city's grid layout, with the soft shadow filter's stipple at their edges. They are the same in both builds.

## Post chain: grade, film_grain, vignette, bloom_composite, depth_ink_outline

The chain is tests/acceptance/4429's.

- **Before**: the chain split into 4 passes, and the frame is black.
- **After**: the chain runs as one pass, `op.grade+film_grain+vignette+bloom_composite+depth_ink_outline`. It matches the same chain run unfused (`fuse: none`) at worst 0/255. The unfused chain is identical in both builds.

See [chain-0000.png](https://github.com/windoliver/deepbuild/blob/218b175a7fa67ebbbf72561d29d63b3a54706a4c/docs/evidence/4429/chain-0000.png?raw=true) and [chain.mp4](https://github.com/windoliver/deepbuild/blob/218b175a7fa67ebbbf72561d29d63b3a54706a4c/docs/evidence/4429/chain.mp4?raw=true).

## Fixed here: a pass drawn alone after a fused pass

[fused-then-alone.png](https://github.com/windoliver/deepbuild/blob/218b175a7fa67ebbbf72561d29d63b3a54706a4c/docs/evidence/4429/fused-then-alone.png?raw=true) shows grade and vignette fused, then depth_ink_outline drawn alone.

- Before, the frame is black: 144/255 off the unfused chain.
- After, it matches the unfused chain at worst 0/255.

The cause: the effects module declared each fused pass's mark after every pass item's mark. So a pass after a fused pass ran first and read a target nothing had written yet. `docops::marks` now puts each fused mark at its first member's place.

The test is `crates/deep-gpu-layer/tests/fused_pass_then_a_pass_alone.rs`:

- It failed before the fix: worst 95/255.
- It passes after.

## Reproduce

```bash
scripts/lease cargo build --locked --bin deep-gpu
cp target/debug/deep-gpu /path/to/deep-gpu-after
```

Build the merge base the same way into `/path/to/deep-gpu-before`. Then:

```bash
node docs/evidence/4429/shoot.mjs /path/to/deep-gpu-before /path/to/deep-gpu-after /path/to/work
```

```bash
swiftc -O docs/evidence/4429/compose.swift -o /path/to/compose
```

```bash
/path/to/compose /path/to/work/sheet.json
```

`shoot.mjs` writes `readings.json` and `sheet.json` in the work folder. `compose` draws the frames into `film/` and `chainfilm/`.
