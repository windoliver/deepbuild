# Acceptance tests for #5989: wings with lift and drag, and a character body that flies

A box held down by its weight less a wing's lift, the same box pushed downwind by the wing's drag, a tail deflected by
an input, a takeoff on wheels, character bodies that hover, climb, fall and meet a wall, and the unchanged step hashes,
seeks, golden and refusals.

Written first, blind, from issue #5989 as saved for this job on December 24, 2026 (title, state and body; no comments),
the design and base commit `d1986341d0`, by a job that never saw an implementation; no other worktree, branch, pull
request or issue was read. The implementer doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind
redraft of this job (design: Dogfooding).

## What was read

- The issue's body, for the criteria and their IDs (`scripts/proof-change.mjs`'s `criterionId`).
- `docs/canvas-primitives.md`, the sections `node scripts/design-section.mjs --issue 5989` prints. AGENTS.md.
- At the base, for surfaces only: `crates/deep-canvas-physics/src/doc/{laws,wind,inputs,character,reads}.rs`,
  `inertia.rs`, `crates/deep-physics-rapier/src/{vehicle.rs, planted.rs, runner.rs}`, `scripts/physics-wasm32.mjs`; the
  suites `5987/`, `6008/`, `251/`, `2012/`, `2371/`, `944/`, `5979/` (call shapes), and the helpers imported read only:
  `1834/`, `5987/`, `2012/`, `538/`, `284/`, `419/`, `428/`, `1921/`, `526-redraft-ac15/`.

## The surface under test

`deep-physics` JSON lines: `check`, `bake`, `seek`, `golden`, `golden_verify`, `behavior_fixtures` and `--planted <name>`.
`deep-show run` for `deep_kinds {op: list}` and for the logic item that flies the recording's turn (`physics_bake`).
`deep-gpu`'s `view3d` for the recording. The fields, units and defaults are the issue's Fields lines as written.

**Every name marked (mine) is this job's choice**; the implementer builds it as written here.

- (mine) A wing is written as every force is: `forces.<ID> = {kind: {wing: {at, chord, span, area, …}}, applies_to: [body]}`.
- (mine) **The senses.** The chord points into the wind, so a body heading along its chord in still air has α = 0. α is
  positive when the chord points to the (chord × span) side of the way the wing moves through the air, +Y with the
  defaults, and lift with a positive coefficient pushes to that side. A positive `deflect` adds to α.
