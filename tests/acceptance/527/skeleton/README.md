# #527 blind acceptance tests, part skeleton: deep_show's skeleton mode

Written from the issue, the design and the base commit `2f549b7ecb`, without reading any implementation of #527 (none
existed). This part covers the issue's two skeleton mode criteria, AC6 and AC7. The suite builds its own two-bone arm
in code and drives `deep-show run` and `deep-show live` through #427's helpers, read-only.

## What was read

- The issue: `gh issue view 527 --repo windoliver/deepbuild`, its Scope ("deep_show's skeleton mode (#135's closed
  list) as this module's tool entry, drawn from the evaluated pose at t") and criteria 6 and 7.
- The design: `node scripts/design-section.mjs --issue 527` (Skinned playback, The order of one evaluation, Constraint:
  bones), and in `docs/canvas-primitives.md` Render-back and Render-back: diagnostic modes (skeleton "draws each skinned
  item's bones and joints at their pose at t"; the reply's `drawn` lists "each joint … by stable ID, with its world
  position"; a mode can never feed a check, count as evidence, draw from a cached pose or an earlier frame, draw a
  status color, touch the live session or change the document), and Render-back in `docs/technical-design.md`.
- The oracle page (`doneright/oracles/issues/527.md`): no upstream test for criteria 6 and 7.
- AGENTS.md (Proof) and GLOSSARY.md.
- For surfaces only: `tests/acceptance/411` (the `mode` field, `drawn` rows with `what: "joint"`, `display_only`),
  `tests/acceptance/427` (its `helpers.ts`: `deep-show run` and `live`, the mode call, `drew`, the PNG reader, and
  `quietProblems`, the rule #427's AC3 holds three modes to, which is this suite's AC7 word for word; its
  `PATHS-PICKS-REDRAFT.md`: the live view only measures a mode on a still scene), `tests/acceptance/526` (`gpu/helpers.ts`
  for the leased build and the asset license, `evaluation/rig.ts` for writing a skinned glTF, `evaluation/helpers.ts`
  and `526-redraft-b` for a skinned document's clips and placements), `tests/acceptance/5416/README.md` (a bone's ID
  is its glTF node name), `tests/acceptance/1938/helpers.ts`, and at the base `crates/deep-show/src/modes.rs` (skeleton
  is on the closed list and answers `module_missing` naming `skin`), `verdict.rs` (#464: a requirement citing a
  display-only snapshot is refused `display_only`, naming it) and `time.rs`.

## Criteria to tests to twins

| Criterion | ID | Test | Planted twins |
|---|---|---|---|
| AC6 | `#527.d62eae45` | `ac6-skeleton-arm.test.ts`: "in skeleton mode at 1 s the two-bone arm's wrist joint reads (0.30, 0.25, 0) m within 1e-6 and is drawn there, and the planted skeleton_draws_bind_pose reads (0.55, 0, 0) m and fails naming the joint" | `skeleton_draws_bind_pose` |
| AC6 | `#527.d62eae45` | `ac6-skeleton-arm.test.ts`: "a seek to 1 s in skeleton mode gives the same snapshot hash as playing to 1 s frame by frame from 0 s" | (the twin above) |
| AC7 | `#527.2ed96492` | `ac7-skeleton-quiet.test.ts`: "skeleton mode on a still two-bone arm draws no status color, leaves the revision and the live view's frames unchanged, and a claim citing its snapshot as evidence is refused naming it" | none named by the criterion |

## How each test reads its criterion

- **The arm.** A skinned glTF written by `buildGlb`: bones `upper_arm` at the origin, `forearm` at (0.30, 0, 0) m
  under it (the elbow), `wrist` at (0.25, 0, 0) m under that, all three in the skin. Its clip `bend` keys the forearm's
  rotation LINEAR from identity at 0 s to 90° about +z at 1 s. The only vertices are a 3 cm octahedron at the shoulder
  weighted to `upper_arm`, which never moves, so nothing but the skeleton's own drawing changes near the wrist. The
  item `arm` is a `mesh.asset@1` at the origin; the placement `arm-bend` plays `bend` from 0 s; the transport spans
  2 s at 20 fps. The camera stands at (0.30, 0.25, 1.5) m looking at (0.30, 0.25, 0) m, so the wrist's place at 1 s is
  the centre of the 480 × 320 frame whatever the field of view, and its bind-pose place (0.55, 0, 0) m is far from it.
