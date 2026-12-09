# Acceptance tests for #1548: a flat view draws the camera your input moved

Written blind from issue #1548 (its summary, Scope, five acceptance criteria and Proof line), the two design sections
it links and base commit `f982cff48a` ("Merge pull request #5180 …"), by a job that saw no implementation. No other
worktree, branch or pull request was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding).

One file per criterion (two for criterion 2, whose CPU reading is timed), one or two tests each and the planted twin
each criterion names. Every expected value is the issue's: 100 ± 0.5 device px, 0.5 px, 0 items, 0 mark bytes, under
25%, the marks meeting the view and its margin, byte-equal. No golden and no reference picture.

## What was read

- The issue's text, and `node scripts/design-section.mjs --issue 1548`: `docs/canvas-primitives.md` Draw path: GPUI
  or the GPU layer ("A flat view draws at the camera pose the input router latched: a pan transforms kept marks and
  evaluates and uploads nothing, and a zoom culls to the view and a margin. A scroll paints on whole device pixels,
  snapping the offset used for paint and never the stored one") and Frame budget (bytes uploaded in each frame,
  CPU per frame). AGENTS.md.
- At the base, for surfaces only: `crates/deep-gpu-layer/src/flat.rs` (`Flat`, `frame`, `build`, `draw`: no camera),
  `liveview.rs` (`Drawing.offsets`, the flat and scene branches of `draw`, `pixels`, `reused`), `live.rs` (the `live`
  call's arguments, its `events` and their `camera {session, azimuth}`, `capture`, `report: ["hashes"]`, the reply's
  frame and view rows), `main.rs` (`Planted` names, `--planted`); `crates/deep-canvas/src/camera.rs` (`Offsets`:
  azimuth, elevation, zoom, a pan "in u on the page of a flat document"); `crates/deep-marks-render/src/lib.rs`
  (`View`: zoom and theme); `crates/deep-show/src/input.rs` (#383's `presented`) and `efficiency.rs` (the efficiency
  bench's `settle`: `uploaded_bytes`, marks built, `cpu_ms`); `benchmarks/canvas.mjs` (the bench board, `board()`)
  and `canvas-judge.mjs` (`BOARD_ITEMS`, `DIRTY_BOARDS`); `crates/deep-gpu-layer/src/envelope.rs` (per-frame
  `encoded` and `uploaded_bytes`, the names reused here); the suites `383/`, `1561/` (its helpers, PNG reading and
  `TASTE.json`), `4820/` and `2660/` (lane files and test registration), and `scripts/lanes-lists.mjs`'s lane-file
  reading.

## What the base already does, which these tests don't credit

`deep-gpu run`'s `live` call opens a 2D document as a flat view and draws it with `Flat::draw`, which takes no camera.
Its `camera` event takes `{session, azimuth}` only, so every call here, which sends a flat `camera` event, is refused
with `bad_input` ("camera is {session, azimuth}"), and `--planted` with any of the four names below is refused as an
unknown name. The view row has no `camera`, `evaluated`, `uploaded_bytes`, `encoded` or `margin`.

## The surface under test

One binary, `deep-gpu` (package `deep-gpu-layer`), its `run` subcommand and its `live` call, the path the issue names
(`Flat::draw` in the live view). One scenario line in: `{"out": <folder>, "calls": [<live call>]}`; one answer line
out, `{"ok": true, "replies": [...]}`. Everything below exists at the base except what is marked new.

### The `live` call

`{"call": "live", "look": <look@1>, "fps": 60, "frames": n, "sessions": [{"session", "writer": "agent:a", "doc":
<payload path>, "size": [w, h]}], "events": [...], "capture"?: [frame], "report"?: ["hashes"]}`. Each session's
`size` here equals its document's `size`, so at zoom 1 one u is one device px. Frames are numbered from 1; a session
listed in `sessions` opens at frame 1, before that frame's events.

**New: the `camera` event on a flat session.** `{"frame": k, "camera": {"session", "pan": [dx, dy]}}` and `{"frame":
k, "camera": {"session", "zoom": f, "at": [x, y]}}`: what the input router latched from a drag of `[dx, dy]` device px
and from a pinch or scroll zoom by factor `f` with the pointer at `[x, y]` device px. The view's pose is a pan
`[px, py]` and a zoom `z`, at first `[0, 0]` and 1, and a page point `p` (u) draws at device px `z × p + [px, py]`
(the fixtures' px per u at zoom 1 being 1). A `pan` event adds `[dx, dy]` to the pan; a `zoom` event multiplies `z`
by `f` and sets the pan so the device px under `at` shows the same page point it did. The pose applies from frame
`k`'s draw on; an event at frame 1 applies before the session's first frame. The 3D `azimuth` form is unchanged.

**New: on each view row of a flat session**:

| Field | What it is |
|---|---|
| `camera` | `{"pan": [px, py], "zoom": z}`: the pose the view latched for this frame, as above |
| `evaluated` | the items the frame evaluated (the motion program and the layout that make its marks); the first frame's is at least the document's item count |
| `uploaded_bytes` | the bytes of mark data the frame uploaded to the device: the scene encoding, its buffers and its glyphs; above 0 on the first frame |
| `encoded` | the marks the frame encoded for the GPU, the look's ground mark included |
| `margin` | the margin around the view, in device px on each side, that the frame culls to |

`drawn`, `final` (with `capture`), `pixel_hash` (with `report: ["hashes"]`) and the frame row's `cpu_ms` are read as
they are at the base. A frame whose pose changed is drawn (`drawn: true`); the suite reads what a view shows at frame
`k` as its last drawn frame at or before `k`.

### Planted programs

Each is reachable only through `deep-gpu run --planted <name>`; the snake_case form of the binary's other planted
names.

| Name | Criterion | The wrong program | What its failure must name |
|---|---|---|---|
| `draws_old_camera` | 1 | reports the latched `camera` on its view rows but draws the pose before the event | `frame 3, after the 100 px drag` |
| `rebuilds_marks_each_frame` | 2 | rebuilds and uploads every mark on each pan frame | `pan frame k evaluated n items` or `uploaded n mark bytes`, n above 0 |
| `culls_nothing` | 3 | encodes every mark of the board at any zoom | `encoded n marks, more than the m meeting the view and its margin` |
| `reuses_moved_raster` | 4 | on a pan, reuses the last frame's raster moved by the pan's offset instead of painting the kept marks at the pose | `px differ on item arc` |

## Criteria to tests

IDs are `#1548.` and the first eight hex digits of the SHA-256 of each criterion's text, whitespace collapsed.

| Criterion | File | Tests |
|---|---|---|
| 1 `#1548.f2ab9a4a` | `drag-zoom.test.ts` | the known mark (`fixtures/mark.json`, a 20 × 20 u accent square on a black page) moves 100 ± 0.5 device px after a 100 px drag at frame 3, measured as the shift of its coverage-weighted centroid in the read-back frames; after a 2× zoom at the pointer (200, 120) at frame 6 the centroid lands where a zoom about the pointer puts it, `2c − pointer`, within 0.5 px, so the point under the pointer moved at most 0.5 px; each frame reports the latched camera. Planted `draws_old_camera` fails naming frame 3. |
| 2 `#1548.ce481e2d` | `pan-counts.test.ts`, `pan-cpu.test.ts` | the bench board (below) at 1,000 and 10,000 marks panned [3, 2] px every frame from frame 2 to 12: each pan frame is drawn, moves the picture (`pixel_hash`), reports its camera, and has `evaluated` 0 and `uploaded_bytes` 0, while frame 1 counts the board. Planted `rebuilds_marks_each_frame` fails naming a count. The timed file pans each board [2, 1] px a frame for 90 frames and compares the frame rows' median `cpu_ms` over frames 31 to 91: under 25% apart passes. |
| 3 `#1548.6e7a8916` | `zoom-cull.test.ts` | the 10,000-mark bench board zoomed 8× at its center at frame 2 and panned [5, 3] px a frame to frame 6: each frame's `encoded` is at most the board's marks meeting the view grown by its reported `margin` (bounds touching count), plus the ground, and at least the marks meeting the view itself. A margin that reaches every mark is BLOCKED, since it proves no culling. Planted `culls_nothing` fails naming its count. |
| 4 `#1548.f30ce366` | `settled-pan.test.ts` | `fixtures/three-kinds.json` (a two-stop gradient rect `wash`, a white text line `title`, a 3 px stroked arc `arc`) in two sessions of one call: `panned`, dragged by [12.5, 7.5], [12.25, 7.75] and [12.25, 7.75] px at frames 2 to 4, settling at the odd offset (37, 23); and `fresh`, opened at (37, 23). What `panned` shows at frame 7 is byte-equal (decoded RGBA) to what `fresh` shows. Guards: the fresh render isn't blank and holds ink in each item's box; the settled frame moved. A difference is named by the items whose box at the pose, grown 3 px, holds the differing pixels. Planted `reuses_moved_raster` fails naming item `arc`. |
| 5 `#1548.2337450d` | `taste.test.ts` | the 10,000-mark bench board panned [160, 100] px at frame 3 and zoomed 2× at its center at frame 5; frames 2, 4 and 7 as shown are written byte for byte to `target/acceptance/1548/before.png`, `after-pan.png` and `after-zoom.png` and their SHA-256 printed. Then `TASTE.json` is read (below). |

The bench board is the efficiency bench's (`board()` in `benchmarks/canvas.mjs`, #854): 1280 × 800, rect `i` an 8 × 6
`muted` rect at `((i mod 100) × 12, ⌊i ÷ 100⌋ × 8)`, 10,000 of them, or the first 1,000 for #896's small board.
`helpers.ts` (`benchBoard`) makes the same board; the suite draws it in the live view, the flat view the issue names.

### The taste call

`TASTE.json`, written after the owner looks at the three screenshots from this run: `{"issue": 1548, "criterion":
"#1548.2337450d", "verdict": "looks_right" | "looks_wrong", "who", "when": ISO 8601, "screenshots": {"before.png":
sha256, "after-pan.png": sha256, "after-zoom.png": sha256}, "note"?}`. No file, or one recorded on other pictures, is
INCONCLUSIVE, never a pass; a blank screenshot is BLOCKED; `looks_wrong` fails. No other test reads a picture to judge
taste.

## Run them

```sh
npm ci                                    # once, if node_modules is missing
CARGO_TARGET_DIR="$PWD/target" CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-gpu
CARGO_TARGET_DIR="$PWD/target" CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 30 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/1548 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/1548/tsconfig.json
rm -rf tests/acceptance/1548/node_modules  # the test runner's cache, not part of the suite
```

- **Build.** Each file runs `cargo build --locked --bin deep-gpu` once (a no-op after the leased build above),
  honoring `CARGO_TARGET_DIR`, with `CARGO_INCREMENTAL=0` and `CARGO_PROFILE_DEV_DEBUG=0` unless set, and copies the
  binary out. A failed build fails each test with cargo's error; no cargo is `BLOCKED`, never a pass.
- **Platform.** Every test draws and reads back on macOS's Metal device; anywhere else it fails `INCONCLUSIVE:`.
- **Timing.** `pan-cpu.test.ts` is one reading under whatever load the machine has, printed with the load. Over 25%
  on a machine loaded past its core count reads `INCONCLUSIVE:`; over 25% otherwise fails.
- **Lane.** `lane.json`: alone (it builds a binary and drives the GPU), `pan-cpu.test.ts` timed, the two 10,000-mark
  files slow. This job edits nothing outside this folder.
- **Isolation.** Each test writes into its own temporary folder and deletes it; the taste test also writes its three
  screenshots under `target/acceptance/1548/`.

## The base run

`BASE-FAILURE.txt` (home folders as `~`, temporary folders as `<tmp>`), once recorded. At this commit it isn't: the
leased build of `deep-gpu` at the base was still waiting for its grant when the suite was committed, so no test has
run yet. What each file must do at the base, read from `live.rs`'s argument parsing: every call here sends a flat
`camera` event without `azimuth`, which the base refuses whole (`bad_input`, "camera is {session, azimuth}"), so each
test fails at "the live call was answered, not refused"; each planted twin fails first, where the base refuses the
unknown `--planted` name (`ok: false`). That is a reading of the code, not a run.
