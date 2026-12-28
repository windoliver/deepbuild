# Acceptance tests for #4867: a look's ink edges from the depth, normal and object-ID targets

Written first, from issue #4867 (its summary, What's missing, three acceptance criteria and Suggested proof), the design
sections it links (Effect and GPU operator: target inputs; Look `look@1`: regions and edges), the section the issue adds
to `docs/canvas-primitives.md` (Look `look@1`: ink edges, as the coordinator gave it, with the depth threshold at four
times the world size of `width` px) and base commit `9be34d623` ("Merge pull request #5787 …"), by a job that never saw
an implementation; no other branch, worktree or pull request was read. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What the base already does, which these tests don't credit

`deep-gpu run`'s `view3d` draws a document's 3D writer layers under the call's `look`, frame n at ⌊n × 705,600,000 ÷
fps⌋ flicks, each frame with its `pixel_hash`; `from` opens the view at a frame (a seek); `capture` writes the final PNG.
Its reply lists `passes`, each with the `operator` it runs and the targets it `reads`. A camera can be orthographic with a
`view_width`. `slab@1` extrudes a plan outline in (x, z) up from y = 0 by its `thickness`. A shot's `regions` draw what
a mask holds in another of the call's `looks` (#462). No pass draws ink edges: no `ink.edges@1`, and no look reads
`edges`.

## Run them

```sh
npm ci --ignore-scripts         # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 30 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/4867 --testTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/4867/tsconfig.json
```

Each file builds `deep-gpu` once in `beforeAll` (#449's `useBins`: `cargo build --locked --bin deep-gpu`, honoring
`CARGO_TARGET_DIR`, with `CARGO_INCREMENTAL=0`, `CARGO_PROFILE_DEV_DEBUG=0` and `NO_COLOR=1`) and runs a copy from a
temporary folder, so `lane.json` runs the folder alone. A planted program is `deep-gpu run --planted <name>`. Every
reading comes from frames drawn on Metal: off macOS, or where a reply says `unsupported_platform`, a test fails with a
message starting `INCONCLUSIVE:`, never passing. No test reads a timing.

This job never ran the suite at the base: in 44 minutes of waiting (30, then 14) no test grant came, so there is no
`BASE-FAILURE.txt`. Calls run directly against the base `deep-gpu` drew the picture as described below. Those calls
found no ink on any seam, a refusal of each planted name as `bad_input`, and matching `pixel_hash` for a seek and a play.

## The picture

One orthographic view, straight down −Z at a 320 × 200 frame, `view_width` 8 m (40 px a metre), the target at
(0, 1.25, 0), lit by a sun shining along −Z. Four panels 1.6 m wide stand from y = 0 to 2 m, each a `slab@1` with
`shade: flat` in one role, so every face the camera sees draws the same color, and the edge role a blue no face draws:

| Panel | Seam | What isolates its signal |
|---|---|---|
| `fold` (x −3.8 to −2.2) | the ridge at x = −3 | one item whose front folds ±25° about the ridge: depth continuous, its second difference 0.93 px-sizes (under four); normals 50° apart |
| `id` (x −1.8 to −0.2) | x = −1 | two items touching, fronts coplanar at z = 0.4, same role and normal: only the object ID changes |
| `depth` (x 0.2 to 1.8) | x = 1 | one item whose front steps from z = 0.6 to z = 0.2, its step face edge-on: same ID and normal, depth jumps 0.4 m (16 px-sizes) |
| `flat` (x 2.2 to 3.8) | none | a flat face: draws no line |

A seam draws when every sampled row (every 4th row, 16 px clear of the panels' top and bottom) has an ink pixel within
3 px of its column; a panel is clear when no pixel 4 px inside its outline and more than 5 px from its seam is ink. Ink
is within 24 codes per channel of the edge role's color.

## Criteria

- **#4867.61dcc013** (`ac1-three-signals.test.ts`). A look with `edges: {role: ink, width: 1, angle: 30}`, seeked to
  frame 20 at 15 fps: a pass running `ink.edges@1` reads `depth`, `normal` and the object-ID target (`ids`, the name
  the base's `passes` gives it, or `object_id`, the design's); all three seams draw and no panel draws a line away from
  its seam. The same picture with `angle: 70` loses the fold alone, since its faces turn 50° (the normals straddle the
  set angle). Seek and play: the scene with a fifth item, `mover`, sliding 0.23 m a frame above the panels, is played
  from frame 0 through frame 20 and seeked to frame 20; the two frames' `pixel_hash` match.
- **#4867.cebc6575** (`ac2-region-free-of-ink.test.ts`). The same picture in a shot whose look has `edges`, with a
  region whose mask (an unseen box over x < 0) puts the `fold` and `id` panels in a look without `edges`: no pixel of
  either panel, 2 px around its outline included, is ink, while the depth step outside the mask still draws and the
  flat patch stays clear.
- **#4867.75531902** (the energy-stores lesson on its contact sheet) is not in this suite: the lesson isn't at the base
  (it lives on another open pull request), so that criterion is proven by its contact sheet, not here.

## Planted programs

| Name | Wrong program | Must fail |
|---|---|---|
| `ink_ignores_depth` | the pass never fires on depth | the depth seam alone disappears |
| `ink_ignores_normal` | the pass never fires on normals | the fold alone disappears |
| `ink_ignores_ids` | the pass never fires on the object ID | the ID seam alone disappears |
| `ink_reads_previous_frame` | the pass compares the previous frame's targets when there is one | frame 20 played differs from its seek |
| `ink_over_regions` | the pass draws over the whole frame, regions included | ink on the masked panels |

## This job's inventions

Every name below the issue and the design don't give is this job's, the smallest the criteria need:

- Planted names: the five above.
- Call fields: none new; `view3d`'s `look`, `looks`, `from`, `frames`, `fps`, `capture`, `targets` and `size` are the
  base's. The look's `edges` is the design's field.
- Reply fields: none new; the ink pass is found in the base's `passes` by its `operator`, `ink.edges@1` (the design's
  name), with its `reads`.

## What was interpreted

- "Reads the depth, normal and object-ID targets it declares": proven by the pass's `reads` in the reply and by the
  three planted runs that each ignore one target, each losing exactly its own seam.
- "The surface turns past a set angle": the fold is drawn under `angle: 30` and not under `angle: 70`.
- "The same on seek and play": equal `pixel_hash` of one frame reached both ways while something in view moves.
- "Free of ink edges" for a masked item: no ink pixel anywhere on it, its outline included.
