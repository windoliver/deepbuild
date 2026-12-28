# Acceptance tests for #4426: O(dirty) dirty stamping and a retained Taffy tree

Written first, blind, from issue #4426, the issues it names and the design sections it links, at base commit
`e6669b4ff` (origin/main), by a job that never saw an implementation. The implementing agent doesn't edit these
files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #4426 (its two findings, Scope, four acceptance criteria, Proof) and its evidence-status banner: the
  figures in it are claims from a code read, not readings, so every number these tests hold is the issue's own
  criterion, never its traces. Epic #4424; #4372 (the typed document arena this builds on; at the base its arena is
  `deep_canvas::document::arena`, a canonical-bytes reader with no `ItemId` yet); #375 (auto layout); #1478 (kept
  Taffy trees per root, bit-equal to `solve`); #2660 (no item-list copy for layout); #4366; #4393.
- `docs/canvas-primitives.md`: Dirty classes ("A moved leaf marks its ancestors, so propagation skips clean
  subtrees"; Cost: CPU O(dirty) per frame) and Auto layout ("only dirty subtrees re-run"; it can never depend on its
  own result).
- At the base: `crates/deep-canvas-marks/src/dirty.rs` (`Dirty::advance` diffing every item's JSON and cloning the
  item map, `class_of`), `crates/deep-canvas-marks/src/layout.rs` (`solve_items` building a fresh `TaffyTree` per
  root per solve), `laid_out` in `scene.rs`, the `Dirty::advance` call in `crates/deep-marks-render/src/macos.rs`,
  `crates/deep-canvas/src/schedule/`, the suites `tests/acceptance/375/`, `2660/` and `4372/` (whose
  `suites.mjs` the AC4 file reuses), and the TLA+ conventions of `formal/tla-perf/` and `tests/acceptance/4427/`,
  `4428/`. #1478 has no acceptance folder at the base.

## Criteria and tests

