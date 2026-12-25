# #6000 AC6, redrafted: two framing scenes that pass until something counts the held box

A blind redraft of one criterion of #6000, written from the issue, the design and the base commit `708434bda8` only. No
program that builds #6000 was read or run. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute
goes to another blind redraft.

It replaces `tests/acceptance/6000/ac6-framing.test.ts`, whole, and uses no file of that folder.

## Criterion

| AC | ID | Criterion | Test |
|---|---|---|---|
| AC6 | `#6000.3543067c` | A kept item wholly behind the box reads an occluded share of 0 through its camera, and that camera 0.25 m from the wall passes its clearance with the box reaching past it. A planted check that counts held items fails both, naming the box | `ac6-framing.test.ts` |

1. **No box held:** both scenes read PASS, the crate's occluded share is 0, and the wall is listed at 0.25 m. If this
   fails, the scene is to blame and not the held box.
2. **The box held:** the same two scenes read the same.
3. **`framing_counts_held_items`:** both rows read FAIL. The share names `held_box` as what hides the crate, and the
   clearance is measured to `held_box`.

Twin: `framing_counts_held_items` (`twins.json`), the scenario's `planted` field of `deep-show run`: `camera.framing`
counts held items, at their world pose, as occluders and as solids its clearance measures to.

## The dispute

The first draft's second scene read FAIL with or without the held box, as the job that ran it reported. By the sums below,
its crate reached 90.7 px over the frame's center, where the safe frame less its margin ends at 88.3 px. By the same sums
the first scene had this fault too, its crate reaching 100.9 px under the center; that test read only the share, so it
never showed. Here both rows must read PASS.

## The scenes, by arithmetic

One camera for both: eye at [0, 1, 0], level, looking along −Z, 70° across a 320 × 240 frame, so 1 m at 1 m is 228.5 px.
The safe frame is the frame less 24 px a side, 272 × 192 px. The margin is 0.04 of its shorter side, 7.7 px, as the base
reads it. A kept item must then stay within 128.3 px of the center across and 88.3 px up or down, and span 0.2 to 0.9 of
192 px. The same sums give the first draft's readings: FAIL at a crate height of 1.75 m with a pull-back of 0.16 m, and
PASS at 1.6, 1.5 and 1.4 m.

| Kept crate, from the eye | Across | Up (+) and down (−) | Room to spare | Fill |
|---|---|---|---|---|
| Behind the box: 0.36 × 0.38 × 0.2 m at [0, −0.44, −2] | ±21.6 px | −75.8 to −27.2 px | 12.6 px | 0.25 |
| Over the wall: 1 m a side at [0, 0.6, −4] | ±32.6 px | 5.1 to 71.8 px | 16.5 px | 0.35 |

- **The held box** is 0.1 × 0.1 × 0.6 m at [0, −0.1, −0.25], so it reaches 0.55 m ahead and is 0.05 m from the eye. Its
  `held.fov` is the camera's 70°, so it stands in front of the crate both as drawn and as placed.
- **The first crate** is wholly behind it: all 2,646 points tried on its surface are, and still are with the box 5 mm
  smaller on every side.
- **The wall** is 2 × 1 × 0.1 m, its near face 0.25 m ahead and its top level with the eye. The box reaches 0.2 m past its
  far face. The second crate is wholly above the eye, so neither the wall nor the box hides any of it.

## Run it

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/6000-redraft-ac6 \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/6000-redraft-ac6/tsconfig.json
```

**What never ran.** None of the three tests, on any program. The sums above, and the judging functions on made-up rows,
ran in plain Node. At the base commit the first two tests may pass: the base knows no `held` and places the box by the
world's origin, 1.1 m under the eye. The third fails there, since the base has no such planted check.
