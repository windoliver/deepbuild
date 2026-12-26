# #284 criterion 7, blind redraft `ac7b`: the CPU budget of poses from one array

Written blind for `#284.1a8c5511`: "Budgets, on the reference Mac in the local preflight: applying eight 87-bone poses
from one array and evaluating their bones stays under 0.1 ms of CPU a character, the threshold at which skinning in the
canvas core reopens, and is recorded beside the same poses applied through 2,784 drivers as a reading". The worktree
stood at `4bae55779b`: the base `a98f272d5d` plus the first blind draft in `../284/`. No implementation of #284 was
read, and the first draft's `ac7-budget.test.ts` was not opened.

## What was read

- Issue #284 (`gh issue view 284`): its Scope, eight criteria, Proof line and suggested pose case.
- `node scripts/design-section.mjs --issue 284`: Cut, or deferred; Decided (the row "Skinning in the canvas core",
  which reopens past 0.1 ms of CPU a character); Skinned playback; Asset: skinned playback (bone channels
  `items/<id>#<bone>/at/rot`, `blend: add | replace`); Logic `logic@1`; Logic: interpolated writes. Also the Driver and
  Channel and key sections of `docs/canvas-primitives.md`. The oracle page has no upstream test for any criterion.
- `AGENTS.md` (Proof, Delivery, Machine and safety) and `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`,
  `idleMark`, `idleSince`).
