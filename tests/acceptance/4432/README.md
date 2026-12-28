# Acceptance tests for #4432: incremental 10,000-node graph layout and cached zoom-bucket labels

Written first, blind, from issue #4432, the design sections it links and base commit `d80cb4477` (origin/main), by a
job that never saw an implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute
goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #4432: its evidence-status banner, Scope, four acceptance criteria and Proof. The banner says its figures and
  traces are claims from a code read, not readings, so every number these tests hold is the issue's own criterion or
  bound, never its traces.
- `docs/technical-design.md`: Decided, "Layered layout at 10,000 nodes" (own Rust layered layout with portals; reopens
  if it misses 50 ms per local change at 10,000 nodes); "Graph, layout, route, label".
- `docs/canvas-primitives.md`: Graph and layout memory (kept nodes keep rank and order, only changed ranks re-placed;
  local cost O(affected ranks × rank size); 10,000 nodes under 50 ms per local change), Route (routes cached by
  endpoints and corridor obstacles; never reroute an edge whose corridor didn't change), Labels (per √2 bucket, chained
  from the base zoom, the same placement however the view got there; nothing recomputed while the camera moves).
- At the base: `crates/deep-canvas-graph/src/{lib,labels,route,view,module}.rs` (`layered`, `keep`, `lay`,
  `Memory`, `Place`, `Relayout`; `labels::place` chaining from bucket 0 on every call; `route::route` searching a grid
  of every obstacle per edge), `crates/deep-graph/src/main.rs`, `crates/deep-marks-render/src/graphs.rs` (`Board::stop`
  calls `labels::place` for its bucket and the next, each chained from the base, on every stop); the suites
  `tests/acceptance/394/` and `399/` (`399/budgets.test.ts`' 10,000-node graph of 40 ranks of 250), `4426/` for shape,
  and `formal/tla-perf/` (README, `TLC-RUN.txt`, `DirtyAndLayoutCost.tla` and its planted cfgs).

## Criteria and tests

| Criterion (quoted from #4432) | Tests |
| --- | --- |
| `#4432.5b05bddc` 1. "`GraphAndMotionEvalCost.tla` passes with **0 violations** (`LinearMotionEval <= N`, `IncrementalGraphLayout <= 500`, `PanReusesZoomBucket == 0`)" | `tla.test.mjs`: the cfg lists the three invariants and the model defines each at the issue's bound (`<= N`, `<= 500`, `= 0`); TLC finds no error over at least 2 distinct states; every planted `GraphAndMotionEvalCost.<plant>.cfg` beside the model is violated, and together they violate all three. Twin: a model of the base's ledger (motion linear since #2659, a 1-node edit moving 10,000 nodes, a pan frame at bucket 1 running 5 bucket placements, as `Board::stop` does) fails TLC |
| `#4432.52b2a8fd` 2. "On a 10,000-node / 25,000-edge graph, a single local node/edge edit updates layout + routing in **<= 15 ms p95** on the reference Mac (over 3x faster than the 50 ms ceiling in `#399`), moving `<= 5%` of untouched nodes and keeping deterministic byte-identical results across runs; a planted relayout touching all 10,000 nodes fails" | `layout.rs`: the graph is 40 ranks of 250 nodes (widths 40 + 8·((r + j) mod 5) u, height 30 u) and 25,000 edges between adjacent ranks (each node fed from the node above, then from the one above-left, then above-right, in that order until 25,000). Twelve edits, alternating a node added with one edge from a kept node and an edge added between kept nodes of adjacent ranks, each applied to two `Incremental`s built apart: each edit visits at most 500 nodes, moves at most ⌊5% × untouched⌋ untouched nodes, places the new node below its source with no overlap in its rank, leaves every edge routed and every route of the new edge and of each edge at a moved node running from its first node's border to its second's (within 0.5 u), and the two builds' memories and routes are byte-identical after every edit. Timing: 200 edits after 20 warm-up, p95 of `edit`'s wall time at most 15 ms. Twin: `layered`'s full relayout of the graph with one node added fails the moved-nodes check |
| `#4432.eb3127e1` 3. "Panning a 10,000-node graph at a fixed zoom runs **0 label-bucket occupancy chains** and stays under **0.5 ms CPU/frame** while producing bit-identical label placements to a fresh cold evaluation at that view" | `labels.rs`: the 40 × 250 graph of #399's budgets laid out by `layered`, one 36 × 10 px label per node (all nine anchors, priorities −2 to 2), the node boxes avoided, cell 2 px, base zoom 1. A `BucketCache` views zoom 1 and 2.2, then zoom 1.5 (bucket 1) and pans 200 frames of a 1600 × 1000 px view by (37, 5) u a frame: every view equals `labels::place` of its bucket at the base, cut to the labels whose target box meets the view, bit for bit; each pan frame after the first runs 0 chains; the last frame equals a fresh `BucketCache`'s cold jump to it, which counts at least one chain. Timing: 200 pan frames after a warm one, each frame's thread CPU time under 0.5 ms. Twins: a pan that places its bucket afresh each frame (a fresh `BucketCache` per frame) fails the zero-chains check; bucket 0's placement served at zoom 1.5 (a placement kept from the zoom before) fails the cold-parity check, naming a label |
| `#4432.151cb6c8` 4. "All `#394` and `#399` graph, memory, routing and label tests pass unchanged" | `ac4-suites.test.mjs`: each `tests/acceptance/394*` and `399*` folder at the merge base is byte for byte unchanged and every test the lanes run from it passes (through `tests/acceptance/4372/suites.mjs`); a test there that this machine can't judge (399's budgets off a fit reference Mac) fails `INCONCLUSIVE:`. Twin: `tests/acceptance/394` read against the commit before its last edit fails the unchanged check |

The two timings are budget criteria: one reading each, recorded with the one-minute load. Over the line with the load
below half the cores is a FAIL; at or above that load the test fails with a message starting `INCONCLUSIVE:`, never a
pass. The counts (nodes visited, untouched nodes moved, occupancy chains) and the byte comparisons are exact and don't
depend on load. A missing TLC (no `tla2tools.jar`, or no Java that runs) fails with `INCONCLUSIVE:`, never a pass.

## Readings where the issue leaves a choice

- **A local node/edge edit** is one the layout memory's rules hold (graph@1, Semantics): a node added with one edge from
  a kept node, or an edge added down one rank between kept nodes. An edit whose kept ranks break still answers
  `layout.relayout_needed` (the design's "It can never: move a pinned or unchanged node without a relayout you saw"),
  so none is asked here.
- **Untouched nodes** are the kept nodes other than the edit's edge's two ends. **Moved** is a changed rank, x or y
  (bit for bit); a changed `order` alone, a rank renumbered around a newcomer, is not a move. 5% of the untouched is
  `⌊untouched × 5 / 100⌋` (499 of 9,999).
- **Touching** is `visited`: at most 500 nodes per edit (the TLA bound `IncrementalGraphLayout <= 500`, 5% of 10,000).
  The planted full relayout fails on its moved count, so the twin doesn't rely on a count it reports itself.
- **Updates routing**: every edge has a route after the edit, and the new edge and every edge at a node whose box
  moved end on their nodes' current borders. Which other routes change is the implementation's.
- **Byte-identical across runs** is two `Incremental`s built apart from the same graph (so each has its own hasher
  seeds), given the same edits, with equal memory and route bytes (`f64::to_bits`) after each.
- **A view** is a zoom and a window `[x, y, w, h]` in document u; a label is in it when its target box overlaps the
  window with positive area. **A fresh cold evaluation** is the base's `labels::place` for the zoom's bucket, cut to the
  view, and a fresh `BucketCache`'s first `view`.
- **0.5 ms CPU/frame** is each frame's thread CPU time (`CLOCK_THREAD_CPUTIME_ID` on macOS; elsewhere the timing test
  fails `INCONCLUSIVE:`); every one of the 200 frames is judged, the slowest reported with its wall time.

## How it runs

```
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 30 -- \
  cargo test --locked -p deep-graph --test acceptance_4432_layout --test acceptance_4432_labels
node --test tests/acceptance/4432/tla.test.mjs
node --test tests/acceptance/4432/ac4-suites.test.mjs
```

`layout.rs` and `labels.rs` are registered as `[[test]]` `acceptance_4432_layout` and `acceptance_4432_labels` in
`crates/deep-graph/Cargo.toml`, in the same commit as these files: deep-graph is the graph module's proof crate and
sits outside the canvas lint's scope, which refuses clocks and `unsafe` (the labels file reads the thread CPU clock
through a foreign function). They run in the dev profile, where the root `Cargo.toml` already builds
`deep-canvas-graph` at opt-level 3 (`[profile.dev.package.deep-canvas-graph]`, added for #399's 50 ms reading) and
`deep-graph` and the test files at the dev default; the timed calls are the graph crate's own. The tests in each
binary take a lock, so they never time each other.
TLC is found from `TLA2TOOLS` or `/private/tmp/tla/tla2tools.jar`, and Java from `JAVA`, `JAVA_HOME`,
`/private/tmp/tla/jdk-21.0.13.1+2-jre/Contents/Home/bin/java` or `java` on PATH. `lane.json` runs the folder alone
(timing); `ac4-suites.test.mjs` is slow (whole suites that build cargo binaries).

## Surfaces these tests read that the base lacks

The implementation supplies exactly these names.

- `formal/tla-perf/GraphAndMotionEvalCost.tla` and `formal/tla-perf/GraphAndMotionEvalCost.cfg`: the cfg's
  `INVARIANT`/`INVARIANTS` lists `LinearMotionEval`, `IncrementalGraphLayout` and `PanReusesZoomBucket`; the model
  defines each as `Name ==`, with `<= N`, `<= 500` and `= 0` in their definitions. TLC runs as `java -cp tla2tools.jar
  tlc2.TLC -deadlock -workers 1 -config GraphAndMotionEvalCost.cfg GraphAndMotionEvalCost.tla` from
  `formal/tla-perf/` and must print `No error has been found` over at least 2 distinct states.
- At least one planted `formal/tla-perf/GraphAndMotionEvalCost.<plant>.cfg`, run against the same model: TLC prints
  `Invariant <Name> is violated` for each, and the plants together violate all three invariants.
- `deep_canvas_graph::Edit`, `#[derive(Clone, Debug)]`, with two variants: `Edit::AddNode { node: Node, edges:
  Vec<Edge> }` (a node and its edges, each to or from a node the graph holds) and `Edit::AddEdge(Edge)` (an edge
  between two nodes it holds).
- `deep_canvas_graph::Incremental`: a graph with its layered layout and its routes, kept between edits.
  - `Incremental::new(graph: Graph, layout: Layout) -> Result<Incremental, Refused>`: lays the graph out afresh
    (`layout.algo` layered) and routes every edge.
  - `Incremental::edit(&mut self, edit: Edit) -> Result<Result<(), Relayout>, Refused>`: applies the edit and updates
    the layout by the memory's rules (kept nodes keep their rank and order) and the routes; `Ok(Err(relayout))` when
    the kept ranks can't hold it, as `keep` answers.
  - `Incremental::memory(&self) -> Memory`: every node's place, the base's `Memory` (`BTreeMap<String, Place>`).
  - `Incremental::routes(&self) -> BTreeMap<String, Vec<deep_canvas_graph::route::Point>>`: every edge's route by edge
    ID, a polyline of corner points from a port on its first node's border to one on its second's, in the memory's u.
  - `Incremental::visited(&self) -> u64`: a running count of nodes the layout has visited: each node whose rank, order
    or place it computes for an edit counts once for that edit (reading a neighbour's place to compute another's
    doesn't count), and `new` counts every node. The tests read its difference around one edit.
- `deep_canvas_graph::labels::BucketCache`: per-bucket label placements kept between views.
  - `BucketCache::new(labels: Vec<Label>, avoid: Avoid, placement: Placement) -> BucketCache`.
  - `BucketCache::view(&mut self, zoom: f64, window: [f64; 4]) -> Vec<(usize, Spot)>`: the labels whose target box
    overlaps `window` (document u, positive area), as their index in `labels`, ascending, each with its spot in
    `labels::bucket(zoom, placement.base)`'s placement, equal bit for bit to `labels::place(&labels, &avoid,
    &placement, that bucket)`'s spot for it.
  - `BucketCache::chains(&self) -> u64`: a running count of occupancy-bitmap passes run: each bucket placed against an
    occupancy bitmap adds one (a chain from the base bucket to bucket k adds |k| + 1, fewer when it starts from a
    bucket the cache holds).
- Unchanged from the base and read as they are: `read_graph`, `read_layout`, `layered`, `Graph` (`Clone`, `nodes`
  and `edges` with `id`, `w`, `h`, `a`, `b`), `Layout`, `Memory`, `Place` (`rank`, `order`, `x`, `y`), `Relayout`
  (`nodes`), `Refused: Debug`; `labels::{place, bucket, Label (its fields), Avoid (boxes, status), Placement (Copy;
  cell, base, frame), Spot (At { anchor, x, y }, Folded), Fold, NODE_ANCHORS}`.

## Base run

`BASE-FAILURE.txt` holds one run of each file at `d80cb4477`.
