# Blind redraft of #326's panels suites after #4382

#4382 retires gpui-kit, gpui-pre and the crates built on them, and moves the app onto `crates/deep-shell`, whose UI
module `deep_shell::ui` is GPUI-shaped. The two deep-replica targets of `tests/acceptance/326/panels/`, `panels.rs`
(`acceptance_326_panels`) and `redraft/panels_redraft.rs` (`acceptance_326_panels_redraft`, #1172's redraft of AC4's
app half), import `gpui_kit` by name, so they stop building once it is gone. #326's criteria still stand. This folder
judges them again with the same tests, titles and expected values, reaching the app through `deep_shell::ui`.

It was written by a blind redraft job that saw only the issues, #4382's blind acceptance README, the first drafts and
the base commit `66ea6817` (origin/main). No implementation of #4382 was read: no `crates/deep-shell`, no diff, no PR.
The implementer doesn't edit these files.

## What was read

- Issue #326's seven criteria (AC4 `#326.2ba76db1`, AC5 `#326.0a9b47e1`, AC6 `#326.d4575f10`, AC7 `#326.b3443ee3` are
  this suite's), and issue #4382 in full.
- `git show 41bdab42b:tests/acceptance/4382/README.md`, #4382's blind acceptance README.
- `node scripts/design-section.mjs --issue 326` answered `BLOCKED`: #326 is closed, so no section was printed.
- `tests/acceptance/326/panels/`: `README.md`, `common.rs`, `hub.rs`, `panels.rs`, `planted.rs`, `fixtures/`,
  `redraft/{README.md,panels_redraft.rs,BASE-FAILURE.txt}`, `redraft-ac7/{README.md,planted_redraft.rs}`.
- `tests/acceptance/326-redraft-4375/README.md`, which redrafted `planted.rs`, `redraft-ac7/` and `panels.rs`'s
  fetched-dependency check for #4375 and left `panels.rs`'s other criteria to its next redraft.
- At the base: `crates/deep-replica/Cargo.toml`, `src/lib.rs` (`headless_context`), `src/shell.rs` (`window_options`,
  `open_shell`, `open_with_card`), `src/kit.rs` (`panel`, `Verdict`), `src/snapshot.rs` (`from_observed`);
  `crates/deep-app/src/lib.rs` (`new_runtime`, `mount_panel`), `src/record.rs` (`install`, `poll`), `src/canvas.rs`
  (`items`, `clear_items`); gpui-kit `e97fe43`'s `crates/kit/src/{lib.rs,test.rs}` (`open_window`, `TestWindowExt`)
  and `vendor/gpui-pre`'s `HeadlessAppContext`, `App::open_window` and `Window`.
- The callers of the two target names: `scripts/known-failures.json`, `tests/acceptance/2661/ac6-canvas-record.test.mjs`
  and its fixture, `tests/acceptance/3172/helpers.mjs`.

## Old test → new test → criterion

