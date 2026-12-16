# #460 acceptance tests, part C: the pass trail and the lost device

Blind acceptance tests for issue #460 ("The perceptual oracle: the blank guard, passes before the frame, FLIP with its
guards, and the cross lane"), criteria AC11 to AC15, written from the issue, the design and the base commit
`850a2d2bf1` by a job that saw no implementation. Parts A (`tests/acceptance/460/`) and B
(`tests/acceptance/460-oracle/`) hold the other criteria. The implementing agent doesn't edit these files; a dispute
goes to a blind redraft (AGENTS.md, Proof).

## What was read

- Issue #460: its scope bullets on the pass trail, the golden's trail, "the trail changes no pixel" and the lost
  device, and criteria AC11 to AC15.
- `node scripts/design-section.mjs --issue 460`: How we know version 0 works (The canvas parity suite and the
  paragraphs after it) and canvas primitives' Determinism (`pixel_hash`, canonical renders on one machine).
- The owner's surface brief for part C (the binary, a frame's `passes`, `view3d`'s `trail`, `decide` and `golden`
  with a `view3d` and the kept `<store>/<fixture>.trail.json`, the `test_adapter` call and its issue, the five planted
  programs, the budget).
- For surfaces only, at the base: `tests/acceptance/422/` (README, `helpers.ts`: `runGpu`, `castle()`, the castle's
  four sampled times), `crates/deep-gpu-layer/src/golden.rs` (`golden`, `decide`, the canonical render, the `hash`
  oracle, the fingerprint), `tests/acceptance/2888/ac5-castle-timing.test.ts` and `tests/acceptance/2704/frames.ts`
  (`mainBin`, the GPU lease), `tests/acceptance/2033/helpers.ts` (`notReference`) and `scripts/benchmark.mjs`
  (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`). Their helpers are imported read only.

## Criteria to tests

| ID | Criterion (short) | File | Tests | Planted |
|---|---|---|---|---|
| AC11 #460.be51253d | Blessing the castle golden writes a trail, one row per pass submitted; drawing again reproduces every hash; a trail skipping the cascades fails naming the pass | `trail-bless.test.ts` | 2 | `trail_skips_cascades` |
| AC12 #460.47793fb1 | A doubled bias in the second cascade names that pass first, the lighting pass and after as following; a tone map change names the tone map, earlier rows equal | `first-differs.test.ts` | 2 | `shadow_bias_doubled_cascade_2`, `tone_map_changed` |
| AC13 #460.8a102eb2 | The castle's frame hash is equal with the trail on and off at four sampled times; a resampling readback differs and fails | `pixel-hash.test.ts` | 2 | `trail_readback_resamples` |
| AC14 #460.2702f74a | A device lost during pass 9 of 14 names pass 8 last complete and pass 9 in flight; a reporter naming the last encoded names pass 14 and fails | `lost-device.test.ts` | 2 | `reports_last_encoded` |
| AC15 #460.548aed3e | Trail off adds nothing against the merge base; trail on, the castle's 1080p frame and trail under 2 s | `budget.test.ts` | 2 | none named |

How each reads its criterion:

- **AC11.** One `deep-gpu run` blesses the castle (`decide` via you with a `view3d` of the castle as #422 draws it)
  into a fresh store, then draws the same view again as a canonical render (one frame, frame 0, `final`, the look's
  history off, as `golden.rs` draws a golden's snapshot at the base) with `trail: true`. The kept trail's rows must
  name exactly the frame's `passes`, in order, each with at least one hex hash of what it wrote; the frame must submit
  the three cascades, `scene3d.geometry` and `scene3d.output`; the kept file names the fixture and the golden's
  fingerprint; and the redrawn trail must match every kept row's reads and writes. The planted program runs the same
  check, which must fail naming `scene3d.cascade.0`, `.1` and `.2`.
- **AC12.** The shipped program blesses the castle; the planted program then runs `golden` with the same `view3d` and
  `oracle: "hash"`, so any changed pixel fails the comparison. The reply must be FAIL with `trail.rows` naming the kept
  trail's passes in order, `trail.first_differs` the named pass, a reason starting `first_differs: <pass>`, every row
  before it equal and `following` exactly the later rows that differ. For the doubled bias, `following` must be the
  lighting pass and every pass after it, the criterion's words.
- **AC13.** The castle drawn as #422's AC1 draws it (its own size, 30 fps, captured at the four quarter-turns of its
  orbit) in two processes, trail off and trail on; each sampled frame's `pixel_hash` must be equal, and each trail-on
  frame must carry trail rows. The planted program's two draws must differ at one sampled time or more.
- **AC14.** `{call: "test_adapter", passes: 14, lose_during: 9}`: the reply's `passes` are `test.pass.1` …
  `test.pass.14` and its one issue is `device_lost` with a numeric `frame`, a `what`, `last_complete` `test.pass.8` and
  `in_flight` `test.pass.9`. The planted reporter's issue must fail that check naming `test.pass.14`.
- **AC15.** Trail off: the castle at 1920 × 1080, 40 frames with `timings`, the p50 of the last 30 frames' `gpu_ms`,
  five rounds alternated with the merge base's deep-gpu after a warm-up each, judged by `judgeLimit` against the merge
  base's median, as #2888's AC5. The test first draws one trail-on frame, so a build with no trail can't pass it.
  Trail on: five runs after a warm-up, each one `deep-gpu run` holding one `view3d` of the castle at 1920 × 1080 with
  `trail: true`; its wall time and the frame's `trail_ms` are each judged by `judgeLimit` against 2,000 ms. Both
  tests hold the machine's GPU lease. A loaded machine, a machine off the reference Macs or a lease held by another
  job reads INCONCLUSIVE (a skip that logs the readings, the load averages and the idle cores), never PASS or FAIL.

Off macOS every test skips as INCONCLUSIVE; off a reference Mac the AC15 tests do. On a software adapter `decide` is
refused and `golden` answers BLOCKED, so those tests fail, never pass.

## How to run

From the checkout root, after `npm ci`, with this tree's own `CARGO_TARGET_DIR`:

```
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/460-trail \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

Each file builds deep-gpu with `scripts/lease cargo build --locked --bin deep-gpu`; `budget.test.ts` also builds the
merge base's deep-gpu through #2704's `mainBin`.

## Surfaces this suite chose beyond the brief (mine)

- The redraw in AC11 is a `view3d` call this suite makes canonical itself: `frames: 1`, `capture: [0]`,
  `targets: ["final"]`, `look.history: {mode: "none"}`, the base's `golden.rs` canonical render.
- AC12 asks `golden` for `oracle: "hash"`, so a changed pixel always fails the comparison that triggers the trail.
- `trail.rows[].equal` is read as a boolean; an issue's `frame` as a number and `what` as a string.
- AC13 reads `pixel_hash` from every frame row, as the base's `view3d` reports it, and runs trail off and on in two
  processes.
- AC15's "call's wall time" is the wall time of a `deep-gpu run` process holding that one call, start-up included:
  the conservative reading, since the reply carries no time of its own call.
- AC15's trail-on budget is judged by the perf lane's five-run rule (`judgeLimit`), like the trail-off one.
