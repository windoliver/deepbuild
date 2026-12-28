# Acceptance tests for #526, part G: the GPU pre-skin and the walk

Written blind, before any implementation, by one of three jobs (parts I, E and G) that saw only issue #526, the design
sections it links and base commit `fe5c2e690b` ("Merge pull request #5353 …"). This folder holds AC1, AC11, AC13, AC14
and AC15. Part I (`../import/`) holds AC3, AC4, AC8, AC9 and AC10; part E (`../evaluation/`) holds AC2, AC5, AC6, AC7
and AC12. The implementer never edits these files; a dispute goes to this job's blind redraft (AGENTS.md, Proof).

## What was read

- Issue #526: its Scope, Fields, the 15 criteria and its Proof line; its Oracle page
  (`doneright/oracles/issues/526.md` on DeepBuildAI/deepbuild's `doneright` branch), which lists no upstream test for
  criteria 1, 11, 13, 14 and 15.
- `node scripts/design-section.mjs --issue 526`: Skinned playback; Asset: meshes (with "As built (#435)"); The order of
  one evaluation; Clip; Placement; Motion blur; Decided (Skinning in the canvas core, What a speed claim needs); Check
  input: loop kinds; Asset: skinned playback, its bounds and its plants.
- The owner's surface brief for this job (the `deep-gpu run` and `deep-show run` calls, `view3d`'s `evaluate`,
  `preskin`, `counts` and `timings` additions, bone IDs, documents with clips and placements, the planted programs).
