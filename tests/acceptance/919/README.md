# Acceptance tests for #919: sprite sheets out

Written blind from issue #919 (its Scope, Fields, seven acceptance criteria, Proof and Not in scope; it has no
comments), the design sections it links, and base commit `654f38c25e` ("Merge pull request #5496"; it holds
`36f1f65a65`, the base the job named). No implementation existed or was read, and no other worktree, branch, stash or
pull request. The implementer doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this
job (design: Dogfooding).

## What was read

- The issue (`gh issue view 919`) and `node scripts/design-section.mjs --issue 919` (Films and figures on the canvas;
  Export; Asset job: imports; Look `look@1`: indexed basis; Occurrence list).
- AGENTS.md, `docs/adr/0001-code-carries-no-comments.md`, `scripts/proof-change.mjs` (`readIssue`, `criterionId`).
- At the base, only for how surfaces are driven: the suites `501/` (README, helpers: the `deep-show run` scenario,
  `export` calls, receipts, PNG decoding), `516/` (helpers, fixtures, AC3's taste test), `1250/` (helpers: the
  indexed look built on `157/`'s `lookOf`, the scenario's `planted` key), `157/`, `449/` README, `464/` light test,
  `491/` and `492/` (markers, clips, placements, hitstop time remaps), `969/` (`budget-run.mjs`, AC6's budget test),
  `507/` taste test and `docs/evidence/516/taste.json`; `crates/deep-show/src/export.rs` (`parse`, `planted`),
  `crates/deep-show/src/export/run.rs`, `crates/deep-show/src/clip.rs` (`indexed_of`), `crates/deep-show/src/main.rs`
  (calls, `planted`), `packages/jobs/import/index.ts` and `packages/jobs/import/sprites/` (`sprites.mjs`,
  `sheet.mjs`), `packages/jobs/asset-tools/check/pixel.mjs` (`gridHolds`), `scripts/budget-tasks.mjs`,
  `scripts/benchmark.mjs` (`workOf`, `reportOf`) and `scripts/proof-runs.mjs` (`twins.json`).

## What the base does

Every fixture document is presented at the base with no error: the burst and the sword cut with only
`literal_time_with_tempo_map` warnings (their keys, section markers and placement start are literal times beside a
tempo map), the indexed item lit and unlit with no issue. `export` knows no `sheet` target: `export/run.rs`
special-cases `pdf`, `page`, `web`, `gltf` and `gif`, then looks up a sealed `export.target@1` entry, and a codec with
none falls to a qualified encode tool; for `sheet` there is neither, so the export answers `{"outcome": "blocked",
"code": "no_encode_tool", "codec": "sheet", …}`. Neither planted name is known, so a scenario naming one answers
`{"ok":false,"code":"bad_input"}`. The sprite import reads only the first image, no `frames[i].page`, `meta.pivot`
or `meta.beats`, and has no `markers` output. So every test fails at the base: each export test on the blocked
export, each planted test on `bad_input`, AC6 on the missing budget tasks. `BASE-FAILURE.txt` is that run.

## Run them

```sh
npm ci   # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/919 --testTimeout=600000 --no-file-parallelism
```

Each file builds `deep-show` (features `full`) once in `beforeAll` through `../501/helpers.ts` `useShow` and copies it
to a temporary folder. `budget-run.mjs` runs `target/debug/deep-show` (or `$CARGO_TARGET_DIR/debug/deep-show`). The
suite needs no `lane.json`: no file holds a timed grant, and AC6 takes one plain reading.

## Criteria and tests

Each test's title starts with `AC<n> #919.<id>`.

- AC1 `#919.a10e2f30`, `ac1-cells.test.ts`:
  - 18 frames of one 83 × 68 cell (the 81 × 66 union plus 1 px a side) in one row, 33 or 34 ms each summing to 600
    within 0.5 ms of every flick, and the emitter at pivot (49, 49) of every cell
  - a planted exporter that crops each frame to its own bounds gives cells of different sizes and fails, naming frame 1
- AC2 `#919.9e45f194`, `ac2-import.test.ts`:
  - the import's 18 frames equal the cells byte for byte, the clip burst holds frames 0 to 17 for the JSON's
    durations, the beat comes back as a beat marker in frame 6, and the pivot (49, 49) as the flipbook's anchor
  - a flipbook item drawing the import at 30 fps shows, in each frame's time, a picture equal by BLAKE3 to the live
    render of the burst at that frame's time, on this machine
- AC3 `#919.e336a1cc`, `ac3-indexed.test.ts`:
  - with the look's light target off, every pixel of every cell is a palette color at alpha 0 or 255, and pixel.grid
    passes on the sheet
  - with light: separate, the color sheet passes pixel.grid and the light sheet holds the light target's
    (200, 100, 0) at exactly the glow's pixels of each cell and nothing elsewhere
  - with light: bake, the glow's (200, 100, 0) over a clear pixel becomes (255, 128, 0) at alpha 200, and over a
    colored one the saturated sum at alpha 255
- AC4 `#919.18f06ef6`, `ac4-beats.test.ts`:
  - the hitstop match at 0.06 s holding 140 ms is a hit at 60 ms in frame 1 holding 140 ms, and the beat marker at
    0.30 s a beat at 300 ms in frame 9 holding 0, and nothing else
  - a planted exporter that drops beats fails, naming the missing beat
- AC5 `#919.8323076b`, `ac5-pages.test.ts`:
  - at max 256 the 83 × 68 cells run 3 a row and 3 rows a page: frames 0 to 8 on burst.png and 9 to 17 on
    burst-1.png, each named by its page, and the import reads both pages as one flipbook of the 18 cells in order
  - exporting the same revision twice, in two runs, writes byte-identical pages and JSON
- AC6 `#919.f956c323`, `ac6-budget.test.ts`:
  - budget tasks hold twelve 1 s effects at 30 fps exported to sheets in 96 × 96 cells under 2 s together, and a
    piece with no sheet export to the merge base's work, for the budget window; one reading here, and the verdict is
    the window's
- AC7 `#919.f51495ba`, `ac7-taste.test.ts`:
  - the check run writes the burst sheet and the indexed-look sheet as exported, and the recorded taste call on
    exactly those files says they look right; with none the run is INCONCLUSIVE, never PASS

Planted exporters (`twins.json`): `sheet_crops_each_frame` (AC1) and `sheet_drops_beats` (AC4), reached by the
scenario's `planted` key as #1250's are (`{"planted": "<name>"}` beside `calls`), resolved where `export::planted`
resolves #501's names. `sheet_crops_each_frame` writes each frame cropped to its own bounds (so frame 0's rect is the
four sparks at their start and frame 1's is larger); `sheet_drops_beats` writes no hit or beat under `meta.beats`.
Each writes its files and answers `exported` otherwise.

## Surfaces assumed

### The export call

```json
{"call": "export", "doc": "<ULID>", "out": "<dir>/<name>.json", "range": ["0f", "<n>f"], "frame_rate": [30, 1],
 "video": {"codec": "sheet"},
 "sheet": {"item": "<item ID>", "pivot": "<item ID>#<anchor>", "padding": 1, "max": 2048, "scale": 1, "loop": false, "light": "bake"}}
```

- `sheet` sits at the call's top level, as the issue's field does, with `video.codec: "sheet"` naming the target as
  every other target is named. The tests leave out fields at their issue defaults (padding 1, max 2,048, scale 1,
  loop false, light bake, pivot center); they pass `item`, and `pivot`, `max` and `light` where a criterion needs them.
- `range` is `[in, out)` in frames, so `["0f", "18f"]` is 18 frames, 0 to 17, frame k at `k × 23,520,000` flicks.
- `out` names the JSON; `<name>` is its file name without `.json`.
- The reply is `{"outcome": "exported", "receipt": {…, "sheet": {"pages": [sha256…], "light": [sha256…], "json":
  sha256, "cell": [w, h], "frames": n, "cols": c}}}`. `light` is `[]` without `separate`; every hash is the SHA-256 of
  the file's bytes, in page order.

### The files

- Page 0 is `<name>.png`, page p ≥ 1 `<name>-<p>.png` (pages count from 0). With `separate`, light page 0 is
  `<name>-light.png` and light page p ≥ 1 `<name>-light-<p>.png`. Then `<name>.json`. Nothing else is written beside
  them: the tests list the folder.
- Pages are 8-bit RGBA PNGs (colour type 6; 2 or 3 would decode too). A page is `cols × w` wide and
  `ceil(frames on it ÷ cols) × h` high.

### The JSON

The array form of a sprite editor's sheet JSON:

- `frames[i]`: `filename` (a string, not judged), `frame: {x, y, w, h}` (integers), `duration` (integer ms), `page`
  (integer, from 0), and the array form's other keys as the import reads them (`rotated: false`, `trimmed: false`,
  `spriteSourceSize`, `sourceSize`).
