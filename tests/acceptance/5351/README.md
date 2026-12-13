# Acceptance tests for #5351: the live view draws at the rung its degrade ladder picks

Written first, blind, from issue #5351 (Scope, its three acceptance criteria, Proof, Depends on), the two design sections
it links (`docs/canvas-primitives.md`: Meter and degrade ladder, with the budget class table; `docs/technical-design.md`:
Numbers version 0 has to hold) and base commit `5f4657f3b4`, by a job that never saw an implementation. The implementing
agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

What was read at the base: `crates/deep-show/src/watch.rs` (the live answer: `live.frames[]`, `live.after[].rung` and
`.reason`, the meter charged with each document frame's CPU time), `crates/deep-gpu/src/meter.rs` (`Rung` and `Reason`
names, the 30-frame step), `crates/deep-canvas/src/budget.rs` (showpiece: 10 ms GPU, 4 ms CPU), `scripts/pacing.mjs`
(`piece()`, the `ladder-pinned-top` plant), `tests/acceptance/1609/` and `tests/acceptance/5516/` for layout.

## Criteria

IDs are `#5351.` and the first 8 hex digits of the SHA-256 of the checkbox's text, `- [ ] ` dropped, trimmed, whitespace
collapsed. Every test's name starts with `AC<n> #5351.<id>`.

| AC | ID | Criterion, short | Test | Expected base reading | Planted twin |
|---|---|---|---|---|---|
| 1 | `#5351.1e5b14a7` | a costly piece steps down; frames after the step within the class's frame time; the answer names rung and reason | `ac1-steps-down.test.ts` | BLOCKED off macOS; on a reference Mac FAIL: frames carry no `rung` or `cpu_ms` | `ladder_pinned_top` (deep-show scenario plant): never steps, fails this test |
| 2 | `#5351.9c7441dd` | with the ladder pinned to the top, the piece stays at full quality and its frames stay over | `ac2-pinned-top.test.ts` | BLOCKED off macOS; on a reference Mac FAIL: the base reads no `ladder_pinned_top` plant and answers bad input | the base, and a plant that is ignored (frames step below base) |
| 3 | `#5351.193300c9` | #1609's floor lane with this plant fails, naming the late frames | `ac3-floor-lane.test.ts` | BLOCKED off a floor Mac; on a floor Mac FAIL: the base lane answers the showpiece BLOCKED | `ladder-pinned-top` (pacing lane plant) is itself the test's input |

Test titles:

- `AC1 #5351.1e5b14a7 the costly showpiece starts at base over 4 ms, steps down for frame health, and every frame presented at the rung the answer names is within 4 ms`
- `AC2 #5351.9c7441dd planted ladder_pinned_top keeps the showpiece at full quality with its frames over 4 ms well past the 30 frames a free ladder steps after`
- `AC3 #5351.193300c9 pacing.mjs floor with ladder-pinned-top fails the showpiece at full quality, its why naming late frames by number`

## Run them

```sh
npm ci --ignore-scripts
npx tsc -p tests/acceptance/5351/tsconfig.json
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5351 \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

macOS, with the screen unlocked. ac1 and ac2 build `deep-show` once (`scripts/lease cargo build --locked -p deep-show
--bin deep-show` into `$CARGO_TARGET_DIR` or `target/`) and send `deep-show live` one scenario line on stdin, built the
way `scripts/pacing.mjs`'s `piece()` builds it: `benchmarks/canvas/showpiece.json` (class `showpiece`, 1280 × 800) in one
panel, a 60 Hz clock, `live.watch_from: first_frame`, `watch_ms: 20000` and one `after` call (`presented`) at 19 900 ms.
ac3 runs `node scripts/pacing.mjs floor --plant ladder-pinned-top` (the lane takes its mode as its first argument; it
has no `--mode` flag) with its own `HOME`, and lets the lane build what it needs. The suite runs alone (`lane.json`).

Off macOS ac1 and ac2 fail `BLOCKED`; on a Mac that isn't a reference Mac (Mac15,7, Mac15,12, Mac17,10, Mac18,1) they
fail `INCONCLUSIVE` naming the model, since a frame time counts only on a reference Mac. ac3 fails `BLOCKED` on any
machine the lane doesn't take for a floor Mac. None of them passes there.

## Surfaces this job fixed (each a place the implementer may disagree, by a redraft)

1. **The plant.** `deep-show live` reads the scenario's top-level `"planted": "ladder_pinned_top"` (the snake_case form
   of its other plants, such as `arms_each_vsync`) and pins the live view's ladder to its top rung, so it never steps
   down. `scripts/pacing.mjs` keeps its `--plant ladder-pinned-top`; how the lane passes it to the piece is the
   implementer's.
2. **Each presented frame names its rung and its cost.** Every entry of `live.frames[]` carries `rung` (the meter's
   rung name it was drawn at: `base`, `effects_off`, `lod_down`, `internal_scale_down`, `30hz`, `freeze`, `placeholder`,
   or a climb rung above base) and `cpu_ms` (a finite number: the CPU time that frame charged the meter), and may carry
   `gpu_ms` (a number, or null or absent when no GPU time was charged).
3. **The class's frame time** is the showpiece row of the budget class table: a frame is over it when `cpu_ms > 4` or
   `gpu_ms > 10`, and within it otherwise.
4. **Full quality** is the rung `base` or a climb rung above it (`shadows_2x`, `full_res_effects`, `samples_4_moving`,
   `scale_1_moving`); a step down is to one of the six rungs below base.
5. **AC1's readings.** The first frame is at `base`; at least 30 frames at `base` are over the frame time (the design's
   30-frame step); `live.after[0].rung` is a rung below base and `live.after[0].reason` is `frame_health`; the last
   frame's `rung` is the answer's rung; "after the step" is every frame after the last one drawn at another rung, at
   least one, and none of them is over the frame time.
6. **AC2's readings.** Every frame and `live.after[0].rung` are at full quality; after the first 30 frames there is a
   run of at least 30 consecutive frames over the frame time, and the last frame is over it. The reason is not judged.
7. **AC3's readings.** The floor report's one piece whose `name` matches `/showpiece/i` claims `FAIL` at a full-quality
   `rung`, its `late` list is not empty, its `why` matches `/late/i` and holds one of those late frames' `frame` numbers;
   the report claims `FAIL` and the lane exits 1.
8. Every test in ac1 and ac2 needs more than 60 frames in the watch.

## Ambiguities this job resolved

1. **"Pinned to the top rung"**: read as a ladder that never leaves full quality; whether it sits at `base` or a climb
   rung is not judged, since the costly piece has no headroom to climb.
2. **"Its frames stay over"**: judged as a run of 30 consecutive frames over after the first 30, the count that would
   step a free ladder, and the last frame over; a single frame under is not a failure.
3. **One run a test**, not five: the criteria judge each presented frame's charge against the class's cap, not a timing
   budget's p50, and the issue's Proof asks for one piece's frames with and without the plant.
4. **The brief's `--mode floor`**: the base lane takes `floor` as its first argument and rejects `--mode`, so the test
   passes it that way.
