# Blind redraft of #3395's AC4 and AC7 (3395-redraft-b)

Written blind from issue #3395 (body; it has no comments), the design sections it links and the base commit
`2a80f9215503b7f0f1b6c4f3b46b7c67e44e67bd`, by a job that saw no implementation of #3395 and no other draft of these
tests. The implementing agent doesn't edit these files (AGENTS.md, Proof). Neither criterion names a planted program, so
there is none.

## What was read

- `gh issue view 3395 --repo windoliver/deepbuild` and `node scripts/design-section.mjs --issue 3395`: Material, and
  Material: texture maps.
- The owner's surface brief for this redraft.
- At the base, for surfaces only: AGENTS.md; `tests/acceptance/3257/` (README, `helpers.ts`, `chains.ts`,
  `ac3-drawn.test.ts`, `ac7-budget.test.ts`, `ac8-taste.test.ts`, `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`);
  `tests/acceptance/1634/helpers.ts` and `reference.ts`'s `orbitEye`; `tests/acceptance/1381/ac6-budget.test.ts` and
  `helpers.ts`; `tests/acceptance/2888/ac5-castle-timing.test.ts` (how `idleMark` is passed); `scripts/benchmark.mjs`
  (`judgeLimit`, `fingerprint`, `idleMark`, `idleSince`); `scripts/lanes.mjs` and `scripts/lanes-lists.mjs` (how a
  `lane.json` feeds `timed`); `crates/deep-canvas-scene3d/src/frames.rs` (the camera fields a channel keys).

## Criteria to tests

IDs are `#3395.` and the first 8 hex digits of SHA-256 of each checkbox's text, trimmed, whitespace collapsed, the
leading `- [ ] ` dropped. AC numbers are the checkbox's place in the issue.

| ID | Criterion | File | Tests |
|---|---|---|---|
| AC4 `#3395.aaac5cfc` | At 256 px across and nearer, to 1,024 px, the frame and the IDs are the merge base's byte for byte, and #3257's acceptance suite passes unchanged on every criterion it passes today | `ac4-near.test.ts` | `AC4 #3395.aaac5cfc at 33 distances from 256 to 1,024 px across, …`: #3257's fence square head-on at 256 × 2^(k ÷ 16) px, k from 0 to 32, drawn by this checkout and by the merge base; each `final` and `ids` file's SHA-256 equal. `AC4 #3395.aaac5cfc #3257's acceptance suite is the merge base's unchanged and passes here …`: `tests/acceptance/3257` equals the merge base's (no file changed or added); its whole suite run in this checkout and in the merge base's tree; every #3257 criterion whose tests all pass on the merge base passes here, and each of its eight criteria ran a test on both sides |
| AC7 `#3395.35011c5a` | Budget, on the reference Mac in the local preflight, compared with the merge base: 1,000 mask cards at 1080p take under 1.1 times the GPU time at p95, drafted, and a scene with no `mask` map takes no longer | `ac7-budget.test.ts` (timed) | `AC7 #3395.35011c5a 1,000 mask cards at 1080p take under 1.1 times …`: listed in `timed`; then, where `judgeLimit` can judge a timing, release builds of both, one warm-up run and five runs, each the two binaries in turn (order alternating) drawing the 1,000 cards as `mask` and as `opaque`, 240 frames each with `timings: true`; a run's reading is this checkout's p95 `gpu_ms` over the merge base's; judged by `judgeLimit` with each run's `idle` against 1.1 (mask) and 1.05 (no mask map). FAIL fails, anything but PASS is INCONCLUSIVE |

## Run them

```sh
npm ci --ignore-scripts
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/3395-redraft-b \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
npx tsc --noEmit -p tests/acceptance/3395-redraft-b
```

- Each file builds this checkout's debug `deep-gpu` (#1634's `useGpu`) and the merge base's (`useBase` here): the
  base commit is pinned, exported with `git archive` with every `GIT_*` variable removed into
  `<target>/acceptance-3395-base/src-2a80f9215503/` and built in `<target>/acceptance-3395-base/target/`. AC7 builds
  both for release only where a timing can be judged.
- `ac4-near`'s second test runs #3257's suite twice: in this checkout first (which exports and builds #3257's own pin
  into `<target>/acceptance-3257-base/`), then in the merge base's tree with `CARGO_TARGET_DIR` at the merge base's
  target folder. So the merge base's tree can run it, the test links `node_modules` into it and links its target's
  `acceptance-3257-base` to this checkout's.
- Macs only (`requireMetal`): the frames are drawn on Metal. AC7 is `INCONCLUSIVE:` wherever `judgeLimit` can't judge a
  timing (off the reference Macs, Low Power Mode, the thermal state, under one core idle), never passing.

## Readings and surfaces that are this job's (not the brief's)

- **The minified witness (mine).** Both criteria compare this checkout with its merge base, which on the merge base
  itself compares nothing and passes. So each test first draws #3257's fence square at 256 × 2^(−24 ÷ 16) ≈ 90.5 px
  across, a distance between octaves where the issue reads about 11% kept on the merge base, and requires this
  checkout's `ids` (AC4) or the 1,000 mask cards' first `final` frame (AC7) to differ from the merge base's: the change
  must be present where it acts, and AC7's scene must exercise it. On the merge base this fails, naming it.
- **"256 px across and nearer, to 1,024 px"**: #3257's fence square, head-on, in #3257's 512 px frame (focal length
  256 px) at 512 ÷ px m, at 33 distances a sixteenth of an octave apart (AC1's step); past 512 px the frame shows the
  square's middle. "The frame" is the `final` target, "the IDs" the `ids` target, compared by the SHA-256 that names each
  file.
- **"Passes today"** is per criterion: a #3257 criterion passes when every test whose title starts with its
  `AC<n> #3257.<id>` passed in vitest's JSON report; "today" is the merge base's tree run now, on this machine. Tests that
  read INCONCLUSIVE fail, so they don't pass today. "Unchanged" is `git diff BASE -- tests/acceptance/3257` empty and no
  untracked file there.
- **The cards (mine)**: 1,000 `slab@1` cards 1 m square, 2 mm thick, `uv0` planar along z over 1 m, sharing one unlit
  white `material@1` over #3257's fence map at the default cutoff; ten layers 4 m apart of 10 × 10 cards 1.5 m by
  0.9 m apart, odd layers shifted by half a step. The camera is an orbit camera@1 (fov 60, target (0, 0, −18), azimuth
  and elevation 0) whose `distance` a channel keys from 30 to 26 m over 240 frames at 60 fps
  (`items/cam/params/orbit/distance`), so every frame changes and is drawn; cards span about 35 to 210 px, minified.
  Black sky, #1634's plain look, 1920 × 1080, budget class `work_product`.
- **"A scene with no `mask` map" (mine)**: the same 1,000 cards with the same map, `alpha_mode: opaque`. **"No
  longer"**: under 1.05 times the merge base's p95, the lane's own 5% noise margin, as #3257's suite read it.
- **"GPU time at p95"**: the nearest-rank p95 of a side's 240 per-frame `gpu_ms`; every frame must report a time above
  0. A run's `idle` is `idleSince(idleMark())` over the run, its load the one-minute load average at its start and end;
  power is passed as mains, as #1634's helpers pass it. The gate before the release builds reads `idle` over one second.
- **Vitest's JSON reporter** (`--reporter=json --outputFile=…`) and its `testResults[].assertionResults[]` with
  `title`, `status` and `failureMessages` read the inner runs; `VITEST*` and `GIT_*` variables are removed from them.