| Criterion (quoted from #4426) | Tests |
| --- | --- |
| 1. "`DirtyAndLayoutCost.tla` passes with **0 violations** (`DirtyDiffIsODirty <= 4`, `LayoutIsRetained <= 8`, `ZeroFullMapClones == 0`)" | `tla.test.mjs`: the cfg lists the three invariants and the model defines each at the issue's bound; TLC finds no error over at least 2 distinct states; every planted `DirtyAndLayoutCost.<plant>.cfg` beside the model is violated, and together they violate all three; the twin: a model of the base's ledger (10,000 items diffed, 1 map clone, 10,000 nodes built) fails TLC |
| 2. "On a 10,000-item 2D board with 1 item moved or edited: dirty stamping + retained Taffy layout finishes in **< 0.1 ms p95** (>= 50x faster than full JSON diff + full TaffyTree rebuild) with **0 heap allocations** after warm-up; a planted solver that rebuilds all `N` nodes or diffs all `N` items fails the node-count check" | `cost.rs`: on a board of 20 column frames of 99 children (texts and fixed rects; 2,000 laid-out items) and 8,000 free rects, four 1-item edits (a free rect moved, a column moved, a rect in a column resized, a text in a column retexted), after 40 warm-up edits, 400 edits each read at most 4 items to stamp, build or restyle at most 8 Taffy nodes and allocate nothing, and the boxes after them are bit-equal to a fresh solve; the cold solve counts at least 2,000 nodes built; the timing: 400 edits' p95 under 100,000 ns and at least 50x under the p95 of the base's full JSON diff (copied from the base's `Dirty::advance`) plus a fresh `solve_items`. Twins: a fresh `Kept` per edit (rebuilds every node) and a stamper that stamps all 10,000 items each fail the node-count check, naming their counts |
| 3. "For 1,000 seeded random patch sequences, retained `TaffyTree` output matches a fresh cold `TaffyTree` solve bit-for-bit on every `[x, y, w, h]` box" | `parity.rs`: 1,000 seeds, each a board of two root frames (row, column or grid, some boxed with absolute children), nested frames, texts, fixed, hug and fill rects and free rects, then 12 seeded patches (retext, text size, frame gap, padding, alignment or layout, sizing, root and item moves, recolor, add, remove, reorder, visible, resize), each stamped with `class_of` its path; after the cold solve and after every patch the retained boxes equal `solve_items`' bit for bit (`f64::to_bits`) on the same IDs, refusals included. Twin: a retained solve that misses one update (a flow rect grown by 7 u with no stamp) fails parity on each of 100 seeds, naming the item and step |
| 4. "All `#375`, `#1478`, and `#2660` tests pass unchanged" | `ac4-suites.test.mjs`: each `tests/acceptance/375*`, `1478*` and `2660*` folder at the merge base is byte for byte unchanged and every test the lanes run from it passes (through `tests/acceptance/4372/suites.mjs`); an issue with no folder at the merge base fails `INCONCLUSIVE:` (#1478 at this base). Twin: `tests/acceptance/375` read against the commit before its last edit fails the unchanged check |

The timing is a budget criterion: one reading of 400 edits, recorded with the one-minute load. Over 0.1 ms p95 or
under 50x with the load below half the cores is a FAIL; at or above that load the test fails with a message starting
`INCONCLUSIVE:`, never a pass. The node and item counts and the allocation count are exact and don't depend on load.
A missing TLC (no `tla2tools.jar`, or no Java that runs) fails with `INCONCLUSIVE:`, never a pass.

## How it runs

```
cargo test --locked -p deep-marks-raster --test acceptance_4426_cost --test acceptance_4426_parity
node --test tests/acceptance/4426/tla.test.mjs
node --test tests/acceptance/4426/ac4-suites.test.mjs
```

`cost.rs` and `parity.rs` are registered as `[[test]]` `acceptance_4426_cost` and `acceptance_4426_parity` in
`crates/deep-marks-raster/Cargo.toml` (outside the canvas lint's scope, since `cost.rs` installs a counting global
allocator). They run in the dev profile, where `deep-canvas-marks`, `taffy` and `serde_json` build at opt-level 3;
the tests in each binary take a lock, so they never time each other. TLC is found from `TLA2TOOLS` or
`/private/tmp/tla/tla2tools.jar`, and Java from `JAVA`, `JAVA_HOME`,
`/private/tmp/tla/jdk-21.0.13.1+2-jre/Contents/Home/bin/java` or `java` on PATH. `lane.json` runs the folder alone
(timing); `ac4-suites.test.mjs` is slow (whole suites, several GPU-bound).

## Surfaces these tests read that the base lacks

The implementation supplies exactly these names.

- `formal/tla-perf/DirtyAndLayoutCost.tla` and `formal/tla-perf/DirtyAndLayoutCost.cfg`: the cfg's
  `INVARIANT`/`INVARIANTS` lists `DirtyDiffIsODirty`, `LayoutIsRetained` and `ZeroFullMapClones`; the model defines
  each as `Name ==`, with `<= 4`, `<= 8` and `= 0` in their definitions. TLC runs as `java -cp tla2tools.jar
  tlc2.TLC -deadlock -workers 1 -config DirtyAndLayoutCost.cfg DirtyAndLayoutCost.tla` from `formal/tla-perf/` and
  must print `No error has been found` over at least 2 distinct states.
- At least one planted `formal/tla-perf/DirtyAndLayoutCost.<plant>.cfg`, run against the same `DirtyAndLayoutCost.tla`:
  TLC prints `Invariant <Name> is violated` for each, and the plants together violate all three invariants.
- `deep_canvas_marks::dirty::Dirty::stamp(&mut self, items: &serde_json::Map<String, Value>, item: &str, class:
  Class)`: stamps `class` on `item` and on each ancestor it reads by `parent` in `items`, at a new epoch, with no
  diff and no copy of `items`. Callers write first and stamp after; a removal is stamped before its item leaves
  `items`, and an addition after it enters, both as `Class::Presence`.
- `deep_canvas_marks::dirty::Dirty::visited(&self) -> u64`: a running count of the items `Dirty` has read to stamp
  or to diff (each `stamp` adds its item and each ancestor it walks; anything that compares items adds each item it
  compares). The tests read its difference around one edit.
- `deep_canvas_marks::layout::Kept`, with `Default`: a retained layout, one Taffy node per laid-out item, kept
  between solves.
- `Kept::solve(&mut self, items: &serde_json::Map<String, Value>, bound_values: Option<&Value>, dirty: &Dirty,
  shaper: &mut deep_text::Shaper) -> Result<&BTreeMap<String, Rect4>, Refusal>`: the first call on a `Kept` lays
  out everything; each later call updates only what `dirty` stamped since its last call, and returns boxes, refusals
  included, equal bit for bit to `solve_items(items, bound_values, shaper)` on the same items.
- `Kept::built(&self) -> u64`: a running count of Taffy nodes the `Kept` has created or whose style or measured leaf
  it has set; the first solve counts one per laid-out item.
- Unchanged from the base and read as they are: `dirty::{class_of, Class, Dirty}` (`Dirty: Default`),
  `layout::{solve_items, Rect4, Refusal}` (`Refusal: Clone + PartialEq + Debug`) and `deep_text::Shaper::new`.

## Base run

`BASE-FAILURE.txt` holds one run of each file at `e6669b4ff`.
