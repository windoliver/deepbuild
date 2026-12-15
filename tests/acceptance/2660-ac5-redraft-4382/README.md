# Blind redraft of #2660's criterion 5 (`#2660.d4682fc0`) after #4382

#4382 retires gpui-kit and gpui-pre and deletes `crates/deep-marks-gpui`. `../2660-ac5/counts.rs` imports
`gpui_kit::{Path, PathBuilder, FillOptions, ...}` and calls `deep_marks_gpui::path`, so it can't build once they're gone.
The criterion still stands. This folder judges it again through surfaces that outlive #4382. `counts.rs` here runs in
the first draft's place: the same cargo target name, `acceptance_2660_ac5_counts`, points at it, so
`../2660-ac5/counts.test.mjs` drives it unchanged.

It was written by a redraft job that saw only #2660's issue, #4382's issue, #4382's blind acceptance README
(`41bdab42b:tests/acceptance/4382/README.md`) and the base commit, origin/main `66ea68178`. No implementation of #4382
was read. The implementer doesn't edit these files.

## The criterion

> A warm `shape` of a text that fits builds its key once, and a painted 1,000-triangle mesh builds its path through
> GPUI's public `PathBuilder` with no more allocations than a builder started empty takes for the same triangles, and no
> copy of its vertices beyond that, each counted by the test

## What was read

- #2660's issue body and `../2660-ac5/`: `README.md`, `counts.rs`, `counts.test.mjs`, `twins.json`, both twins'
  `lines.json`, `lane.json`.
