# Blind redraft of #1738's acceptance tests after #4382

#4382 retires gpui-kit and moves the app onto `crates/deep-shell`, whose UI module `deep_shell::ui` is GPUI-shaped.
`tests/acceptance/1738/app/titles.rs` imports `gpui_kit` by crate name, so it can't build once gpui-kit is gone. #1738's
four criteria still stand, so this folder judges each one again through surfaces that outlive #4382. It was written by
a redraft job that saw only the issues, the design, the base commit (origin/main `66ea68178`) and #4382's blind
acceptance README (`41bdab42b`). No implementation of #4382 was read. The implementer doesn't edit these files.

## What was read

- #1738's issue body (four criteria) and `tests/acceptance/1738/`: `README.md`, `app/titles.rs`, `BASE-FAILURE.txt`.
- #4382's issue body and its acceptance README at `41bdab42b`.
- Base code the tests reach: `deep_app::{init, record, notify, states, events::Inbox, views::{set_state, AppState,
  Layout, Shell}}` and `crates/deep-app/Cargo.toml` (the `acceptance_1738` entry and the `gpui-kit` dev-dependency).
- The gpui-kit API the first draft used, at its pinned commit `e97fe43`: `kit/src/lib.rs` (`init`, `open_window`),
  `kit/src/test.rs` (`TestWindowExt::{render_frame, click}`) and `base/src/test_support.rs` (`snapshots`,
  `ElementSnapshot::{path, label, visible}`).
- `tests/acceptance/1425-redraft-4375/README.md` for the form.

## Old test → new test → criterion

Every test keeps its title, its record, its titles and its expected text. Only the toolkit the window is drawn in
changes.

| Old test (`1738/app/titles.rs`) | New test (`titles.rs`) | Criterion |
|---|---|---|
| `ac1_0d008709_a_hostile_title_shows_each_character_as_its_escape_in_the_notification_title` | same name | AC1 `#1738.0d008709` |
| `ac1_0d008709_a_hostile_title_shows_each_character_as_its_escape_in_the_sidebar_row` | same name | AC1 |
| `ac1_0d008709_a_hostile_title_shows_each_character_as_its_escape_in_the_session_pages_heading` | same name | AC1 |
| `ac1_0d008709_a_hostile_title_shows_each_character_as_its_escape_in_the_session_pages_line` | same name | AC1 |
| `ac2_e6a3db6d_the_verdict_line_to_the_sessions_chat_marks_the_hostile_titles_characters` | same name | AC2 `#1738.e6a3db6d` |
| `ac3_7a00b50e_the_records_task_created_keeps_the_titles_original_bytes` | same name | AC3 `#1738.7a00b50e` |
| `ac4_f8a06717_a_plain_title_shows_unchanged_on_every_surface` | same name | AC4 `#1738.f8a06717` |
| `ac4_f8a06717_a_chinese_title_shows_unchanged_on_every_surface` | same name | AC4 |
| `ac4_f8a06717_an_emoji_title_shows_unchanged_on_every_surface` | same name | AC4 |
| `#[gpui_kit::test]` | `#[deep_shell::ui::test]` | all |
| `gpui_kit::{point, px, size, AppContext, Bounds, ElementId, TestAppContext, WindowBounds, WindowOptions}` | the same names from `deep_shell::ui` | all |
| `gpui_kit::init(cx)` then `deep_app::init(cx)` | `deep_app::init(cx)` alone | all |
| `gpui_kit::open_window(options, cx, build)` (GPUI's `open_window` wrapped in gpui-kit's `Root`) | GPUI's own `App::open_window(options, build)`, its handle taken as `AnyWindowHandle` | AC1, AC4 |
| `gpui_kit::test::TestWindowExt::render_frame` | `deep_shell::ui::test::TestWindowExt::render_frame` | AC1, AC4 |
| `gpui_kit::base::test_support::snapshots` with `ElementSnapshot::{path, label}` | `deep_shell::ui::test::snapshots` with the same two methods | AC1, AC4 |
| The first draft's doc comments | **no_counterpart**: AGENTS.md wants no comments; the reasoning is in this README and in `../1738/README.md` | none |

No first-draft test had a planted twin, so none is added. AC3 and AC4 pass at #1738's base and guard against a wrong
fix; AC1 and AC2 failed there.

## The surface the implementer provides

Used as they are at the base: `deep_app::init`, `deep_app::record::{install_local, with_view, history}`,
`deep_app::notify::{Notifier, Notification}`, `deep_app::states::verdict_line`, `deep_app::events::Inbox`,
`deep_app::views::{set_state, AppState, Layout::shipped, Shell::new}` (with `deep_shell::ui`'s `Window` and `Context`
in place of GPUI's).

From `deep_shell::ui`, with GPUI's names and signatures, as #4382 says the module is GPUI-shaped: `TestAppContext`
(`update`, `update_window`, `run_until_parked`), `App::open_window`, `AppContext::new`, `AnyWindowHandle` (from a
`WindowHandle<V>`), `WindowOptions`, `WindowBounds::Windowed`, `Bounds`, `point`, `px`, `size`, `ElementId`
(`ElementId::Name`, and from `&str`), and the attribute macro `deep_shell::ui::test`, which runs a test with a fresh
`TestAppContext` as `#[gpui::test]` does.

New, test support only, in `deep_shell::ui::test` (the names gpui-kit's test support gave):

- `snapshots(window: &Window) -> Vec<ElementSnapshot>`: every element of the window's last drawn frame that has an
  `ElementId`. `ElementSnapshot::path(&self) -> &[ElementId]` is its element path, its own ID last;
  `label(&self) -> Option<&str>` is its accessibility label, the label its AccessKit node carries;
  `visible(&self) -> bool` says whether it was drawn on screen.
- `trait TestWindowExt` on `Window`: `render_frame(&mut self, cx: &mut App)` refreshes and completes one frame, so
  `snapshots` reads it.
- `deep_app::init(cx)` is all the set-up the shell needs before a window opens; gpui-kit's own `init` has no successor.
- The shell draws in `App::open_window` with no wrapper root of the toolkit's.

`crates/deep-app/Cargo.toml`: the dev-dependency `gpui-kit` (with `test-support`) is replaced by `deep-shell` with its
test support (feature `test-support`), and the first draft's entry points at this file in its place:

```toml
[[test]]
name = "acceptance_1738"
path = "../../tests/acceptance/1738-redraft-4382/titles.rs"
```

No `harness = false` (libtest runs it, as it ran the first draft) and no `required-features`; the `fixtures` feature
that `set_state` needs comes from the `deep-app-tested` dev-dependency, as at the base.

## Run them

```sh
node scripts/throttle.mjs test --wait 30 -- scripts/lease cargo test --locked -p deep-app --test acceptance_1738
```

No network, no hub, no display: the shell draws in the test window, so the suite runs on Linux and macOS. Nothing is
timed. The first draft's folder was in no lane list, so this one has no `lane.json`.

## Base run

`BASE-FAILURE.txt`: at the base, with only the `[[test]]` path pointed here, the test target doesn't build, because
`deep_shell` doesn't exist there. That is the expected record. Every error is `deep_shell` missing (E0433); every
deep-app name the file uses resolved. No implementation was run.

## What a reviewer may revisit

- `snapshots` and `TestWindowExt` are named after gpui-kit's test support. If `deep_shell::ui` exposes the AccessKit
  tree some other way, these two names are the part to change; the labels read must stay the accessibility labels.
- The window no longer opens inside gpui-kit's `Root`. If the shell needs a root view, it should come from
  `Shell::new` or `deep_app::init`, not from the test.