- `meta`: `image` (`<name>.png`), `size`, `cell: {w, h}`, `frame_rate: [30, 1]`, `loop` (false here), `columns`,
  `pivot: {x, y}` (integers, cell pixels from the cell's top left), `frameTags: [{name, from, to, direction:
  "forward"}]`, `beats: [{kind, time, frame, hold}]`.
- `beats`: `kind` is `"beat"` for a marker of kind beat and `"hit"` for a hitstop match; `time` is integer ms from the
  range's start; `frame` the frame it falls in; `hold` integer ms (0 for a beat marker, the match's hold for a hit).
- Layout: `columns = min(frames, ⌊max ÷ w⌋)`, rows a page `⌊max ÷ h⌋`; frame j of its page sits at
  `x = (j mod columns) × w`, `y = ⌊j ÷ columns⌋ × h`.
- Durations: frame k lasts `round(1000(k+1)/30) − round(1000k/30)` ms, so each is 33 or 34 and the running total
  stays within half a millisecond of `1000(k+1)/30`; checked in integers as `|30 Σ − 1000(k+1)| ≤ 15`.

### Cell, pivot and placement

- The cell is the union of the item's evaluated bounds over the range, in document pixels (in an indexed look, target
  pixels × `scale`), plus `padding` on every side: "plus 1 px" read as 1 px a side.
- Cell pixel (x, y) shows document point `(u0 − padding + x ÷ scale, v0 − padding + y ÷ scale)`, (u0, v0) the union's
  top left. The pivot is the anchor's document point less that origin.
- Cells are the item alone on a transparent background; AC1 judges a cell pixel drawn when its alpha is 128 or more.

### The fixtures

- The burst (`burstDoc`): a 160 × 120 film at 30 fps, span 0.6 s, no look, with a `group@1` item `burst` (anchor
  `emitter` at (80, 80)) and four 6 × 6 rects parented to it, each starting at box (77, 77) and moving linearly over
  0.5 s, then held: up to y 32, left to x 32, right to x 107, down to y 92. Union x 32–113, y 32–98 (81 × 66), cell
  83 × 68, origin (31, 31), pivot (49, 49). A section marker `burst` (name `burst`) at 0 s and a beat marker `pop` at
  `1:2b` on a tempo map of one 300 BPM segment in 3/4, three beats long, so the beat is at 0.2 s (frame 6). The
  design's Marker section takes beat markers only from the tempo map or a beats bake, and the base refuses an authored
  beat at a literal time (`marker_needs_bake`), so the beat is placed on the tempo map.
- The sword cut (`swordCutDoc`): a film of span 0.6 s, a rect `blade` moved by clip `cut` through slot `s` of placement
  `p`, a time remap `stop` with a hitstop match at 0.06 s holding 0.14 s, a section marker `cut` and a beat marker at
  `1:2b` on a tempo map of one 200 BPM segment in 2/4, two beats long, so at 0.3 s; exported over 15 frames. Expected `meta.beats`: `[{"kind": "hit", "time": 60, "frame": 1, "hold": 140}, {"kind": "beat",
  "time": 300, "frame": 9, "hold": 0}]` and nothing else.
- The indexed item (`indexedDoc`): a 320 × 180 target at look scale 2 (document 640 × 360), an 8-colour palette whose
  role `hot` is `#c86400` (200, 100, 0), and a `group@1` `fx` holding `core` (p3, target box 150, 80, 10 × 10), `ray`
  (p5, 160, 84, 8 × 1, a one-pixel run for `pixel.grid`) and a `group@1` `glowing` with `params.blend: "add"` holding
  `glow` (hot, 146 + k, 78, 6 × 4 at frame k), over 6 frames. The glow is additive through its group because the base
  refuses `blend` as a field of an item (`unknown_field`, items/glow/blend), while a group's `params.blend` takes
  `add`. Union x 146–168, y 78–90, cell 24 × 14 at sheet scale 1, origin (145, 77). The look's
  `basis.indexed.light` is `"none"` for the unlit test and `{"max": 255}` for the lit ones; the look is built as #1250
  builds its indexed look, from `157/`'s `lookOf`.
