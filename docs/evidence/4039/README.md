# #4039 evidence: filtered physics rollback checkpoints

Two sources, both from this branch's real components. Captions sit in strips outside the frames.

## The strike, rolled back (criteria 2 and 4)

`strike-rollback.mp4` and `strike-rollback-steps.png` show the blind suite's 4,000-body yard world (`yardWorld()` in `tests/acceptance/4039/fixtures.ts`), cropped to the plate (blue) and the 30 wall cubes. Grey means asleep and orange means awake.

- **Left:** the on-time run.
- **Middle:** this PR's recorder. The match runs to step 610, rolls back 8 steps to 603, and re-steps.
- **Right:** the planted recorder that skips sleep-to-awake (`skips_wake`), run the same way.

Each panel is posed from the real `Recorder` and Rapier world at that step. `poses.rs` is a temporary in-crate test that writes every step's poses and state hash. It ran at `ed794ec3de` and is not part of the crate. `render.py` draws the boxes from those poses: flat-shaded, painter's order, 560 × 400 per panel. The canvas renderer is not used, because the world simulates itself there and so can't show a rollback.

The plate is launched at step 602 and reaches the cubes between steps 607 and 608. `poses-summary.json` holds every frame's hash and awake counts:

- **On time:** cubes awake are 0 through step 607 and 30 from step 608.
- **This PR:** all 73 frames, the restore included, hash the same as the on-time run at the same step. Restored at 603, the state hashes `ccf7ba93fbc3b744`, the on-time pre-impact state, with all 30 cubes asleep. 201 bodies are awake there: the 200 spinners and the launched plate.
- **Planted:** restored at 603, all 30 cubes are awake, and the hash differs (`ca7ae3125da22c81`). Steps 604 to 607 differ too. From 608 on, the real strike wakes the cubes anyway and the hashes agree again. That is why criterion 4 judges the state right after the restore.

## The match through `deep-show run` (criteria 1 and 2)

`data.test.ts` plays the blind suite's matches through `deep-show run` with the suite's own `playMatch`:

- 600 quiet steps, filtered and with `ring: "full"`;
- the strike match on time, and with player 2's entry held past step 610.

It writes `data.json`; `chart.py` draws `checkpoints.png` from it.

- **Steady steps 300–599:** each filtered checkpoint is at most 4.3% of the full-world snapshot (about 126 KB against 2.93 MB). Every row records 200 active bodies and 0 changes.
- **Steps 0–33:** the saves are large. The first save is whole, and all 2,000 dynamic bodies are awake until they fall asleep.
- **Save time:** this run read a p95 of 0.285 ms at a 1-minute load of 17.06 on 18 cores. That is over the 0.15 ms line. The blind AC1 run alone read 0.117 ms at load 6.14.
- **Strike match:** one rollback. The state restored at step 603 hashes `27cec80f03771666`, the on-time run's hash at step 602 (the pre-impact state). Its awake list is the 200 spinners and the plate. All 97 later hashes equal the on-time run's.

## Rerun

```sh
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs build --wait 120 -- sh scripts/lease node node_modules/vitest/vitest.mjs run --root docs/evidence/4039
python3 docs/evidence/4039/chart.py docs/evidence/4039/data.json checkpoints.png
```

For the strike frames:

1. Copy `poses.rs` to `crates/deep-physics-rapier/src/evidence4039.rs` and declare it as a `#[cfg(test)]` module in `lib.rs`.
2. Write the yard world to a file: `yardWorld()` as JSON.
3. Run `YARD=<world.json> OUT=<poses.json> cargo test -p deep-physics-rapier --lib evidence_4039 -- --ignored`.
4. Run `python3 render.py <poses.json> <frames dir>` (Pillow and numpy).
5. Encode the frames with ffmpeg.
