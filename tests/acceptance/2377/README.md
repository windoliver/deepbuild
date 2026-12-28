# #2377 acceptance tests: a sprite file's tags and slices as the file means them

Blind acceptance tests for windoliver/deepbuild#2377 (a tag's direction and repeat count order and end its clip; a
slice becomes rows of a table, with its nine-part center and its pivot as an anchor; the sheet with its JSON reads the
same). Written at base `1adbe542c4` (`1adbe542c4bb77ee847dff685dc028078ea683b3`) from the issue, its design sections
(`docs/canvas-primitives.md`: Asset job: imports with its as-built notes, Clip, Mark set: atlas tiles, Image
`image@1`, Asset: tables; `docs/technical-design.md`: Clip, placement and marker), `AGENTS.md` and the base commit
alone: `packages/jobs/import/sprites/` (the #516 sprite tool), `packages/jobs/import/index.ts` and `README.md`,
`benchmarks/tasks/`, `scripts/budget-tasks.mjs`, and the suites `516/`, `2376/`, `2426/` and `2039/` for their form.
No implementation of #2377 was seen, and no other branch, worktree, stash or pull request. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## Criteria to tests

| AC | ID | Test file: titles after the ID | Planted (`twins.json`) |
|---|---|---|---|
| AC1 | `#2377.a77a4f0a` | `ac1-directions.test.ts`: the walk's tags ahead (forward), back (reverse) and sway (ping-pong) import to clips 1 2 3 4, 4 3 2 1 and 1 2 3 4 3 2 with the file's durations, each looping; planted `ignores_direction` | `ignores_direction` |
| AC2 | `#2377.94525d15` | `ac2-repeat.test.ts`: the 3-frame ping-pong tag bounce with repeat 3 plays 1 2 3 2 1 2 3 and ends, 1,050 ms; planted `ping_pong_pass_is_round_trip` | `ping_pong_pass_is_round_trip` |
| AC3 | `#2377.cf09a3ef` | `ac3-slice-keys.test.ts`: hit's four rows over its two keys, flash's one row before its zero-width key; planted `keeps_first_box` | `keeps_first_box` |
| AC4 | `#2377.4fdd9f8f` | `ac4-center-pivot.test.ts`: panel's left, top, right, bottom 8 each; feet's anchor (0.5, 0.9375) on its four frames; planted `pivot_from_frame_corner` and `drops_centers` | `pivot_from_frame_corner`, `drops_centers` |
| AC5 | `#2377.a73be481` | `ac5-sheet.test.ts`: both fixtures as sheets with JSON give the layered files' clips, plays and slice rows; planted `sheet_reads_no_slices` | `sheet_reads_no_slices` |
| AC6 | `#2377.380340e5` | `ac6-budget.test.ts`: the two budget tasks name the criterion; the verdict is the reference Mac's | none: the verdict is the local preflight's |

Each title starts with `AC<n> #2377.<id>`, the IDs the job was given.

## The surface under test

**The sprite tool's own entry, run directly** *(chosen)*: `packages/jobs/import/sprites/sprites.mjs`, the
`sprites-import` tool's `run {dir: sprites, entry: sprites.mjs}` at the base, spawned with `node` from its folder, one
JSON line `{"params": {"from": "sprites"}, "inputs": {...}}` on stdin, one line `{"outputs": {<name>: <base64>}}` or
`{"refused": "<code>: <message>"}` on stdout, as #2376's suite runs the palette tool. Why: every criterion reads the
import's clips, tables and assets, never a rendered frame (the issue's Runs on), and this reaches exactly the
importer's outputs with no hub, no built CLI, no Rust binary and no GPU. The hub path (#516's suite) adds the kind's
qualification and output checks, which the criteria don't name. Every test requires the import not to be refused.