- **AC6, the reading and the drawing.** One `deep-show run`: the agent shows the arm (revision 1), then asks for
  skeleton at 0 s and at 1 s. At 1 s exactly one `drawn` row with `id` `arm#wrist` and `what` `joint` must read
  (0.30, 0.25, 0) m within 1e-6 (the file's f32 keys put it 8.6e-9 m off). "Draws it there": in the 12 × 12 px window
  at the frame's centre, the 1 s skeleton snapshot has at least one pixel more than 16 levels off the 0 s one in some
  channel, so the 1 s picture draws something at the wrist's place that the bind-pose picture doesn't. The same run
  with `planted: "skeleton_draws_bind_pose"` must read `arm#wrist` at (0.55, 0, 0) m within 1e-6 and its check must
  fail with a failure naming `arm#wrist`.
- **AC6, seek and play.** A seek: a fresh `deep-show run` that shows the arm and asks for skeleton at 1 s only. A play:
  one that shows the arm and asks for skeleton at every frame of the transport's 20 fps from 0 s to 1 s, in order (21
  calls). The last play snapshot's SHA-256 must equal the seek's. A mode that drew from a cached pose or an earlier
  frame would differ.
- **AC7.** `quietProblems` from #427's helpers on the arm at rest (the same file and items, no clip, placement or
  transport, so the shown window idles after its first frame, as #427's redraft found the live view needs), with
  skeleton at 0 s: `deep-show run` draws it at revision 1 with no snapshot pixel within 2 per channel of the clean
  look's pass, fail, invalid or running color; `deep-show live`, with the app's window showing the arm at revision 1,
  draws it again between two `presented` reads, and the revision shown, the frames presented, the frame callbacks and
  the meter rung must be the same after as before, the reply at revision 1 with the run's snapshot; and a claim whose
  requirement cites the snapshot (`{kind: "render.contrast", snapshot}`, #464's form) gets a `verdict` row that is not
  PASS and carries `display_only` and the snapshot's hash.

At the base the skeleton mode answers `module_missing` naming `skin` (read from `modes.rs`; the run at the base got
no test grant), so every test fails at its first mode reply.

## How to run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=<this tree>/target \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/527/skeleton \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/527/skeleton/tsconfig.json
```

Each file builds `deep-show` through `scripts/lease` (`useBin` of #526's GPU helpers) and draws on macOS's Metal
device; off macOS each test is INCONCLUSIVE. `ac7-skeleton-quiet.test.ts` also opens `deep-show live`'s window, which
needs a display; with none it is INCONCLUSIVE. Every test works in its own temporary folder, deleted after it.
`BASE-FAILURE.txt` holds the base run: it never started, no test grant came within its 60-minute wait.

## Surfaces invented here

1. **The skeleton's joint row.** Among `drawn`, a joint is `{"id": "<item>#<bone>", "what": "joint", "pos": [x, y, z]}`:
   its bone's sub-address as its stable ID, `what` as #411's list names it, `pos` its world position in metres at `t`.
   The wrist is `arm#wrist`. Bone rows, if any, aren't read.
2. **Bone IDs** are the glTF node names (`upper_arm`, `forearm`, `wrist`), as #5416's suites take them.
3. **The planted switch.** The twin is selected by the `deep-show run` scenario's `planted` field,
   `"skeleton_draws_bind_pose"`: a skeleton mode that draws every skinned item's bones at its bind pose.
4. **Seek and play** through `deep-show run`: a play is one process asking for the mode at each frame time from 0 s
   in order; a seek is a fresh process asking for the last time alone. Times are the time grammar's seconds text
   (`"0.05s"`).
5. **"Draws it there"** is read off the snapshot as a change at the frame's centre between the 0 s and the 1 s
   skeleton snapshots (window 12 × 12 px, more than 16 levels in a channel), with the camera aimed at the wrist's place.
6. **The document.** #427's `scene` form (items keyed by ID, no layer, shown by the agent's `deep_show`) with #526's
   skinned fields: `assets.arm_rig {sha256, kind: "mesh", license}`, `clips.bend.from_asset {asset, animation}`,
   `placements.arm-bend {clip, slots: {item}, start, order}`, `transport {span, frame_rate}`; the glTF is kept in the
   evidence store by its hash.
