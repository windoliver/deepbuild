# Acceptance tests for #5994: a car knocks a person down

Written blind from issue #5994 (its four acceptance criteria), the design sections it links, the section Ragdoll `ragdoll@1` and the base commit `77230de7ec`, before any implementation and without seeing one. The implementer doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## What was read

- The issue, and `node scripts/design-section.mjs --issue 5994`: Body `body@1`: character, Body `body@1`: vehicle, Occurrence list, The physics module. Ragdoll `ragdoll@1` with its "As built (#944)".
- At the base, for surfaces and conventions only: `crates/deep-physics-rapier/src/{runner.rs, runner/timeline.rs, runner/replay.rs, runner/limp.rs, runner/walk.rs, ragdoll.rs, scene.rs}`, `crates/deep-canvas-physics/src/{doc.rs, doc/character.rs, golden.rs}`.
- The suites whose helpers this one imports, read only: `944/` (the 15-bone character, the scene, `firstNames`), `251/` (the fixture car, its world), `182/` (`rowsOf`), `2012/` (`matchFailures`), `284/`, `1921/`, `419/` and `428/` (drawing), `526-redraft-ac15/` (the measured person's body) and `1988/` (the glb writer). `5979/` for its conventions.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=$PWD/target \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5994 --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
npx tsc -p tests/acceptance/5994/tsconfig.json
```

Every file builds the debug `deep-physics` and runs it from `target/`, and `ac4` builds `deep-gpu` and draws on the Metal device, so `lane.json` runs the suite alone with every file slow. Two tests can't pass by themselves: the Spark half of AC3 until Spark's reply is given, and AC4 until a call is recorded. Each then fails `INCONCLUSIVE:`.

**The Spark half.** The test writes `<tmp>/deep-5994-proof/knock.verify.json`, one `golden_verify` call, beside `evidence/`, its evidence store. Copy both to Spark, point the call's `evidence` at the copy, give the line to that machine's `deep-physics` built from the same commit, bring the reply line back in a file, and run the test again with `DEEP_5994_SPARK_GOLDEN_VERIFY` naming it.

## Criteria, tests and twins

IDs are `scripts/proof-change.mjs`'s. Each title starts `AC<n> #5994.<id>`. `twins.json` maps a criterion to its planted twin, a value of `deep-physics --planted <name>` that the criterion's own judge must fail.

| Criterion | ID | Tests | Planted twin |
| --- | --- | --- | --- |
| AC1 the knock at 10 m/s | `#5994.25545e75` | `ac1-knock.test.ts`: the car meets `walker` in step 60; one `knocked` row naming both at 10.00 ± 0.05 m/s; from that step no contact, hit, force or sensor row but a `contact_end` names `walker`, and a `move` 40 steps later doesn't move it; the ragdoll starts in that step; at state K + 30 the car's 1,000 kg and the 15 bones' masses times their velocities along +Z sum to 10,000 kg·m/s within 200, the car at 8.4 m/s or more. The twin's car is under 1 m/s at K + 30 and its first failure names `walker` | `knock_keeps_character` |
| AC2 the stop at 2 m/s | `#5994.621cb71a` | `ac2-slow-stop.test.ts`: no `knocked` row; from the first `contact_begin` of `kart` and `walker` to a second later the chassis's front face stays within 0.05 m of the capsule's surface, and the car ends under 0.05 m/s. The twin's first failure names the speed, 2.00 m/s | `knock_without_floor` |
| AC3 the seeks and Spark | `#5994.723d4a13` | `ac3-seek.test.ts`: the same meeting with its `knocked` row at step 300, checkpoints every 60 steps; seeks to 250, 301 and 400 (`play: 0`) each give, at every step from the restored checkpoint on, playing's step hash, bodies and ragdoll bones. The Spark half is a test of its own, `INCONCLUSIVE:` with no reply. The twin's first failure names the step, 300 or 301 | `checkpoint_drops_knock` |
| AC4 shown to you | `#5994.31f1310f` | `ac4-taste.test.ts`: the check run (below) | none named |

### The planted programs

The issue describes them and names none. These names are this job's, and each is `deep-physics --planted <name>`:

- **`knock_keeps_character`** (AC1: "keeps the character body kinematic"): the knock is found, its `knocked` row is written and its ragdoll started as in the real program, but the character body is not deactivated. It stays in the world as the kinematic capsule it was: it is still moved by its controller and its inputs, and the backend still makes contacts with it, so the car stops against it.
- **`knock_without_floor`** (AC2: "no speed floor"): the closing speed isn't compared with `knock.speed`, so a meeting at any speed above 0 is a knock. Everything else is the real program.
- **`checkpoint_drops_knock`** (AC3: "kept out of the checkpoint"): playing is the real program's, step hashes included. A checkpoint holds neither that the character body was knocked nor at which step. So a world restored from a checkpoint after the knock has the character body back in the world, active, and its ragdoll not started, its bodies inactive.

## Assumed surfaces

The issue names the field `knock: {speed, ragdoll}`, the row `knocked {vehicle, character, speed, point}` and what each program does. These are this job's choices where neither the issue, the design nor the base says:

1. **`knock` sits in the body's `character` object**, `bodies.walker.character.knock`, beside `slope_limit`, `step` and `board`, where the base keeps every field that only a character body has.
2. **`ragdoll` names a key of the world's `ragdolls`** (`doll`), whose `skin` is a scene item.
3. **The row** is an entry of the reply's `occurrences`, `kind: "knocked"`, `speed` a number. It names the two bodies by `vehicle` and `character` or by `a` and `b`, in either order.
4. **Its `step`** is k for the step from state k − 1 to state k, as the base stamps every row.
5. **`ragdolls.doll.start`** of a bake's reply is k − 1 or k for a knock in step k. The design's "state k is that placed state" and the issue's "started in the same step" allow both.
6. **A knocked character body keeps its entry in `bodies`**, its pose the one it was knocked at.
7. The three planted names.

## Readings where the issue leaves a choice

- **"#944's fixture", "80 kg"**: #944's `CHARACTER`, its radii, lengths, swings and twists, every bone `free`, with a `mass` a bone in place of its density: pelvis 12, spine 12, chest 17, neck 1.5, head 5, and on each side upper arm 2.2, forearm 1.6, thigh 8, shin 3.4, foot 1.05 kg, 80 in all.
- **"Meets"**: the character body is a capsule 1.9 m tall and 0.3 m in radius, the character's own height, standing on the ground at the origin. The car starts settled on its springs, its front face (step − 0.5) × speed ÷ 120 m from the capsule, so that the step's sweep reaches it half way through.
- **"Inactive from that step"**: judged by what an active body does. It touches things and it walks when told to.
- **"30 steps later"**: state K + 30, K the row's step. **"Along the heading"**: along +Z, the car's heading at the hit.
- **"Within 0.05 m of contact"**: the gap between the chassis's front face and the capsule's surface, at every state from the first contact on.
- **"The same full-state hashes at every checkpoint"**: `golden_verify`'s own step hashes, equal at every step, the checkpoints' steps among them. Spark's CPU is of the Mac's architecture, so `golden_verify` answers `machines: same` there; its `target` and its `machine.os` tell the two apart.
- **"Loses the ragdoll on a seek back and forward"**: a seek to 250 restores the checkpoint before the knock; those to 301 and 400 restore one after it.

## The taste call

`ac4-taste.test.ts` draws the knock through `deep-gpu run`'s `view3d` in #428's show look: a small red car on a street and a person standing on a crossing, the car at 10 m/s with no drive or brake when it knocks the person down in step 120, frame 30. Its driver brakes at 8,000 N from 6 steps later, so that the car and the person both come to rest in the frame. It writes `before.png`, `knock.png`, `after.png` and `knock.apng` (4 s at 30 frames a second, 1120 × 630, the stills being three of its frames) to `docs/evidence/5994/`, ignored by git (`node scripts/evidence-media.mjs push 5994 <file>…` puts them on `refs/evidence/5994`), and prints their SHA-256s. It then reads `tests/acceptance/5994/TASTE.json`: `{"issue": 5994, "criterion": "#5994.31f1310f", "verdict": "looks_right" | "looks_wrong", "who", "when": ISO 8601, "screenshots": {"before.png", "knock.png", "after.png", "knock.apng": sha256}}`. None, or a call on other pictures, fails `INCONCLUSIVE:`; `looks_wrong` fails. No test judges a picture. This job recorded no call.

The person is the measured person's body of `526-redraft-ac15/`, its arms lowered to its sides, on the same 15 bones with the same masses and limits. The car is #251's with two more shapes, a lower body and a cabin, so that what is drawn is what is hit; its mass, wheels and centre of mass are #251's. The stage before the knock was looked at in a plain sketch of the meshes; no simulated frame has been, so whether the person stays whole in the frame to the end is first seen in the check run's pictures.

## Files

| File | What it holds |
| --- | --- |
| `helpers.ts` | the meeting's world and scene, the masses, the calls, the `knocked` reader |
| `ac1-knock.test.ts` … `ac4-taste.test.ts` | one file a criterion |
| `person.ts`, `car.ts`, `street.ts` | AC4's person and its map, its car and its street |
| `twins.json`, `lane.json` | criterion ID → planted name; alone, every file slow |
| `BASE-FAILURE.txt` | what ran at the base and what it said |