- **Inputs** (the kind's existing ones): the layered file as `file`; the sheet's JSON as `file` with its PNG as
  `image` (a list).
- **Outputs read** (`frame.<n>`, `clips` are #516's; the rest are new):
  - `clips` (#516's form): `{<tag>: [{"frame": <n of frame.<n>>, "ms": <duration>}]}`, the frames in play order. For a
    tag that loops, one run of its order (for a ping-pong, there and back without the turning frames twice); for a tag
    with a repeat count, the whole play, every pass *(chosen: the list is what plays before the clip starts again or
    ends)*.
  - `plays` *(chosen)*: JSON `{<tag>: {"loop": <bool>, "ms": <the clip's length>}}`, a key a clip. `loop: true` for a
    tag with no count; `false` where the file gives one, and the clip ends after its `ms`. `ms` is the sum of the
    clip's `clips` durations. Other keys may sit beside these two.
  - `slices` *(chosen name and form)*: the slice table as CSV, header exactly
    `slice,frame,x,y,w,h,left,top,right,bottom` (the issue's columns in its order), a row a slice a frame it covers.
    `frame` is the frame's index as in `frame.<n>` and `clips`, from 0 *(chosen; the issue's "frame 1" is index 0)*.
    `x, y, w, h` are the key's box in the frame's px; `left, top, right, bottom` the center's distances from the box's
    sides (left = center x, top = center y, right = w − center x − center w, bottom = h − center y − center h), and
    empty cells for a slice with no center *(chosen)*. Rows are matched by `(slice, frame)`, in any order; a slice
    frame must have exactly one row.
  - `anchors` *(chosen)*: JSON `{"frame.<n>": {<slice>: [x, y]}}`, the image@1 `anchors` form (fractions of the
    image, 0..1) for each frame image a slice with a pivot covers: (box x + pivot x) ÷ frame width, (box y + pivot y) ÷
    frame height, as exact numbers.
- A key holds from its frame until the slice's next key; a key of width 0 hides the slice until its next key.
- **AC4's "an atlas row that takes them draws its corners at their own size (#2039)"** is held by form, not by a
  picture *(chosen)*: panel's four values must equal `SLICE` of `tests/acceptance/2039/fixtures.ts` (left, top, right,
  bottom 8) on a box equal to its `CELL` (24 × 24 px), the slice and cell #2039's AC1 test proves draw their corners at
  their own size. The issue's Runs on reads no rendered frame, and a raster needs a Rust binary.
- **The sheet's JSON** (`fixtures.ts` `sheetJson`) is the upstream editor's array export: `frames[]` with `filename`,
  `frame`, `rotated`, `trimmed`, `spriteSourceSize`, `sourceSize`, `duration`; `meta.frameTags[]` with `name`, `from`,
  `to`, `direction` (`forward | reverse | pingpong | pingpong_reverse`), `color` and, where the tag has a count,
  `repeat` as a string (`"3"`) as that exporter writes it *(chosen)*; `meta.slices[]` with `name`, `color` and
  `keys[]` of `frame`, `bounds {x, y, w, h}`, and where set `center {x, y, w, h}` and `pivot {x, y}`. A hidden key is
  `bounds` of width and height 0.

## The plants

Each plant is the sprite tool's own, chosen by **`DEEP_2377_PLANT=<name>`** *(chosen)* in the tool's environment, as
#516's are chosen by `DEEP_516_PLANT`. The tests set it only on the child they spawn and strip every other
`DEEP_<n>_PLANT` and `GIT_*`. Each planted test first reads the plant's own output values (that it is that wrong
importer), then hands them to the same judge the right importer's output passes, which must fail naming what the
criterion names, and then runs the right importer through that judge.

| Plant | Imports wrong | The judge's failure names |
|---|---|---|
| `ignores_direction` | Plays every tag forward, first to last; all else unchanged | `clip back`, playing 1 2 3 4 where the tag plays 4 3 2 1 |
| `ping_pong_pass_is_round_trip` | Counts a ping-pong's run there and back as one pass, so bounce (repeat 3) plays 0 1 2 1 0 1 2 1 0 1 2 1 0 | `clip bounce`, 13 frames (1900 ms) and 7 frames (1050 ms) |
| `keeps_first_box` | Gives each slice its first key's box on every frame it covers (a zero-width first key still hides it) | `slice hit at frame 3 (frame.2)`, its row `hit,2,2,3,10,12,,,,` |
| `pivot_from_frame_corner` | Puts an anchor at pivot ÷ frame size, from the frame's corner: feet at (0.375, 0.875) | `anchor feet on frame.0`, `[0.375,0.875]` |
| `drops_centers` | Writes every slice's row with the four nine-part cells empty | `slice panel at frame 1 (frame.0)`, its row `panel,0,4,4,24,24,,,,` |
| `sheet_reads_no_slices` | From a sheet's JSON reads `frameTags` and not `slices`: the `slices` table holds no row (or isn't written) | the first missing row, `hit,0,2,3,10,12,,,,` (`hit at frame 1 (frame.0)`) |

## Fixtures