- (mine) `deflect: "<input ID>"` names a `set` input, as #2371's `strength` does: `inputs.<ID> = {kind: "set", targets:
  [<wing ID>], path: "deflect", value: 0}`, stamped `{step, kind: "set", target: <wing ID>, data: {value: <deg>}}`.
- (mine) An output reads a wing by its force ID: `{from: <wing ID>, read: "lift" | "drag" | "alpha"}`, each one number a
  step, the wing's last step's.
- (mine) `fly` sits with the character's own fields: `bodies.<ID>.character.fly = {lift_max}`. Its input is declared
  `inputs.<ID> = {kind: "lift", targets: [...]}` and stamped `{step, kind: "lift", target, data: {accel}}`.
- (mine) `deep_kinds {op: list}`, the physics module's `lists`: an entry of `kind` `wing` with every field of the Fields
  line, its unit and default in the text (`1/rad = 5`, `deg = 15`, `= +Z`, `= none`); the character entry's field
  `character.fly.lift_max` reading `m/s² = 20`; an entry of `kind` `lift` whose field `accel` reads `m/s²`. A field's key
  may carry a prefix (`wing.area`).
- (mine) Refusal paths: a wing's body at `forces/<ID>/applies_to` or below it, naming the body; a 2D world's at
  `forces` or below it; `lift` without `fly` under `inputs/` or `bodies/`, naming `fly` and the body; a `deflect` past
  `deflect_max` at a path ending in `deflect`.

## The worlds (mine)

All at 120 Hz, 4 substeps, gravity (0, −9.81, 0), seed 5989, rapier3d `=0.36.1`; `worlds.ts` holds them.

| World | What it holds |
|---|---|
| `windTunnel(deg, friction)` | `crate`, a 100 kg box of 1 × 0.5 × 1 m on `floor`; `breeze`, 20 m/s along −Z with an empty `applies_to`; `lifter`, the wing at the crate's centre, its chord pitched `deg` up from +Z |
| `tailWorld` | `crate`, 100 kg, 500 kg·m² about X, `gravity_scale` 0, `locks` on all but the turn about X; the same breeze; `tail`, 1 m² at (0, 0, −4), its `deflect` set by `elevator` |
| `takeoffWorld` | `craft`, a 600 kg vehicle body on a 2 km runway, `lifter` at its centre of mass; rear wheels driven by 1,200 N from step 0; checkpoints every 300 of 3,000 steps |
| `skyWorld` | `hoverer`, `climber`, `faller` and `flyer` with `fly`, `walker` without, a floor, and a wall of shape `cliff` whose face is at z = 12 |
| `benchWorld`, `flatWorld` | a body of each kind, and a 2D world, for the refusals |
| `gliderWorld`, `visitWorld` | the recording's turn and its character body |

Why they are shaped so, by hand and on the base's built program with the wing's force worked out step by step from the
state and fed in as a `thrust`:

- The crate's friction holds it at every angle: 169.8 N against 51.6 N of drag at 15°. Under the planted curve at 20° it
  is 62.9 N against 84.0 N, so that crate slides and its wing loses speed; its 125.8 N is read at step 3, once the press
  has settled and before the slide counts.
- The takeoff's drive pushes at the ground and turns the craft nose up about its centre of mass. A 7 m wheelbase and a
  centre of mass 0.32 m up keep that small: the front wheels leave at 38.73 m/s and the rear at 39.55 m/s, inside the
  issue's 37.9 to 40.28 m/s. Without lift it reaches 50 m/s by step 3,000 and 625 m, still on the runway.
- The climber's rise adds up to 2.473 m in 120 steps, 0.8% over the issue's 2.453 m.

## The wrong programs (mine)

| `deep-physics --planted` | What it must do |
|---|---|
| `wing_rises_past_stall` | the lift coefficient stays `lift_slope` × α past the stall |
| `wing_drag_zero_only` | the drag coefficient is `drag_zero` alone |
| `wing_ignores_deflect` | α leaves out `deflect` |
| `wing_ignores_body_velocity` | the air at the wing's point is the wind's alone, still air when it names none |
| `flight_skips_controller` | a character body under a held `lift` moves by its velocity × the step's length with no controller |

## Criteria to tests

| Criterion | File | Tests |
|---|---|---|
| `#5989.09de767d` lift and stall | `ac1-lift-and-stall.test.ts` | the floor's `contact_force` 767.2, 339.6 and 467.9 N from step 3 to step 120, with the wing's `lift` and `alpha`, each within 1%; `wing_rises_past_stall` reads 125.8 N and fails naming `lifter` and 20° |
| `#5989.e6f5e8ed` drag | `ac2-drag.test.ts` | `acceleration` downwind at step 1, 0.1444 and 0.5156 m/s², with the wing's `drag`, within 1%; `wing_drag_zero_only` reads 0.0980 m/s² and fails naming `lifter` |
| `#5989.31e2dc93` deflection | `ac3-deflection.test.ts` | +0.817°/s about X after one step within 1%; `wing_ignores_deflect` reads 0 and fails naming `elevator` |
| `#5989.20979f86` takeoff | `ac4-takeoff.test.ts` | every wheel's first `contact_end` before the speed passes 39.11 m/s by 3%, none under 37.9 m/s; `wing_ignores_body_velocity` never lifts it and fails naming `craft` |
| `#5989.71d4c987` character flight | `ac5-character-flight.test.ts` | the hover within 1 mm for 5 s, the climb of 2.453 m in 1 s from the ground within 2%, the fall under 0 within 1 mm of a body without `fly` and `grounded` at its end, the flight stopped at the wall; `flight_skips_controller` fails naming `cliff` |
| `#5989.3b06f24c` the rest | `ac6-unchanged-seek-golden-refusals.test.ts` | step hashes of the merge base's kit and three worlds of this suite equal the merge base's; a seek from each checkpoint of the takeoff; its golden in wasm32 and on Linux x86_64, a test each; the refusals beside worlds that are taken; the `deep_kinds` rows |
| `#5989.5116394f` shown to you | `ac7-taste.test.ts` | three recordings drawn by `deep-gpu`, `takeoff.apng`, `banked-turn.apng` and `character-flight.apng`, and the recorded call on exactly those |

Readings where the issue leaves a choice:

- "Chord at 5° to the floor or the wind" is nose up, so the lift is up.
- "By the step its speed reaches 39.11 m/s, within 3%": no wheel's first `contact_end` comes after a step whose speed is
  past 40.28 m/s.
- "Past `deflect_max`" is judged on a `deflect` written in the document. A `set` past it at run time has no criterion.
- "Falls as today" is held to a character body without `fly` dropped beside it.
- A `lift` past `lift_max`, a wing's push on a sleeping body and a wing in a gust have no criterion and no test here.

## The recordings

