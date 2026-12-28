# Acceptance tests for #5703: deep-shell covers the edge of every path it paints

Written first, blind, from issue #5703 (Background, Scope, three acceptance criteria), the design section it links
(`node scripts/design-section.mjs --issue 5703`: Marks, data and diagrams), `docs/adr/0025-gpui-paths-are-outlines.md`
and base commit `80408a1fe0`, by a job that never saw an implementation; no other branch, worktree or pull request was
read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job
(design: Dogfooding).

## What was read

- For surfaces, at the base: `crates/deep-gpu-layer/src/marks2d_call.rs` (the `layers` call, its `gpui` and
  `vello_cpu` sides, `runs` per side) and `main.rs` (`--planted` and its names), `crates/deep-marks-render/src/layer.rs`
  (`runs`: glyph runs and strokes only; `edges`), `crates/deep-marks-render/src/macos.rs` (the `gpui` side: an opaque
  fill as `Draw::Path`, a fill below opacity 1 as a `Mark::Shape` ear-clipped into a mesh, text through
  `label::paint_runs`), `crates/deep-canvas-marks/src/path.rs` (`fill`, ear clipping), `crates/deep-shell/src/ui/label.rs`
  (`OUTLINE_ABOVE`, `Shown::Path`, the outline's slabs, the baseline snapped to a whole row), `marks.rs`, `path.rs`,
  `render.rs` and `ui.wgsl` (`path_fs`: one sample a pixel, `inside` held wholly inside for a mesh and an outline).
- For conventions: `tests/acceptance/385/` (`helpers.ts`: `gpuReplies`, `layersCall`, `readLayers`, `coverage`, the
  role-map `LOOK`; `parity.test.ts`; its README), `tests/acceptance/458/pairs/README.md` (the `gpui-gpu-layer` pair),
  `tests/acceptance/5666/` and `5710/` (lease builds, `lane.json`, twins), `scripts/proof-change.mjs` (`criterionId`).

## Criteria

IDs are `#5703.` and the first 8 hex digits of the SHA-256 of the criterion's text, trimmed, white space collapsed, as
`criterionId` works it out. The issue writes its criteria as a numbered list, not `- [ ]` boxes; with the text
unchanged the IDs stay these.

| AC | ID | Criterion, short | Test | Expected base reading | Planted twin |
|---|---|---|---|---|---|
| 1 | `#5703.371c1907` | a triangle off the pixel grid and a glyph past the atlas, drawn by deep-shell: each item's summed coverage within 2% of Vello CPU's, centroid within 0.1 device px; main fails, naming the item | `ac1-coverage.test.ts` (2) | the first test FAILS naming `triangle` (centroid 0.227 px off) and `glyph` (0.203 px off), both sums within 2%; the twin test FAILS, `--planted paths_without_edge_coverage` being an unknown name | `paths_without_edge_coverage` |
| 2 | `#5703.be3fab37` | a translucent square split into two triangles along its diagonal: one color on every pixel inside, no seam, no pixel painted twice | `ac2-diagonal.test.ts` (2) | the first test PASSES (a guard: one sample a pixel paints each pixel once); the twin test FAILS, `--planted triangles_covered_apart` being an unknown name | `triangles_covered_apart` |
| 3 | `#5703.5b4b4d36` | the app's sparkline, before and after, smooth in the light and the dark theme | none | not a test | none |

Test titles:

- `AC1 #5703.371c1907 a filled triangle whose edges lie off the pixel grid and a 120 px glyph, drawn by deep-shell, each have summed coverage within 2% of Vello CPU and a coverage centroid within 0.1 device px of it`
- `AC1 #5703.371c1907 deep-shell drawing paths with no edge coverage, as main does (--planted paths_without_edge_coverage), fails the same reading, naming the triangle and the glyph`
- `AC2 #5703.be3fab37 a square filled at opacity 0.5, drawn by deep-shell as two triangles along its diagonal, has one color at alpha 0.5 on every pixel inside it`
- `AC2 #5703.be3fab37 deep-shell covering each triangle's edges on its own (--planted triangles_covered_apart) fails, every pixel off the one color lying on the shared diagonal`

**AC3 has no test here.** It is proven by pictures the implementer records from the real app, the sparkline before and
after in the light and the dark theme, and judges (AGENTS.md, Proof: screenshots from the real app on the PR).

## The surface

`deep-gpu run`'s `layers` call, as #385 and #4382 left it: one scenario line `{"out", "calls": [{"call": "layers",
"doc", "look", "by"}]}`, each writer layer drawn alone over transparent black at the document's size, scale 1, by each
side `by` names. The side named `gpui` draws through deep-shell (`crates/deep-marks-render/src/macos.rs`), which is the
issue's "drawn by deep-shell"; `vello_cpu` is Vello CPU. Each side lists `runs`, one coverage mask per glyph run
(`<id>:glyphs`) and stroke, drawn alone in white. Both files build `deep-gpu` once through `scripts/lease cargo build
--locked --bin deep-gpu` in this tree's target and copy it out under a temporary folder. The look is #385's role map.
No new call, field or binary is asked for; only the two `--planted` names below.

**AC1's layer** (`triangleAndGlyphDoc`, 256 × 200): `triangle`, a `path@1` filled opaque in `disc`, corners (16.37,
128.3), (100.61, 128.3), (58.49, 38.83); and `glyph`, a `text@1` of the one glyph `W` in `mono` (JetBrains Mono
Regular) at 120 px, at (144.3, 12). 120 px at scale 1 is past `OUTLINE_ABOVE` (64 device px), so deep-shell draws the
glyph as its outline's triangles. The two lie 40 px apart. Both sides draw the layer; the triangle's coverage is the
layer picture's alpha inside its box (14, 36) to (104, 132), which holds no other item, since a fill has no `runs`
mask; the glyph's is its `glyph:glyphs` run. Each is read as #385's oracle reads an item (`coverage`: alpha ÷ 255
summed over the mask, the centroid weighted at pixel centres) and compared with Vello CPU's: summed coverage within 2%,
centroid within 0.1 device px, each failure naming the item.

**AC2's layer** (`translucentSquareDoc`, 128 × 128): `square`, a `path@1` from (24, 24) to (104, 104) filled in `accent`
at opacity 0.5, which the `gpui` side ear-clips into two triangles along a diagonal and paints through deep-shell. Only
`gpui` draws it.

A refusal, a missing side, a missing glyph run, a reference that covers nothing or a square drawn empty is a problem
that starts `BLOCKED:`, so it never passes.

## Planted programs

Both are `deep-gpu run --planted <name>` names, as #385's were; with either, everything else draws as the shipped
build does.

| Name | How it is reached | The wrong program | Criterion |
|---|---|---|---|
| `paths_without_edge_coverage` | `deep-gpu run --planted paths_without_edge_coverage` | deep-shell draws every path it paints with no edge coverage, at one sample a pixel, as main does: fills, meshes, glyph outlines and stroke ends | AC1 |
| `triangles_covered_apart` | `deep-gpu run --planted triangles_covered_apart` | deep-shell covers each triangle's edges on its own, so an edge two triangles share is covered twice: a seam, or a pixel painted twice | AC2 |

`twins.json` maps `#5703.371c1907` to `paths_without_edge_coverage` and `#5703.be3fab37` to `triangles_covered_apart`.
Under the first, both items must be named and nothing may read `BLOCKED`. Under the second, the square must fail and
every pixel off its one color must lie within 1.5 px of a diagonal of the square, more than 40 of them.