Built by `fixtures.ts` from the Aseprite file format's public spec (header, frame, layer 0x2004, cel 0x2005 type 2
compressed RGBA, tags 0x2018 with direction byte and repeat word, slice 0x2022 with flags 1 = nine-part and 2 = pivot)
and the PNG spec, zlib at level 0, so the bytes are the same on every run:

| Fixture | SHA-256 | What it is |
|---|---|---|
| `walk.aseprite` (2,197 B) | `edf51fa7156c1d96a4c58621f2b961bcc7e4cc60dc218f8cd816de361c6a0577` | 16 × 16 px, 32-bit, two layers (`body`, `shadow`), 4 frames of 100, 150, 200 and 250 ms; tags `ahead` 0–3 forward, `back` 0–3 reverse, `sway` 0–3 ping-pong, `bounce` 0–2 ping-pong repeat 3; slices `hit` (frame 0: (2, 3) 10 × 12; frame 2: (4, 2) 9 × 13), `flash` (frame 0: (1, 1) 4 × 4; frame 1: width 0), `feet` (frame 0: (2, 1) 10 × 15, pivot (6, 14)) |
| `walk.json` | `d72390e1361efd6410df98bffe802f16608387343f399168af20820b9fa97654` | its export as a sheet with JSON, the same tags and slices |
| `walk.png` | `70aab04ba22036fa63aec4139c634eef81271ba6977cf5d5b9bbf496306d2e97` | 64 × 16 RGBA, frame k untrimmed at (16k, 0) |
| `panel.aseprite` (2,938 B) | `a2f5c74d429a1a3d6225e51650be53ea1afc84564cff022cfdcedb6e9bd32ed0` | 32 × 32 px, two layers, 1 frame of 100 ms; tag `still` (a file needs a tag at the base); slice `panel` (4, 4) 24 × 24 with center (8, 8) 8 × 8 |
| `panel.json` | `616ae74c4a803b4926c8e724547d9c5d29f73406ca14becd41ffcd04323ea468` | its sheet's JSON |
| `panel.png` | `5ca5cc02af23b78762e931ff9264f784bb090e009020b470836e34c26b0dffb3` | 32 × 32 RGBA |

The fixtures are two files *(chosen)*: feet's anchor values need a 16 × 16 px frame, and panel's 24 × 24 px box needs a
larger one. Expected rows: hit `0,2,3,10,12` and `1,2,3,10,12`, `2,4,2,9,13` and `3,4,2,9,13` (no center); flash `0,1,1,4,4`
only; feet frames 0 to 3 at `2,1,10,15`; panel `0,4,4,24,24,8,8,8,8`. Clips: ahead 0 1 2 3, back 3 2 1 0, sway
0 1 2 3 2 1 (loop, 700, 700 and 1,050 ms), bounce 0 1 2 1 0 1 2 (ends, 1,050 ms).

## AC6, the budgets

`ac6-budget.test.ts` reads `benchmarks/budgets.json` with `benchmarks/tasks/` (`scripts/budget-tasks.mjs`) and asks
for one task `sprite-import-tags-slices` *(chosen)* naming `#2377.380340e5` in `criteria` with `targets.import_ms` of
1000 or less (the fixture's import under 1 s), and the existing `canvas-no-import-show` (#515's "a document with no
import gains no work") naming it too *(chosen: that task already shows a document with no import against the merge
base)*. It times nothing and runs no command; with both present it fails `INCONCLUSIVE:`, since the verdict is the
reference Mac's in the local preflight against the merge base, never a reading here. So the folder has no timed file
and no `lane.json`.

## Not covered here

The issue's Proof asks for a recording of the three tags playing attached to the PR; no test reads it. Scope's
`ping_pong_reverse` is named by no criterion and has no test. The fragment's atlas rows are not read: no criterion
names how an ending clip draws.

## What passes at the base

Nothing. AC1's first test's frame orders and durations hold at the base (#516 already plays a tag in its direction);
that assertion guards existing behavior, and the test fails at `plays`. See `BASE-FAILURE.txt`.

## Run them

```sh
npm ci                                   # once, if node_modules is missing
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/2377
node node_modules/typescript/bin/tsc -p tests/acceptance/2377/tsconfig.json
```

No hub, no built CLI, no Rust, no GPU, no network, nothing timed. Each test spawns `node` on the sprite tool with its
own `timeout`, and imports `../2039/fixtures.ts` (no test runner) for two constants. Remove any
`tests/acceptance/2377/node_modules/` vitest leaves.
