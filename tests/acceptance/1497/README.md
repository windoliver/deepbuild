# Acceptance tests for #1497: still text sits on whole device pixels

Written first and blind, at base commit `850a2d2bf1` (origin/main), from issue #1497 (its problem, Scope, seven
acceptance criteria, Proof and dependencies), the design section it links and the base, by a job that never saw an
implementation; none existed. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft of this job (design: Dogfooding).

## What was read

- Issue #1497, and the two it depends on by their titles: #390 (one shaper, the canvas's glyph atlas, glyphs through
  the GPUI patch) and #140 (platform seams; the live-against-headless bar).
- `docs/canvas-primitives.md`, Text `text@1`: its Semantics already state the rule ("Just before drawing, a text that
  is upright and not moving at t has each line's baseline rounded to a whole device pixel, keeping its horizontal
  phases"; moving, rotating, skewing or panning text keeps its vertical phases until it settles; the rule sits above
  every draw path, outlined text included; a pure function of the document, t, the view and the display scale; only
  paint moves, by at most half a device pixel; glyphs stay unhinted). Also its `list` field (`gap`, `indent`) and Text
  animator props (`rotate`).
- At the base: `crates/deep-shell/src/ui/label.rs` (`place`, `pen`: each glyph at one of `deep_text::PHASES` = 8
  sub-pixel phases on each axis; outlines above 64 device px), `crates/deep-marks-render/src/raster.rs`
  (`Painter::glyphs`: Vello CPU at the glyph's exact place; `texts.<item>.glyphs` with `transform` and `outline`;
  `Painter::placed` for animated text), `crates/deep-marks-render/src/lib.rs` and `live.rs` (`render`, `raster`,
  `session`, `live`, the `planted` values each takes), `crates/deep-marks-render/src/macos.rs` (`present`: a live
  view's region moves every item by its origin; `session` presents a step's frames on the frame clock; `render`'s
  `rasterized`; `text@1` drawn through `label::paint_runs`, with no text animator), `crates/deep-text/src/shape.rs`
  (line height `round(1.3 × size)`; a list's `gap`), `crates/deep-canvas-marks/src/animator.rs` (`props.rotate`,
  `units: line`) and `crates/deep-canvas-marks/src/scene.rs`.
- Suites for conventions and helpers: `tests/acceptance/1479/` (big text, `render` against `raster`, `rasterized`),
  `140/view/` (glyphs.test.ts, parity.test.ts: #140's bar), `385/`, `390/`, `1496/` (whose `helpers.ts` this suite
  imports read-only: the build, the JSON-lines runner, PNG decoding, glyph rows and ink boxes, coverage), `496/`
  (animators and channels in a film), `2031/` and `2844/` (a build at the merge base).

## How to run

