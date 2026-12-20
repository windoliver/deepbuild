# #527 blind redraft a: AC4 and AC6

Written blind, before any implementation was read, by a job that saw only issue #527, the design sections it links
(`node scripts/design-section.mjs --issue 527`: Skinned playback and The order of one evaluation, with Clip, Placement,
Placement: only, Placement: root motion, Constraint and Constraint: bones under it) and base commit `2f549b7ecb`.
The implementer never edits these files (AGENTS.md, Proof).

## What was read

- Issue #527: its scope, fields and criteria; tests here cover AC4 and AC6 only.
- The design's Placement (active on `[start, start + span)`, `repeat`, `extend: none`) and Placement: root motion
  (`root: … | along {curve, speed: m/s | from_clip = from_clip, start: u | continue = continue}`, the arc length as the
  clip's own horizontal root travel summed over repeats, `start: continue`, `path_end`).
- For surfaces only, at the base: `tests/acceptance/526/` (`evaluation/helpers.ts`, `rig.ts`, `fixtures.ts`,
  `ac2-loop-contacts.test.ts`, `ac12-unkeyed-joints.test.ts`, `gpu/helpers.ts`), `526-redraft-a/README.md`,
  `1938/helpers.ts`, `427/helpers.ts`, `README.md` and `positions.test.ts`, `423/helpers.ts` (`ortho`), `441/`
  (curve@1 items), `1162/README.md` (seek against play), `crates/deep-show/src/modes.rs` (skeleton is on the closed
  list, owned by `skin`, and answers `module_missing`), `crates/deep-canvas-loop/src/animation.rs` and
  `crates/deep-canvas-scene3d/src/skinning/tracks.rs` (`animation.contacts` takes `bones`, `height`, `speed`),
  `crates/deep-gpu-layer/src/view3d_args.rs` and `fed.rs` (`evaluate` paths), `crates/deep-canvas/src/grammar/time.rs`
  (`<n>f` literals), `crates/deep-canvas-scene3d/src/scene.rs` (the field of view spans the wider side).

## Criteria to tests

| AC | ID | Test | Twin |
|---|---|---|---|
| 4 | `#527.cb360e42` | `ac4-walk-stop.test.ts`: "the walk along the 6 m curve at from_clip and the stop with start continue keep the item's arc length within 1 mm … at 500 times, bring it to rest within 1 cm of the curve's end and pass animation.contacts at 5 cm/s across the handoff" | "the same stop given a constant speed of 1.4 m/s fails animation.contacts, naming the foot planted across the handoff" (a document twin, not a planted program) |
| 6 | `#527.d62eae45` | `ac6-skeleton.test.ts`: "at t = 1 s the two-bone arm … reads its wrist joint at (0.30, 0.25, 0) m within 1e-6 and draws it there, and a seek to 1 s gives the snapshot hash played to it" | "a planted skeleton mode that draws the bind pose reads the wrist at (0.55, 0, 0) m and fails, naming the joint" (`skeleton_draws_bind_pose`, `twins.json`) |

### How AC4 reads its criterion

- **The fixture** (`rigs.ts`): a walker glTF whose skin's root `hips` stands 0.9 m up with `spine`, `foot_l` and
  `foot_r` under it, and two clips keyed every 0.05 s, LINEAR. `walk` (1 s) moves the hips 1.2 m along +z; `stop`
  (2.25 s) moves them 1.195 m, its speed falling from 1.2 m/s to 0 over 2 s, then holds. Each foot is planted in the
  clip's own space while under 3 cm (it settles and lifts at 4 cm/s) and swings above 3.2 cm. `walk`'s cycle wraps in
  the middle of `foot_r`'s stance, so `foot_r` is planted under 3 cm across the handoff.
- **The document**: `path`, a `curve@1` in `linear` mode through (0, 0, 0), (0, 0, 1.5) and (0, 0, 6) m, 6 m long
  with unequal spans; `walking` places `walk` from 0 s with `repeat: {count: 4, mode: wrap}` and
  `root: {along: {curve: path}}`; `stopping` places `stop` from 4 s with `root: {along: {curve: path}}` (both by
  default `from_clip` and `start: continue`); 30 frames a second, span 6.25 s.
- **Arc length at 500 times**: `deep-gpu run` with `view3d` samples 500 frames at 80 fps (0 to 6.2375 s, the walk and
  the whole stop) and evaluates `items/walker#hips/world`. The curve is straight along +z from the origin and the
  clips' root has no sideways travel, so the root's world z is the item's arc length; it must be within 1 mm of the
  clips' summed root travel (four `walk` cycles then `stop`, read from the file's own f32 keys), and its x within 1 mm
  of 0 (on the curve).