- `AGENTS.md`. For surfaces only: `tests/acceptance/423/` and `428/` (`runGpu`, `view3dCall`, `428/taste.test.ts`),
  `419/` (the look's `samples` and `motion_blur`), `1729/` (documents naming mesh assets, the evidence store),
  `1938/` (`scenarioOf`, `claimOf`, `verdict`, `rowOf`), `1988/glb.ts` (`GlbWriter`, `worldMatrices`, f64 sampling),
  `125/checks/rig.ts` (a rigged character built in code), `2888/` (spot lights, `light_policy`, the timing test),
  `2516/` (the look's `ao`), `4378-redraft-ac4-timing/` (a timed grant from inside a test), `2704/frames.ts` (the
  merge base's binary), `3965/seek-play.test.ts`.
- At the base, read only for the call shapes: `crates/deep-gpu-layer/src/view3d_args.rs` (`evaluate`, `seeks`,
  `counts`, `timings`), `view3d.rs` (each frame's `values` and `pixel_hash`), `view3d_reply.rs`, `fed.rs`;
  `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`), `scripts/lease`,
  `scripts/throttle.mjs` (the `timed` class), `scripts/proof-change.mjs` (`criterionId`).

## Criteria to tests

IDs are the first 8 hex digits of SHA-256 of each checkbox's text, trimmed, whitespace collapsed (`criterionId`).

| AC | ID | Criterion (short) | Tests |
|---|---|---|---|
| 1 | `#526.771064a2` | The generated character plays its walk by linear blend skinning; seek equals play on bones and on the pixel hash | `ac1-walk.test.ts`: the bones at 30 played times against the clip's f64 pose and the skinned vertices against the linear blend, within 1e-5; seeking to the same 30 times in a scrambled order reads every bone byte for byte and draws the same pixel hash |
| 11 | `#526.338d5225` | Pre-skin once per evaluated time on the pass-count fixture; read-back within 1e-5 m; bounds and checks unchanged under the vertex-stage twin; two planted twins | `ac11-preskin.test.ts`: 10,000 vertices through the palette in one frame and 80,000 at 8 motion-blur samples, all in `preskin`; twin `preskin_per_pass` fails the count naming the passes; the read-back against the CPU at 20 times, played and sought; twin `preskin_previous_palette` fails the read-back after a seek; bounds at 20 times and the `animation.loop` and `animation.contacts` rows byte for byte with and without `preskin_per_pass` |
| 13 | `#526.6834b9bc` | Tangent w kept through the pre-skin, tangents unit and perpendicular within 1e-5, under a mirrored joint; its planted twin | `ac13-tangents.test.ts`: the mirrored-UV strip at 20 times; twin `preskin_tangent_xyz_only` fails naming vertex 0 |
| 14 | `#526.fc43c496` | Budgets on the reference Mac against the merge base: bones under 30 µs CPU a frame, 50,000 vertices under 0.1 ms GPU, 48 B per bone | `ac14-budgets.test.ts`: 4,800 B of palette a frame for the 100-bone character; five runs alternated with the merge base's `deep-gpu`, judged by `judgeLimit` |
| 15 | `#526.f9e932b6` | Shown to you: screenshots and a recording of the walk; one recorded taste call | `ac15-taste.test.ts` |

Every test's name starts `AC<n> #526.<id>`. `twins.json` maps each criterion to its planted programs.

## Fixtures

- **The generated character** (`walker.ts`, `walker()`): a rigged character built in code, as `125/checks/rig.ts`
  builds one: 14 joints (hips, spine, chest, head, both arms in two, both legs in three, `foot_l` and `foot_r` among
  them), or 100 with `tail_<k>` joints under the hips in chains of 8 (the import refuses a node tree deeper than 64); a tube of vertices around each bone (the count asked
  for, split evenly), each ring near a joint blended half and half with the parent joint; NORMAL, TANGENT, TEXCOORD_0,
  JOINTS_0 (u16) and WEIGHTS_0; inverse bind matrices from the bind pose; a skinned mesh node `body` carrying its own
  translation and rotation, which glTF says to ignore. Its clip `walk` keys every joint's rotation and the hips'
  translation, LINEAR, 9 keys over 1 s, the last key equal to the first. The placement plays it from 0 s, wrapping 10
  times (#492's `repeat`).
- **The mirrored strip** (`mirroredStrip()`): two 6 × 21 vertex grids in the XY plane meeting at x = 0, the left one
  with its U mirrored, so its 126 tangents are (−1, 0, 0, −1) and the right one's 126 are (1, 0, 0, +1); joint `root`
  and its child `mirror`, whose node scale is (−1, 1, 1) while its inverse bind matrix is the unmirrored bind's, so its
  palette entry has a negative determinant; vertices above y = 0.6 follow `mirror`, below 0.4 `root`, blended between.
  Its clip `bend` turns `root` about Y and `mirror` about X and Z.
- **The f64 reference** (`bonesAt`, `skinnedAt`): `1988/glb.ts`'s `worldMatrices` over the file's own (f32) keys,
  sampled in f64; the palette as joint world × inverse bind; positions by linear blend; normals as
  normalize(cofactor(M) × n) × sign(det M); tangents as normalize(M × t) with the source w.
- **The pass-count fixture** (`passCountDoc`): the 10,000-vertex walker on a floor, a sun with `shadow: true` and
  `cascades: 3`, two shadowed spot lights `spot_a` and `spot_b` straight above it (`light_policy: {shadowed: {spots:
  2}}`), the look's `ao` on (so the prepass runs), drawn with `targets: ['final', 'ids']`.

## Planted programs

Reached only through `deep-gpu run --planted <name>` or a deep-show scenario's `planted` (the owner's brief):
`preskin_per_pass` (AC11, twice: the count, and bounds and checks unchanged), `preskin_previous_palette` (AC11),
`preskin_tangent_xyz_only` (AC13).

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/526/gpu \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

Each file builds `deep-gpu` (`cargo build --locked -p deep-gpu-layer --bin deep-gpu`) through `scripts/lease`;
`ac11-preskin.test.ts` builds `deep-show` too. `ac14-budgets.test.ts` writes the merge base's tree with `git archive`
into `target/acceptance-526-gpu-main/`, builds its `deep-gpu` there, and takes a timed grant from inside the test
(`node scripts/throttle.mjs timed --wait 60 -- node measure.ts …`); off a reference Mac, or loaded, it reads
INCONCLUSIVE through `judgeLimit`. A test that draws needs macOS's Metal device and reads INCONCLUSIVE elsewhere.
`lane.json` says how the lane runs this folder.

AC15 writes `docs/evidence/526/walk-0.00s.png`, `walk-0.25s.png`, `walk-0.50s.png`, `walk-0.75s.png` and `walk.apng`
(the renderer's final targets byte for byte, and one second of the walk at 20 fps) and prints their SHA-256. The
owner's call goes in `tests/acceptance/526/gpu/TASTE.json`, shaped as `428/TASTE.json` is: `{issue: 526, criterion:
"#526.f9e932b6", verdict: looks_right | looks_wrong, who, when, screenshots: {<name>: <sha256>}}`. Without it, or made
on other pictures, the test is INCONCLUSIVE. The pictures never enter main's tree (`node scripts/evidence-media.mjs
push 526 <file>…`).

## Surfaces this job chose beyond the owner's brief (mine)

1. **Where `counts.skinning` sits.** The base writes its counts as fields of each frame row, and `timings: true` adds
   `skinning: {cpu_us, gpu_ms, palette_bytes}` to the row itself, so the tests read the count rows at
   `frames[i].counts.skinning` (an object `counts` on the frame) and the timings at `frames[i].skinning`.
2. **Seeking.** A sought run is one `view3d` call with `from` and a chain of the base's `seeks: [{after, to}]` visiting
   every sampled frame once in a scrambled order, `frames` the number drawn; each frame is read by its `frame` number.
   The pixel hash is the base's `pixel_hash` on each captured frame (`capture: 'every'`, `targets: ['final']`).
3. **Motion blur on the fixture**: #419's look fields (`motion_blur: {scope: 'declared_moves', method: 'samples',
   samples: 8, adaptive: false, …}`), with the placement as the declared move.
4. **The CPU read of a skinned mesh** has one entry for the walker, `node: "body"` (the mesh node's bone ID), and one
   for the strip, `node: "strip"`.
5. **The animation checks' rows** are compared whole: each requirement row of the `verdict` reply, as JSON, with and
   without `planted: "preskin_per_pass"`; each must decide (PASS or FAIL), so two equal BLOCKED rows don't count.
6. **A budget run's reading**: the median over the last 100 of 130 frames at 60 fps of `skinning.cpu_us` and
   `skinning.gpu_ms`, the 100-bone, 50,000-vertex walker at 1280 × 720; five runs a side alternated with the merge
   base, whose own reading is its frames' `gpu_ms` median, or its refusal code (it has no pre-skin to time). Before it
   builds the merge base or asks for a timed grant, the test draws one frame and needs `skinning` there.
7. **The taste call's files**: the names under `docs/evidence/526/` above and `TASTE.json`'s shape (428's).

## Where this suite reads the criteria narrowly, and what it doesn't cover

- **AC11's twin count.** The criterion counts 8 passes (object ID among them) and 80,000 vertices under the vertex-stage
  twin. The owner's base facts say color and object ID draw in one pass (`color`), and a cascade culls what it doesn't
  cover, so the test doesn't fix 80,000: it holds the twin to 10,000 vertices in each pass it reports, and its count
  failure must name `prepass`, `color`, `cascade.0`, both spots' `local.<light>.` maps and every pass it reports.
- **AC1's "across machines".** The bones are held to the f64 reference within 1e-5 on whatever machine runs the file,
  and seek against play byte for byte on that machine. Nothing here compares the bytes of two machines: no second
  machine runs `deep-gpu` (the x86 lane replays deep-logic goldens only). That half stays open for the implementer to
  prove or report.
- AC14's GPU and CPU limits count only on a reference Mac with a core idle; elsewhere they read INCONCLUSIVE.
