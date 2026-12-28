# Blind redraft of #2117's acceptance tests after #4382

#4382 retires gpui-kit and gpui-pre and moves the app onto `crates/deep-shell`, whose UI module `deep_shell::ui` is
GPUI-shaped. `tests/acceptance/2117/app/panel.rs` imports `gpui_kit` by crate name, so it can't build once #4382 lands.
#2117's five criteria still stand, so this folder judges each one again through surfaces that outlive #4382. It was
written by a redraft job that saw only the issues, the design, the base commit (origin/main `66ea68178`) and #4382's
own blind acceptance README (`41bdab42b:tests/acceptance/4382/README.md`). No implementation of #4382 was read. The
implementer doesn't edit these files.

## What was read

- Issue #2117 (five criteria) and issue #4382 (Scope, six criteria), and #4382's acceptance README.
- `tests/acceptance/2117/`: `README.md`, `app/panel.rs`, `fixtures/panel/panel.json`, `BASE-FAILURE.txt`.
- `tests/acceptance/1425-redraft-4375/README.md`, for this README's shape.
- Base code these tests reach: `deep_replica::headless_context` (`crates/deep-replica/src/lib.rs`), `crates/deep-replica/Cargo.toml`
  (deep-app with `fixtures`; deep-canvas-marks, serde_json); `crates/deep-app/Cargo.toml` (the three plant features and
  the `acceptance_2117` entry); `deep_app::{panel_values, canvas, record, views, chrome}` as the first draft calls them;
  `deep_canvas_marks::scene::bound_text`; gpui-kit's `open_window` (a GPUI `App::open_window` that wraps the view in
  kit's `Root`), and deep-app's own `cx.open_window` call in `panel_check.rs`.

## Old test → new test → criterion

| Old test (`2117/app/panel.rs`) | New test (`panel.rs`) | Criterion |
|---|---|---|
| `ac1_789c5dd8_a_still_bound_panel_held_60_s_renders_0_times_and_draws_0_frames_after_the_first` | same name, same assertions | AC1 `#2117.789c5dd8` |
| `ac2_ebc91643_the_frame_at_as_of_plus_stale_after_draws_it_muted_with_its_age_and_none_before_it` | same name, same assertions, with its fresh-frame twin | AC2 `#2117.ebc91643` |
| `ac3_426efcc0_while_stale_the_panel_renders_once_for_each_change_of_the_age_it_shows_never_between` | same name, same assertions | AC3 `#2117.426efcc0` |
| `ac4_0504b71f_a_new_reading_shows_within_2_frames_of_the_reader_holding_it_no_other_view_notified` | same name, same assertions | AC4 `#2117.0504b71f` |
| `ac5_2a24617a_a_reading_equal_to_the_one_shown_renders_0_views_and_draws_0_frames` | same name, same assertions | AC5 `#2117.2a24617a` |
| `plant_panel_ticks_ac1_789c5dd8_…_fails_naming_the_view` | same name; plant `plant-panel-ticks` | AC1's planted twin |
| `plant_panel_grays_on_reading_ac2_ebc91643_…_fails_naming_the_element` | same name; plant `plant-panel-grays-on-reading` | AC2's planted twin |
| `plant_panel_waits_for_redraw_ac4_0504b71f_…_fails_naming_the_source` | same name; plant `plant-panel-waits-for-redraw` | AC4's planted twin |
| The window's context: `HeadlessAppContext::with_platform(gpui_kit::platform::current_platform(true).text_system(), Arc::new(gpui_kit::assets::Assets), gpui_kit::platform::current_headless_renderer)` then `gpui_kit::init` and `deep_app::init` | `deep_replica::headless_context()`, which does the same at the base | all |
| The window: `gpui_kit::open_window`, the content view inside kit's `Root` | `App::open_window`, the content view as the window's root | all |

The expected values, clocks, frame pacing, messages and the per-test process runner are unchanged. Every comment of the
first draft is gone (AGENTS.md: no comments); its README holds what they said. The fixture stays in
`../2117/fixtures/panel/`, and `panel.rs` reads it in place. No row is `no_counterpart`.

## The surface the implementer provides

