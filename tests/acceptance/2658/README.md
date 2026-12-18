# Acceptance tests for #2658: deep-show evaluates and presents a 3D revision without copying its document, compiling its motion again or building a renderer per layer

Written first, blind, from issue #2658 (its three findings, Scope, five acceptance criteria and Proof line), the design
sections it links (`node scripts/design-section.mjs --issue 2658 --all`: canvas primitives' Render-back and The cost
model; technical design's Numbers version 0 has to hold) and base commit `8e14a71eb6` (`origin/main`), by a job that
never saw an implementation; none existed. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job.

What was read at the base: `crates/deep-show/src/scene3d.rs` (`Gpu3::evaluate`, `scene_reading`), `maps.rs`
(`Hub::evaluate3d`), `maps/imports.rs` (`kept_imports`), `hub/presented.rs` (`presented_revision`, the kept layer
pictures, `DEEP_SHOW_RASTER_LOG`), `hub/call.rs` and `main.rs` (the `compiles` and `piece_checks` count calls, the
`planted` names), `canvas_side.rs` (the `presented` call, a world line's record values), `counting.rs`;
`crates/deep-play/src/scene.rs` (`evaluate_in`); `crates/deep-canvas-scene3d/src/scene/rest.rs`;
`crates/deep-canvas-motion/src/program.rs` (`Program::compile_with`, its `compiled()` counter) and `shots.rs`,
`shots/pose_fields.rs` (`Plan::compile` reads the size, a shot's `frame.keep` fit); `crates/deep-text/src/shape.rs`
(`Shaper::new`, `Shaper::register`, the shaped-run cache), `crates/deep-marks-raster` (`Renderer::new`, its text
path) and `crates/deep-canvas-marks/src/scene.rs` (its thread's layout shaper); `crates/deep-canvas/src/document/check.rs`
(the envelope description's 400-character cap); `crates/deep-scene3d-render/tests/evaluate_alloc.rs`;
`benchmarks/canvas.mjs`, `benchmarks/tasks/0092-canvas-patch-settled.json`, `0094-canvas-scene-read.json`,
`scripts/benchmark.mjs` (`measureOnce`), `scripts/proof-runs.mjs` (`twinsOf`, `twinOverlay`),
`scripts/proof-change.mjs` (`criterionId`); and, for shape, the suites `tests/acceptance/2657/`, `2660/`, `1414/`, `1562/`
and `crates/deep-show/tests/presented_pictures.rs`.

## The surface under test

Every name below is this job's invention unless the issue or the design gives it: the smallest the criteria need. None
changes a snapshot, a hash or an existing reply (the scope's last line): each is a new count call, read beside the calls
it brackets, like the base's `{"call": "compiles"}` and `{"call": "piece_checks"}` (`Call::Count`), in both
`deep-show run` scenarios and `deep-show canvas` lines.

1. **`{"call": "heap_asked"}`** answers `{"heap_asked": n}`: the bytes every thread of this `deep-show` process has
   asked the heap for since it started, counted as `crates/deep-scene3d-render/tests/evaluate_alloc.rs` counts them
   (each allocation's size and each reallocation's new size; frees subtract nothing). Monotonic. (AC1: "read as
   `evaluate_alloc.rs` reads it".)
2. **`{"call": "motion_compiles"}`** answers `{"motion_compiles": n}`: how many motion programs this process has
   compiled, `deep_canvas_motion::program::compiled()` (every `Program::compile_with`, the count the base already
   keeps). (AC2: "compile its motion program once, counted by the test".)
3. **`{"call": "font_collections"}`** answers `{"font_collections": n}`: how many font collections of the bundled faces
   this process has made, one each time a `deep_text::Shaper` is made (`Shaper::new`), whoever makes it. (AC4:
   "registers the bundled faces once, counted by the test"; the issue's finding: "`Renderer::new` builds a font
   collection and registers every bundled face".)
4. **The planted host `"planted": "keeps_first_size_program"`** (a `deep-show run` scenario's `planted`, a new
   `crates/deep-show/src/hub.rs` `Planted` variant): the issue's own wrong program, a host that keeps the motion program
   it compiled for a revision at its first size and evaluates the same revision at any other size with that program,
   so `shots::Plan::compile`'s fit is the first size's.

In `deep-show canvas`, a count call is a call like any other (`{"call": {"call": "font_collections"}}`) and its answer's
`reply` holds the count.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s `criterionId`. Each test's name starts `ac<N>_<hex>` (the Rust files) or with
`AC<N> #2658.<hex>` (the node file), and each failure message starts with `AC<N> #2658.<hex>`.

| ID | Criterion | File | Test | Reads and asserts |
|---|---|---|---|---|
| `#2658.65a0f7dc` | AC1, render-back heap | `render_back_heap.rs` | `ac1_65a0f7dc_one_3d_render_back_of_a_plate_with_4_mib_of_description_allocates_under_1_mib_more_than_with_none` | Two `deep-show run` processes, each showing a plate (camera, material, `plate@1`) at 320 × 180, drawing it back once at 160 × 90 and t = 0 (the device opens and its pipelines compile), then reading `heap_asked` before and after a second render-back at 160 × 90 and t = 0.5 s. One plate holds 4 MiB of description text, the other none. The second render-back's bytes with the text are under 1 MiB more than without; the failure names both and the difference. Guards: each document is presented and each render-back answers with a snapshot. |
| `#2658.939846fe` | AC2, compiles | `motion_program.rs` | `ac2_939846fe_ten_render_backs_at_one_size_compile_the_motion_program_once_and_another_size_compiles_it_again` | A scene with a camera, a 2 × 1 × 1 m block and one shot `close` (`move: hold`, `frame: {keep: [block], fill: 0.6}`) over its 2 s, shown at 320 × 180; ten render-backs of revision 1 at 256 × 144 (t = 0, 0.1 s … 0.9 s) raise `motion_compiles` by exactly 1, and one more at 144 × 256 (t = 1 s) raises it by exactly 1. First, the block's box in that 144 × 256 render-back's `visible` table equals, within 1 px a side, the box a fresh process's first render-back at 144 × 256 gives it. |
| | | | `ac2_939846fe_a_host_that_keeps_the_first_sizes_program_for_the_second_fails_naming_the_shot` | The same check with `"planted": "keeps_first_size_program"` fails, and its message names `shot close's framing changed`. |
| `#2658.911e1b33` | AC3, rests | `resting.rs` | `ac3_911e1b33_a_scene_of_200_items_each_resting_on_another_evaluates_with_no_copy_of_its_document` | `deep_canvas_scene3d::scene::evaluate` of a floor box and 200 boxes `b000`…`b199`, each `rest_on` the one before (`b000` on the floor), each declared 0.5 m above the stack, counted by this file's global allocator as `evaluate_alloc.rs` counts (this thread's bytes asked): with 4 MiB of description under 1 MiB more than with none. Guard: `b199` stands more than 0.25 m below where it is declared, so the rests ran. |
| `#2658.08f9c9a3` | AC4, faces | `presented_faces.rs` | `ac4_08f9c9a3_a_revision_presented_with_20_documents_on_its_panel_registers_the_bundled_faces_once_and_draws_the_merge_bases_pictures` | One `deep-show canvas` process; a world with 20 documents on panel `main` (320 × 200) and 20 readings. Each document is a board whose text item's text is bound to its own reading. Boards 1 to 20 are shown; a world line then moves every reading (to 1001 … 1020), and one `presented` call for board 20 draws every layer again. That presented revision's layers are 20, each layer's picture hash equals the merge base's (`base.json`, `ac4.pictures`), and `font_collections` rose by at most 1 across it. |
| `#2658.cc340abe` | AC5, unchanged and instructions | `ac5.test.mjs` | `AC5 #2658.cc340abe tests/acceptance/393/ passes unchanged`, the same for `806/` | The folder's files are the merge base's (`git merge-base HEAD origin/main`) and its vitest run passes with nothing failed, blocked or skipped (`tests/acceptance/2660/ac7.mjs`'s `edits` and `runSuite`). |
| | | | `AC5 #2658.cc340abe canvas-scene-read … retires no more instructions than on the merge base`, the same for `canvas-patch-settled` | The task's command, from `benchmarks/budgets.json`, run 3 times with `scripts/benchmark.mjs`'s `measureOnce` (every child counted); the median is at most 2% above the median of the merge base's readings recorded in `base.json` (`ac5.instructions`). With no recorded reading it fails `BLOCKED`, printing what it read. |

## Planted twins

`twins.json` maps each criterion to its wrong program. Four are lines laid over the change by `scripts/proof-runs.mjs`;
the second criterion's is the issue's own planted host, run by its own test.

| Criterion | Twin | What it changes | Fails |
|---|---|---|---|
| AC1 | `twins/render-back-copies` | `Hub::evaluate3d` (`crates/deep-show/src/maps.rs`) copies the document it draws back (`doc.clone()` after its evidence reader) | `render_back_heap.rs`: 4 MiB or more more |
| AC2 | `keeps_first_size_program` | the planted host above | `motion_program.rs`'s second test needs it to fail naming shot `close`; the first test fails on it too |
| AC3 | `twins/rest-copies` | `rest` (`crates/deep-canvas-scene3d/src/scene/rest.rs`) copies its map into a document once its rests are sorted | `resting.rs`: 4 MiB or more more |
| AC4 | `twins/shaper-per-text` | the raster renderer (`crates/deep-marks-raster/src/lib.rs`) shapes each text mark with a new `Shaper` of its own instead of its one shaper | `presented_faces.rs`: a font collection for each of the 20 layers' texts |
| AC5 | `twins/run-spins` | `deep-show run` (`crates/deep-show/src/main.rs`) spins 4 × 10⁹ steps before each scenario it answers | `ac5.test.mjs`'s two budget tests |

Each `find` line is the base's (`8e14a71eb6`) and lies outside what the scope moves, but a change that rewrites it makes
its twin stale; `scripts/proof-runs.mjs` then says so.

## Readings where the issue leaves a choice

- **Where the 4 MiB lives (AC1).** The document check refuses an envelope `description` over 400 characters
  (`MAX_DESCRIPTION`), so a plate whose `description` holds 4 MiB is refused (the base answers `"outcome": "refused"`)
  and is never the presented revision a render-back draws. The 4 MiB
  of description text is a marker's label (`markers.notes.label`), text no 3D evaluation or draw reads; the envelope
  keeps a short description. AC3 is a direct evaluation, not a check, so its 4 MiB is the envelope `description`, as
  `evaluate_alloc.rs` puts it.
- **"One 3D render-back" (AC1)** is the second render-back of the process at another time: the first opens the device
  and compiles pipelines, whose allocations would swamp a comparison of two processes. It is drawn at 160 × 90, a size
  the document doesn't hold, so the base's `evaluate_in` writes the size into a copy. The reading is process-wide; the
  bound is the issue's.
- **"Compile its motion program once" (AC2)** counts every motion program compiled while the ten render-backs run:
  exactly one (the first size the revision is drawn at; the show never draws at 256 × 144). "Compiles it again" is
  exactly one more for the render-back at 144 × 256. The two sizes are 16 : 9 and 9 : 16, so the shot's fit differs.
- **"Naming the shot whose framing changed" (AC2)** is read by comparing the block's box in the second size's
  render-back with a fresh process's at that size: the framing is the shot's fit, and a program kept from the first size
  frames the block elsewhere. The framing is checked before the counts, so the planted host fails on the shot.
- **"A revision presented with 20 documents on its panel" (AC4)** is one `presented` call that draws all 20 layers.
  Since #2494 a layer's picture is kept while nothing it is drawn from changes, so the layers are made to change: a
  moved bound reading gives each layer a new text, and all 20 are drawn again in that one revision, at the base each by a
  `Renderer::new()` of its own.
- **"Registers the bundled faces once" (AC4)** is counted as font collections made, not as `register_fonts` calls. A
  `Shaper` registers a face lazily, the first time it shapes a text in that family, and a shaped run is shared
  process-wide through the run cache, so a fresh shaper whose runs another shaper already made registers nothing: a probe
  at the base counting `register_fonts` read no more registrations across the 20-layer revision than across the first
  layer ever shown, though 20 renderers were made. The count the issue's finding names is the renderer's font
  collection of the bundled faces, one per `Shaper::new`. "Once" is at most one made while the revision is presented; a
  change that keeps one renderer across revisions makes none there, which passes too.
- **"Hashes the same as on the merge base" (AC4)** is each layer's `picture` (the evidence hash of its PNG) in the
  `presented` reply, recorded at the base in `base.json` (`ac4.pictures`, by document ID). The 2D pictures are drawn on
  the CPU, so they are the same on any machine.
- **AC5's instructions** are read from the base's recorded counts in `base.json` (`ac5.instructions`), not measured beside a base
  checkout in pairs as the perf lane does; the margin is the design's 2%. Instructions retired move little with the
  machine's load, but a toolchain or macOS change between the base reading and the change's moves them: then record the
  base again from `8e14a71eb6`.

## Wiring and how to run

The Rust files are integration tests of the crates they reach. **The implementer adds these entries** (this job may write
only here):

`crates/deep-scene3d-render/Cargo.toml`:

```toml
# Issue #2658: the acceptance tests, written blind in tests/acceptance/2658 (README there).
[[test]]
name = "acceptance_2658_resting"
path = "../../tests/acceptance/2658/resting.rs"
```

`crates/deep-show/Cargo.toml` (each runs the `deep-show` binary through `CARGO_BIN_EXE_deep-show`; `common.rs` and
`run.rs` are helpers each file takes in with `include!`, so the same files also run from a one-line `include!` in a
crate's `tests/`, as the base run did):

```toml
# Issue #2658: the acceptance tests, written blind in tests/acceptance/2658 (README there).
[[test]]
name = "acceptance_2658_render_back_heap"
path = "../../tests/acceptance/2658/render_back_heap.rs"

[[test]]
name = "acceptance_2658_motion_program"
path = "../../tests/acceptance/2658/motion_program.rs"

[[test]]
name = "acceptance_2658_presented_faces"
path = "../../tests/acceptance/2658/presented_faces.rs"
```

```sh
export PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
node scripts/throttle.mjs test --wait 120 -- cargo test --locked -p deep-scene3d-render --test acceptance_2658_resting
node scripts/throttle.mjs test --wait 120 -- cargo test --locked -p deep-show --test acceptance_2658_render_back_heap \
  --test acceptance_2658_motion_program --test acceptance_2658_presented_faces
npm ci   # once, if node_modules is missing
PATH=/opt/homebrew/Cellar/rustup/1.29.3/libexec/bin:$PATH \
  RUSTUP_OVERRIDE_UNIX_FALLBACK_SETTINGS=/opt/homebrew/etc/rustup/settings.toml \
  scripts/lease cargo build --locked --release -p deep-show --bin deep-show
PATH=/opt/homebrew/Cellar/rustup/1.29.3/libexec/bin:$PATH \
  RUSTUP_OVERRIDE_UNIX_FALLBACK_SETTINGS=/opt/homebrew/etc/rustup/settings.toml \
  node scripts/throttle.mjs test --wait 120 -- node --test tests/acceptance/2658/ac5.test.mjs
```

On this Mac the `cargo` that `/opt/homebrew/opt/rustup/bin` puts first is a bash script, and a child of it is one
`measureOnce` can't count, so its instruction count is missing and AC5's budget tests read `INCONCLUSIVE`. Rustup's
own Mach-O proxy beside it, first on PATH with that one variable set, is counted. The release build first leaves the
tasks' own `cargo build --release` an up-to-date check.

`render_back_heap.rs` and `motion_program.rs` draw on this Mac's GPU (Metal), as `tests/acceptance/1414/render_back.rs`
does, each process with its own temporary HOME. `presented_faces.rs` draws 2D layers on the CPU. `ac5.test.mjs` builds
a release `deep-show` (the tasks' own `cargo build --release`) and runs the 393 and 806 suites, which need
`npm run build --workspaces` as their READMEs say; it takes hours. No lane runs `tests/acceptance/**/*.test.mjs`, and the
folder has no vitest file, so it has no `lane.json`.

## Base runs

`BASE-FAILURE.txt` holds the runs at `8e14a71eb6`, each reading and the load. The Rust files ran from untracked
one-line `include!` files in the crates' `tests/`, since deleted. The base has none of the three count calls, so AC1, AC2
and AC4 were read with a probe that laid only those calls over the base, uncommitted and reverted: AC1 25,166,058 bytes
more with the text, AC2 21 compiles for the ten render-backs and 3 for the other size, AC3 (pure base) 4,194,304 bytes
more, AC4 20 font collections for the 20-layer revision. AC5's three rounds of each task, read with the
environment above, are `base.json`'s `ac5.instructions`.
