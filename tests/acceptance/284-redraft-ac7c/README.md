# A blind redraft of #284's AC7: the budget beside the drivers' path

Written blind from issue #284 (its Scope, eight acceptance criteria and Proof line), the design sections it links (`node scripts/design-section.mjs --issue 284`: Cut, or deferred; Decided; Skinned playback; Asset: skinned playback; Logic `logic@1`; Logic: interpolated writes), its oracle page (no upstream test for any criterion), AGENTS.md (Proof), `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `idleMark`, `idleSince`), and the base `a98f272d5d` with the first draft's `tests/acceptance/284/` beside it, of which this job read the README, `helpers.ts`, `rig.ts`, `lane.json` and `ac2-eight.test.ts`, and never opened `ac7-budget.test.ts`. No implementation of #284 was read. The implementer doesn't edit these files (AGENTS.md, Proof).

At the base, for surfaces only: `crates/deep-canvas-scene3d/src/skinning.rs` (`posed`, which times `cpu_us`), `skinning/bone_channels.rs` and `skinning/rig.rs` (bone channels, and drivers that read bones), `crates/deep-canvas-motion/src/program.rs` (a `quat` channel on `at/rot` is refused `bad_type`) and `array.rs` (a driver var `<logic>.<name>[i]` reads one element of an f64 or i32 write), `crates/deep-gpu-layer/src/fed.rs` and `view3d.rs` (`view3d` steps a document's logic items and writes each array a driver names into the frame's document), `view3d_reply.rs` (`skinning {cpu_us, gpu_ms, palette_bytes}` under `timings`), and the suites `526/gpu` (`ac14-budgets.test.ts`, `measure.ts`), `527/constraints` (drivers on bones) and `265` (drivers reading a logic array).

## The criterion

`#284.1a8c5511`: Budgets, on the reference Mac in the local preflight: applying eight 87-bone poses from one array and evaluating their bones stays under 0.1 ms of CPU a character, the threshold at which skinning in the canvas core reopens, and is recorded beside the same poses applied through 2,784 drivers as a reading.

## The test

`ac7-budget.test.ts` holds one test, titled `AC7 #284.1a8c5511 …`. It reuses the first draft's character (`rig.ts`: 87 bones, a 60-row walk) and program (`helpers.ts`'s `tableProgram`, assembled by #545's assembler): at step k, character c's slice holds walk row (k + 7c) mod 60, so every slice changes at every step.

1. Two documents run that one program at 60 Hz, with the eight characters `c0` … `c7` side by side:
   - **the pose document**: the logic item `crowd` writes `pose: {type: quat, count: 696}`, and `c<i>` reads it with `pose: {array: "crowd.pose", bones: <the 87 bone IDs>, from: 87i, blend: replace}`;
   - **the drivers' document**: the same program, its write declared `pose: {type: f64, count: 2784}` (the same bytes), the characters with no `pose`, and 2,088 drivers, three a bone, `items/c<i>#<bone>/at/rot/<k>` for k = 0, 1, 2, each reading its bone's four numbers `crowd.pose[4(87i + b) + j]` and giving the Euler degrees of that quat in the base's order (Rz · Ry · Rx).
2. Both draw four frames with `evaluate` on every bone. The pose document must draw each bone within 1e-5 of the f64 forward kinematics of its stored slice at steps 0 to 3, or the test fails. The drivers' document must too, or the test fails `BLOCKED:`, since no reading of the same poses through drivers could then be recorded.
3. Under a timed grant (`throttle.mjs timed --wait 60`), `measure.ts` draws each document once to warm up, then five rounds that alternate them, each run 130 frames with `timings`. A run's reading is the median of its last 100 frames' `skinning.cpu_us` ÷ 8, in µs of CPU a character; each frame must report one above 0. Each pose run is wrapped in `idleMark` / `idleSince` and the load.
4. `judgeLimit({limit: 100, runs, fingerprint, loads, idle})` on the five pose readings: `FAIL` fails, `PASS` passes, anything else fails `INCONCLUSIVE:` (off the reference Macs, on battery, Low Power Mode, thermal state, under one core idle, or neither all within nor all over). The drivers' five readings are printed beside the pose readings in a `#284 AC7:` line and in every failure and INCONCLUSIVE message; they decide nothing, but a drivers' run that reports no reading fails.

