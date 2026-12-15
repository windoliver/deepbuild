# Blind redraft of #995's acceptance test after #4382

#4382 retires gpui-kit and gpui-pre and moves the app onto `crates/deep-shell`, whose UI module `deep_shell::ui` is
GPUI-shaped. `tests/acceptance/995/redraft/panel.rs` (which already replaced the first draft `995/app/panel.rs`) imports
`gpui_kit` by crate name, so it can't build once #4382 lands. #995's criterion still stands, so this folder judges it
again through surfaces that outlive #4382. It was written by a redraft job that saw only the issues, the design, the
base commit (origin/main `66ea68178`) and #4382's own blind acceptance README (`41bdab42b:tests/acceptance/4382/README.md`).
No implementation of #4382 was read. The implementer doesn't edit these files.

## What was read

- Issue #995 (one criterion) and issue #4382 (Scope, six criteria), and #4382's acceptance README.
- `tests/acceptance/995/`: `README.md`, `BASE-FAILURE.txt`, `redraft/{README.md,WRONG-PROGRAM.txt,panel.rs}`.
- `tests/acceptance/1425-redraft-4375/README.md`, for this README's shape.
- Base code this test reaches: `deep_replica::headless_context` (`crates/deep-replica/src/lib.rs`),
  `crates/deep-replica/Cargo.toml` (deep-app; `sha2`, `serde_json`, and `image` as deep-pixels with `gpui`),
  `crates/deep-app/Cargo.toml` (the `acceptance_995` entry), `deep_app::show::{CanvasPanel, Presented}`, gpui-kit's
  `open_window` (a GPUI `App::open_window` that wraps the view in kit's `Root`).

## Old test → new test → criterion

| Old test (`995/redraft/panel.rs`) | New test (`panel.rs`) | Criterion |
|---|---|---|
| `presenting_1000_revisions_each_with_a_new_1_mb_picture_leaves_memory_within_20_mb_of_its_level_after_the_first_10` | same name, same run and assertions | AC1 `#995`: memory within 20 MB of its level after the first 10 |
| `after_1000_revisions_the_panel_holds_only_the_pictures_a_shown_revision_uses` | same name, same run and assertions | AC1: only the shown pictures held |
| `the_pictures_no_shown_revision_uses_are_freed_from_the_gpu` | same name, same run and assertions | Scope: the rest freed from memory and the GPU |
| The window's context: `HeadlessAppContext::with_platform(gpui_kit::platform::current_platform(true).text_system(), Arc::new(gpui_kit::assets::Assets), gpui_kit::platform::current_headless_renderer)` then `gpui_kit::init` and `deep_app::init` | `deep_replica::headless_context()`, which does the same at the base | all three |
| The window: `gpui_kit::open_window`, the panel inside kit's `Root` | `App::open_window`, the panel as the window's root | all three |

The picture sizes, rects, revision counts, tolerance, memory readings, messages and verdict words are unchanged. Every
comment of the earlier draft is gone (AGENTS.md: no comments); its README holds what they said. The earlier draft had
no planted twin in the suite: its wrong programs were mutants of `show.rs`, recorded in `../995/redraft/WRONG-PROGRAM.txt`,
and they judge this file the same, since only the window's setup changed. No row is `no_counterpart`.

## The surface the implementer provides

Existing surfaces used as they are: `deep_replica::headless_context()` (it must return the `deep_shell::ui`
`HeadlessAppContext` with `deep_app::init` run, as it does at the base with gpui-kit's), `deep_app::show::{CanvasPanel,
Presented}` with `CanvasPanel::new(evidence_dir)`, `CanvasPanel::present(&mut self, Presented, &mut Context<Self>)`, its
`Render`, and `Presented::from_json` over the hub's `canvas.drawn` shape.

From `deep_shell::ui`, by the GPUI names the earlier draft imported from `gpui_kit`: `px`, `size`, `AnyWindowHandle`
(`From<WindowHandle<V>>`), `AppContext` (`new`), `Bounds`, `Entity` (`update`), `Point`, `WindowBounds::Windowed`,
`WindowOptions` with `window_bounds`, `titlebar`, `focus` and `show`, `App::open_window(WindowOptions, FnOnce(&mut
Window, &mut App) -> Entity<V>) -> Result<WindowHandle<V>>`, `App::refresh_windows`, and `HeadlessAppContext` with
`update`, `run_until_parked`, `present_frame(window)` (a frame drawn and handed to the renderer) and
`capture_screenshot(window)` (an RGBA image with `width`, `height`, `get_pixel`).

New, and only Cargo entries:

```toml
# crates/deep-replica/Cargo.toml, [dependencies]: deep-shell, if #4382 doesn't already add it there.

# crates/deep-replica/Cargo.toml, after the other [[test]] entries
[[test]]
name = "acceptance_995"
path = "../../tests/acceptance/995-redraft-4382/panel.rs"
harness = false
```

and the `[[test]] acceptance_995` entry in `crates/deep-app/Cargo.toml` is removed (no `required-features`). The target keeps its name, `acceptance_995`, its arguments (a filter by part of a test's name), its libtest-shaped result lines; only its crate changes. No `.ts` or `.mjs` file at the base runs it by name or by `-p deep-app`, so none needs a change. The
target moves to deep-replica because `deep_replica::headless_context()` is the base's one public way to make the app's
headless context; deep-app can't reach it without a dependency cycle. deep-replica already has the `sha2`, `serde_json`
and `image` (deep-pixels) dependencies the test uses.

## Run them

```sh
scripts/lease cargo test --locked -p deep-replica --test acceptance_995 --no-run
node scripts/throttle.mjs test --wait 30 -- cargo test --locked -p deep-replica --test acceptance_995
# some verdicts only (all three come from one run): any part of a name
node scripts/throttle.mjs test --wait 30 -- cargo test --locked -p deep-replica --test acceptance_995 -- within_20_mb
```

No libtest harness (AppKit needs the main thread). It keeps its evidence store under the temp directory
(`da995-redraft-<pid>`) and removes it. On macOS all three verdicts are judged; off macOS the GPU verdict is
`INCONCLUSIVE:`. The earlier draft was in no lane list, so this folder has no `lane.json`.

## Base run

See `BASE-FAILURE.txt`: at the base `deep_shell` doesn't exist, so the target doesn't build. That file also records a
compile-and-run of this file at the base with `deep_shell::ui` read as `gpui_kit` (the names it stands for), made in a
scratch copy only, to show the port judges as the earlier draft did. It built, and on this Mac all three verdicts
passed, memory flat after revision 10 (the base holds #995's fix). The earlier draft's mutants of `show.rs`
(`../995/redraft/WRONG-PROGRAM.txt`) were not run again against this file.
