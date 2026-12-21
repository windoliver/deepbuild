# #926 blind acceptance tests, AC5 redraft a

Written blind from issue #926, the design sections it links (`node scripts/design-section.mjs --issue 926`), its oracle page, the owner's brief for this redraft, and the base commit `a98f272d5d`. No implementation of #926 was read.

## What was read

- Issue #926: criterion AC5, the Scope's `phase: <logic>.<name>` and `influence: <logic>.<name>` placement fields, the `blend2 {by: [x, y], clips: [{clip, at: [x, y]}]}` recipe, and AC4's five sample points.
- The design sections the issue links: Placement, Placement: order-free mix (`blend: mix`, weights never normalized), Placement: root motion (`keep` adds the clip's root delta once per cycle), Asset: skinned playback and its plants, Logic: data layouts, Check input: loop kinds (`animation.contacts {bones, height = 0.03, speed = 0.05}`), `start_on` and `switch`, and One clock, pure evaluation.
- The oracle page for #926: no criterion has an upstream test; every comparison here is ours.
- At the base, for surfaces only: `crates/deep-canvas-motion/src/doc.rs` (placement fields), `crates/deep-canvas-scene3d/src/skinning/placed.rs` and `root.rs` (root motion), `crates/deep-canvas-loop/src/animation.rs` (animation.contacts names each slide as `actual {bone, t, speed, height}`), `crates/deep-show/src/main.rs` (a scenario's `planted`), and the helpers of the suites `526/evaluation`, `526/gpu`, `526-redraft-b`, `527/placements`, `537`, `545` and `1938`, which this suite imports or follows.

## Criterion, tests and twin

| Criterion | ID | Tests | Planted twin |
| --- | --- | --- | --- |
| AC5 the blend at (1, 1) | `#926.5ec3ca88` | `ac5-diagonal-blend.test.ts`: `AC5 #926.5ec3ca88 at (1, 1) the item's root travels along the diagonal between the forward and left clips within 1° and each foot stays within 1 cm over each contact below 3 cm`; `AC5 #926.5ec3ca88 animation.contacts at its defaults passes the blend at (1, 1): no foot below 3 cm moves faster than 5 cm/s`; `AC5 #926.5ec3ca88 the planted blend2_own_phases, whose clips keep their own phases, fails animation.contacts naming foot_l and frame 38, where its first slide begins` | `blend2_own_phases` |

`twins.json` lists the twin under its criterion.

## The fixture

- A rig built in code (`fixtures.ts`): `hips` at 0.9 m, the skin's root, and `foot_l` and `foot_r` under it, 0.1 m to the character's left and right. The item stands at the origin facing +z, so the character's left is +x.
- Five clips, keyed by linear translation only, at the issue's five sample points in m/s: `idle` (0, 0) holds still; `forward` (0, 2) and `back` (0, −2) travel 2 m a cycle along +z and −z over 1 s; `left` (2, 0) and `right` (−2, 0) travel 2 m a cycle along +x and −x over 0.8 s. Every moving clip shares one foot pattern in its normalized phase: a foot stands flat at 2.4 cm, rises to 3.2 cm at 3.2 cm/s in a 1 s cycle, steps the 2 m stride at 3.2 cm, and settles back; `foot_r` runs half a cycle behind `foot_l`. So a foot is below 3 cm only while it stands, and moves no more than 6 mm there.
- A `logic@1` item `pace` at 60 steps a second writes three f64 arrays of one element, each `interpolate: linear`: `x` = 1 and `y` = 1, and `phase` = k ÷ 60 at step k. That is one cycle a second: the speed √2 m/s ÷ the blended cycle travel √2 m. Under that phase both clips play at 2 m/s, as their sample points say.
- At (1, 1), on the hull's edge from (0, 2) to (2, 0), barycentric weights give `forward` and `left` 0.5 each and the others 0, in any triangulation of the five points.

## How the tests read the criterion

- The first test runs one `deep-gpu run` of a `view3d` call, 180 frames at 60 fps, evaluating `items/walker#hips/world`, `#foot_l/world` and `#foot_r/world`. From frame 0, every frame whose hips have moved 10 cm or more in x and z must point within 1° of (1, 0, 1)/√2, and the hips must travel at least 1 m. Each run of frames with a foot below 3 cm (animation.contacts' height) is a contact; over each, the foot must stay within 1 cm of where the contact began, and each foot must have at least three contacts, one a stride. The fixture asserts its own f64 model of the one-phase blend passes the same contact reading.
- The second test runs animation.contacts on `walker` with bones `foot_l` and `foot_r` at its defaults in a `deep-show run` verdict, as `526/evaluation/ac2-loop-contacts.test.ts` runs it, and needs PASS with no animation.contacts issue. The fixture asserts its model of the one-phase blend never moves a foot below 3 cm faster than 5 cm/s.
- The third test runs the same verdict with the scenario's `planted: "blend2_own_phases"`. It needs FAIL and an animation.contacts issue whose `actual` names `foot_l` at t 446,880,000 flicks, frame 38. The fixture asserts that its model of the twin, the forward clip on 1 s cycles and the left on 0.8 s cycles each on its own time, first slides `foot_l` at frame 38, whether speed is read from the frame before or the frame after.

## How to run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=$PWD/target node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/926-redraft-ac5-a --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

The file builds `deep-gpu`, `deep-show` and #544's assembler (`tests/acceptance/544/wat`) through `scripts/lease`, and draws on the machine's Metal device, so `lane.json` runs it alone and slow. `BASE-FAILURE.txt` holds what the base printed.

## Surfaces invented here

The issue and design name these; this suite picks their spelling where they leave it open, or takes the spelling the brief fixed.

- The recipe on a placement, in place of `clip`, `start` and `rate`: `{"recipe": {"blend2": {"by": ["pace.x", "pace.y"], "clips": [{"clip": "idle", "at": [0, 0]}, …]}}, "slots": {"item": "walker"}, "phase": "pace.phase"}` (fixed by the brief).
- `phase` and `by` name a `logic@1` item's f64 arrays of one element, read at row 0, each declared `{"type": "f64", "count": 1, "interpolate": "linear"}` (fixed by the brief).
- The logic program's write region laid out from `writes_at` 4096 in declaration order, 8 bytes an f64 (`x` at 4096, `y` at 4104, `phase` at 4112), as `537/programs.ts` lays it; the program named by its SHA-256 in the item's `params.program` and listed in the document's `assets` as `pace_program`, as `537/helpers.ts` writes it.
- `root: keep`, the default, under a phase: the root carries each clip's root delta once per wrap of the phase, so the blended root at phase φ is Σ wᵢ (⌊φ⌋ Dᵢ + rootᵢ(fract φ)), and the twin's carries over each clip's own wraps.
- The planted twin `blend2_own_phases`, selected by the `deep-show run` scenario's `planted` field (the name the brief fixed for `deep-gpu run --planted`): every placement the recipe expands to takes its local time from t, starting at 0 at rate 1 and wrapping at its own clip's span, and ignores `phase`; its influences are the recipe's own.
- animation.contacts names a slide's foot and frame as its issue's `actual {bone, t}`, t in flicks, as at the base.
