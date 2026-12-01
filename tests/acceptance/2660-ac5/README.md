# Acceptance tests for #2660, criterion 5 (`#2660.d4682fc0`)

Written blind for one criterion of issue #2660, from the issue's body, the design sections `node scripts/design-section.mjs --issue 2660` prints (canvas primitives: Auto layout, Dirty classes, The cost model; technical design: Numbers version 0 has to hold), AGENTS.md and the product source at base commit `91f756592` (origin/main). The implementer doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

**Nothing here was run.** No build, no cargo, no node test. The checks below that did run are listed under "What was checked without running".

## The criterion and its ID

> A warm `shape` of a text that fits builds its key once, and a painted 1,000-triangle mesh builds its path through GPUI's public `PathBuilder` with no more allocations than a builder started empty takes for the same triangles, and no copy of its vertices beyond that, each counted by the test

`#2660.d4682fc0` is `criterionId` in `scripts/proof-change.mjs`: `#2660.` and the first 8 hex digits of the SHA-256 of the text, trimmed, white space collapsed. Recomputed with node from the text above.

## What was read at the base

- `crates/deep-text/src/shape.rs` (`Shaper::shape`, `run`, `run_keyed`, `fits`, `rtl`, `Spec::label`, `Shaped`) and `crates/deep-text/src/cache.rs` (`Key::of`, `Key::whole`, `ShapeKey::of`, which copies the text into a `Box<str>`, `font_hash`, `Lru::get`).
- `crates/deep-marks-gpui/src/lib.rs` (`path`, `contour`, `fill`, `paint`, `paint_strip`) and its README; `crates/deep-canvas-marks/src/path.rs` (`Mesh`, `Mesh::triangles`).
- `vendor/gpui-pre/src/path_builder.rs` (`PathBuilder`, `PathStyle`, `FillOptions`, `build`, `Path`), and `.cargo/config.toml`, which patches gpui-pre to that copy.
- `crates/deep-marks-render/Cargo.toml` and `src/macos.rs` (where `Draw::Path` is painted by `deep_marks_gpui::paint`), and `tests/no_alloc.rs` (the counting allocator form).
- Precedents for form: `tests/acceptance/3024/` (heap.rs, README), `tests/acceptance/3171/` (helpers.mjs, ac1-readings.test.mjs, twins.json, lane.json), `tests/acceptance/2044/` (helpers.mjs, lane.json); `scripts/proof-change.mjs` (`criterionId`, `tagsIn`, `testPattern`), `scripts/proof-runs.mjs` (`twinOverlay`, `atAssertion`, `prepareRuns`), `scripts/lanes.mjs` (`testPaths`, `cargoResults`), `scripts/lanes-lists.mjs` (`LANE_FILE`), `scripts/twins-lint.mjs`, `scripts/comment-ratchet.mjs`, `scripts/wait-ratchet.mjs`.

Disclosure: `crates/deep-marks-render/Cargo.toml` at the base already holds `[[test]]` entries for earlier drafts of this issue. Reading that manifest showed their target names and paths (`tests/acceptance/2660/...`, `tests/acceptance/2660-redraft-*/...`). None of those files, their twins, `docs/evidence/2660/`, known-failures rows or issue comments were opened.

## How the lanes read these tests

The proof lanes read a test's criterion from the ID in its name, and only in JavaScript and TypeScript test files (`tagsIn` over `spans`). Cargo tests carry no ID the lanes read. So the counting is in Rust, `counts.rs`, one cargo test binary, and `counts.test.mjs` is the node:test file the lanes run. Each of its two tests has `#2660.d4682fc0` in its name. Each one builds the target (`--no-run`) and then runs one Rust test with `--exact`. It passes only when cargo prints `test <name> ... ok`. If the build fails, it throws a plain `BLOCKED` error, not an assertion. If cargo can't finish, it throws `INCONCLUSIVE`. A Rust test that fails becomes the wrapper's own `assert` failure. That assertion is thrown under the test paths, so it counts as at its assertion (`atAssertion`).

## The tests

`counts.rs` installs a counting global allocator. For the closure it wraps, on the calling thread only, it counts allocations (each `alloc` and `realloc`), the bytes asked for (`alloc` size, `realloc` new size), and the allocations of at least a given size.

