# Blind redraft of #537's fourth criterion for #4609: tanks with posed parts, and their GPU time judged by idle cores

Criterion `#537.3f91633c`:

> In 1,000 tanks of hull, turret and barrel whose logic writes turret yaw and barrel pitch, every barrel tip lies within
> 1e-4 m of an f64 reference at 20 sampled steps, whether seeked or played; a step that turns one turret uploads one
> slot; 2,000 units with 3 parts stay within the showpiece class's 10 ms of GPU at 1080p; and a planted pose applied in
> world space instead of the parent's fails, naming the unit

This folder is a blind redraft (design: Dogfooding). It was written from issue #537's body, #4609's body (the rule a
timing run follows: a run is loaded by the cores the machine left idle over it, never by the one-minute load), the
criterion and the base export, with this issue's own test folders removed. No other draft of these tests was read. The
implementing agent doesn't edit these files (AGENTS.md, Proof).

## What was read

- AGENTS.md, GLOSSARY.md; `docs/technical-design.md`: How we know version 0 works, Wrong programs, Dogfooding, Numbers
  version 0 has to hold (the showpiece class); `docs/parallel-proof.md` section 3 (its table) and 12a;
  `docs/canvas-primitives.md`: Instance `instance@1`, its logic columns, the budget classes table (showpiece: 10 ms).
- `tests/acceptance/1832/README.md` (the line-twin form).
- `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `references`, `idleMark`, `idleSince`) and
  `scripts/loads-lint.mjs` (a call gives `loads` and `idle`).
- For surfaces only: `crates/deep-canvas-scene3d/src/slots.rs` (`parts`, the `turret`/`barrel` default, `reading`'s
  `elements` and `nodes/<node>`, the planted `part_pose_in_world_space`), `gltf.rs` (`rig`), `scene.rs` (`local_of`,
  R = Rz·Ry·Rx in degrees; a fed instancer's placing); `crates/deep-gpu-layer/src/fed.rs`, `view3d.rs`,
  `view3d/parse.rs`, `view3d/history.rs` (`from`, `frames`, `seeks`, `evaluate`, `counts`, `timings`, `assets`, a frame's
  `values`, `element_uploads` and `gpu_ms`), `main.rs` (`--planted`); `crates/deep-scene3d-render/src/module.rs` and
  `set.rs` (`element_uploads`: a fed instancer's uploaded slots); `crates/deep-logic/src/piece.rs` (array types and
  sizes, the write region on 8-byte boundaries).
- Other suites for conventions only, nothing imported: `484/helpers.ts` (the look and the session document),
  `2760-redraft-ac8/helpers.ts` (driving `deep-gpu run`), `538-redraft-ac8/`, `1830-redraft-4609/`, `311-redraft-4609/`,
  `304-redraft-2956/` (a line twin of `scripts/benchmark.mjs`), `425/helpers.ts` (a JSON glTF with an inline buffer).

## Run

```sh
npm ci                     # once, if node_modules is missing
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/537-redraft-4688 --testTimeout=1200000
node node_modules/typescript/bin/tsc -p tests/acceptance/537-redraft-4688/tsconfig.json
```

`beforeAll` builds `cargo build --locked --bin deep-gpu` (the debug build, honoring `CARGO_TARGET_DIR`) and copies the
binary to a temporary folder. Every other process is that binary (`deep-gpu run`, one scenario on stdin, one answer
line), each waited for under a timeout, none stopped by name or port; `fingerprint` runs `sysctl`, `pmset`, `osascript`
and `sw_vers`. Files are written to a temporary folder and deleted. Nothing is assembled by another suite's tools: the
logic program's WebAssembly bytes are encoded in `helpers.ts`. `lane.json` runs the folder alone and lists
`tanks.test.ts` as timed.

## The one test

`tanks.test.ts` holds one test, tagged `#537.3f91633c`. Every part of the criterion is in it, so the one twin below fails
it; the untimed parts are asserted first, on any Mac that draws, then the timing.

### Fixtures

- **The tank**: a JSON glTF (inline buffer) with four nodes: `hull` (a 2.8 × 1 × 4 m box) at the file's origin; its child
  `turret` at (0, 1, 0) (a 1.6 × 0.5 × 1.6 m box); its child `barrel` at (0, 0.25, 0.6) (a 0.2 × 0.2 × 2.2 m box
  along +z); its child `tip` at (0, 0, 2.2), no mesh: the muzzle. Nodes carry translations only. A hidden
  `mesh.asset@1` item `tank` (`node: {scene: 0}`) is the prototype.
- **The logic program** (`fleetProgram`): one `logic@1` item, 60 steps a second, writing `barrel` f64, `gen` i32,
  `live` bool, `pos` vec3, `turret` f64, `yaw` f64, each of N, in that (alphabetical) order on 8-byte boundaries at
  `writes_at` 4096. After step k, with c = min(k, freeze), slot i holds: live, gen 1; pos ((i mod cols)·4 − hx, 0,
  ⌊i ÷ cols⌋·4 − hz) m, the grid centred; hull yaw (13 i mod 360)°; turret yaw ((7 i + 3 c) mod 360)°, plus 45° for slot
  `one` from step `turnAt`; barrel pitch ((11 i + 2 c) mod 41 − 20)°.
- **`tanks`**: N = 1,000 (40 × 25), freeze 59, `one` 123, `turnAt` 70; the instancer at (2, 0, −3), its columns `live`
  (`as: bool`), `gen` (`as: u32`), `pos`, `yaw` and `parts: {turret: {array}, barrel: {array}}`, the issue's strong
  default (a bare column turns `turret` by yaw and `barrel` by pitch). Steps 0 to 59 turn every turret and barrel, 60 to
  69 hold, step 70 turns tank 123's turret alone, 71 on hold. Drawn at 320 × 180.