- #4382's issue body and its acceptance README.
- Base code: `crates/deep-marks-gpui/src/lib.rs` (`path`, `paint`, `contour`, `fill`), `crates/deep-marks-render/src/macos.rs`
  (a `Draw::Path` is painted by `deep_marks_gpui::paint`), `crates/deep-marks-render/Cargo.toml`,
  `crates/deep-canvas-marks/src/path.rs` (`Mesh::triangles`), `crates/deep-text/src/shape.rs` (the shape twin's line),
  `vendor/gpui-pre/src/path_builder.rs` (`PathBuilder::{fill, with_style, move_to, line_to, close, build}`); a grep
  showing only `deep-marks-gpui` and `deep-text-gpui` use `PathBuilder` at the base.
- `scripts/proof-runs.mjs` (`twinOverlay`), `scripts/twins-lint.mjs`, `scripts/lanes-lists.mjs`, `scripts/lanes.mjs`.
- For form: `tests/acceptance/1425-redraft-4375/`.

## Old test → new test → criterion

| Old test | New test | Criterion |
|---|---|---|
| `counts.rs` › `a_warm_shape_of_a_text_that_fits_builds_its_key_once` | `counts.rs` here, same name and body (deep-text outlives #4382) | `#2660.d4682fc0`, shape half |
| twin `shape-key-built-twice` (`crates/deep-text/src/shape.rs`) | the same twin, copied to `twins/shape-key-built-twice/lines.json`; its `find` still matches once at the base (line 1024) | shape half |
| `counts.rs` › `a_painted_mesh_builds_its_path_with_no_more_than_a_builder_started_empty_takes`, through `deep_marks_gpui::path` and gpui-kit's `PathBuilder` | `counts.rs` here, same name: `deep_marks_render::mesh_path` against a `deep_shell::ui::PathBuilder` started empty, judged by `path_problem` with the first draft's three checks in order (equal paths by `Debug`, allocations, bytes) and the same messages | mesh half |
| twin `mesh-vertices-copied-again` (a `lines.json` edit to `crates/deep-marks-gpui/src/lib.rs`) | **replaced** by `counts.rs` › `planted_a_paint_that_copies_the_mesh_triangles_before_building_its_path_fails_naming_the_allocations`: the same wrong program (collect the triangles into a `Vec` before building) as a paint fed to the same judge, which must fail at the allocations check. A product twin can't be written blind: the file it edits is deleted by #4382, and the code that replaces it isn't written yet | mesh half |
| `counts.test.mjs` (two node tests) | unchanged, in `../2660-ac5/` | both halves |
| (none) | `counts.test.mjs` here: one node test, `#2660.d4682fc0 planted: a paint that copies the mesh's triangles before building its path fails the path judge, naming the allocations, counted`, for the plant above, on the same target | mesh half |
| "through GPUI's public `PathBuilder`" | the GPUI-shaped `deep_shell::ui::PathBuilder`, same signatures | mesh half |

No criterion is left without a counterpart.

## The surface the implementer provides

- `deep_marks_render::mesh_path(mesh: &deep_canvas_marks::path::Mesh, offset: [f32; 2]) -> Option<deep_shell::ui::Path<deep_shell::ui::Pixels>>`:
  the call the renderer's paint of a `Draw::Path` makes to build the path it paints (what `deep_marks_gpui::path` was),
  public from deep-marks-render's library, on macOS at least (the file is `#![cfg(target_os = "macos")]`, as before).
  `None` when no triangle has area, as before.
- `deep_shell::ui::{point, px, Pixels, Path, PathBuilder, PathStyle, FillOptions, FillRule}` with GPUI's signatures:
  `PathBuilder::fill()`, `.with_style(PathStyle::Fill(FillOptions { fill_rule: FillRule::NonZero }))`,
  `move_to(Point<Pixels>)`, `line_to(Point<Pixels>)`, `close()`, `build(self) -> Result<Path<Pixels>, _>`, and
  `Path<Pixels>: Debug`.
- `deep-shell` as a dependency of `deep-marks-render` on macOS, where `gpui-kit` and `deep-marks-gpui` are at the base.

`crates/deep-marks-render/Cargo.toml`: the first draft's entry keeps its name and points here. No harness change, no
required features:

```toml
[[test]]
name = "acceptance_2660_ac5_counts"
path = "../../tests/acceptance/2660-ac5-redraft-4382/counts.rs"
```

`scripts/lanes-lists.mjs`: nothing. `lane.json` here runs the folder alone, as `../2660-ac5/lane.json` does, for the same
reason. `twins.json` here names the one product twin that survives. `../2660-ac5/twins.json` still names
`mesh-vertices-copied-again`, whose file #4382 deletes: when this redraft is swapped in, that twin is retired and the
proof lanes read this folder's `twins.json`.

## Run them

```sh
export PATH=$HOME/.cargo/bin:$PATH
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 30 -- \
  scripts/lease nice -n 10 cargo test --locked -p deep-marks-render --test acceptance_2660_ac5_counts
node scripts/throttle.mjs test --wait 30 -- node --test --test-concurrency=1 \
  tests/acceptance/2660-ac5/counts.test.mjs tests/acceptance/2660-ac5-redraft-4382/counts.test.mjs
```

To lay the shape twin by hand, apply `twins/shape-key-built-twice/lines.json` to a scratch checkout and run the cargo
command: `a_warm_shape_of_a_text_that_fits_builds_its_key_once` fails, reading 2.

## Base run

See `BASE-FAILURE.txt`: the `[[test]]` path was pointed here for the run and put back after. The target fails to build
because `deep_shell` and `deep_marks_render::mesh_path` don't exist at the base, so all three node tests throw `BLOCKED`.

## What a reviewer may revisit

- `mesh_path`'s home. deep-marks-render paints `Draw::Path` at the base, so it is named there; `crates/deep-app/src/canvas.rs`
  also paints a stroke mesh through `deep_marks_gpui::paint`. If #4382 puts the mesh-to-path call in `deep_shell::ui`
  instead, the import is the one line to change.
- If `deep_shell::ui` paints meshes with no path builder at all, "a builder started empty" has no counterpart, and the
  successor would compare the paint against the shell's own mesh type built from empty. That's a new reading, not this
  redraft.
- The mesh plant lives in the test, fed through the same judge, rather than as a product twin, for the reason in the
  table.