- **At rest within 1 cm of the end**: from 6 s on (the stop's hold), the arc length is within 1 cm of 6 m and moves no
  more than 1e-6 m. The clips sum to 5.995 m, 5 mm short of the end, so nothing travels past it and `path_end` stays
  out of the reading.
- **animation.contacts at 5 cm/s**: `deep-show run` judges a claim whose one requirement is
  `{kind: animation.contacts, item: walker, bones: [foot_l, foot_r], speed: 0.05}`; the row must be PASS with no
  `animation.contacts` issue.
- **The twin**: the same document with `stopping`'s root `{along: {curve: path, speed: 1.4}}`. Its row must be FAIL
  with an `animation.contacts` issue whose `actual.bone` is `foot_r`, at or after the stop's start when it names a
  `t`. The test also holds the clean judge (`contactsPassFailures`) to failing on it, naming `foot_r`.
- **Fixture guards** (in the test, no binary): the 500 samples span the walk and the stop; the clips sum to 5.995 m;
  the feet moved by the summed root travel never slide over 5 cm/s under 3 cm at 30 fps, either difference; `foot_r`
  is under 3 cm at the handoff. While writing, a probe also showed that whichever root speed the rate is divided by
  (1.2 m/s, the moving average or the whole clip's average), a constant 1.4 m/s slides `foot_r` first, within two
  frames of the handoff.

### How AC6 reads its criterion

- **The fixture**: an arm glTF with joints `upper` at the origin, `lower` 0.30 m along +x under it and `wrist` 0.25 m
  along +x under that; its clip `bend` keys `lower`'s rotation about +z at 0°, 90° and 90° at 0, 1 and 2 s, so the
  clip's span (2 s) holds 1 s inside the placement's half-open span. Its only mesh is a thin box on `upper`, so nothing
  but the skeleton moves between 0 s and 1 s.
- **The document**: an orthographic camera looking along −z at (0.275, 0.125, 0) m, 0.8 m across a 240 × 240 frame,
  and the item `arm` placing `bend` from 0 s.
- **Sought**: one `deep-show run`: the agent's deep_show of the document, then `deep_show` with `mode: skeleton` at
  `t: 1s`. **Played**: another: the same deep_show, then skeleton mode at each of `0f` … `60f`, in order (every frame
  of the document's 60 fps to 1 s). Both must read one `{id: arm#wrist, what: joint}` row at (0.30, 0.25, 0) m within
  1e-6, and their 1 s snapshots must have the same SHA-256.
- **Draws it there**: in the played run's snapshots, some pixel within 6 px of where (0.30, 0.25, 0) m falls,
  (127.5, 82.5) px, changes by at least 24 in a channel between 0 s and 1 s.
- **The twin**: the same two runs with the scenario's `planted: skeleton_draws_bind_pose`; the failures must name
  `arm#wrist` and the reading `(0.55, 0, 0)`.

## Assumed surfaces

The brief gave three: skeleton mode as `deep_show` with `mode: "skeleton"` and `drawn` rows
`{id: "<item>#<bone>", what: "joint", pos: [x, y, z]}` in metres, world space, its snapshot by hash; the planted
`skeleton_draws_bind_pose` in the deep-show scenario; and `root: {along: {curve, speed, start}}` on a placement with
`curve` a `curve@1` item's ID. Beyond those, this job chose:

1. **The root union in JSON**: `root: {along: {curve: "path"}}` for the defaults and
   `{along: {curve: "path", speed: 1.4}}` for the twin, the variant named as the object's only key.
2. **The item's arc length is read off its root bone**: `items/walker#hips/world` in world space (the item's
   transform included, as #526 reads bones), its translation's z on a straight curve along +z from the origin. A
   program that moved the root bone in place of the item would read the same here.
3. **The item faces along the curve's tangent with +z as the glTF asset's front** (glTF's convention), so on this
   curve the item turns not at all and a planted foot holds still.
4. **The contacts check spans both placements** through the claim's one requirement naming the item, not a
   placement; `speed: 0.05` is written out though it is the base's default.
5. **Playing to 1 s** in deep_show is a skeleton call at every frame from 0 to 1 s in one process, in order
   (#1162's and #489's convention: played is one read with every time ascending, sought a fresh run).
6. **"Draws it there"** is a picture change near the joint's projection between 0 s and 1 s, not a colour or a
   marker shape: the mode's drawing style is the implementer's.
7. **The skeleton mode's document** needs no module beyond `scene3d` in `requires`.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run \
  --root tests/acceptance/527-redraft-a --testTimeout=600000 --no-file-parallelism
```

Each file builds `deep-show` (and `ac4-walk-stop.test.ts` `deep-gpu`) through `scripts/lease` into the tree's own
`target/`, so the folder runs alone (`lane.json`). The view3d run and the skeleton mode draw on macOS's Metal device;
elsewhere those tests read INCONCLUSIVE. The AC4 twin test runs `deep-show` only.
