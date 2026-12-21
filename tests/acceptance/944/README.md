# Acceptance tests for #944: a ragdoll from a skin

Written blind from issue #944 (its seven acceptance criteria), the design sections it links, its oracle page (no upstream test for any criterion) and the base commit `ee0024e7c9eac57970ee18662cca0b2f1a6e55db`. No implementation of #944 was read. The implementer doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## What was read

- `node scripts/design-section.mjs --issue 944`: The physics module, Skinned playback, Asset: skinned playback, Joint `joint@1`, Body `body@1`, Physics output, Physics: behavior kit. The issue's own section, Ragdoll `ragdoll@1`, isn't among them at the base; this is its text as the job was given it:

> #### Ragdoll `ragdoll@1`
>
> For: games (an enemy that goes limp when shot), physics labs (a dummy falling down stairs), films (a character knocked off a ledge)
>
> **Fields**
>
> - On a world in a scene: `ragdolls: {id → ragdoll}`
> - `skin: item ID` (a skinned `mesh.asset` item of the scene)
> - `map: {bone ID → {radius: m, length: m = the bone's, mass: kg | density: kg/m³, swing: [deg, deg], twist: [min, max], mode}}`
> - `mode: kinematic | free | {driven: {hz, damping_ratio = 1, max_torque: N·m}}` (`max_torque` optional)
> - `start: <logic ID>.<kind>` (a kind the logic item emits into its occurrence list: Logic: occurrences)
> - `profile: SHA-256` (optional: a bone map in the evidence store, whose `limits` give a map bone the swing or twist it doesn't write)
>
> **Semantics:** The recipe expands at check, inside its world and before the world's own check. Each mapped bone becomes one dynamic capsule body `<ragdoll>#<bone>`, kinematic for a kinematic bone, declared `active: false`. The capsule runs from the bone's head along its direction in the bind pose (toward its first child in the glTF's node order, or along its own +Y for a leaf), `length` between its two cap centres (by default the distance to that child; 0 for a leaf, which makes it a ball) and `radius` round, weighing `mass` or `density` × its volume. Each mapped bone with a mapped ancestor also gets one ball joint `<ragdoll>#<bone>` from its nearest mapped ancestor's body to its own, at its head, with `collide_connected: false`, its swing and twist about the bone's bind direction, and a driven bone's pose motor. So joined bones never collide, while unjoined bones still collide with each other and the world. A body's rotation is its bone's world rotation times the inverse of that bone's world rotation in the bind pose, placed where its item stands at t = 0. So every body of a ragdoll has the identity rotation in the bind pose, and a joint's swing and twist are those of the parent body's rotation inverted times the child body's, about the child bone's bind direction. The bodies are built at that bind pose. The check refuses, naming the bone at `ragdolls/<id>/map/<bone>` and building nothing:
>
> - a map bone without both swing and twist (`physics.missing_field`), unless `profile` gives the one it lacks: a profile swing `[0, s]` is the cone `[s, s]`, and one whose minimum is above 0 is refused, since a cone can't hold a minimum; a profile bone with no limit is refused as a map bone with none is
> - a bone the skin doesn't have (`ref_unresolved`)
> - a map whose bones aren't one tree: more than one mapped bone with no mapped ancestor (`physics.ragdoll_tree`)
> - on Rapier, unequal swing angles (`physics.backend_cap`, as a joint's are)
> - neither or both of `mass` and `density` (`physics.missing_field`, `out_of_range`)
> - a driven bone stiffer than the step resolves, as any spring is
>
> A `skin` that isn't a skinned `mesh.asset` item of the scene is refused naming `ragdolls/<id>/skin`. No bone is ever given a default limit. The recipe also declares the world input `<ragdoll>#start`, of kind `start`, targeting the ragdoll, `on: {logic: <logic ID>}`. The core derives a `start` entry `{step: k, kind: start, target: <ragdoll>}` on the world's input track from the first row of the `start` kind in `<logic ID>.occurrences`, at the world's first step at or after its time, as it derives a fired input; a host may write that entry on the track itself.
>
> At the first step k that a `start` entry is stamped, every mapped body is placed at its bone's evaluated pose at t(k) and activated: the clips, channels and constraints, with its item and parents. Its linear velocity is its capsule centre's movement from the bone's evaluated pose at t(k − 1) to the one at t(k), divided by the step, and its angular velocity is the turn between those two rotations over the step; clips are pure functions of t, so both read evaluated data, never a frame. State k is that placed state: step k's hash, checkpoint and outputs read it, and step k + 1 is the first one integrated. A later `start` changes nothing. From then on a kinematic body follows its bone's evaluated pose at each step's end, as a `follow` channel moves a kinematic body; a driven bone's joint is a pose motor toward its bone's evaluated rotation relative to its mapped parent's, read at each step's end (Joint `joint@1`), at `hz` and `damping_ratio`; and a free bone has no motor.
>
> Output: from step k on, each mapped bone's world pose is its body's pose, the rotation times the bone's bind world rotation, and each unmapped bone keeps its rest offset from its parent. The skin reads them through the arrays `<world>.<ragdoll>.pose` (quat) and `<world>.<ragdoll>.pose_positions` (vec3), one row per bone of its skeleton, at the world's step and held between steps. They apply where a pose from logic would (Asset: skinned playback), as `blend: replace` on every bone. Before step k the skin plays its clips. The ragdoll's bodies, its joints and whether it has started join every step hash and checkpoint, so seeking equals playing.
>
> **Cost:** One body and one joint per mapped bone, as any; the skin's bones evaluated once at the start and once a step while a bone is kinematic or driven; the arrays 56 B a bone a step.
>
> **It can never:** Give a bone a default limit or build part of a ragdoll; switch a bone's mode during a run, blend from the ragdoll back to the clips, or get up; use a shape other than a capsule
>
> **Lands:** R6, with the physics module and skinned playback
>
> **As built (#944):** The runner `deep-physics` takes a ragdoll in its scene: `check`, `bake`, `seek`, `golden` and `golden_verify` with `scene`, `world: <world ID>`, `evidence: <store root>` (the skin's glTF and a profile by SHA-256) and `track`. A bake's or a seek's reply adds `ragdolls: {<id> → {start: k | null, bones: {<bone> → [16 numbers, column-major, or null, a step]}}}`: each bone's world matrix as the skin is given it, from the start, null before it. Its bodies' states are in `bodies` as any body's. `deep-gpu run`'s `view3d` bakes a scene's worlds with the call's `tracks`, draws the skin as the ragdoll poses it, and reports `items/<skin>#<bone>/world` through `evaluate`. Planted wrong programs, reachable through `deep-physics --planted <name>` and, for a scene's worlds in `view3d`, `deep-gpu run --planted <name>`: `ragdoll_default_limit` fills a missing swing with 45° and a missing twist with [−45°, 45°]; `ragdoll_start_bind` places the bodies at the bind pose at the start; `ragdoll_start_still` places them with no velocity; `ragdoll_hz_as_rad` reads a drive's hz as rad/s; `ragdoll_collide_connected` builds the joints with `collide_connected: true`; and `ragdoll_neck_untwisted` builds the joint of the bone `neck` without its twist limit. The behavior kit gains the fixtures `ragdoll_drive` (a capsule on a ball joint turned 30° from its pose motor's target, at 2 Hz and damping ratio 1 with gravity off, within 5° of it by 0.30 s) and `ragdoll_joined_rest` (two overlapping capsules on a ball joint with gravity off, within 1e-3 m of rest for 120 steps).

- At the base, for surfaces and conventions only: `crates/deep-physics-rapier/src/{main.rs,planted.rs,scene.rs,source.rs}` (`--planted` names, an unknown one answering `bad_input` with exit 2; a scene's world and its evidence store, `<2 hex>/<62 hex>` of the SHA-256), `crates/deep-canvas-physics/src/doc.rs` and `doc/inputs.rs` (a world's fields, an unknown one refused as `unknown_field`; the input kinds, which lack `start`), `crates/deep-gpu-layer/src/physics.rs` (`view3d` bakes a scene's worlds with the call's `assets`, `evidence` and `tracks`).
- The suites whose helpers this one imports where they fit: `522/` (through it `1918/` and `2009/`: `physics`, `world`, `statesOf`, `hashesOf`, `prebuild`), `526/evaluation/rig.ts` (the glb writer and reader and forward kinematics by the glTF's rules), `2012/` (`matchFailures`), `284/` (`useBin`, `view3d`, `readAll`, `frameOf`), `1921/` (`forGpu`), `419/` (`decodePng`, `encodeApng`), `428/` (`SHOW_LOOK`, `SHOW_SKY`); and `132/`, `927/`, `969/` for their conventions.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=$PWD/target \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/944 --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
npx tsc -p tests/acceptance/944/tsconfig.json
```

Every file brings the debug `deep-physics` up to date with `cargo build --locked --bin deep-physics` (`prebuild`, 2009's) and runs it from `target/`; `ac7-taste.test.ts` builds `deep-gpu` through `scripts/lease` (`useBin`, 526's) and draws on the Metal device. So `lane.json` runs the suite alone with every file slow. Off macOS, or where `view3d` answers `unsupported_platform` or `gpu_unavailable`, the drawing test fails `INCONCLUSIVE:`; so does the golden's Linux clause until #520's run on #1090 replies. None is a pass.

## Criteria, tests and twins

IDs are `scripts/proof-change.mjs`'s: `#944.` and the first 8 hex digits of the SHA-256 of each criterion's text. Each test's title starts `AC<n> #944.<id>`. `twins.json` maps each criterion to its planted twin, a value of `deep-physics --planted <name>` that its own test must fail.

| Criterion | ID | Tests | Planted twin |
| --- | --- | --- | --- |
| AC1 a missing limit, an unknown bone, an unequal cone | `#944.106527dd` | `ac1-refusals.test.ts`: four `check` calls; the whole 15-bone map has no error issue; `forearm_l` without `twist` is refused `physics.missing_field`, a map naming `tail` `ref_unresolved` and `upper_arm_l` with swing `[40, 30]` `physics.backend_cap`, each an error issue whose `path` holds `ragdolls/doll/map/<bone>`; the twin's bake answers `ragdolls.doll` and its check's first failure names `forearm_l` | `ragdoll_default_limit` |
| AC2 started mid-walk | `#944.784ea613` | `ac2-start-pose.test.ts`: started at step 300 of `walk` at 60 Hz, `ragdolls.doll.start` is 300, each bone's matrix at step 300 within 1e-4 of the clip's pose at 300/60 s (`posedAt`, rig.ts), each body's `linear` at step 300 within 1e-3 m/s of its capsule centre's movement from step 299 to 300 times 60; the twin's first failure names `doll#pelvis` and its gap | `ragdoll_start_bind` |
| AC3 started mid-run | `#944.bb86cc0e` | `ac3-run.test.ts`: started at step 300 of `run` (4 m/s along +Z), `doll#pelvis` moves at least 1.0 m along +Z from state 300 to state 330; the twin moves under 0.2 m and its failure names `doll#pelvis` and the distance | `ragdoll_start_still` |
| AC4 a driven bone and kinematic bones | `#944.471bf74b` | `ac4-drive.test.ts`: the two-bone stick at 120 Hz, gravity off, `base` kinematic and `arm` driven at 2 Hz, damping ratio 1; its clip holds `arm` 30° about Z until step 120.5 and at 0° after; started at 120, `arm` at rest, 30° ± 0.5° from its target, within 5° at step 156 (0.30 s), never past it by more than 1° to step 240. The walk started at 300 with every bone kinematic: each matrix within 1e-4 of the clip at every step 300 to 360. The twin is within 1° of 26.3° at 0.30 s and its first failure names `doll#arm` | `ragdoll_hz_as_rad` |
| AC5 joined capsules never collide | `#944.50e50d66` | `ac5-t-pose.test.ts`: the character in its bind pose, gravity off, no floor, every bone free, started at step 1: no body of any joint moves more than 1e-3 m from its state at step 1 over 120 steps; the twin's first failure names a joint `doll#<bone>` and its two bodies | `ragdoll_collide_connected` |
| AC6 the drop | `#944.b9a335cb` | `ac6-drop.test.ts`: the character placed at [0, 2, 0] onto a plane, started at step 30: at every state 30 to 210, each joint's swing (about the child's bind direction) at most its cone + 2° and its twist inside its range ± 2°; at state 210 (3 s) each body under 0.05 m/s and 5°/s. A bake with `store` and a seek to 90 (`play: 0`): the seek's hash of step 90 is the bake's. A `golden` with `verify_on: [x86_64-unknown-linux-gnu]` answers `golden.machine.os: macos`. The Linux clause writes a `golden_verify` call and reads the reply #520's run on #1090 names in `DEEP_944_LINUX_GOLDEN_VERIFY`; none is `INCONCLUSIVE: (cross-machine)`. The twin's first failure names `doll#neck` | `ragdoll_neck_untwisted` |
| AC7 shown to you | `#944.8329002e` | `ac7-taste.test.ts`: the check run (below) | none named |

## Assumed surfaces

The issue names the fields, refusal codes and planted names; the design's As built names the runner, its calls and the reply's `ragdolls`. These are this job's choices where neither says:

1. The scene: items `cam` and `hero`, a `mesh.asset@1` `{sha256, node: {scene: 0}}` at `at.pos`; `assets.rig` the glb (kept in the call's `evidence` store); a clip placed as `clips.<clip>.from_asset {asset: rig, animation: <clip>}` and `placements.playing {clip, slots: {item: hero}, start: 0s, rate: 1, influence: 1, blend: replace}`; `worlds.lab`, a world as 2009's `world()` writes one with `ragdolls.doll: {skin: hero, map, start: brain.hit}`.
2. No logic item: each run writes the `start` entry `{step: k, kind: start, target: doll}` on the call's `track`, as the design lets a host.
3. A bone's series in `ragdolls.doll.bones` holds one entry a state, `steps + 1`, as `bodies` does, index k the state of step k, a column-major matrix including the item's placement.
4. A body's `pos` is its capsule's centre, `linear` that centre's velocity, `rot` the body's rotation (identity in the bind pose).
5. A refusal is an `issues` entry of `severity: error` whose `path`, split at `/` or `.`, holds `ragdolls/doll/map/<bone>`.
6. `view3d` takes a scene's world tracks as `tracks: {lab: [...]}` beside `assets`, as #251's suite has it.

## The fixtures (rig.ts)

- **The character** (`CHARACTER`): 15 bones, node names as bone IDs: `pelvis` (root, 1 m up), `spine`, `chest`, `neck`, `head`; per side `upper_arm`, `forearm` (a leaf turned so its +Y points out along the arm), `thigh`, `shin`, `foot` (a leaf turned so its +Y points forward). Each bone skins an axis-aligned box from its head to its tail padded by its radius. In the bind pose no two unjoined capsules touch (the nearest, pelvis and chest, are 2.5 cm apart) and every joined pair overlaps. Its clips: `walk` (1.4 m/s along +Z, a 1 s cycle), `run` (4 m/s along +Z, a 0.7 s cycle, the pelvis 1.02 m up), both inside every joint's limits; and `neck_turn`, the neck turned −4° about Y until step 29, straight from step 30, linear between, so a ragdoll started at step 30 has its neck turning.
- **The stick** (`STICK_RIG`): `base` 1 m up and `arm` 0.3 m above it, a leaf 0.4 m long; its clip `turn` holds `arm` at 30° about Z and, from 120.5/120 s, at 0° (step interpolation).
- Every map entry carries `radius`, a leaf's `length`, `density: 1000`, `swing: [s, s]` and `twist`. Both glbs pass the glTF validator with no errors.

## The taste call

`ac7-taste.test.ts` draws the drop (the character at [0, 2, 0], `neck_turn`, started at step 30) through `deep-gpu run`'s `view3d` in #428's show look over a floor: `start.png` (frame 15 at 30 fps, the start, 960 × 720), `rest.png` (frame 105, 3.5 s, 960 × 720) and `limp.apng` (0 to 4 s at 15 fps, 480 × 360), each from the frame's final target, written to `docs/evidence/944/` (ignored by git; `node scripts/evidence-media.mjs push 944 <file>…` puts them on `refs/evidence/944`), and prints their SHA-256s. It then reads `tests/acceptance/944/TASTE.json`: `{"issue": 944, "criterion": "#944.8329002e", "verdict": "looks_right" | "looks_wrong", "who", "when": ISO 8601, "screenshots": {"start.png", "rest.png", "limp.apng": sha256}}`. None, or a call on other pictures, fails `INCONCLUSIVE:`; `looks_wrong` fails. No test judges a picture. This job recorded no call.

## Readings where the issue leaves a choice

- **"Its bone's movement"** (AC2): the capsule centre's movement, as the design's start rule says.
- **"Along the run's heading"** (AC3): +Z, the clip's root motion.
- **"Turned 30° from its target and released at rest"** (AC4): the target is the clip's rotation at each step after the start (0°); the arm starts where the clip held it a step before (30°), so its start velocity is zero. The angle is the turn about Z of the base's rotation inverted times the arm's.
- **"Within 1e-3 m of rest"** (AC5): rest is each body's placed state at the start step.
- **"Comes to rest within 3 s"** (AC6): 3 s after the start, under 0.05 m/s and 5°/s.
- **"Naming the first joint whose bodies move"** (AC5): joints in the skeleton's order at the first step any moves.

## Files

| File | What it holds |
| --- | --- |
| `rig.ts` | the character, the stick, their clips, glbs and forward kinematics |
| `helpers.ts` | the scene, world and call builders, the reply readers, quaternion helpers, `firstNames` |
| `ac1-refusals.test.ts` … `ac7-taste.test.ts` | one file a criterion |
| `twins.json` | criterion ID → planted names |
| `lane.json` | alone, every file slow |
| `BASE-FAILURE.txt` | the base run's record: no test grant came in its hour, so the suite has not run there; a probe of its scenes did |