A wrong program it catches: a pose path over 0.1 ms a character on a reference Mac (FAIL), and a pose path that skips or misreads the array, which step 2 fails before anything is timed. No timed grant within 60 minutes, or a non-Mac host, fails `INCONCLUSIVE:`. None of these is a pass.

## Run it

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=$PWD/target \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/284-redraft-ac7c --testTimeout=7200000 --hookTimeout=7200000
npx tsc -p tests/acceptance/284-redraft-ac7c/tsconfig.json
```

The test builds `deep-gpu` and #545's assembler through `scripts/lease` and asks for its own timed grant, so `lane.json` runs the suite alone, its file slow and timed.

## Assumed surfaces

The issue names the `pose` fields and the budget, but no reply field. These are this job's choices, the most natural extensions of the base's surfaces:

1. `params.pose: {array: "<logic>.<name>", bones: [bone ID, …], from: u32, blend: "replace"}` on `mesh.asset@1`, as the issue spells it; `bones` here lists the 87 node names in the glb's node order.
2. A pose quat is `[x, y, z, w]`, four f64 in the logic module's layout, a rotation relative to the bone's rest; this rig's bones have no rest rotation.
3. `view3d` steps the document's `logic@1` items over the frames it draws (base, #537), and `evaluate: ["items/<id>#<bone>/world"]` reports each frame's bone as 16 column-major numbers in world space (base, #526).
4. Under `timings`, a frame's `skinning.cpu_us` (base, #526) is the CPU the frame spent posing its skinned items, summed over them: with a pose, applying the array and evaluating the bones; through drivers, evaluating the drivers that write the bones and evaluating the bones. A character's share is that ÷ 8.
5. The drivers' path, from the base: a bone's rotation is three Euler degrees, `items/<id>#<bone>/at/rot/0` to `/2`, and a `quat` channel on `at/rot` is refused `bad_type`; a driver var reads one element of an f64 or i32 write, not of a quat write. So the same array reaches the bones through 2,088 drivers that read its 2,784 numbers. The issue counts one driver per number, 2,784, which would need a quat target on a bone that the base refuses: this is a deviation from the criterion's count, named here, and the count the test drew is printed with the reading.

## Readings where the issue leaves a choice

- **"Applying … and evaluating their bones"**: the frame's `skinning.cpu_us` over the eight characters, ÷ 8.
- **"Stays under 0.1 ms of CPU a character"**: per run, the median frame of the last 100 of 130, with every slice changing at every step, the case where all eight characters move; five runs judged by `judgeLimit` against 100 µs.
- **"On the reference Mac in the local preflight"**: `judgeLimit`'s fingerprint and idle-core rule; `lane.json` lists the file as timed.
- **"The same poses"**: both documents run one program and draw every bone within 1e-5 of the forward kinematics of its stored slice before anything is timed.
- **"Recorded beside … as a reading"**: five drivers' runs alternated with the pose runs in the same timed grant, printed beside the pose readings on every outcome, never judged.

## At the base

`BASE-FAILURE.txt` records what ran at the base. Read from the code, not yet run: at the base a driver whose vars read only a logic array reaches the motion program's slot for its bone but not the skeleton, since `bone_channels.rs` applies a bone channel's own values and `rig.rs` takes only drivers that read bones. If a run confirms it, the drivers' document is accepted and drawn with its characters at rest, and this test ends `BLOCKED:` at step 2, never PASS, until a driver on a bone reaches the skeleton or the owner amends the criterion.