- The budget piece (`budget-run.mjs`): twelve `group@1` effects of four sparks each, 1 s at 30 fps, each moving 44 px
  from its centre so its cell is 96 × 96 at the default padding.

### The import

The sprite tool is found as `packages/jobs/import/index.ts` registers it (kind `import`, a tool named `sprites…@x.y.z`)
and run directly, as `969/budget-run.mjs` runs its tool: `node <dir>/<entry>` in the tool's folder, one line
`{"params": {"from": "sprites"}, "inputs": {"file": "<json b64>", "image": ["<page 0 b64>", "<page 1 b64>", …]}}`,
pages in page order. It answers `{"outputs": {name: b64}}`:

- `frame.<k>`: frame k as a PNG equal, pixel for pixel in RGBA, to cell k; pages are joined in frame order.
- `clips`: `{"<tag>": [{"frame": k, "ms": duration}, …]}`, the JSON's durations.
- `atlas`: the atlas PNG, named in the fragment's `assets` by its SHA-256.
- `fragment`: a document holding one flipbook item per tag, named for the tag, whose `params.atlas.anchor` is
  `[pivot.x ÷ w, pivot.y ÷ h]` and `at.pos` is `[pivot.x, pivot.y, 0]`, so it covers the fragment's `w × h`. It stays
  a document the base check accepts.
