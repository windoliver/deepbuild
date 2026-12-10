# Blind redraft of #3395's AC4 and AC7

Written blind from issue #3395 (its body; it has no comments), the design sections it links and the base commit
`2a80f9215503` (`2a80f9215503b7f0f1b6c4f3b46b7c67e44e67bd`), with no implementation of #3395 anywhere to read and no
other draft of these tests read. It redrafts two criteria only, AC4 and AC7; neither names a planted program, so there is
none. The implementing agent doesn't edit these files (AGENTS.md, Proof).

## What was read

- `gh issue view 3395 --repo windoliver/deepbuild`; `node scripts/design-section.mjs --issue 3395` (Material; Material:
  texture maps).
- #3257's blind suite, `tests/acceptance/3257/` (README, `helpers.ts`, `chains.ts`, `ac3-drawn.test.ts`,
  `ac7-budget.test.ts`), whose fence, square, camera, mask material, draw call and frame reader these tests import, and
  `tests/acceptance/1634/helpers.ts` (`runGpu`, `sessionDoc`, `view3dCall`, `framesOf`, `timedFiles`).
- For surfaces only: `tests/acceptance/1381/ac6-budget.test.ts` and `helpers.ts` (per-frame `gpu_ms` with
  `timings: true`, a channel that changes the scene every frame), `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`,
  `idleMark`, `idleSince`, `references`), `scripts/lanes.mjs` and `scripts/lanes-lists.mjs` (`lane.json`),
  `scripts/throttle.mjs` and `scripts/lease`, and `tests/acceptance/4378-redraft-ac4-timing/` (a timed grant taken from
  inside a test).

## Criteria to tests

IDs are `#3395.` and the first 8 hex digits of SHA-256 of each checkbox's text, trimmed, whitespace collapsed, its
leading `- [ ] ` dropped.

| ID | File | Test | What it asserts |
|---|---|---|---|
| AC4 `#3395.aaac5cfc` | `ac4-near.test.ts` | `AC4 #3395.aaac5cfc at 256 px across and nearer, to 1,024 px, …` | #3257's fence square head-on at the 33 distances 256 × 2^(k ÷ 16) px across, k from 0 to 32: this checkout's `final` and `ids` are the merge base's byte for byte, and the fence is drawn at each; then at 90 px across, farther than 256, the IDs are not the merge base's |
| AC4 `#3395.aaac5cfc` | `ac4-near.test.ts` | `AC4 #3395.aaac5cfc #3257's acceptance suite, unchanged, passes …` | At 90 px the IDs are not the merge base's; `tests/acceptance/3257/`'s `.ts` files are the merge base's byte for byte; #3257's suite, run here, passes every test it passes at the merge base (`PASSING_AT_BASE`, read from the run in `BASE-FAILURE.txt`) |
| AC7 `#3395.35011c5a` | `ac7-budget.test.ts` | `AC7 #3395.35011c5a 1,000 mask cards at 1080p take under 1.1 times …` | `scripts/lanes.mjs` lists the file in `timed`; the 1,000 mask cards' IDs at frame 0 are not the merge base's; then, on a reference Mac, release builds of both, five runs after a warm-up under a timed grant: the mask cards' p95 GPU time under 1.1 times the merge base's and the cards with no mask map under 1.05, judged by `judgeLimit` with each run's idle cores |

## Run them

```sh
npm ci --ignore-scripts
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/3395-redraft-a \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
npx tsc --noEmit -p tests/acceptance/3395-redraft-a
```

Both files build this checkout's debug `deep-gpu` and the merge base's through `scripts/lease`. The merge base is the
base commit above, pinned: `git archive` with every `GIT_*` variable removed, into
`<target>/acceptance-3395-base/src-2a80f9215503/`, built in `<target>/acceptance-3395-base/target/` (debug, and release
for AC7), where `<target>` is `CARGO_TARGET_DIR` or the checkout's `target/`. A checkout whose folder already holds those
builds rebuilds nothing. That tree sits under the checkout, so cargo also reads the checkout's `.cargo/config.toml`: a
`[patch]` added there after the base that its `Cargo.lock` doesn't hold stops the `--locked` build, as it stops #3257's
own pinned base today (`BASE-FAILURE.txt`). The drawn checks need macOS's Metal device and fail INCONCLUSIVE elsewhere. AC7 times only on a
machine of `judgeLimit`'s reference list, and anything but PASS is INCONCLUSIVE, never a pass.

