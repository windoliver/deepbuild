# #527 blind acceptance redraft b: criteria 4 and 6

A blind redraft of two criteria of #527 (bone masks, root motion along a curve, bone constraints and deep_show's
skeleton mode), written from the issue, the design sections `node scripts/design-section.mjs --issue 527` prints and the
base commit `2f549b7ecb`. No implementation of #527 was read, and no other draft of #527's tests.

## What was read

- The issue, whole; tests here cover only criteria 4 and 6.
- The design: Skinned playback, The order of one evaluation, Clip, Placement, Placement: only, Placement: root motion,
  Constraint and Constraint: bones.
- For surfaces only, at the base: `tests/acceptance/526/` (`evaluation/rig.ts`'s glTF rig builder and sampler,
  `evaluation/ac2-loop-contacts.test.ts`), `526-redraft-b/` (its `deep-gpu run` and `deep-show run` helpers and the
  `items/<item>#<bone>/world` reading), `1938/helpers.ts` (claims, `verdict`, a requirement's row), `427/helpers.ts`
  (a diagnostic mode's scenario, `deep_show` with `mode`, its `drawn` rows and display-only snapshot by hash),
  `441/` (`curve@1` with `points` and `mode: linear`); `crates/deep-show/src/modes.rs` (`skeleton` on the closed list,
  owned by `skin`, undrawn at the base), `crates/deep-canvas-loop/src/animation.rs` and
  `crates/deep-canvas-scene3d/src/skinning/tracks.rs` (how `animation.contacts` reads `bones`, `height` and `speed`, and
  names a slide's bone in `actual.bone`), `crates/deep-gpu-layer/src/view3d*.rs` and `fed.rs` (`fps`, `evaluate`).

## Criteria to tests

| Criterion | ID | Test | Twin |
|---|---|---|---|
| AC4 | `#527.cb360e42` | `ac4-walk-stop.test.ts`: "a walk placed along a 6 m curve … keep the item's arc length within 1 mm of the clips' summed root travel at 500 sampled times and bring it to rest within 1 cm of the curve's end" | none: the arc length has no twin of its own |
| AC4 | `#527.cb360e42` | `ac4-walk-stop.test.ts`: "the walk and its from_clip stop pass animation.contacts at 5 cm/s across the handoff, while the same stop given a constant speed of 1.4 m/s fails animation.contacts naming the planted foot foot_r" | the item `hurried` in the same document, its stop at `speed: 1.4` |
| AC6 | `#527.d62eae45` | `ac6-skeleton.test.ts`: "in skeleton mode at t = 1 s the two-bone arm … reads its wrist joint at (0.30, 0.25, 0) m within 1e-6 and draws it there, and a planted mode that draws the bind pose reads (0.55, 0, 0) m and fails, naming the joint" | `skeleton_draws_bind_pose` |
| AC6 | `#527.d62eae45` | `ac6-skeleton.test.ts`: "a seek to 1 s in skeleton mode gives the same snapshot hash as playing to it frame by frame from 0 s" | none |

### The walker (AC4)

`fixtures.ts`'s `walkerGlb` is a glTF skin of three joints: `hips` at (0, 0.9, 0) and its children `foot_l` and
`foot_r`, 0.1 m to either side, each skinning a box. Two animations key every joint's translation on one grid of 0.05 s,
LINEAR, so a foot planted in the clip's own space stays still between keys exactly:

- `walk`, 4 s: the hips travel +z at 1.4 m/s (5.6 m); each foot is planted for 0.5 s and swings 1.4 m in the next 0.5 s.
  A planted foot lands at 3.2 cm, sinks to 2.5 cm at 3.5 cm/s and rises back before it lifts, so a foot below 3 cm moves
  only that slowly, as #526's walk fixture does.
- `stop`, 1.2 s: it starts in the pose `walk` ends in; the hips ease from 1.4 m/s to rest over 0.6 s, travelling
  0.395 m, then hold; `foot_r` stays planted throughout (the planted foot), and `foot_l` swings forward and lands under
  the hips.

The document holds `path`, a `curve@1` from (1, 0, −3) to (1, 0, 3) m (`mode: linear`, 6 m, starting away from the items'
`at` so a placement that ignores the curve can't pass), and two items on the asset, each with `walk` at 0 s and `stop` at
4 s, both `root: {along: {curve: "path"}}`: `walker` with the defaults, `hurried` with its stop at `speed: 1.4`. The
clips' summed root travel ends at 5.995 m, 5 mm inside the curve's end, so nothing reaches `path_end`.

- **Arc length and rest.** One `view3d` call draws 500 frames at 96 fps (t = n ÷ 96 s, n = 0 … 499, the document's
  5.2 s) and reads `items/walker#hips/world` at each. The hips carry no horizontal offset of their own, so their
  horizontal position is the item's. At each time the reading must lie within 1 mm (horizontally) of the curve's point
  at the clips' summed root travel, which the test computes in f64 from the file's own float32 keys: the walk's hips
  travel at its local time, and from 4 s the walk's whole travel plus the stop's. From the stop's rest (t ≥ 4.6 s) it
  must also lie within 1 cm of the curve's end. A failure names the frame, the time, the reading and the travel.
- **Contacts and the twin.** `deep-show run` gives a `verdict` on one claim holding `animation.contacts` on `walker` and
  on `hurried`, each `bones: [foot_l, foot_r], height: 0.03, speed: 0.05`. `walker`'s row must be PASS with no
  animation.contacts issue; `hurried`'s must be FAIL with an animation.contacts issue that names `foot_r`. Whatever rate
  the speed sets (1, or 1.4 ÷ any measure of the stop's root speed), an item moving at a constant 1.4 m/s while the
  clip's hips ease to rest slides the planted `foot_r` by tenths of a metre a second while it is under 3 cm.
- The test first holds its own fixture to the premise: with the item at the summed root travel, the f64 evaluation of
  the file has no foot under 3 cm moving faster than 5 cm/s, per placement at 30 fps.

### The arm (AC6)

`armGlb` is a skin of `shoulder` at the origin, `elbow` 0.30 m along +x and `wrist` 0.25 m beyond it, each skinning a
box; its animation `bend` keys the elbow's rotation about +z at 0°, 90° and 90° at 0, 1 and 2 s, so the clip spans 2 s
and is active at 1 s (a placement's span is half-open). The item `arm` sits at the origin with the placement `arm_bend`
at 0 s; the document's frame rate is 10 fps.

- **The reading.** The scenario shows the document, then calls `deep_show` with `mode: "skeleton"` and `t: "1s"`. The
  reply must have drawn (presented, display only, one snapshot by hash) and its `drawn` rows must hold `arm#wrist` as a
  `joint` at (0.30, 0.25, 0) m within 1e-6 on each axis. The rows are what the mode drew, as numbers, so this reads both
  "reads" and "draws it there". Under `planted: "skeleton_draws_bind_pose"` the same call's wrist must read
  (0.55, 0, 0) m within 1e-6, and the check must fail naming `arm#wrist`.
- **Seek and play.** One scenario plays the skeleton mode at every frame from 0 to 1 s (t = 0.0 s, 0.1 s, … 1.0 s);
  another, a fresh process, jumps straight to 1 s. The two snapshots at 1 s must have the same SHA-256, and the played
  one's wrist must read (0.30, 0.25, 0) m, so two empty pictures can't agree.

## Assumed surfaces

From the brief (the issue and the design don't spell these out):

1. The skeleton mode is `deep_show` with `mode: "skeleton"`; its reply's `drawn` rows hold one row per joint,
   `{"id": "<item>#<bone>", "what": "joint", "pos": [x, y, z]}` in metres, world space; its snapshot is named by hash
   as other modes' are.
2. The planted wrong mode is the deep-show scenario's `planted: "skeleton_draws_bind_pose"`.
3. Root motion along a curve is the placement field `root`, written as the design writes it.

Mine:

4. **`root`'s JSON.** `along {curve: ID, speed, start}` is written `"root": {"along": {"curve": "path"}}`, a variant
   name holding its fields; the defaults (`speed: from_clip`, `start: continue`) are left out, as the criterion
   says. The twin's stop is `"root": {"along": {"curve": "path", "speed": 1.4}}`.
5. **The item's arc length** is read from `view3d`'s `items/walker#hips/world` (#526's reading), the root bone's
   world matrix: its horizontal position is the item's, since the hips carry no horizontal offset beyond their travel.
6. **A clip's horizontal root travel** is the root bone's (x, z) translation less its value at local time 0; here x
   is always 0 and z starts at 0 in both clips.
7. **Along a curve running the clip's own forward (+z)**, the item's facing doesn't change the readings: the curve
   runs along +z, so an item turned to the tangent and one left facing +z place the hips and the feet alike.
8. **The skeleton mode draws the document's current revision** after the agent's `deep_show` of the document, as
   #427's modes do (`427/helpers.ts`'s `scenario`, `show` and `mode`), with its `t` as a time string.
9. **Animation.contacts names the foot** in an issue on the requirement's row, in its `actual.bone` (the base's shape);
   the test accepts the name anywhere in the issue.

## How to run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/527-redraft-b \
  --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/527-redraft-b/tsconfig.json
```

Each file builds `deep-show` (and `ac4-walk-stop.test.ts` `deep-gpu`) through `scripts/lease` into the tree's own
`target/`. The `view3d` and skeleton-mode tests draw on macOS's Metal device; elsewhere they read INCONCLUSIVE. The
contacts test needs no GPU. `BASE-FAILURE.txt` records the base run: no test grant came within its 60-minute wait, so
the suite has not run at the base.