- `markers`: a new output beside `clips`, a JSON object of markers by ID, each beat as `{"kind": "beat", "t": <integer
  flicks or a time literal, from the sheet's start>}` and each hit as `{"kind": "hit", "t": …, "hold": …}`. They are
  not put in the fragment's `markers` section: the design's Marker section takes beat markers only from the tempo map
  or a beats bake and has no `hit` kind, so a fragment holding them would be refused at check (`marker_needs_bake`,
  `bad_marker_kind`).

### The flipbook against the live render (AC2)

The fragment is presented as a second document with `transport: {span: "0.6s", frame_rate: [30, 1]}` added, its atlas
put in the evidence store. For each frame k, `eval` with `pixels: true` draws the fragment at the middle of frame k's
JSON time and the burst at `k × 23,520,000` flicks; the fragment's picture (`w × h`) must equal the burst's picture
cropped at the origin (31, 31), `w × h`, by BLAKE3 of the BGRA bytes. Off macOS it is `INCONCLUSIVE` (platform), as
the issue's Proof says.

### pixel.grid and light (AC3)

`gridHolds([{name, bytes, frame: 1}], <the 8 palette hexes>, [24, 14])` from
`packages/jobs/asset-tools/check/pixel.mjs` must answer `[]`. The light sheet's RGB is (200, 100, 0) exactly at the
glow's target pixels of each cell and (0, 0, 0) elsewhere; its alpha isn't judged. `bake` over a clear pixel is
(255, 128, 0, 200); over the core, `min(p3 + (200, 100, 0), 255)` at alpha 255.

### Budgets (AC6)

Two tasks in `benchmarks/budgets.json` (or its composed `benchmarks/tasks/`) name `#919.f956c323`:
`["node", "tests/acceptance/919/budget-run.mjs", "sheets"]` with `limits.p50Ms` ≤ 2,000, and
`["node", "tests/acceptance/919/budget-run.mjs", "plain"]`, the same piece's 30 frames drawn by `eval` with `pixels:
true` and no sheet export, whose last stdout line reports `{"work": {"frames": 30}}` for the window to compare with
the merge base. Plain draws through `eval` rather than a PNG-sequence export because at the base a `png_seq` export
is written through a qualified encode tool (`export/run.rs`), and a first draft that used one didn't export here. The test takes one
reading of each and reads `INCONCLUSIVE`: the verdict is the window's.

### The taste call (AC7)

The check run exports the burst sheet and the baked indexed sheet and writes their page PNGs, unchanged, to
`<tmp>/deep-919-shown/<burst|indexed>-<sha256>.png`. `docs/evidence/919/taste.json` records the one call:
`{"criterion": "#919.f51495ba", "screenshots": [<the two SHA-256s>], "call": "looks_right" | "looks_wrong", "by",
"delegation", …}` as `docs/evidence/516/taste.json` does. No record, or one on other files, is `INCONCLUSIVE`.

## Readings where the issue leaves a choice

- "plus 1 px": padding 1 on every side, so the cell is the union plus 2 in each dimension.
- Page file names: the first page keeps `<name>.png`; later pages are `<name>-1.png`, `<name>-2.png`, …; light pages
  follow as `<name>-light.png`, `<name>-light-1.png`, ….
- `range` is half-open; times in `meta.beats` are from the range's start.
- A beat or hit's `frame` is the frame whose JSON time span holds its time.
- The pivot is in whole cell pixels.
- Tags take the section marker's `name`; the fixtures give each section marker the same ID and name.
- AC2's "at each frame's time" is the middle of the frame's JSON time span for the flipbook and the frame's flick for
  the live render.
- "its beats come back as … markers": as the import's own `markers` output, not inside the fragment document (The
  import, above), because the base's marker rules refuse a beat at a literal time and know no `hit` kind.
- The issue's "beat marker at 0.30 s" (and the burst's beat) is a beat marker on the tempo map at that time, the only
  way the base accepts a beat marker in a document.
- "a light of (200, 100, 0)": a mark of role `hot` (`#c86400`) drawn in a group whose `params.blend` is `add`; the
  indexed look's light target takes its palette color there.