On macOS (GPUI's offscreen Metal renderer; elsewhere every drawing test fails `INCONCLUSIVE:`), from the repo root:

```sh
npm ci   # once, if node_modules is missing
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
scripts/lease cargo build --locked --bin deep-canvas-render
node scripts/throttle.mjs test --wait 30 -- npx vitest run --root tests/acceptance/1497 --no-file-parallelism --testTimeout=600000
npx tsc -p tests/acceptance/1497/tsconfig.json
```

Each file runs `cargo build --locked --bin deep-canvas-render` before its tests (a no-op after the build above; it
honours `CARGO_TARGET_DIR`). `ac7-atlas-entries.test.ts` also exports `git merge-base HEAD origin/main` with `git
archive` into `<target>/acceptance-1497-base/src-<rev>` and builds that tree's `deep-canvas-render` into
`<target>/acceptance-1497-base/target`, which takes as long as a first build. PNGs go to temporary folders that are
deleted. `lane.json` runs the folder alone (it draws on the GPU and builds with cargo).

## The surface under test

The issue names "the GPUI atlas", "Vello CPU snapshot", "a live frame", "a headless snapshot", a `deep-text-gpui` test
and display scales 1 and 2, but #4382 retired GPUI's own crate and `deep-text-gpui`. These tests drive the binary the
base already proves the canvas's text through, `deep-canvas-render`, with one addition, the planted value below.

- **The live frame** ("the GPUI atlas") is `deep-canvas-render render`: a document's view drawn headless through the
  app's frame path, text through `deep-shell`'s `ui::label` from `deep-text`'s atlas. The view's zoom is the window's
  scale factor, so **display scale** 1 and 2 are `view.zoom` 1 and 2, and device px = u × zoom.
- **The headless snapshot** is `deep-canvas-render raster` (Vello CPU) at the same zoom. Its `texts.<item>.glyphs`
  give each glyph's pen (`transform`), `advance` and `outline`: the shaped run, which these tests read for where each
  line's baseline is. The baseline in device px is the pen's y × zoom; **rounded** is `Math.round` of it.
- **Playing** is `deep-canvas-render session`, one step a frame at t = k/60 s, each writing its frame (`out`);
  **seeking** is a `render` line at that t.
- **A view that pans** is `deep-canvas-render live`: a `view.rect` of 100 × 60 u, then `moves` that put its origin
  0.25 u lower each frame for 16 frames, then its settle phase. Every move frame is written (`captures` `{phase:
  "move", dir}`) and the settle phase's last (`{phase: "settle", frame: "last", out}`).
- **Atlas entries** are `render`'s `rasterized` (#1479): the glyphs the canvas's atlas rasterized drawing the line, in
  a fresh process, so the count is every entry the page needed.

Every document is drawn in a role map whose `ground` is black and `ink` white, so a pixel's red channel ÷ 255 is the
text's coverage there. Every label is 13 u in the `body` face. Fixtures are built in the test files and `helpers.ts`;
there are no fixture files.

### The planted value the implementation must honour

| Name | Where | The wrong program | Used by |
|---|---|---|---|
| `always_snap` | the `planted` field of a `render`, a `raster` and a `live` line | every text's baseline is rounded to a whole device pixel, moving, rotated or in a panning view alike (the issue's "planted always-snap"); everything else draws as without it | AC4's twin (`render`), AC5's twin (`raster`), AC6's twin (`live`) |

At the base each of those commands refuses an unknown `planted` value with `bad_input`, so each twin fails there for
that reason. A planted value is a request field, never an environment variable (design: Wrong programs).

## Criterion → test

| Criterion | File | Tests |
|---|---|---|
| AC1 `#1497.96ae5838` at display scale 1, a 13 u `EEEE` at a fractional origin has one pixel row across each E's bottom bar, the row on the baseline, at 90% of peak coverage or more; today's code fails, naming the row and its coverage | `ac1-bottom-bar.test.ts` | "a 13 u label of EEEE at a fractional origin draws each E's bottom bar as one pixel row, the row on the baseline, at 90% of peak coverage or more, in the live frame at scale 1" (the base is the wrong program; `BASE-FAILURE.txt` shows it naming each row and its coverage) |
| AC2 `#1497.baa07d90` two lines of one text draw byte-identical glyph bitmaps for the same horizontal phase, at scales 1 and 2 | `ac2-lines.test.ts` | "each line of EEEE on two lines, and of a two-item list with a 0.3 u gap, draws byte-identical glyph bitmaps for the same horizontal phase in the live frame, at scale 1 and at scale 2" |
| AC3 `#1497.8408aa96` a live frame and a headless snapshot of the same still text agree at #140's bar, at scales 1 and 2 | `ac3-parity.test.ts` | "the live frame and the headless snapshot of a still 13 u label at a fractional origin agree at #140's bar, …, at scale 1 and at scale 2"; its twin: "the bar refuses a snapshot whose baseline sits half a device pixel below the live frame's, naming the run" |
| AC4 `#1497.a036f888` a label with a moving y channel moves its ink centroid by under 0.2 px a frame at a slow drift; a planted always-snap fails, showing whole-pixel jumps | `ac4-drift.test.ts` | "a 13 u label drifting 0.1 u a frame on its y channel moves its ink centroid by under 0.2 px a frame in the live frame at scale 1, 3 px over 30 frames"; twin: "the planted always_snap … fails, showing whole-pixel jumps" |
| AC5 `#1497.86e4a489` a label rotated 5° is not snapped, and a frame reached by seeking equals the frame reached by playing | `ac5-rotated-seek.test.ts` | "a 13 u label rotated 5° by its animator is not snapped: moved down 0.25 u at a time, its ink centroid in the headless snapshot moves 0.25 px each time at scale 1"; twin: "the planted always_snap … fails the rotated label …"; "every live frame of a document holding the rotated label and a label that drifts from 0.1 s to 0.4 s and stops, reached by seeking, equals the frame reached by playing to it, at scale 1" |
| AC6 `#1497.ab297371` while a view pans, a label keeps its offset from the view within 1/8 px; when the pan ends, its baseline is on a whole row | `ac6-pan.test.ts` | "while the view pans down 0.25 u a frame, the 13 u label keeps its offset from the view within 1/8 px in every live frame at scale 1"; "when the pan ends, the label's baseline is on a whole row: …"; twin: "the planted always_snap … fails the pan …" |
| AC7 `#1497.9dea4b1e` a still page of 200 labels rasterizes fewer atlas entries than on the merge base, and the report gives both counts | `ac7-atlas-entries.test.ts` | "a still page of 200 labels at fractional origins rasterizes fewer atlas entries in the live frame at scale 1 than on the merge base, the report giving both counts" (it prints both counts and names them in its assertion) |

