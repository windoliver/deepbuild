# Blind redraft of #2661's Rust acceptance tests after #4382

#4382 retires gpui-kit and moves the app onto `crates/deep-shell`, whose UI module `deep_shell::ui` is GPUI-shaped.
The deep-app test target `acceptance_2661` (`tests/acceptance/2661/app/main.rs`) draws the app's window in gpui-kit's
test window through `window.rs`, `ac2_agents.rs`, `ac3_terminal.rs` and `ac5_sidebar.rs`, so it can't build once
gpui-kit is gone. #2661's criteria still stand, so this folder judges AC1, AC2, AC3 and AC5 again through surfaces
that outlive #4382. It was written by a redraft job that saw only the issues, the design, the base commit
(origin/main `66ea68178`) and #4382's blind acceptance README (`41bdab42b`). No implementation of #4382 was read. The
implementer doesn't edit these files.

## What was read

- #2661's issue body (seven criteria) and `tests/acceptance/2661/`: `README.md`, `app/*.rs`,
  `app/fixtures/sidebar-700-words.json`, and the three `.mjs` files (to see whether they name the Rust target; they
  don't).
- #4382's issue body and its acceptance README at `41bdab42b`.
- Base code the tests reach: `deep_app::{init, hub, record, open::arrive, setup::assume_finished, list::read,
  views::{set_clock, shipped, Kind, Layout, Shell}}`, `crates/deep-app/Cargo.toml` (the `acceptance_2661` entry and
  the `gpui-kit` dev-dependency) and `scripts/lanes-lists.mjs` (the folder's lanes).
- The gpui-kit API the first draft used, at its pinned commit `e97fe43`: `kit/src/lib.rs` (`init`, `open_window`),
  `kit/src/test.rs` (`TestWindowExt::{render_frame, click}`) and `base/src/test_support.rs` (`snapshots`,
  `ElementSnapshot::{path, label, visible}`).

## Old test → new test → criterion

Every test keeps its title, its record, its stand-in hub's answers, its clock steps and its expected values. Only the
toolkit the window is drawn in changes. Files with no gpui-kit name are used in place through `#[path]`, unchanged.

| Old | New | Criterion |
|---|---|---|
| `app/ac1_fold.rs` › `ac1_the_fold_of_a_90600_event_record_at_connect_allocates_at_most_1_5_times_its_parsed_pages` | the same file, through `main.rs`'s `#[path = "../2661/app/ac1_fold.rs"]` | AC1 |
| `app/ac2_agents.rs` › `ac2_a_hidden_agents_page_asks_the_hub_nothing_and_shown_again_reads_once_within_100_ms` | `ac2_agents.rs`, same name | AC2 |
| `app/ac3_terminal.rs` › `ac3_a_terminal_tab_left_for_another_page_asks_the_hub_nothing_for_60_s` | `ac3_terminal.rs`, same name | AC3 |
| `app/ac5_sidebar.rs` › `ac5_a_render_of_the_sidebar_with_700_sessions_allocates_no_list_of_asks` | `ac5_sidebar.rs`, same name, the same merge-base words read from `../2661/app/fixtures/sidebar-700-words.json` | AC5 |
| `app/window.rs` (`open`, `frame`, `show`, `pass`, `labels`, `every_label`) | `window.rs`, the same functions | AC2, AC3 |
| `app/main.rs` | `main.rs`: the same modules, the counting allocator and `quiet_home` | AC1, AC2, AC3, AC5 |
| `app/alloc.rs`, `app/hub.rs`, `../1141/app/bulk.rs` | the same files, through `#[path]` | AC1, AC2, AC3, AC5 |
| `#[gpui_kit::test]` | `#[deep_shell::ui::test]` | AC2, AC3, AC5 |
| `gpui_kit::{div, point, px, size, AnyView, AnyWindowHandle, AppContext, Bounds, Context, ElementId, IntoElement, ParentElement, Render, Styled, TestAppContext, Window, WindowBounds, WindowOptions}` | the same names from `deep_shell::ui` | AC2, AC3, AC5 |
| `gpui_kit::init(cx)` then `deep_app::init(cx)` | `deep_app::init(cx)` alone | AC2, AC3, AC5 |
| `gpui_kit::open_window(options, cx, build)` (GPUI's `open_window` wrapped in gpui-kit's `Root`) | GPUI's own `App::open_window(options, build)`, its handle taken as `AnyWindowHandle` | AC2, AC3, AC5 |
| `gpui_kit::test::TestWindowExt::{render_frame, click}` | `deep_shell::ui::test::TestWindowExt::{render_frame, click}` | AC2, AC3, AC5 |
| `gpui_kit::base::test_support::snapshots` with `ElementSnapshot::{path, label, visible}` | `deep_shell::ui::test::snapshots` with the same three methods | AC2 |
| The first draft's doc and line comments | **no_counterpart**: AGENTS.md wants no comments; the reasoning is in `../2661/README.md` | none |
| `ac4-tick.live.test.mjs`, `ac6-canvas-record.test.mjs`, `ac7-budgets.test.mjs` | **not redrafted**: they name no gpui-kit item and not the Rust target; they stay in `../2661/` as they are | AC4, AC6, AC7 |

No first-draft Rust test had a planted twin, so none is added. AC4's plant (`tick-stops-reading`) lives in the `.mjs`
test that stays.

## The surface the implementer provides

Used as they are at the base: `deep_app::init`, `deep_app::hub::{root, address}`,
`deep_app::record::{install, install_local, with_view, RecordReader::open_folded}`, `deep_app::open::arrive`,
`deep_app::setup::assume_finished`, `deep_app::views::{set_clock, shipped, Kind::Sidebar, Layout::app, Shell::new}`,
`deep_app::list::read`, and the table's `open_asks` (with `deep_shell::ui`'s `App`, `Window` and `Context` in place of
GPUI's in their signatures).

From `deep_shell::ui`, with GPUI's names and signatures, as #4382 says the module is GPUI-shaped: `TestAppContext`
(`update`, `update_window`, `run_until_parked`, `executor().advance_clock`, which fires each timer due on the virtual
clock), `App::open_window`, `AppContext::new`, `AnyWindowHandle` (from a `WindowHandle<V>`), `AnyView`, `Render`,
`IntoElement`, `Window`, `Context`, `div`, `ParentElement::child`, `Styled::size_full`, `WindowOptions`,
`WindowBounds::Windowed`, `Bounds`, `point`, `px`, `size`, `ElementId` (from `&str` and from `(&str, usize)`), and the
attribute macro `deep_shell::ui::test`, which runs a test with a fresh `TestAppContext` as `#[gpui::test]` does.

New, test support only, in `deep_shell::ui::test` (the names gpui-kit's test support gave):

- `snapshots(window: &Window) -> Vec<ElementSnapshot>`: every element of the window's last drawn frame that has an
  `ElementId`. `ElementSnapshot::path(&self) -> &[ElementId]` is its element path, its own ID last;
  `label(&self) -> Option<&str>` is its accessibility label, the label its AccessKit node carries;
  `visible(&self) -> bool` says whether it was drawn on screen.
- `trait TestWindowExt` on `Window`: `render_frame(&mut self, cx: &mut App)` refreshes and completes one frame;
  `click(&mut self, id: impl Into<ElementId>, cx: &mut App)` sends a left mouse down and up at the centre of the last
  frame's element with that ID, through the window's own hit test, as a person's click arrives.
- `deep_app::init(cx)` is all the set-up the shell needs before a window opens; gpui-kit's own `init` has no successor.
- The shell and the shipped Sidebar draw in `App::open_window` with no wrapper root of the toolkit's.

`crates/deep-app/Cargo.toml`: the dev-dependency `gpui-kit` (with `test-support`) is replaced by `deep-shell` with its
test support (feature `test-support`), and the first draft's entry points at this folder's `main.rs` in its place:

```toml
[[test]]
name = "acceptance_2661"
path = "../../tests/acceptance/2661-redraft-4382/main.rs"
```

No `harness = false` (libtest runs it, as it ran the first draft) and no `required-features`; the `fixtures` feature
comes from the `deep-app-tested` dev-dependency, as at the base.

`scripts/lanes-lists.mjs`: `alone.push('tests/acceptance/2661-redraft-4382/');` beside the first draft's lines, which
stay for its `.mjs` files. `lane.json` here says the same.

## Run them

```sh
node scripts/throttle.mjs test --wait 30 -- scripts/lease cargo test --locked -p deep-app --test acceptance_2661 --no-fail-fast
```

The `.mjs` tests run as `../2661/README.md` says. Temp folders are `/tmp/da2661-*`, as in the first draft.

## Base run

`BASE-FAILURE.txt`: at the base, with only the `[[test]]` path pointed here, the test target doesn't build, because
`deep_shell` doesn't exist there. That is the expected record. Every error is `deep_shell` missing (E0433); the
`#[path]` files from `../2661/app/` and `../1141/app/` and the `include_str!` fixture resolved. No implementation was
run.

## What a reviewer may revisit

- `snapshots` and `TestWindowExt` are named after gpui-kit's test support. If `deep_shell::ui` exposes the AccessKit
  tree or pointer input some other way, those names are the part to change; the labels read must stay the
  accessibility labels, and the click must reach the control through the window's hit test.
- AC5 counts allocations during the window's open and first frame, now without gpui-kit's `Root`. It counts lists of
  asks only, so the toolkit's own allocations don't move the reading.