Existing surfaces used as they are: `deep_replica::headless_context()` (it must return the `deep_shell::ui`
`HeadlessAppContext` with `deep_app::init` run, as it does at the base with gpui-kit's); `deep_app::panel_values::{elements,
BoundPanel}` with `BoundPanel::new(AnyView, Vec<(String, Value)>, &mut Context<BoundPanel>)`;
`deep_app::canvas::{items, placed, clear_items}`; `deep_app::record::{install_local, deliver, with_view}`;
`deep_app::views::set_clock` (deep-app's `fixtures` feature, which deep-replica already enables);
`deep_app::chrome::{of, Chrome}`; `deep_canvas_marks::scene::{bound_text, Record, Shown}`; deep-app's three plant
features.

From `deep_shell::ui`, by the GPUI names the first draft used through `gpui_kit::*` (`use deep_shell::ui::*;`): `App`,
`AppContext` (`new`), `App::open_window(WindowOptions, FnOnce(&mut Window, &mut App) -> Entity<V>) -> Result<WindowHandle<V>>`
and `AnyWindowHandle: From<WindowHandle<V>>`, `App::observe`, `Subscription`, `Entity`, `AnyView: From<Entity<V>>`,
`Render`, `IntoElement`, `Context`, `Window`, `div`, `Styled::{size_full, bg}`, `ParentElement::child`, `px`, `size`,
`Bounds`, `Point`, `Pixels` (with `f32::from`), `Hsla`, `Rgba: From<Hsla>`, `WindowOptions` with `window_bounds`,
`titlebar`, `focus`, `show` and `inactive_frame_interval`, `WindowBounds::Windowed`, and `HeadlessAppContext` with
`update`, `update_window`, `run_until_parked`, `advance_clock`, `draw_on_request`, `request_frame(window) -> bool` and
`capture_screenshot(window)` (an RGBA image with `width`, `height`, `get_pixel`). Of these only `draw_on_request` and
`request_frame` aren't upstream GPUI's: they are #1546's patch at the base, and AC1–AC5 judge "the window draws a
frame" by them.

New, and only Cargo entries:

```toml
# crates/deep-replica/Cargo.toml, [dependencies]: deep-shell, if #4382 doesn't already add it there.

# crates/deep-replica/Cargo.toml, [features]
plant-panel-ticks = ["deep-app/plant-panel-ticks"]
plant-panel-grays-on-reading = ["deep-app/plant-panel-grays-on-reading"]
plant-panel-waits-for-redraw = ["deep-app/plant-panel-waits-for-redraw"]

# crates/deep-replica/Cargo.toml, after the other [[test]] entries
[[test]]
name = "acceptance_2117"
path = "../../tests/acceptance/2117-redraft-4382/panel.rs"
harness = false
```

and the `[[test]] acceptance_2117` entry in `crates/deep-app/Cargo.toml` is removed (no `required-features`). The target keeps its name, `acceptance_2117`, its arguments (a filter by part of a test's name), its libtest-shaped result lines and its `DA2117_ONE` per-test process protocol; only its crate changes. No `.ts` or `.mjs` file at the base runs it by name or by `-p deep-app`, so none needs a change. The
target moves to deep-replica because `deep_replica::headless_context()` is the base's one public way to make the app's
headless context; deep-app can't reach it without a dependency cycle. The test reads its plant with
`cfg!(feature = "plant-panel-…")`, which in a deep-replica target is deep-replica's feature, hence the three forwarding
features.

## Run them

On macOS (the headless renderer draws the frames AC2 reads), with cargo on `PATH`:

```sh
scripts/lease cargo test --locked -p deep-replica --test acceptance_2117 --no-run
node scripts/throttle.mjs test --wait 30 -- cargo test --locked -p deep-replica --test acceptance_2117
node scripts/throttle.mjs test --wait 30 -- cargo test --locked -p deep-replica --features plant-panel-ticks --test acceptance_2117 -- plant_panel_ticks
node scripts/throttle.mjs test --wait 30 -- cargo test --locked -p deep-replica --features plant-panel-grays-on-reading --test acceptance_2117 -- plant_panel_grays_on_reading
node scripts/throttle.mjs test --wait 30 -- cargo test --locked -p deep-replica --features plant-panel-waits-for-redraw --test acceptance_2117 -- plant_panel_waits_for_redraw
```

No libtest harness (AppKit wants the main thread); each test runs in a process of its own (`DA2117_ONE`), as in the
first draft. In the default build each plant's test is `ignored`. In a plant's build run only that plant's test. The
first draft was in no lane list, so this folder has no `lane.json`; `cargo test --workspace` runs the target.

## Base run

See `BASE-FAILURE.txt`: at the base `deep_shell` doesn't exist, so the target doesn't build. That file also records a
compile-and-run of this file at the base with `deep_shell::ui` read as `gpui_kit` (the names it stands for), made in a
scratch copy only, to show the port judges as the first draft did. It built, and on this Mac the five criteria passed
(the base holds #2117's fix) with the three plants ignored; in a `--features plant-panel-ticks` build, through the
forwarding feature, `plant_panel_ticks_…` passed: AC1 failed on 60 frames, naming `BoundPanel`. The other two plants
were not run.