Proof line ("a test that reads atlas coverage at scale 1 and scale 2 … plus one parity run through the snapshot
path"): AC1 and AC2 read the live frame's atlas coverage at scales 1 and 2; AC3 is the parity run.

## Readings where the issue leaves a choice

- **A fractional origin** is `at.pos` `[8.37, 6.1]` u. The shaped run puts a 13 u body line's baseline 13.229 u
  below the item's origin (half the leading above Inter's ascent in a 17 u line), so the baseline is at 19.329 device
  px at scale 1 and rounds to the row edge at 19, 0.329 px higher; the pens across are 8.37, 16.18, 24.00 and 31.81. An E's
  bottom bar is 1.066 u thick and its ink spans 1.14 to 6.96 u from its pen (its outline, read from `raster`).
- **The row on the baseline** is the pixel row whose bottom edge is the baseline rounded to a whole device pixel (row
  `round(baseline) − 1`), where an E's bottom bar ends once the baseline sits on a row. **Across each E's bottom bar**
  is the row's mean coverage over the whole pixel columns from 40% to 90% of the E's ink width (from its outline),
  clear of its stem and of its bar's antialiased end. **One pixel row … at 90% of peak coverage or more**: among the
  four rows above the rounded baseline and the two below, exactly one row reaches 90%, and it is the row on the
  baseline. **Peak coverage** is full coverage, the ink's own color (code 255 over the black ground): a run smeared
  across two rows has no row near its own dimmed brightest pixel, so reading peak as the frame's brightest pixel would
  let the smear pass. 90% is the issue's drafted value.
- **Two lines of one text**: `EEEE\nEEEE`, and the same text as a list of two items with `marker: none`, `indent: 0`
  and `gap: 0.3` u. A horizontal text's line height is `round(1.3 × size)` = 17 u at the base, a whole number of
  device px at scales 1 and 2, so the plain text's lines share a vertical phase already (its baselines are 19.329 and
  36.329 u, and the base's atlas rasterizes 4 glyphs for its 8); the list's 0.3 u gap puts its second line at 36.629 u,
  another phase (8 rasterized), which is where "one letter can look different from one line to the next" shows.
  **Byte-identical glyph bitmaps for the same horizontal phase**: the two lines hold the same glyphs at the same pens
  across, so each line's band of pixels (its glyphs' columns plus 2 px, from 13 u × zoom above its rounded baseline
  to 3.25 u × zoom below) must be equal byte for byte, RGB, with the bands aligned on their rounded baselines.
