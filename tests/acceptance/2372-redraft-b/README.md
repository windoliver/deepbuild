# #2372 acceptance tests, blind redraft b: AC6's per-frame work

Blind redraft b of one clause of windoliver/deepbuild#2372 ("Sprites written as rows"). Written at base `2a831022ca`
from the issue (body, Scope, Fields, the criteria, Proof, and the owner's comment that `sprite.rows` is built at the
base as `deep-rows@1.0.0`), its design sections (`node scripts/design-section.mjs --issue 2372`: Scenes, physics and the
canvas core; Extension API; Asset job: pixel kinds; Pack: pixel@1 drawing on a grid; Check input: pixel kinds, with
their as-built notes), the design's Mark set: atlas tiles and Image `image@1`, `AGENTS.md`, the brief and the base
commit alone. No implementation of #2372 and no other draft of these tests was seen. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## Clause to test

IDs are `#2372.` plus the first 8 hex of the SHA-256 of the checkbox's text, trimmed, whitespace collapsed (checked
here: `844a7868`).

| AC | ID | Clause | Test (file: title) |
|---|---|---|---|
| AC6 | `#2372.844a7868` | "a piece that draws a flipbook made from rows gains no work per frame over one drawn from files" | `ac6-per-frame-work.test.ts`: `AC6 #2372.844a7868 a piece playing a 4-frame walk written as rows and packed into an atlas runs no more operators in any frame, and once a first pass of 60 frames has loaded its atlas makes no more allocations in any of the next 60, than one playing the same walk from a sheet file` |

Only this clause. AC6's two timed budgets (64 frames of 64 × 64 px written under 50 ms, one frame read under 5 ms) and
the other criteria are not in this folder.

## A base fact the brief gives

On the base, `deep-show`'s `frames` call counts every heap allocation the whole process makes while a frame runs
(`crates/deep-show/src/counting.rs`, `count_allocations`, read in `crates/deep-show/src/frames.rs`). The first frame a
piece draws also loads and decodes its image assets, so that frame's count follows the bytes of those files: two PNG
files of the same pixels, encoded differently, can decode with a different number of allocations.

Read at the base by this job (BASE-RUN.txt), the same holds past the first frame: through about frame 33 of a
piece's first 60 frames its count steps between 603 and 604 in a pattern set by the atlas file's bytes, the same in
every run of that piece, and the two atlases here, the same pixels in different bytes, step differently. A second
pass over the same 60 frames reads the same for both, frame by frame. So the first pass measures loading a file, once,
not the work a piece does per frame. The test holds operators run (`ran`) on every frame of both passes, and
allocations on every frame of the second.

## What the test holds

- **The walk** (built in code): 4 frames of 16 × 16 px over a 5-color palette given as a list (`#202030`, `#6a3d7a`,
  `#c0504d`, `#e8a060`, `#f4e8c8`), legend `.` → `none`, `k` → 0, `p` → 1, `r` → 2, `o` → 3, `w` → 4: a head, a
  body with a belt, and two legs whose columns differ in each frame, so the four frames are four distinct pictures.
- **The flipbook made from rows**: `packages/jobs/asset-tools/pixel/run-rows.mjs` (`sprite.rows`) on the walk's rows
  must write `frame.0` to `frame.3`; `run-atlas.mjs` (`atlas.pack`) packs those four PNGs, named `frame.0` to
  `frame.3`, with cell 16, padding 1 and size 72, and must place them as tiles 0 to 3. Both run as #2376's suite runs
  a tool: `{params, inputs}` as one JSON line on stdin, one JSON line out.
- **The flipbook from a file**: a 72 × 72 sheet PNG encoded by this suite (`encodeRgbaPng`, Node's zlib) holding the
  same four frames' pixels in the same layout (margin 1, separation 2, each frame's edge pixels extruded into its 1 px
  padding, the rest transparent), so the two atlases hold the same frames in different bytes.
- **The pieces**: two film documents, the same but for the atlas's hash: a camera and one `marks@1` image row over the
  atlas (`cell` 16, `margin` 1, `separation` 2, `padding` 1) at cell (1, 1), `tile` 0, `frames` 4, `frame_rate` 8.
  Each is shown by `deep-show run` in a process of its own (so neither piece starts in a process the other warmed),
  through `deep_show` and then two `frames` calls, each 60 frames one 60 fps frame apart from 0, two turns of the
  walk: the first pass loads the atlas, the second is the one whose allocations count.
- **The verdict**: on each frame k of both passes the piece made from rows must have `ran` ≤ the file piece's, and on
  each frame of the second pass `allocs` ≤ the file piece's; a missing or non-numeric reading fails. A failure names
  the pass, the frame and both pieces' `ran` and `allocs`. The test logs each pass's range and sum for both pieces.

A wrong program fails it: a flipbook made from rows that a piece draws with any work the file's doesn't take each
frame, such as frames written at another size or format that the canvas converts as it draws, or rows the canvas
reads again per frame, shows a higher `ran` or `allocs` on some frame.

## Choices this redraft made beyond the brief

- At the base the canvas core plays a flipbook as an atlas row whose `frames` and `frame_rate` columns step its tile
  (Mark set: atlas tiles), and art from any source reaches an atlas through `atlas.pack` (Pack: pixel@1: "art comes
  from … your own files, and `atlas.pack` … make the atlas"). `sprite.rows` writes one image per frame, so the
  flipbook made from rows is its frames packed by `atlas.pack` *(chosen)*.
- "One drawn from files" is a sheet file someone already has, in the layout the piece's `atlas` names, drawn
  directly; it doesn't go through `atlas.pack`, which would rewrite it into the same bytes as the rows' atlas and leave
  nothing to compare *(chosen)*.
- "Gains no work per frame" is read as no frame with more operators run or, once a first pass has loaded the atlas,
  more heap allocations, the two per-frame readings `frames` gives (#387) and #195's atlas budget reads *(chosen)*.
  The first draft held allocations from the first pass's second frame on; at the base it failed by one allocation on
  four frames while over all 59 the walk from rows allocated one less (BASE-RUN.txt), so it read the file's bytes, not
  per-frame work.
- `deep-show` is read from `DEEP_BIN_DIR` when given, else from this checkout's `target/debug`; with neither holding
  it the test stops `BLOCKED`, never a pass. Reading `target/` makes the folder run alone (`lane.json`, `binary`).

## Run it

```
DEEP_LEASE_WAIT=60 scripts/lease npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked -q -p deep-show
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/2372-redraft-b --testTimeout=1800000
node node_modules/typescript/bin/tsc -p tests/acceptance/2372-redraft-b/tsconfig.json
```

No hub, no GPU, no network, no model call. The test spawns the two tools with `node` and `deep-show run` twice.

## The base run

PASS at `2a831022ca` on arm64-darwin under a test grant (BASE-RUN.txt): both pieces read `ran` 2 to 9 over the first
pass (sum 127) and 2 on every frame of the second (sum 120), and allocations 603 to 604 on every frame of the second
pass (sum 36181) for both. The first draft, which held allocations on the first pass from its second frame on, failed
there on four frames by one allocation each; that run and why the test moved to a second pass are in BASE-RUN.txt.

## What this job could not run

- The reference Mac in the local preflight: the base run is on this machine, under load, and reads counts, not times.
- Linux: not run; the suite holds no per-platform value, and nothing here was read there.
- No planted program for this clause: the issue names none, and a blind suite can't plant the canvas. A mutant probe
  run outside the suite (the rows piece with a second animated row) read `ran` 3 against 2 and 92341 allocations
  against 36181 over the second pass, which the verdict fails (BASE-RUN.txt).