## Readings where the issue leaves a choice

- **"Edges off the pixel grid", and why this triangle.** No corner and no edge lies on a pixel boundary; the base lies
  at y = 128.3 and the two sides are slanted. A large triangle whose edges are all slanted reads within 2% and 0.1 px
  even at one sample a pixel (the errors of a slanted edge cancel along it), so it can't show "main's build fails
  this". The base, 0.3 px off the grid, is what one sample a pixel rounds the same way along its whole length. Read on a
  model of the base (pixel centres tested against the outline, against 16 × 16 samples a pixel for the reference): one
  sample a pixel puts the centroid 0.235 px off (the base read 0.227); four and eight samples a pixel 0.042 and 0.047 px.
- **The glyph and its size.** `W` in the `mono` face at 120 px, the size the issue's own reading used. `mono` is a
  static face, so its outline could be read blind; `body` is a variable face whose outline at 120 px depends on its
  optical-size axis. On the same model, across 20 pen phases 0.05 px apart, one sample a pixel puts the glyph's
  centroid 0.157 to 0.213 px off (0.184 at this pen, 144.3, where the base read 0.203; its cap top, 87.6 px above a
  whole-pixel baseline, is rounded), while four samples a pixel stay within 0.073 px and 0.2% and eight within
  0.012 px.
- **"Each item's summed coverage"** for a fill, which a layer reading gives no mask of, is the layer's alpha over a box
  holding that item alone, the fill being opaque. The glyph's is its run, as #385's oracle reads glyph runs.
- **"Main's build fails this, naming the item"** is the first AC1 test failing at the base with both items named, and,
  after the change, the planted program failing the same reading naming both.
- **The square, its color and split.** 80 × 80 on whole pixels, so every pixel from (24, 24) to (103, 103) lies wholly
  inside it and none is an outer edge's. `accent` (26, 163, 200) at opacity 0.5 over transparent black. The split is the
  one deep-shell is handed: the ear-clipped mesh, two triangles along one diagonal, which passes through the pixel
  centres it crosses.
- **"One color on every pixel inside it"** is every one of the 6,400 pixels within one code of the median, per channel,
  premultiplied (color times alpha, so a straight-alpha rounding doesn't count), with its alpha within one code of
  127.5. **"No seam"** and **"no pixel painted twice"** are the same check: a seam is a lighter alpha, a pixel painted
  twice a heavier one (0.75 for two coats at 0.5); the failure says which, and where.
- **Which side's picture each test reads.** AC1: the `gpui` side's layer picture and glyph run against the `vello_cpu`
  side's. AC2: the `gpui` side's layer picture alone, against the color the document gives.

## Run them

```sh
scripts/lease npm ci   # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/5703 --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5703/tsconfig.json
```

The `gpui` side draws on macOS with Metal; anywhere else it refuses the layer and every test reads `BLOCKED:`. No test
needs a display, a person or a permission. `lane.json` runs the folder alone: both files build `deep-gpu`.
`BASE-FAILURE.txt` is the run at the base, the expected base readings above.