| Old test | New test | Criterion |
|---|---|---|
| `panels.rs` › `needs_you_and_session_page_share_each_log_pos` | `panels.rs` › same name, unchanged | AC4 `#326.2ba76db1` |
| `redraft/panels_redraft.rs` › `needs_you_and_session_page_share_each_log_pos` (#1172) | `panels_redraft.rs` › same name, unchanged | AC4 |
| `panels.rs` › `git_dependency_refused_at_install_and_never_fetched` | `panels.rs` › same name; its window opens with GPUI's `App::open_window` in place of gpui-kit's `open_window` | AC5 `#326.0a9b47e1` |
| `panels.rs` › `four_faults_refused_each_with_its_own_message` | `panels.rs` › same name, unchanged | AC6 `#326.d4575f10` |
| `panels.rs` › `the_card_is_drawn_at_its_rect` | `panels.rs` › same name, unchanged | AC7 `#326.b3443ee3` |
| `panels.rs` › `nothing_covers_the_card` | `panels.rs` › same name, unchanged | AC7 |
| `common.rs` | `common.rs`: the same helpers, judges, constants and harness-free runner, with no comments | all |
| `hub.rs` | used in place, `#[path = "../326/panels/hub.rs"]`; it names no toolkit | AC4 |
| `fixtures/` | used in place by `common.rs`'s `fixtures()` | AC5, AC6, AC7 |
| `planted.rs`, `redraft-ac7/planted_redraft.rs` (the planted twins) | **no_counterpart here**: neither is a `[[test]]` target at the base. `326-redraft-4375/` already redrafted them through `deep-replica --panel-kit`, `deep-app panel-check` and `subscription.rs`, none of which names gpui-kit, so they outlive #4382 as they are | AC4–AC7 |

Every test keeps its first draft's title, its assertions and its messages. What changed is only the path to the
toolkit: `gpui_kit::*` and `gpui_kit::test::TestWindowExt` become `deep_shell::ui::*` and
`deep_shell::ui::test::TestWindowExt`, and gpui-kit's free `open_window(options, cx, build)` becomes GPUI's
`cx.open_window(options, build)`, since the test needs only a window to mount the panel in.

## The surface the implementer provides

Kept from the base, with their toolkit types now `deep_shell::ui`'s: `deep_replica::headless_context() ->
HeadlessAppContext`, `deep_replica::{load_state, kit::panel, shell::{window_options, open_shell, open_with_card},
snapshot::{from_observed, Node, Snapshot}}`, `deep_app::{new_runtime, mount_panel, record::{RecordReader, install,
poll}, canvas::{items, clear_items}, views::{Layout, set_state}}`.

New, each a name GPUI or gpui-kit gives today, under `deep_shell::ui`, with GPUI's signature:

- `point`, `px`, `size`, `div`; `Bounds<Pixels>` (`origin`, `size`, `center()`), `Pixels` (`f32::from`), `Point<Pixels>`.
- `AnyWindowHandle`, `Window` (`dispatch_event(PlatformInput, &mut App)`, `focused(&App)` returning a comparable
  value), `App` (`open_window(WindowOptions, |&mut Window, &mut App| -> Entity<V>) -> Result<WindowHandle<V>>`),
  `Context`, `Render`, `IntoElement`, `cx.new` (GPUI's `AppContext`).
- `HeadlessAppContext`: `update`, `update_window(AnyWindowHandle, |AnyView, &mut Window, &mut App|) -> Result<R>`,
  `run_until_parked`, `advance_clock(Duration)`, and `capture_screenshot(AnyWindowHandle) -> Result<image>` where the
  image has `width()`, `height()` and `into_raw() -> Vec<u8>` in 8-bit RGBA, as GPUI's `RgbaImage` does.
- `PlatformInput::{MouseMove, MouseDown, MouseUp}` with `MouseMoveEvent { position, pressed_button, modifiers }`,
  `MouseDownEvent { button, position, modifiers, click_count, first_mouse }`, `MouseUpEvent { button, position,
  modifiers, click_count }`, `MouseButton::{Left, Right}`, `Modifiers::default()`.
- `deep_shell::ui::test::TestWindowExt` with `render_frame(&mut self, cx: &mut App)`: invalidate the window and draw one
  complete frame, as gpui-kit's does. It is the one gpui-kit-only name kept; the base has no deep-replica function
  that draws a window's frame, and this is the smallest stand-in.
- `deep-shell` as a dependency of `crates/deep-replica` (normal or dev), so a test target names `deep_shell`.

The Cargo entries in `crates/deep-replica/Cargo.toml` keep their names, so every caller that runs them by name
(`scripts/known-failures.json`, `tests/acceptance/2661/`, `tests/acceptance/3172/`) reaches the redraft in the first
draft's place. Only `path` changes; no harness, no required features:

```toml
[[test]]
name = "acceptance_326_panels"
path = "../../tests/acceptance/326-panels-redraft-4382/panels.rs"
harness = false

[[test]]
name = "acceptance_326_panels_redraft"
path = "../../tests/acceptance/326-panels-redraft-4382/panels_redraft.rs"
harness = false
```

`scripts/lanes-lists.mjs`, beside its #4375 lines:

```js
redrafted['tests/acceptance/326/panels/redraft/panels_redraft.rs'] = 'tests/acceptance/326-panels-redraft-4382/';
byHand.push('tests/acceptance/326/panels/redraft/panels_redraft.rs');
```

## Run them

```sh
node scripts/throttle.mjs test --wait 30 -- scripts/lease cargo test --locked -p deep-replica --test acceptance_326_panels
node scripts/throttle.mjs test --wait 30 -- scripts/lease cargo test --locked -p deep-replica --test acceptance_326_panels_redraft
```

A test name after `--` filters. They need macOS; elsewhere each prints its first draft's `INCONCLUSIVE` line and exits
1. Scratch folders are `/tmp/da326p-<pid>-<n>`, removed on drop; `GPUI_SHELL_HOME` points at one of them for the run.

## Base run

`BASE-FAILURE.txt`: with the two entries repointed in the worktree for the run only, neither target builds at the
base, because `deep_shell` is not a crate there.

## What a reviewer may revisit

- **The two AC4 tests are known failures at the base** (`scripts/known-failures.json`, both awaiting the owner's
  ruling in #3149): the first draft reads rows by `ask:` names, which #1172 took away, and #1172's redraft meets
  #1461's 2 s hold. This redraft keeps both as they are; settling #3149 isn't a redraft's call.
- **`tests/acceptance/2661/fixtures/326-panels-at-base.json`** records each test's ending with the first drafts' file
  paths and lines (`tests/acceptance/326/panels/panels.rs:109:17`, `.../redraft/panels_redraft.rs:161:17`). Through
  the redraft the same assertions fail at `tests/acceptance/326-panels-redraft-4382/panels.rs:90` and
  `.../panels_redraft.rs:146`, so 2661's AC6 test, which compares the text, will read them as changed. That fixture
  names file paths directly; it needs its own redraft or an owner's call.
- **The harness still runs every case under `--list`** (`scripts/known-failures.json`, #4766). The runner is kept as
  it was, so callers see the same output shape; fixing `--list` is a follow-up.
- **AC5's `GPUI_SHELL_HOME/cache` check** is kept as the first draft has it. After #4375 nothing writes there, so it
  can't fail; `326-redraft-4375/dependency.test.mjs` holds the stronger disk check.
- **`TestWindowExt::render_frame`** is assumed to survive under `deep_shell::ui::test`. If deep-shell draws frames
  another way, this is the one name to change, in `common.rs`'s `settle` and the frame reads of `panels.rs` and `panels_redraft.rs`.
