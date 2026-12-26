# #926 blind acceptance tests, redraft of AC5 (b)

Written blind from issue #926, the design sections it links (`node scripts/design-section.mjs --issue 926`), its oracle page, the owner's brief for this redraft, and the base commit `a98f272d5d`. No implementation of #926 was read, and no other branch, worktree, pull request or session.

## What was read

- Issue #926: AC5's text and the Scope's `phase`, `influence` and `blend2` recipe lines; AC4's five sample points, which AC5 blends.
- The design sections the issue links: Placement and Placement: order-free mix (`blend: mix`, base + Σ wᵢ (vᵢ − base)), Placement: root motion (`root: keep` by default, the root delta once per cycle), Asset: skinned playback and its plants (`items/<id>#<bone>/world`, the plant rule's 3 cm and 5 cm/s), Logic: data layouts, Check input: loop kinds (`animation.contacts {bones, height: 0.03, speed: 0.05}`), One clock, pure evaluation.
- The oracle page for #926: no criterion has an upstream test; every comparison here is ours.
- At the base, for surfaces only: `crates/deep-canvas-loop/src/animation.rs` and `crates/deep-canvas-scene3d/src/skinning/tracks.rs` (animation.contacts' rule, its issue `{bone, t, speed, height}`, a speed read between consecutive frames in 3D), `crates/deep-logic/src/piece.rs` (an f64 write is 8 bytes, arrays on 8-byte boundaries), `crates/deep-gpu-layer/src/fed.rs` (#537: `view3d` runs a scene's logic items), `crates/deep-show/src/logic.rs`, and the suites `tests/acceptance/526/` (`gpu`, `evaluation`), `526-redraft-b`, `527/placements`, `537`, `544/wat`, `545` and `1938`, whose helpers this suite imports.

## Criterion, tests and twin

| Criterion | ID | Tests | Planted twin |
| --- | --- | --- | --- |
| AC5 the blend at (1, 1) on one phase | `#926.5ec3ca88` | `ac5-diagonal-blend.test.ts`: `AC5 #926.5ec3ca88 at (1, 1) the root travels along the diagonal within 1° and each foot stays within 1 cm of where it planted over each contact below 3 cm, read from view3d's evaluated bones over 240 frames; blend2_own_phases fails, naming the frame`; `AC5 #926.5ec3ca88 animation.contacts at its defaults passes the blend at (1, 1) and fails blend2_own_phases, naming a foot and the frame it slides from` | `blend2_own_phases` |

`twins.json` lists the twin under its criterion. It runs inside both tests, as `deep-gpu run --planted blend2_own_phases` and as the `deep-show run` scenario's `planted: "blend2_own_phases"`, and must fail each test's own check, naming a frame.

## The fixture

- The rig (`blend.ts`): `hips` at 0.9 m with `foot_l` (+0.1 m on x) and `foot_r` (−0.1 m on x) as its children, translation keys only. The item faces +z, so its left is +x, and a sample point (x, y) in m/s is a velocity of x along +x and y along +z.
- Five clips, one per sample point of AC4: `idle` (0, 0), `forward` (0, 2), `back` (0, −2), `left` (2, 0), `right` (−2, 0). Each but idle moves the hips 2 m a cycle along its way. `idle`, `forward` and `back` span 1 s; `left` and `right` span 1.25 s, so the loops differ in length and drift apart unless they share a phase.
- Each foot keeps one gait over its own cycle, `foot_l` half a cycle behind `foot_r`: in stance its place stays fixed while its height falls from 3.1 cm to 2.3 cm and back (4 cm/s at one cycle a second, under 5 cm/s), then it lifts to 3.5 cm and swings a stride at that height. So alone or on one phase a foot is under 3 cm only while it stands still, and the deepest it goes is 7 mm under where its contact began. On two phases, one clip's foot deep in stance and the other's swinging average under 3 cm while moving at 1.6 m/s or more.
- The logic item `pilot` writes three f64 arrays of one element, `phase`, `x` and `y`, each `interpolate: linear`, at 60 steps a second: `x` = 1, `y` = 1 and, at step k, `phase` = k ÷ 60 cycles. That is AC1's rule at (1, 1): the speed √2 m/s ÷ the blended cycle travel |½ (2, 0) + ½ (0, 2)| = √2 m, one cycle a second. At that rate each clip at its own sample point travels the point's speed, whatever its span.
- At (1, 1), on the hull's edge between `forward` and `left`, the barycentric influences are ½ forward, ½ left and 0 for the rest, so the root travels (1, 1) m/s.
- The document: `transport.span` 4 s at 60 fps (240 frames), `requires.modules` scene3d and logic, the glb as `assets.rig` and the program as `assets.pilot_program`, one placement `gait` holding the recipe.

Each test first holds the fixture to its claim: an f64 model of the blend read back from the glb, with every clip on one phase, passes the test's own judge, and the same model with each clip on its own t-based local time fails it.

## How each test reads its criterion

- Test 1 runs one `view3d` call (`evaluate: items/walker#hips/world, #foot_l/world, #foot_r/world`, frames 0 to 239 at 60 fps) through `deep-gpu run`, then the same call with `--planted blend2_own_phases`. The root is `walker#hips`, the skin's root. At every frame where the root is 1 cm or more from where it stood at frame 0, that displacement must head within 1° of the diagonal (+x, +z), and it must reach 1 cm at some frame. A contact is a run of frames where a foot's height is under animation.contacts' default 3 cm; over each, the foot must stay within 1 cm (3D) of where it stood at the contact's first frame. The blend must raise no failure; the twin must raise one naming the frame where the root leaves the diagonal and one naming the frame where a planted foot moves past 1 cm.
- Test 2 judges the same document through a `deep-show run` verdict on a requirement `{kind: "animation.contacts", item: "walker"}`, every other field at its default (feet `foot_l` and `foot_r`, 3 cm, 5 cm/s), as `tests/acceptance/526/evaluation/ac2-loop-contacts.test.ts` does. The blend's row must PASS with no animation.contacts issue; with the scenario's `planted: "blend2_own_phases"` the row must FAIL with an animation.contacts issue whose `actual.bone` is a foot and whose `actual.t` is one of the 240 frames' flicks.

## How to run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=$PWD/target node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/926-redraft-ac5-b --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

The file builds `deep-gpu` and `deep-show`, and #544's assembler (`tests/acceptance/544/wat`, read only, into `<target>/acceptance-926-ac5-b-wat`), each through `scripts/lease`, and draws on the machine's Metal device, so `lane.json` runs the suite alone. Off macOS test 1 fails `INCONCLUSIVE`, never passes. `BASE-FAILURE.txt` holds what the base run printed: no test grant came in its hour, so the suite has not run at the base.

## Surfaces invented here

The brief fixed the first three; the rest are this suite's choices where the issue and the design leave a spelling open.

- The recipe on a placement, in place of `clip`, `start` and `rate`: `{"recipe": {"blend2": {"by": ["pilot.x", "pilot.y"], "clips": [{"clip": "idle", "at": [0, 0]}, …]}}, "slots": {"item": "walker"}, "phase": "pilot.phase"}`, every placement it expands to reading that phase.
- `phase` and `by` name a `logic@1` item's f64 arrays of one element, read at row 0, written `interpolate: linear`.
- The planted name `blend2_own_phases`: each placement the recipe expands to plays its clip on its own local time, t mod the clip's span from t = 0 at rate 1, counting its own whole cycles for `root: keep`, in place of fract(phase) × the span; the influences stay as the recipe computes them. Selected by `deep-gpu run --planted blend2_own_phases` and by a `deep-show run` scenario's `planted` field.
- The logic item as #537's suite writes one: `{kind: "logic@1", params: {program: <sha256>, step_rate: 60, reads: [], writes: {phase | x | y: {type: "f64", count: 1, interpolate: "linear"}}}}`, its program exporting `memory`, `init`, `step`, `reads_at` (0) and `writes_at` (4096), the three arrays at 4096, 4104 and 4112. The program is listed in the document's `assets` as `pilot_program: {sha256, license}`, in `view3d`'s `assets` map by its SHA-256, and in the verdict's evidence store.
- The expanded placements keep the default `root: keep`. The tests read only the root's heading from frame 0 and the feet within each contact, and no contact spans a clip's wrap, so they hold whether the root's delta carries on at each whole cycle of the phase or not.
- The judged frame is named by `actual.t` in flicks, as animation.contacts names one at the base.
