# #926 blind acceptance tests, part phase

Written blind from issue #926, the design sections it links (`node scripts/design-section.mjs --issue 926`), its oracle page, the owner's blind brief for this part, and the base commit `a98f272d5d`. No implementation of #926 existed or was read, and no other branch, worktree, pull request or session was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## What was read

- Issue #926: its Scope (a placement's `phase: <logic>.<name>` in place of `start` and `rate`, local time the fraction of the phase times the clip's span; `influence: <logic>.<name>`; both read through the core's column view at t, blended one step late with `interpolate: linear`; a non-finite phase or influence puts the item at its bind pose and raises `column.out_of_range`, naming the item, the array and the step), the criteria AC1, AC2, AC3 and AC9 of this part, and its closing section's samples around the stride wrap.
- The design sections it links: Skinned playback, One clock and pure evaluation, Placement and Placement: order-free mix (`blend: mix`, base + Σ wᵢ (vᵢ − base), the bind pose as a bone's base), `start_on` and `switch`, Asset: skinned playback and its plants, Logic: data layouts and Check input: loop kinds (`animation.contacts {bones, height: m = 0.03, speed: m/s = 0.05}`); and, for the one-step-late read, Logic: interpolated writes (at t(k) a frame shows step k − 1's value, and step 0's value up to t(1)).
- The oracle page for #926: no criterion has an upstream test; every comparison here is ours.
- At the base, for surfaces only: `crates/deep-gpu-layer/src/fed.rs` (a `view3d` call runs a scene's logic items, each program read from the call's assets by its SHA-256), `crates/deep-show/src/logic.rs`, `crates/deep-canvas/src/columns.rs` (`column.out_of_range {reader, column, row, value, step}`), `crates/deep-gpu-layer/src/view3d.rs` (`pixel_hash`, `capture`, `seeks`), `crates/deep-canvas-loop/src/animation.rs` and `crates/deep-canvas-scene3d/src/skinning/tracks.rs` (`animation.contacts` reads a placement at the frames it plays and reports `{placement, frames, slides, pass}` in its row's `results`) and the helpers of the suites `526/gpu`, `526/evaluation`, `526-redraft-b`, `527/placements`, `1938`, `1051` (a logic program as WebAssembly bytes), `537` (`eval`'s `column.out_of_range`, pixel hashes seeked against played), `467` (PNG and APNG) and `899` (the taste call), which this suite imports or copies from.

## Criteria, tests and twins

| Criterion | ID | Tests | Planted twins |
| --- | --- | --- | --- |
| AC1 the walk and run blend keeps its feet planted | `#926.d0438704` | `ac1-blend-contacts.test.ts`: `AC1 #926.d0438704 both clips reading the logic's one phase pass animation.contacts at its defaults over all 180 frames of each placement, …`; `AC1 #926.d0438704 planted t_based_local_time plays each placement on t-based local time, slides a foot … and fails animation.contacts, naming the foot and the frame` | `t_based_local_time` |
| AC2 seeking draws what playing draws | `#926.5e092472` | `ac2-seek-play.test.ts`: `AC2 #926.5e092472 seeking to 50 sampled times, the step before 1 s, the boundary and the step after among them, draws the same bone matrices as playing within 1e-6, …` | none named |
| AC3 a phase that holds NaN | `#926.771e4f6c` | `ac3-nan-phase.test.ts`: `AC3 #926.771e4f6c the item draws its bind pose while the phase it reads is NaN, and a seek straight to step 305 draws what play draws, by pixel hash`; `AC3 #926.771e4f6c the NaN phase raises column.out_of_range naming the item, the array pacer.phase and step 300` | none named |
| AC9 the taste call | `#926.0347e4e4` | `ac9-taste.test.ts`: `AC9 #926.0347e4e4 the check run draws the half and half blend with planted feet, the phase array holding NaN and a recording of the blend …` | none |

`twins.json` lists the planted twin by criterion. It runs inside its criterion's test as `deep-show run` with the scenario's `planted: "t_based_local_time"`, and must fail that test's own check, naming what the criterion says.

## The fixture

- `rig.ts` builds a biped glb in code: `hips` at 0.9 m, `foot_l` and `foot_r` its children 0.1 m to each side, their bind pose 2 cm above the ground (under 3 cm, so the bind pose carried along slides), skinned boxes for a torso, two legs and two feet. Two clips key only the feet: `walk`, a 1 s cycle travelling 1.4 m, and `run`, a 0.75 s cycle travelling 2.8 m, so the two loops drift apart on t-based local time. At the same phase both clips put the same foot in stance: `foot_r` from phase 0 to 0.5, `foot_l` from 0.5 to 1, each stance foot moving back at its clip's travel per cycle while its height dips from 3.2 cm to 2.6 cm and back, so a foot is under 3 cm only mid-stance. Every key time is exact in f32.
- `programs.ts` hand-assembles the logic program `pacer` (the bytes `1051`'s suite writes, a step with two f64 locals). At step k it writes `pacer.run` = (2.1 − 1.4) ÷ (2.8 − 1.4), `pacer.walk` = 1 − run, and `pacer.phase` = k × (2.1 ÷ (walk × 1.4 + run × 2.8)) ÷ 60: the speed over the blended cycle travel, one 60 Hz step at a time, one cycle a second. The NaN variant writes NaN to `pacer.phase` at steps 300 to 310. Each array is an f64 with `interpolate: linear`, at `step_rate` 60.
- `helpers.ts` writes the scene: the item `walker`, the logic item `pacer`, the placements `walking` (clip `walk`, influence `pacer.walk`) and `running` (clip `run`, influence `pacer.run`), each `phase: "pacer.phase"`, `blend: "mix"`, and no `start` or `rate`; at 60 frames a second, with a channel carrying the item along +z at 2.1 m/s where the item travels.
- The reference, in f64 from the glb's own keys: local time = fract(phase) × the clip's span; each foot's local translation the mix of the two clips about its bind translation; its world the item's place plus the hips plus that. Frame n at 60 fps reads the phase step n − 1 stored (step 0's at frame 0), as the interpolated writes give. The fixture asserts that, read so or as each step stored it, no foot under 3 cm moves faster than 5 cm/s over 3 s, and that on t-based local time `foot_r` first slides at frame 5.

## How each test reads its criterion

- AC1: `deep-show run` judges one requirement, `animation.contacts {item: walker, bones: [foot_l, foot_r]}` at its default thresholds, on the 3 s blend. It must PASS with no `animation.contacts` issue, and its row's `results` must say it read `walking` and `running` each over all 180 frames: at the base a placement with no `start` plays at no frame, and the check passed having read none. Under `t_based_local_time` it must FAIL with an `animation.contacts` issue whose `actual` names a foot as `bone` and, as `t` in flicks, a frame at which the reference on t-based local time slides that foot (read up to frame 44, before either clip first wraps).
- AC2: one `deep-gpu run` of two `view3d` calls on the 3 s blend: 180 frames played, and a session that draws 50 sampled frames in a seeded order, seeking from each to the next. The samples are 59, 60, 61 and 62 (the step before 1 s, the boundary, and the steps after, where the phase read one step late wraps) and 46 seeded others. At each, `items/walker#<bone>/world` for hips, foot_l and foot_r must match between seeked and played within 1e-6 in every element, and the played bone must sit within 1e-5 m of the reference.
- AC3: the blend reading the NaN variant, standing at the origin, over 6 s. Played over frames 0 to 320, each bone must sit within 1e-6 m of its bind pose at frames 301 to 310, inside the NaN steps read one step late or as stored, and at least 1 mm from it at frames 295 and 315, where the phase is finite. A session that draws frame 0 and then seeks straight to frame 305 must give frame 305 the played frame's `pixel_hash`. Through `deep-show run`, a `deep_show` of the document and `eval` at steps 299, 300, 300.5, 301, 301.5 and 305 must raise, among them, a `column.out_of_range` whose fields (prose aside) name `walker` and `pacer.phase` and hold `step: 300`.
- AC9: the test draws three pictures with `view3d` from the renderer's own frames into `target/acceptance/926/`: `blend-planted.png`, the blend at frame 76 (foot_r mid-stance, planted), `nan-phase.png`, the NaN variant at frame 305, and `blend.apng`, every third frame of the 3 s blend at 20 frames a second. It prints their SHA-256 and reads `tests/acceptance/926/phase/TASTE.json`. It never judges a picture itself.

## The taste call

`TASTE.json` is written by whoever makes the call, never by this job: `{"issue": 926, "criterion": "#926.0347e4e4", "verdict": "looks_right" | "looks_wrong", "who", "when" (ISO 8601), "screenshots": {"blend-planted.png", "nan-phase.png", "blend.apng": <SHA-256>}, "note"}`. With no file the test fails INCONCLUSIVE; a call on other hashes fails INCONCLUSIVE; `looks_wrong` fails; `looks_right` on exactly this run's hashes passes.

## How to run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=$PWD/target node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/926/phase --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
npx tsc -p tests/acceptance/926/phase/tsconfig.json
```

Each file builds `deep-show` or `deep-gpu` through `scripts/lease`, and AC2, AC3 and AC9 draw on the machine's Metal device (elsewhere they fail INCONCLUSIVE), so `lane.json` runs the suite alone with every file slow. `BASE-FAILURE.txt` holds what the base printed.

## Surfaces invented here

The issue and design name these; this suite picks their spelling where they leave it open.

- A placement's `phase` and `influence` written as the strings `"pacer.phase"`, `"pacer.walk"` and `"pacer.run"` (`<logic ID>.<array name>`), with `blend: "mix"` and neither `start` nor `rate`, the placement active over the document's span.
- The logic item `pacer` with `writes: {phase, run, walk}`, each `{type: "f64", interpolate: "linear"}`, its program listed in the document's `assets` as `pacer_program` and handed to `view3d` in the call's `assets` and to `deep-show` in the evidence store.
- The bind pose read as each bone's rest translation composed from the glb's nodes (the skin's inverse bind matrices are their inverse).
- `column.out_of_range` read from the `issues` of a `deep_show` reply or of an `eval` reply at a step's time, its step as a field `step` anywhere in the issue, the item and the array as text among its fields.
- The planted name `t_based_local_time`, selected as `deep-show run`'s scenario `planted`: each placement that names a phase plays at local time t − 0 at rate 1, as `start: 0s` would, and ignores the phase.
- The item faces +z, the way the clips' stance feet move back and the travel channel carries it.
