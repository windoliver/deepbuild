# Acceptance tests for #3931: a battery drop climbs back on a still view once the battery recovers

Written first, from issue #3931 (its one acceptance criterion and its fix direction), the design section it links and
the base commit `f3a568730` ("Merge pull request #4054 …"), by a job that never saw an implementation. The worktree
was checked out at `0286b5cab`, a merge on top of `f3a568730` that touches neither `crates/deep-gpu` nor
`crates/deep-gpu-layer`, so the base run below is the base's ladder. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #3931: a step-down for `Battery` is held under the same view-change gate as a `FrameHealth` drop, so a still
  view stays degraded after the battery recovers; the fix climbs back after a `Battery` drop once the battery or power
  is back to normal, without a view change, and keeps the view-change requirement for `FrameHealth` drops.
- `docs/canvas-primitives.md`, "Meter and degrade ladder": "hysteresis: down after 30 frames, up after 120"; "Each
  rung records why it holds (initial, headroom, frame health, battery or you)"; "On battery below 30% the ladder stops
  climbing and steps down one rung, and a rung dropped for frame health isn't climbed again until the view changes or
  you raise it"; "a test steps it frame by frame on the virtual clock".
- At the base: `crates/deep-gpu/src/meter.rs` (`Ladder::frame`, `health_step`, `climbs`, `view_changed`, `battery`,
  `LOW_BATTERY` 30, `UP_AFTER` 120, the `Planted` ladders); `crates/deep-gpu-layer/src/live.rs` (the `live` call, its
  `stub_meter` and `stub_battery` in the `test-meter` build, `camera` events, the order in which a frame's charges,
  view changes and battery readings reach the ladder); `crates/deep-gpu-layer/src/main.rs` (the `--planted` table).
- The suites `tests/acceptance/379` (`reasons.test.ts` drives `stub_battery`, `{frame, percent, state: "discharging"
  | "charging"}`), `tests/acceptance/425` (`hold.test.ts`, the frame-health hold on a still view; its helpers and the
  still showpiece document, copied here since suites don't import each other) and `tests/acceptance/1413`.

## The scenario

One session `s` of a still showpiece (budget class showpiece: 10 ms GPU a frame; a channel slides one box, the camera
never moves unless a `camera` event says so) on `deep-gpu run --backend noop`, the `test-meter` build, the virtual
clock at 60 fps. The stub meter charges 7 ms a frame: under the 10 ms limit, so every frame is clean, and over half of
it, so the view never climbs above base for headroom and the only changes are the ones under test.

- Battery: readings at 80% discharging from frame 1, 25% discharging at frame 60 (below 30%: one rung down, base →
  effects_off, reason battery), then at frame 200 either 80% discharging (healthy) or 25% charging (on mains). With no
  view change, it climbs effects_off → base, reason headroom, after the 120-frame clean run: at frame 319 to 321
  (counted from the reading's frame or the one after it), never before. 360 frames.
- Frame health: 7 ms for frames 1–100, 12 ms for 101–130, 7 ms after; the battery at 80% discharging, then 80%
  charging at frame 250 (plugged in). It steps base → effects_off for frame health at frame 130, holds effects_off with
  its view unchanged through the mains reading, and climbs back to base, reason headroom, at frame 569 to 571, 120
  clean frames after a camera move at frame 450. 600 frames.

## Criteria to tests

The criterion ID is the first 8 hex digits of SHA-256 of the criterion's text (trimmed, whitespace collapsed, the
leading `- [ ] ` dropped).

| ID | Criterion | Test (`climb.test.ts`) | Wrong program it fails on |
| --- | --- | --- | --- |
| `#3931.530b8f9d` | On a still view stepped down for low battery (`Battery`), returning to mains/healthy battery climbs the ladder back up after the required clean run without requiring a view change, while a `FrameHealth` drop still waits for a view change. | `AC1 #3931.530b8f9d a still view stepped down for a 25% discharging battery climbs back to base 120 clean frames after the battery reads 80% or the Mac is on mains, with no view change`: both runs' changes are exactly battery at 60 and headroom at 319–321, effects_off drawn between, base after | The base: it never climbs back (BASE-FAILURE.txt) |
| | | `AC1 #3931.530b8f9d a still view stepped down for frame health stays down through a mains reading until the camera moves, then climbs back 120 clean frames later`: changes exactly frame health at 130 and headroom at 569–571, effects_off drawn until the climb takes effect, base after | `AC1 #3931.530b8f9d a ladder that climbs a frame-health drop again without a view change fails, naming the climb`: `--planted reclimbs_without_view_change` climbs at 250 and the check names it "with its view unchanged" |

## Assumed surfaces

None new. The `live` call, `stub_meter`, `stub_battery` (`"discharging" | "charging"`), `camera` events, the reply's
`frames[].views[].rung` and `changes[]` with `frame`, `from`, `to`, `reason` and `effective`, the `test-meter` build and
`--planted reclimbs_without_view_change` are all on the base (#379, #425).

## Run them

The file builds `deep-gpu` with `--features test-meter` into this checkout's `target/` and copies it out, so the folder
runs alone (`lane.json`).

```sh
npm ci                          # once, if node_modules is missing
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node node_modules/vitest/vitest.mjs run --root tests/acceptance/3931 --no-file-parallelism --testTimeout=600000 climb.test.ts
node node_modules/typescript/bin/tsc -p tests/acceptance/3931/tsconfig.json
```