## Surfaces and readings chosen here (mine, beyond the owner's brief)

1. **"The frame and the IDs"** are `view3d`'s `final` and `ids` targets, compared by the SHA-256 that names each file. The
   square is #3257's (`squareDoc`'s parts: `slab@1` 2 m, unlit `mask` over the fence at the default cutoff), in a
   1,024 × 1,024 frame at a 90° field of view, so it spans 1,024 ÷ d px at d m and fits the frame at 1,024 px.
   "256 px and nearer, to 1,024 px" is read at 33 distances a sixteenth of an octave apart, as AC1 spaces its 65.
2. **A check that the change is there.** AC4 holds at the merge base by itself, so each AC4 test also asks that at 90 px
   across, where AC1's spread must act, the IDs are not the merge base's. Without the spread both tests fail there.
3. **"#3257's acceptance suite passes unchanged"**: every `.ts` file under `tests/acceptance/3257/` (node_modules
   aside), its tests and helpers, is the merge base's byte for byte, none gone and none new, and `vitest run --root tests/acceptance/3257 --reporter=json`, run from the test, passes
   each test, by title, that passed at the merge base on this machine. That list is `PASSING_AT_BASE` in
   `ac4-near.test.ts`, read from #3257's run at the base recorded in `BASE-FAILURE.txt`: its AC2 and AC4 tests. The rest
   don't pass there: AC1's test and AC5's first fail building #3257's own pinned merge base `b41a1b521` (its tree sits
   under this checkout's `target/`, so this checkout's `.cargo/config.toml` patches `mikktspace` into it and
   `cargo build --locked` can't update its lock), AC6's wasm test finds no `crates/deep-player/web/dist/full/
   player_bg.wasm` in the tree, and AC3, AC5's second, AC6's Linux test, AC7 and AC8 are INCONCLUSIVE (#1634's gates
   give `judgeLimit` no idle cores; no Linux host is named).
4. **The 1,000 mask cards**: 25 rows 6 to 102 m away, 4 m apart, of 40 cards each across 90% of the view's width, each
   #3257's 2 m square facing the camera, a row's cards 2 cm apart in depth; the fence map in the unlit `mask` material
   at its default cutoff; 1,920 × 1,080 at a 60° field of view. A channel moves the camera from z 0 to −2 m over the
   120 frames at 60 fps, so every frame is drawn and has a `gpu_ms` above 0.
5. **"A scene with no `mask` map"**: the same cards and camera, every other card an unlit `opaque` material sampling the
   same map and the rest an unlit `mask` material with no map.
6. **"The GPU time at p95"**: the nearest-rank p95 of the 120 frames' `gpu_ms` in one `deep-gpu run` (`timings: true`,
   nothing captured); a run's reading is this checkout's p95 over the merge base's, both scenes in one process a side,
   the sides' order alternating run to run; one warm-up run, then five. **"No longer"** is a limit of 1.05, the lane's
   own 5% margin, as #3257's suite read it.
7. **Where it is timed**: `measure.ts` runs the six runs under `node scripts/throttle.mjs timed --wait 60`, started by
   the test, and reports each run's ratios, `idleSince(idleMark())` over the run, the load and the fingerprint, which
   `judgeLimit` judges. Before the release builds the test asks only that the machine is on `judgeLimit`'s reference
   list (model, chip, memory); power, Low Power Mode, heat and idle cores are judged per run.
8. **What is timed holds the spread**: the mask cards' IDs at frame 0 are not the merge base's, drawn by both debug builds.