- **#140's bar** is its criterion 6's comparison of a 2D writer layer, read for one glyph run as #1479 and #1496 read
  it: the run's summed coverage within 2% of the snapshot's, its coverage centroid within 0.1 device px, and the
  interior pixels within one 8-bit code value on 99.9%. **Interior** is read test-side as farther than 2 px (on either
  axis) from any pixel either side draws at partial coverage, since a text frame lists no edges; #140's 1.5 px is from
  the edges, which lie inside those pixels. The text is `Hamburgefonstiv EEEE` at `[8.37, 6.1]` u, one run filling a
  190 × 30 u figure, so the whole frame is the run's. The comparison is the live frame (`render`) against the snapshot
  (`raster`), each in its own process; #140's `deep-gpu` calls draw at scale 1 only.
- **A moving y channel at a slow drift** is a film whose channel takes the label's `at/pos/1` from 20.2 u at 0 s to
  32.2 u at 2 s, linearly: 0.1 u a frame at 60 frames a second. Frames 6 to 36 (0.1 s to 0.6 s, clear of the key at 0
  s) are drawn in order by one `render` process at scale 1. **Moves its ink centroid by under 0.2 px a frame**: the
  frame's coverage centroid's y moves under 0.2 px between each pair of frames; and so a label that never moved can't
  pass, the centroid moves the drift's 3 px over the 30 frames, within 0.25 px. **Showing whole-pixel jumps**: under
  `always_snap` some frame's centroid moves 1 px within 0.05.
- **A label rotated 5°**: a text's glyphs turn only through its animators at the base (an item's `at.rot` turns only
  images, #535), so the label carries one animator, `units: line`, `range` 0 to 1, `shape: square`, `mode: add`,
  `props: {rotate: 5}`, turning its one line by 5°. The live frame draws no text animator at the base (its glyphs come
  out upright), so whether it is snapped is read where it is drawn turned: the headless snapshot. **Not snapped**:
  drawn at `y` = 12.2, 12.45, 12.7 and 12.95 u at scale 1, its ink centroid moves 0.25 px each time, within 1/16; a
  snapped label moves by 0 or 1 px.
- **A frame reached by seeking equals the frame reached by playing**: the live frames of a film holding the rotated
  label and a label whose y channel moves from 0.1 s to 0.4 s and then holds, at t = k/60 s for k = 0 to 36. Played:
  one `session`, a step a frame in order. Sought: one `render` line a frame, the lines sent latest first so no frame
  follows the one before it. Each pair equal byte for byte. The frames span still, moving and stopped again, where a
  rule that read frame history (settle after n still frames, say) would differ.
- **While a view pans, a label keeps its offset from the view within 1/8 px**: the label's offset from the view is
  where the document puts it less the view's origin; the label keeps it when its ink centroid plus the view's origin
  (device px) stays within 1/8 px of the first move frame's, frame after frame. The pan moves 0.25 u a frame, a whole
  number of eighths, so today's eight vertical phases hold the offset exactly and a rounding to whole pixels misses it
  by up to half a pixel. **When the pan ends** is the settle phase's last frame; **its baseline is on a whole row** is
  AC1's measure of each E's bottom bar in that frame, the view's origin then at 4 u, a whole number.
- **A still page of 200 labels**: a 820 × 420 u figure holding `Label 1` … `Label 200` on a 10 × 20 grid, each at an
  origin whose fractional parts vary ((37i mod 100)/100 across, (61i mod 100)/100 down). **Fewer atlas entries than on
  the merge base**: `rasterized` from a fresh `render` of the page at scale 1 by the checkout's binary is less than by
  the merge base's. **The report gives both counts**: the test prints both and its assertion names both.

## Not tested

- **Outlined text (#1479) holding its 0.1 px bar across the size limit** (Scope) has no criterion of its own here;
  #1479's suite holds that bar.
- **Vello GPU** (Scope: one baseline for the GPUI atlas, Vello CPU and Vello GPU): no criterion names it, and a text
  layer draws on Vello GPU only when GPUI can't draw the layer.
- **A view that is zooming** (Scope) has no criterion; AC6 pans only.
- **Layout, hit tests and fit checks keep reading the shaped run** (Scope) has no criterion; these tests read the
  shaped run's pens from `raster`'s `texts` and round them themselves, so they hold whether that report gives the
  shaped pen or the snapped one.