- The first draft's `README.md` (whose AC7 row and assumed surface 7 sketch its budget test, a `quat` channel and four
  drivers a bone), `helpers.ts`, `rig.ts`, `ac2-eight.test.ts`, `ac6-palette-uploads.test.ts`, `lane.json` and
  `BASE-FAILURE.txt`; `../526/gpu/helpers.ts`, `../526/gpu/measure.ts` and
  `../526/gpu/ac14-budgets.test.ts` (#526's skinning budget on `skinning.cpu_us`); `../537/ac4-budget.test.ts`;
  `../527/constraints/ac8-bone-order.test.ts` and `../5416/ac1-bone-channels.test.ts` (drivers and channels on bones);
  `../4236-redraft-ac6b/` (a budget judged on idle cores).
- At the base, for surfaces only: `crates/deep-gpu-layer` (`view3d_reply.rs`'s `Skinned`, `fed.rs`'s logic bake and its
  arrays named by drivers, `view3d_args.rs`), `crates/deep-canvas-scene3d/src/skinning.rs` (`posed`, where a posed
  item's `cpu_us` is timed), `skinning/bone_channels.rs` and `skinning/rig.rs`, and `crates/deep-canvas-motion`
  (`program.rs`'s refusal of a `quat` channel on `at/rot`, `array.rs`'s `Read::of_var` for `<logic>.<name>[i]`).

## The test (`ac7-budget.test.ts`)

One test, `AC7 #284.1a8c5511 on the reference Mac, applying eight 87-bone poses from one array and evaluating their
bones stays under 0.1 ms of CPU a character, recorded beside the same poses applied through drivers, one for each
number of each bone's rotation, as a reading`. It:

1. Builds two documents over the same logic program, the first draft's `tableProgram` (`../284/helpers.ts`), stepped
   at 60 Hz: step k copies, for each character c of `c0` … `c7`, walk row (k + 7c) mod 60 of the first draft's 87-bone
   walk (`walkPose`, `../284/rig.ts`) into its write region, so every character's slice changes at every step.
   - **The pose array**: the program's writes declared as `pose: {type: quat, count: 696}`; each character a
     `mesh.asset@1` of the first draft's 87-bone character with `pose: {array: crowd.pose, bones: <its 87 bones>,
     from: 87c, blend: replace}`.
   - **The drivers**: the same bytes declared as `flat: {type: f64, count: 2784}`; the characters carry no `pose`, and
     each bone's rotation is set by three drivers on `items/c<c>#<bone>/at/rot/0`, `/1` and `/2`, each reading the
     bone's four stored numbers `crowd.flat[4(87c + b) + 0 … 3]` and giving one of the bone's Euler degrees.
2. Draws both through `deep-gpu run`'s `view3d`, steps 0 to 3, evaluating every bone of every character
   (`items/c<c>#<bone>/world`): each must be within 1e-5 of the f64 forward kinematics (`fk`, `../284/rig.ts`) of the
   character's own stored slice, so both readings time the same poses and neither can pass by posing nothing.
3. Takes five runs, each the pose array's document drawn for 130 frames with `timings`, then the drivers' document the
   same way. A run's reading is the median over frames 10 to 129 of the frame's `skinning.cpu_us` ÷ 8; each frame must
   report it, above 0. The pose array's run is bracketed by the one-minute load and `idleSince(idleMark())`.
4. Judges the pose array's five readings with `judgeLimit` (limit 100 µs, `fingerprint()`, the loads, the idle cores)
   and prints one record line: the five readings, the verdict and its reason, the drivers' five readings beside them,
   the idle cores and the loads. A `FAIL` fails (`FAIL: …`); a `PASS` passes; anything else, such as off the reference
   Macs, on battery, thermal state not nominal or a run with under one core idle, fails `INCONCLUSIVE: …`, never a
   pass. The drivers' readings are never judged.

No planted twin: the criterion names none, and a budget's wrong program is a slow one. A program that skips the pose,
so the budget passes on nothing, fails step 2.

## Assumed surfaces

The issue names the `pose` field, the budget and the drivers' path, but no call or reply field. These are this job's
choices, the most natural extensions of the base's surfaces:

1. `params.pose: {array: "<logic>.<name>", bones: [bone, …], from: u32, blend: "replace"}` on `mesh.asset@1`, beside
   `sha256` and `node`, as the issue's Scope spells it; a pose quat is `[x, y, z, w]`, glTF's order, which is how the
   logic module lays out a quat write (four f64), so the same 22,272 bytes read as 696 quats or 2,784 f64.
2. `deep-gpu run`'s `view3d` steps the document's `logic@1` items over the frames it draws (the base's `fed.rs` does),
   and `evaluate: ["items/<id>#<bone>/world"]` reports 16 column-major numbers a frame in world space with the item's
   own `at.pos` (a base surface, used by #526's and #527's suites).
3. With `timings`, each frame's `skinning.cpu_us` (a base field: the sum over its posed items of the time from posing
   each to its palette) covers, per item, reading its slice of the pose array through the column view and applying it,
   and evaluating its bones; for the drivers' document it covers the channels and drivers that write the bones. One
   character's CPU is the frame's `skinning.cpu_us` ÷ 8.
4. The drivers' path. At the base a bone's rotation is three Euler degrees: `items/<id>#<bone>/at/rot` takes a `vec3`
   channel, and a `quat` channel there is refused with `bad_type`; a driver var reads one element of a logic f64 array as
   `<logic>.<name>[i]`. So "one driver per number" of a bone's rotation is three a bone: 8 × 87 × 3 = 2,088 drivers,
   each reading the bone's four stored numbers and giving the Euler degree in the base's order (R = Rz · Ry · Rx, as
   `bone_channels::euler_quat` composes it). The criterion's 2,784 counts four numbers a bone, a quat, which no bone
   target at the base takes; a test that wrote quat channels on bones would draw a document the base refuses. The
   reading prints the count it was taken with.
5. A driver on a bone's `at/rot/<k>` that reads a logic array writes that bone's rotation, as the design's Driver and
   bone channel sections give it. Not yet run at the base (`BASE-FAILURE.txt`): read, not run, the base compiles a
   driver that reads no bone into the motion program, whose bone channel step reads only channels' own values, so such
   a driver may draw its bone at rest there; step 2 of the test then fails on the drivers' document, naming each bone.

## Run it

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=$PWD/target \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/284-redraft-ac7b --testTimeout=7200000 --hookTimeout=7200000
npx tsc -p tests/acceptance/284-redraft-ac7b/tsconfig.json
```

It builds `deep-gpu` (dev profile, whose canvas crates build at opt-level 3, as the base's budgets are read) and #545's
assembler through `scripts/lease`, and times CPU, so `lane.json` runs it alone with the file timed. Off macOS, or where
`view3d` answers `unsupported_platform` or `gpu_unavailable`, it fails `INCONCLUSIVE:`; an assembler that doesn't
build fails `BLOCKED:`; a build with no grant fails `INCONCLUSIVE:`. None is a pass.

`BASE-FAILURE.txt` records the base: the type check is clean, and the build got no grant in its 60-minute wait, so
nothing has run there yet. At the base the drivers' document uses no field #284 adds and must be accepted and drawn;
the pose array's document uses `pose` and is expected to be refused. The first run that gets a grant replaces that
record with `BASE-RUN.txt`.
