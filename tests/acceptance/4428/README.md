# Acceptance tests for #4428: coalesced atlas uploads, an O(1) `raster_size`, no visible-glyph thrash, zoom with no CPU rasterization

Written first, blind, from issue #4428, the issues it names and the design sections it links, at base commit
`dc2d56347` (origin/main), by a job that never saw an implementation. The implementing agent doesn't edit these
files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #4428 (its three violations, Scope, four acceptance criteria, Proof); epic #4424; #4433 (plans the models at
  `formal/tla-perf/*.tla` + `*.cfg`, each with a planted pre-fix model that fails with its trace, "pass TLC cleanly
  when Java/`tla2tools.jar` is present"); #4422 (the same layout for `formal/tla/`); #1480 (the 32-rect ring); #1481
  (outlines in the shader: "A 1× to 16× zoom rasterizes 0 glyphs and uploads 0 bytes"); #4368 (the unified renderer).
- `docs/canvas-primitives.md`: Text `text@1` (Semantics: "A new glyph uploads its own rectangle into its atlas page";
  Cost: 1 MB per atlas page), The cost model. `docs/technical-design.md`: the Decided row "Which text shaper".
- At the base: `crates/deep-text/src/atlas.rs` (`RING`, `PAGES`, `raster_size`, `Page::changed_since`, shelf packing,
  LRU page restart), `crates/deep-text-gpui/src/lib.rs` (upload accounting, the `plant_whole_page_upload` twin),
  `crates/deep-text-render/src/main.rs` (#1480's `frames`/`windows`/`upload` request and its report),
  `crates/deep-marks-render/src/{lib,macos}.rs` (`render` reports `rasterized`; `session` steps with `view.zoom`),
  and the suites `tests/acceptance/1480/`, `1479/`, `1468/` for conventions.

## Criteria and tests

| Criterion (quoted from #4428) | Tests |
| --- | --- |
| 1. "`GlyphAtlasAndTextCost.tla` passes with **0 violations** (`NoFullPageReupload <= 64 KB`, `NoVisibleGlyphThrash == 0`, `O1RasterSizeLookup <= 1`)" | `model.test.ts`: the model and config name the three invariants; TLC finds no error over more than one state; the planted RING = 32 model fails `NoFullPageReupload` with a trace reaching `uploadedBytes = 1048576` |
| 2. "Opening a card or scrolling a screen introducing 100 new glyphs uploads **<= 64 KB** to the GPU (16x less than the 1 MB full-page re-upload today); a planted ring capping dirty rects at 32 fails the upload-bytes check" (and Proof's 48-glyph case) | `upload.test.ts`: a 100-glyph card open, a 48-glyph card open and a scroll bringing in 100 glyphs each upload ≤ 65,536 bytes, no whole page, and at least the glyphs' own pixels; the planted `upload: "ring32"` fails the same check on all three, naming 1,048,576 |
| 3. "`raster_size()` matches the existing loop bit-for-bit across all 10,000 sampled values in `[1.0, 512.0]` at >= 5x speedup" | `raster_size.rs`: 10,000 samples (every raster step and geometric midpoint ±3 ULP, a uniform grid, log-uniform draws) equal the base loop's bits; the check refuses an arithmetic-midpoint twin; the speed reading ≥ 5× (best of 7); the speed check refuses the loop timed against itself |
| 4. "Under continuous varied-size scrolling across 1,000 frames, **0 currently visible glyphs** are evicted/re-rasterized per frame, and zooming text from 12 px to 256 px performs **0 CPU glyph rasterizations** on the GPU path (`#1481`)" | `thrash.test.ts`: 1,000 frames of 8 rows of 50 glyphs at row-varied sizes (14 to 44 px), scrolling down and partly back, more glyph pixels than 8 pages hold: no frame rasterizes more than its entering rows' glyphs; the check refuses one re-rasterized row (a count twin); a 60-step session zooming 12 → 256 px a em reports `rasterized: 0` on every zooming step; the counter twin: settled 12 px steps that add letters report ≥ 1 |

The speed reading is a budget criterion: one reading, its load recorded beside it. Under 5× with the one-minute
load below half the cores it is a FAIL; at or above, the test fails with a message starting `INCONCLUSIVE:`, never a
pass. A missing TLC (no `tla2tools.jar`, or no Java runtime that runs) fails with `INCONCLUSIVE:`, never a pass.

## How it runs

On the reference Mac (the GPUI tests are INCONCLUSIVE off macOS):

```
cargo test --locked -p deep-marks-render --test acceptance_4428 -- --test-threads 1
npx vitest run --root tests/acceptance/4428 --no-file-parallelism
```

`raster_size.rs` is registered as `[[test]] acceptance_4428` in `crates/deep-text/Cargo.toml`. The vitest files build
`deep-text-render` and `deep-canvas-render` with cargo (`CARGO_TARGET_DIR` is honoured). TLC is found from
`TLA2TOOLS_JAR` or `/private/tmp/tla/tla2tools.jar` or `formal/tla2tools.jar`, and Java from `TLA_JAVA`, `JAVA_HOME`,
`java` on PATH or a JRE under `/private/tmp/tla/`. `lane.json` runs the folder alone (the GPU).

## Surfaces these tests read that the base lacks

The implementation supplies exactly these names.

- `formal/tla-perf/GlyphAtlasAndTextCost.tla` and `formal/tla-perf/GlyphAtlasAndTextCost.cfg`: the config's
  `INVARIANT`/`INVARIANTS` lists `NoFullPageReupload`, `NoVisibleGlyphThrash` and `O1RasterSizeLookup`, each defined
  in the model as `Name ==`. TLC runs as `java -cp tla2tools.jar tlc2.TLC -deadlock -workers 1 -config <cfg> <tla>`
  from the model's folder, and must print `No error has been found` over at least 2 distinct states.
- `formal/tla-perf/planted/GlyphAtlasAndTextCostRing32.tla` and `.cfg`: the pre-fix model (RING = 32); TLC prints
  `Invariant NoFullPageReupload is violated` and a trace state with `uploadedBytes = 1048576`.
- `deep-text-render render` request: `upload: "ring32"`, the planted twin, a ring that caps dirty rects at 32 per
  page as the base does (`"rect"` and `"whole_page"` stay). Report fields are #1480's, unchanged:
  `frames[i].new_glyphs`, `frames[i].windows[k].upload_bytes`, `upload_whole_pages`, `pages`.
- `deep_text::raster_size(f64) -> f32`, unchanged in name and signature, bit-equal to the base loop (copied into
  `raster_size.rs` as the oracle).
- `deep-canvas-render session` report: `steps[k].rasterized`, the glyphs the CPU atlas rasterized during step k
  (as `render`'s `rasterized` counts them, prepaint included). A step whose `view.zoom` differs from the step
  before is zooming, and text drawn on it takes the GPU outline path.

At the base, the AC4 scroll's honest run reads no surface the base lacks; it fails on its own assertion (visible
glyphs re-rasterized when an append-only page restarts).