`recording.ts` draws them, 1280 × 720 at 15 frames a second. A first draft's framing was judged on stills drawn by a
built program with none of this issue's work, the bodies placed where the wing's force worked out by hand flies them:
the craft was a few pixels wide as its wheels left, and the glider and the character body were out of frame for seconds.
This draft was judged the same way on the same program, on a still every half second and on the whole clips.

| Recording | What it shows |
|---|---|
| `takeoff.apng`, 20 s to 25 s | an aircraft with a fuselage, wings, a tail and four round wheels, seen from beside the runway as it runs, lifts its front wheels and then its rear ones, and climbs away from its shadow |
| `banked-turn.apng`, 0 s to 9 s | a glider flying level beside a road, rolling, and turning through some 110°, seen from behind against the horizon with its shadow on the grass |
| `character-flight.apng`, 0 s to 10 s | a person with a pack on their back walks to a painted ring, lights the pack, rises to hover before the upper windows, leans forward and flies along a brick wall past its doors, brakes, comes down on a second ring and walks on |

- Each camera is keyed once a frame from the body's own path, baked by `deep-physics` in the same test and averaged over
  up to half a second each way, so it keeps its subject in frame when the path isn't the one worked out here. It never
  turns with the body: the glider's bank and turn are read against a horizon that stays level.
- The person is the measured one of `526-redraft-ac15` (`walkingPerson`). On the ground they play that asset's own `walk`,
  in and out of its standing pose by the placement's `influence`, and the clip's own travel is taken off so that the body
  alone carries them: the body walks at the clip's pace, 1.34 m every 1.07 s. In the air they hold the standing pose.
- The whole figure leans about the body's centre, by 9° for each m/s and 3° for each m/s² of the baked path, and only off
  the ground. Each flame is as long as the held `lift` is strong. A body that never flies shows neither lean nor flight.
- The body's centre flies 1.05 m from the wall, so no part of the person reaches it. The world still holds the wall.
- The aircraft's parts hang on a 4 cm box that takes the body's pose. The ailerons are painted, not turned: 5° moves
  their edge under 3 pixels at this size, so what shows them is the roll.

## The taste call

`ac7` writes the recordings to `DEEPBUILD_EVIDENCE_DIR`, else to `deep-5989-taste` in the system's temporary folder, and
prints each file's SHA-256. With no `TASTE.json` in this folder, or one made on other recordings, it is INCONCLUSIVE:
`{issue: 5989, criterion, verdict: "looks_right" | "looks_wrong", who, when, recordings: {<file>: <sha256>}}`. The turn's
entries are the ones the logic item `pilot` fires in the scene's own bake: the thrust, both ailerons and the tail's trim.

## Redraft notes

- **A wing's `at`, December 24, 2026.** The refusals' wings, in `ac6` and in `flatWorld`, left out `at`, and one of them was
  held to be taken at check. The issue makes `at` required: its Fields line gives every field of a wing a default after `=`
  but `at: local point, m` and `area: m²`, its Scope puts the wing "at a point", and nothing says where a wing with no
  `at` would sit. Where the design lets a point be left out it says so, as for a thrust's `at`, "its centre of mass unless
  written". Each of those wings now writes `at`, the body's centre, in two numbers in the 2D world as its poses are, so the
  only fault in a refused world is the one it plants. No expected value, path or name changed, and every other wing
  here already wrote both fields. `BASE-FAILURE.txt` was taken before this, so the wings it quotes have no `at`.

- **The character's flight, December 24, 2026.** Recorded from the real program, the scene had two faults: the drawn arm
  went into the wall, since the person is 0.64 m wide to each side and the capsule that stops at the wall 0.3 m, and a
  figure held still in the air gave no reason for its flight. `visitWorld`, `VISIT_TRACK` and `visitFilm` are redrawn: a
  walk in and out, a pack with flames, a lean from the body's own motion, a line 1.05 m from the wall and a closer
  camera. The takeoff's and the turn's worlds, tracks and documents are byte for byte what they were. Checked on a built
  program without this issue's work, the flight worked out by hand: over all 150 frames, from the bones the renderer
  reads, the person stays 0.37 m clear of the wall, its doors and its windows, and their soles above the ground. No
  criterion, expected value or other test changed.

## Run them

```sh
npm ci   # once, if node_modules is missing
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/5989 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/5989/tsconfig.json
```

Builds, each once a file: `deep-physics`; `deep-show` (ac6, ac7); the merge base's `deep-physics` in
`target/acceptance-5989-base/<sha>` (ac6); the wasm32 module and the linux/amd64 container's `deep-physics` (ac6);
#544's assembler and `deep-gpu` (ac7). No cargo, no Docker or no lane image is `BLOCKED:`, never a pass.