- **`army`**: N = 2,000 (50 × 40), never frozen, every turret and barrel turning at every step, at the origin, in a
  showpiece document (`budget: {class: "showpiece"}`) drawn at 1920 × 1080 under a sky and an unshadowed sun on a ground
  box, the camera over the whole army.

### The f64 reference

A unit's barrel tip is T(instancer) · T(pos) · Ry(hull) · T(turret) · Ry(turret yaw) · T(barrel) · Rx(barrel pitch) ·
(0, 0, 2.2), with Ry(θ)(x, y, z) = (x cos θ + z sin θ, y, −x sin θ + z cos θ) and Rx(φ)(x, y, z) = (x, y cos φ − z sin φ,
y sin φ + z cos φ): the design's item rotation (R = Rz·Ry·Rx, degrees), each part turned in its parent's axes about its
own origin. Computed in JavaScript doubles.

### What it asserts

1. **Played**: `view3d` from frame 0 for 80 frames at 60 fps (frame n reads step n), `evaluate:
   ["items/tanks/nodes/tip"]`, `counts: true`. At each of the 20 sampled steps 0, 4, …, 76 every unit's `tip` lies within
   1e-4 m of the reference.
2. **Seeked**: one call opened at frame 76 that seeks back through 72, 68, …, 0, the same check at each, and the live
   elements are `tanks#0.1` to `tanks#999.1`.
3. **One slot**: frame 70's `element_uploads.tanks` is `[123]`; frames 61 to 69 and 71 to 79 upload no slot; frame 30,
   where every turret turns, uploads all 1,000 (so the count is read, not absent).
4. **The planted pose**: the seeked call again under `deep-gpu run --planted part_pose_in_world_space`. The same check
   must report at least one tip off the reference, and its first line names the unit, `tanks#<slot>.1`.
5. **The army is what is timed**: at 1080p, frames 0 to 2 with `counts`: 2,000 live elements `army#0.1` to
   `army#1999.1`, every tip on the reference, and frames 1 and 2 each upload all 2,000 slots.
6. **The timing** (requirements 3 to 6 of this job):
   - The one-minute load is planted: in the test's process `os.loadavg` answers the cores plus 7.25 and
     `syncBuiltinESMExports()` passes it to every ES import; `os.cpus()` stays real. Restored after.
   - Off a fit reference Mac (one of `references`, mains power, Low Power Mode off, thermal state nominal, a macOS build,
     read by this test from `fingerprint()`), the test skips `INCONCLUSIVE: ...` before timing.
   - One warm-up run, then five. A run is one `deep-gpu run` process drawing the army from frame 0 for 30 frames at
     1920 × 1080 with `timings: true`; its reading is the largest `gpu_ms` of frames 1 to 29. Each run's `idle` is
     `idleSince(idleMark())` from `scripts/benchmark.mjs` around the process (several seconds, well over 100 ms), its
     load the planted reading at its start and end.
   - `judgeLimit({ limit: 10, runs, fingerprint, loads, idle })`, the fingerprint read after the runs. PASS passes;
     FAIL fails; BLOCKED throws; INCONCLUSIVE on a fit reference Mac with every run's idle at 1,000 or more fails (the
     judge read the load); INCONCLUSIVE otherwise skips with a reason starting `INCONCLUSIVE`.

Expected: everything above holds, and on a fit reference Mac the five runs read PASS.

## The twin

`twins.json` maps `#537.3f91633c` to `judge-decides-by-load`, a line twin of `scripts/benchmark.mjs`: its one edit
finds `judgeLimit`'s three idle lines (they match at one place) and puts three lines that call a run loaded when its load
`start` or `end` is at or above `cpus().length`, and ignore `idle`. The twinned file passes `node --check`. Under it, on
a fit reference Mac, the untimed parts pass, the planted loads read INCONCLUSIVE, every run's idle is a core or more,
and the test fails at its `expect.fail` assertion.

The planted pose of the criterion is the product's own wrong program (`--planted part_pose_in_world_space`, which the
base's `deep-gpu` holds); the test runs it and requires the failure it names, so it is part of the test, not a twin.

## Readings where the issue leaves a choice

1. **The tip** is a node `tip` at the barrel's muzzle, read through `evaluate`'s `items/<instancer>/nodes/tip` (the
   reading scene3d gives for a fed instancer's node, in world m, per slot), not from pixels.
2. **Pitch** turns about the parent's x axis and yaw about its y, by the design's rotation convention; positive pitch
   turns +z toward −y. Hull yaw comes from the instancer's `yaw` column, so the parent chain is turned too.
3. **Seeked** means reached by `seeks` inside one call, backward from step 76 to 0; **played**, drawn in order from 0.
4. **"Uploads one slot"** reads `element_uploads.<instancer>`: the slots whose records the frame wrote.
5. **"Stay within 10 ms"** is every frame: a run's reading is its largest frame GPU time, frame 0 (the view's opening
   frame, which first writes every buffer) left out. A run is 30 frames. The debug build is timed: `gpu_ms` is the GPU's
   own timestamps, which the Rust build profile doesn't change, and one build keeps the folder inside the lane's cap.
6. **The scene around the units** is a sky, an unshadowed sun and a ground box, so the time is the units'.
7. **The values sampled** are integers in degrees and metres, exact in f32 as in f64; columns are read without `as`
   (their own f64), but `live` (`bool`) and `gen` (`u32`).

## Not run

These tests were written and not built or run (this job's rules). `tsc` was not run: the export has no `node_modules`.
The logic program is hand-encoded WebAssembly; if the base refuses it, the test fails at the first `deep-gpu run` with the
logic module's refusal.
