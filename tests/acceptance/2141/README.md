# Acceptance tests for #2141: the structural steps' test, a table hash that is no hash, the atlas's coordinates

Written blind from issue #2141 (its Scope and three acceptance criteria), the design section it links (canvas
primitives: Step and the closed step list, structural steps) and base commit `c6973c2d0`, by a job that saw no
implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind
redraft. Each criterion has one test and one planted twin, with no comments.

## Run them

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node --test --test-concurrency=1 tests/acceptance/2141/
```

Each file builds `probe/` (a crate of its own: deep-gpu, deep-marks-vello, deep-text, deep-fonts at this checkout's
paths) with `cargo build` into `target/acceptance-2141`, and fails `BLOCKED` when the build fails. AC1 also runs
`cargo test -p deep-gpu --lib -- scan_compact_sort_match_the_cpu` in this checkout. On this shared machine, build
both first under `scripts/lease` (see `BASE-FAILURE.txt` for the run's steps), so the tests only run them.

## Tests and criteria

| File | Criterion | Surface |
|---|---|---|
| `ac1-structural-test.test.mjs` | AC1 | `cargo test -p deep-gpu --lib` with the Vulkan loader given no driver (`VK_DRIVER_FILES`, `VK_ICD_FILENAMES` naming a missing file, `VK_LOADER_DRIVERS_SELECT` matching none): `scan_compact_sort_match_the_cpu` reads `FAILED` or `ignored`, never `ok` |
| `ac2-table-hash.test.mjs` | AC2 | `deep_marks_vello::tables::tables`, the inliner both the hub's render-back and `deep-canvas-render` call, on a mark set column `{from: t, column: v}` whose asset `sha256` is `€` and 61 hex digits (64 bytes), with an evidence store: the probe exits 0 and the answer is `asset_missing` at a path naming `items/m/params/columns/x` |
| `ac3-atlas-coords.test.mjs` | AC3 | `M` shaped by `Shaper` in family `Inter` at weight 900, 48 px (set in Inter Variable), placed by one `Atlas` with the glyph's `coords` and again with empty coordinates: the two placed widths `w` differ |

### Planted twins

- AC1: a libtest report of `scan_compact_sort_match_the_cpu ... ok`, which is what the base reports with no GPU, read
  by the same judge, is refused. The base itself is the wrong program that runs (`BASE-FAILURE.txt`).
- AC2: the probe's `table-planted-byte-slice`, the audit's quoted line (`hash.len() == 64` and `&hash[..2]`) as the
  inliner; it panics on the character boundary and the judge refuses it.
- AC3: the probe's `atlas-planted-no-coords`, which places the glyph at the default instance both times; equal widths,
  refused.

### Names this suite chooses

- AC1's "a machine where `Gpu::open(Backend::Gpu)` fails" is this machine with the Vulkan loader given no driver;
  `Backends::PRIMARY` on Linux is Vulkan alone. The probe's `gpu` reading opens `Gpu::open(Backend::Gpu)` under the
  same environment first; if a device still opens there the test fails `BLOCKED`, never passes. The software fallback
  (lavapipe beside the core) is looked for beside each executable; neither the probe's nor the test binary's folder
  holds one here.
- AC3 calls the base's `Atlas::glyph(font, glyph, &coords, size)`. The issue's Scope names a `glyph_with`; if the fix
  changes `glyph`'s parameters the probe stops building and every file reads `BLOCKED`, a dispute for a redraft.

## On the base

At `c6973c2d0` the base already carries two of the three fixes the issue describes from `20f19f16`: the table
inliner reads through `deep_canvas::stored::read`, which refuses any name that is no hash (#2061), and the atlas keys
and rasters by `coords` (#1484). So AC2 and AC3 pass at the base; only AC1 fails. `BASE-FAILURE.txt` is that run, and
`TWINS-RUN.txt` the twins' lines from it.
