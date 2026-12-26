# #926 blind acceptance tests, part blend

Written blind from issue #926, the design sections it links (`node scripts/design-section.mjs --issue 926`), its oracle page, the owner's blind brief for this part, and the base commit `a98f272d5d`. No implementation of #926 was read, and no other branch, worktree, pull request or session.

## What was read

- Issue #926: its Scope (`phase` and `influence` on a placement, read through the core's column view one step late with `interpolate: linear`; a non-finite value draws the bind pose and raises `column.out_of_range`; the recipe `blend2 {by: [x, y], clips: [{clip, at: [x, y]}]}` that expands at check into one placement per clip and a driver per influence, barycentric on a triangulation built at check, clamped to the hull outside it, all clips on one phase; deep_show lists what it expanded to), and the criteria AC4 to AC8 with their planted programs.
- The design sections the issue links: Skinned playback; One clock, pure evaluation; Placement (`clip | recipe`); Placement: order-free mix (mix placements give base + Σ wᵢ (vᵢ − base)); Placement: root motion; `start_on` and `switch`; Driver; Asset: skinned playback and its plants; Logic: data layouts; Check input: loop kinds (`animation.contacts {bones, height: 0.03, speed: 0.05}`).
- The oracle page for #926: no criterion has an upstream test; every comparison here is ours.
- At the base, for surfaces only: `crates/deep-canvas-motion/src/doc.rs` (placement fields), `crates/deep-canvas/src/columns.rs` (`column.out_of_range {reader, column, row, value, step}`), `crates/deep-canvas/src/document/packs.rs` and `crates/deep-show/src/packs.rs` (a deep_show reply's `expansions` rows), `crates/deep-canvas-loop/src/animation.rs` (animation.contacts), `crates/deep-gpu-layer/src/view3d/history.rs` (`seeks`), `crates/deep-gpu-layer/src/fed.rs` (logic items run in a `view3d` call), and the suites `526/gpu`, `526/evaluation`, `526-redraft-b`, `527/placements`, `537`, `545` and `1938`, whose helpers this suite imports or follows.

## Criteria, tests and twins

| Criterion | ID | Tests | Planted twin |
| --- | --- | --- | --- |
| AC4 five sample points and the hull's inside | `#926.973a7733` | `ac4-samples.test.ts`: `AC4 #926.973a7733 each sample point gives its own clip influence 1 and the others 0 exactly; at 50 seeded points inside the hull …; on either side of each triangle edge they agree within 1e-6` | `blend2_inverse_distance`: `AC4 #926.973a7733 planted blend2_inverse_distance gives the forward clip an influence above 0 at the left sample (2, 0) and fails, naming the point` |
| AC5 the diagonal at (1, 1) with planted feet | `#926.5ec3ca88` | `ac5-diagonal.test.ts`: `AC5 #926.5ec3ca88 at (1, 1) the item's root travels along the diagonal within 1° and each planted foot stays within 1 cm over each contact`; `AC5 #926.5ec3ca88 animation.contacts at its defaults passes blend2 at (1, 1)` | `blend2_own_phases`: `AC5 #926.5ec3ca88 planted blend2_own_phases, whose clips keep their own phases, fails, naming the frame` |
| AC6 outside the hull | `#926.42b7de39` | `ac6-outside-hull.test.ts`: `AC6 #926.42b7de39 at (0, 3) the influences equal those at (0, 2), and no influence is under 0 or over 1 at 1,000 seeded points in [−4, 4]²` | `blend2_extrapolates`: `AC6 #926.42b7de39 planted blend2_extrapolates fails, naming the point (0, 3)` |
| AC7 seek equals play, and a NaN parameter | `#926.6d06361b` | `ac7-seek-and-nan.test.ts`: `AC7 #926.6d06361b seeking to 50 sampled times draws the same bone matrices as playing, within 1e-6`; `AC7 #926.6d06361b x as NaN at steps 240 to 250 draws the bind pose and raises column.out_of_range, naming step 240` | none named |
| AC8 placements and drivers only | `#926.dc10a9c8` | `ac8-expansion.test.ts`: `AC8 #926.dc10a9c8 the recipe expands into five placements, one per clip, and five drivers, one per influence, and nothing else, as deep_show lists them` | `blend2_adds_evaluator`: `AC8 #926.dc10a9c8 planted blend2_adds_evaluator adds an evaluator to the expansion and fails the list` |

`twins.json` lists the twins by criterion. AC4's, AC5's and AC6's run as `deep-gpu run --planted <name>`; AC8's as the `planted` field of a `deep-show run` scenario. Each twin's test first requires the twin to draw or present the blend, then requires the criterion's own check to fail it, naming what the criterion names.

## The fixture

`rig.ts` builds a biped in code: `hips` (the skin's root, 1 m up), `foot_l` and `foot_r` (0.1 m to each side, 1 cm above the ground at bind), and two gauge bones `gauge_a` and `gauge_b` on the hips at zero offset. Five clips sit at the issue's sample points, in m/s in the character's frame, the item facing +z so that x (left) is world +x and y (forward) is world +z: `idle` (0, 0) over 2 s, `forward` (0, 2) over 1 s, `back` (0, −2) over 1.1 s, `left` (2, 0) over 0.98 s and `right` (−2, 0) over 0.9 s. Each clip's hips travel along its direction at the speed its sample point names. Each foot is planted 1 cm up for half a cycle, lifts straight up to 4 cm over a twentieth of a cycle, moves one cycle's travel ahead at 4 cm, and sets straight down, the left foot half a cycle after the right; idle keeps both feet planted. Each clip holds one gauge bone at a unit vector of its own: idle `gauge_a` (1, 0, 0), forward `gauge_a` (0, 1, 0), back `gauge_a` (0, 0, 1), left `gauge_b` (1, 0, 0), right `gauge_b` (0, 1, 0).

The logic item `pace` (`logic@1`, 60 steps a second) writes three f64 arrays of one element, each declared `interpolate: linear`: `x` and `y`, the parameter `blend2` reads (`by: ["pace.x", "pace.y"]`), and `phase`, in cycles, which every clip reads. Its program, assembled from WebAssembly text by #544's assembler, reads a table of points by step from a data segment past its write region and writes `phase` as k × a constant.

- AC4 and AC6: `phase` holds 0, so every clip sits at local time 0, where every clip's hips stand at (0, 1, 0). Each point holds for four steps, step k writing point ⌊(k + 2) ÷ 4⌋, and `view3d` draws at 15 fps, so frame n reads point n whether a reading takes step 4n − 2, 4n − 1, 4n or 4n + 1. The points: the five samples; 50 points of a seeded generator (seed 926) with |x| + |y| < 1.99; twelve pairs 1e-9 either side of the four inner edges, at a quarter, a half and three quarters along each; and for AC6 (0, 3), (0, 2) and 1,000 points of a seeded generator (seed 9,260) in [−4, 4]².
- AC5: x = y = 1 at every step, `phase` k ÷ 60 (one cycle a second), 480 frames at 60 fps. (1, 1) lies on the hull's edge from forward to left, half each. In one phase the forward and left clips' feet plant together, so no foot moves while planted; their cycles travel 2 m and 1.96 m, so the hips travel 0.58° off the diagonal. On their own phases (rate 1, spans 1 s and 0.98 s) the feet fall out of step, and from frame 121 a foot under 3 cm slides. The test asserts both of these on the fixture before it reads the program.
- AC7: (x, y) runs a circle of radius 1.8 m/s about (0, 0) once every 240 steps, leaving the hull at each diagonal, `phase` k ÷ 60, with x NaN at steps 240 to 250. 360 frames at 60 fps are played; 50 sampled frames (frames 239, 240 and 245 among them, the rest seeded with seed 92,607, in a seeded order) are reached by seeks in a second call of the same run.

## How each test reads its criterion

- An influence is read from the evaluated bones: a gauge bone's world translation less the hips' (`items/walker#gauge_a/world`, `#gauge_b/world` and `#hips/world` through one `deep-gpu run` of `view3d` with `evaluate`). The expanded placements mix as Placement: order-free mix says, base + Σ wᵢ (vᵢ − base), with the gauges' base 0, so `gauge_a` reads (w_idle, w_forward, w_back) and `gauge_b` reads (w_left, w_right, 0). "Exactly" is `===`; a sum is to 1 within 1e-6; continuity is the largest difference across a pair within 1e-6; equal is within 1e-9; the range is 0 ≤ w ≤ 1 with no tolerance.
- AC5: the hips' horizontal travel from frame 0 to every frame at least 0.5 m away must lie within 1° of (1, 0, 1). A contact is a run of frames in which a foot's world height is under 3 cm, animation.contacts' default height; within each, the foot's horizontal distance from where the run began must stay within 1 cm. A separate test runs animation.contacts at its defaults (feet `foot_l`, `foot_r`) through a `deep-show run` verdict, as `tests/acceptance/526/evaluation/ac2-loop-contacts.test.ts` does, and requires PASS with no contact issue.
- AC7: every bone's 16 numbers seeked must equal those played within 1e-6. At frame 245 (step 245, inside the NaN span) the hips must stand upright at their bind height and every other bone, in the hips' frame, at its bind pose within 1e-6; the hips' horizontal place is left free. The issue is read through `deep-show run`: `deep_show` presents the document, then `eval` at the flicks of steps 240 and 241 must raise a `column.out_of_range` whose fields hold `"step": 240`.
- AC8: `deep_show` presents the document; its reply's `expansions` must hold a row whose `instance` is the recipe placement `moving` and whose `kind` names blend2, listing `placements` (five, one per clip) and `drivers` (five), with no other section and nothing in `derived`, `channels`, `seeds` or `broken_out`.

## How to run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=$PWD/target node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/926/blend --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

Each file builds `deep-gpu`, `deep-show` or both, and #544's assembler (`tests/acceptance/544/wat`, read only, into `target/acceptance-926-blend-wat`), through `scripts/lease`; AC4 to AC7 draw on the machine's Metal device. `lane.json` runs the suite alone with every file slow. `BASE-FAILURE.txt` holds what the base printed.

## Surfaces invented here

The issue and the design name these; this suite picks their spelling where they leave it open.

- The recipe on a placement, beside `slots` and `phase`, in place of `clip`, `start` and `rate`, written as a one-key object the way `interp: {bezier: …}` is: `{"recipe": {"blend2": {"by": ["pace.x", "pace.y"], "clips": [{"clip": "idle", "at": [0, 0]}, …]}}, "slots": {"item": "walker"}, "phase": "pace.phase"}`. Every expanded placement reads that phase.
- `phase: "<logic>.<name>"` and `by` naming a logic item's f64 arrays of one element, read at row 0, each written with `interpolate: linear`.
- The default `root: keep` carries each clip's travel; the item faces +z, so the character frame's x is world +x and its y is world +z.
- Influences are read through gauge bones, as above, on the order-free mix's sum; no `evaluate` path for an influence is assumed.
- deep_show's listing: a row of the reply's `expansions` (as module and pack expansions are listed today) with `instance` the recipe placement's ID, `kind` naming blend2, and sections `placements` and `drivers`, each a map or a list; a placement entry carries its `clip`.
- The NaN's issue is read from `deep-show run`'s `eval` at a step's flicks, as #537's suite reads its `column.out_of_range`; its `step` field is the first step holding NaN.
- The planted names `blend2_inverse_distance`, `blend2_own_phases` and `blend2_extrapolates` (`deep-gpu run --planted <name>`) and `blend2_adds_evaluator` (a `deep-show run` scenario's `planted`).