- `a_warm_shape_of_a_text_that_fits_builds_its_key_once` (wrapper: `#2660.d4682fc0 a warm shape of a text that fits builds its key once, counted`). Shapes a text of about 5 KB in the body face. Its width of 1,000,000 px fits it on one line, so the text fits and isn't cut. That cold shape is checked to have glyphs and no ellipsis. Then a second, warm `shape` is counted. It must return the very run the cold one kept (`Arc::ptr_eq`). It must also make exactly one allocation at least as large as the text. A key holds its own copy of the text (`ShapeKey.text: Box<str>`), so each key built is one such allocation. Nothing else a warm shape allocates comes near 5 KB.
- `a_painted_mesh_builds_its_path_with_no_more_than_a_builder_started_empty_takes` (wrapper: `#2660.d4682fc0 a painted 1,000-triangle mesh builds its path in no more allocations and bytes than a builder started empty takes, counted`). Builds a 1,000-triangle mesh, each triangle wound positive so `contour` keeps its order. `deep_marks_gpui::path` is the call `paint` makes to build the path it paints. It is counted against a GPUI `PathBuilder` started empty (`PathBuilder::fill()` with the nonzero fill style) that is given the same triangles as `move_to`, `line_to`, `line_to`, `close` and built. Both are warmed once, then each is counted in the same run. The test asserts three things in order. The two paths are equal (their `Debug` text), so a path that dropped triangles can't pass. The paint's allocations are no more than the empty builder's. The paint's bytes are no more than the empty builder's, so no copy of the vertices beyond the builder's own. The bound is the builder's count read in the same run, never a fixed number.

The base already passes both tests, as far as reading the code shows. `shape` builds the fitted key and reuses it for the whole run (`key.whole()`), and `path` does exactly what the empty builder does. So the twins below are the wrong programs.

## Twins (`twins.json`)

Each twin is a `lines.json` that edits product source only. Each `find` was checked to match exactly once in the base file (shape.rs line 934, lib.rs line 59).

| Twin | File | What it breaks | Fails |
|---|---|---|---|
| `shape-key-built-twice` | `crates/deep-text/src/shape.rs` | `shape` looks up the whole run through `self.run(spec, spec.text)`, which builds a second `Key::of`, instead of `run_keyed(.., key.whole())` | the shape test's `count.large == 1` (it reads 2) |
| `mesh-vertices-copied-again` | `crates/deep-marks-gpui/src/lib.rs` | `path` collects the mesh's triangles into a `Vec<[[f32; 2]; 3]>` (24,000 bytes for 1,000 triangles) before it gives them to the builder | the mesh test's allocations assertion (one more than the empty builder) |

The first twin leaves `Key::whole` without a caller, which is a dead-code warning, not an error. The second twin's extra copy would also fail the bytes assertion. It fails at the allocations assertion first.

## Wiring (the implementer adds this; this job may write only here)

Append to `crates/deep-marks-render/Cargo.toml`, after the other `[[test]]` entries. That crate already depends on deep-text, deep-marks-gpui, deep-canvas-marks and gpui-kit, and its tests may install a global allocator:

```toml
[[test]]
name = "acceptance_2660_ac5_counts"
path = "../../tests/acceptance/2660-ac5/counts.rs"
```

No features are required. `lane.json` runs the suite alone, because each test starts cargo in the shared target dir.

## Run them

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease nice -n 10 \
  cargo test --locked -p deep-marks-render --test acceptance_2660_ac5_counts
node --test --test-concurrency=1 tests/acceptance/2660-ac5/counts.test.mjs
```

The twins are laid by the proof lanes from `twins.json`. To lay one by hand, apply its `lines.json` edit to a scratch copy of the checkout and run the same cargo command there. `shape-key-built-twice` fails `a_warm_shape_of_a_text_that_fits_builds_its_key_once`, and `mesh-vertices-copied-again` fails `a_painted_mesh_builds_its_path_with_no_more_than_a_builder_started_empty_takes`.

## What was checked without running

- The criterion ID, recomputed from the text with node.
- Each twin's `find` lines match exactly once in the base file, checked with a node script using twinOverlay's matching.
- `counts.rs` passes `rustfmt --edition 2021 --check`.
- `counts.test.mjs` passes `node --check`.
- `scripts/comment-source.mjs` reads 0 comments in either file.
- No sleep, timer or clock difference appears in either file.

`comment-ratchet`, `wait-ratchet` and `twins-lint` read the files git lists in a checkout, and these files weren't in one when they were written. Run them once the folder is in place.
