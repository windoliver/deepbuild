# Blind redraft of #1425's Rust target after #4382

#4382 retires gpui-kit and moves the app onto `crates/deep-shell`, whose UI module `deep_shell::ui` is GPUI-shaped.
`tests/acceptance/1425-redraft-4375/panels.rs`, the deep-replica target `acceptance_1425_redraft_4375`, opens its window
through `use gpui_kit::*`, so it stops building once gpui-kit is gone. #1425's criteria still stand. This folder holds
that one file again, reaching the toolkit through `deep_shell::ui`, with the same seven tests, titles, expected values,
child protocol and output.

It was written by a blind redraft job that saw only the issues, #4382's blind acceptance README, the first draft and the
base commit `66ea6817` (origin/main). No implementation of #4382 was read. The implementer doesn't edit these files.

## What was read

- Issue #1425's eight criteria, and issue #4382 in full.
- `git show 41bdab42b:tests/acceptance/4382/README.md`, #4382's blind acceptance README.
- `node scripts/design-section.mjs --issue 1425` answered `BLOCKED`: #1425 is closed, so no section was printed.
- `tests/acceptance/1425-redraft-4375/`: `README.md`, `panels.rs`, `panels.mjs`, `imports.test.mjs`,
  `renders.test.mjs`, `lane.json`, `BASE-FAILURE.txt`.
- The callers of the target name: `tests/acceptance/1425-redraft-1830-4375/budgets.test.ts` and its `lane.json`,
  `known-failures/acceptance-1425.json`.
- At the base: `crates/deep-replica/Cargo.toml`, `src/lib.rs` (`headless_context`, `repo_root`), `src/shell.rs`
  (`window_options`), `src/kit.rs` (`panel`, `Verdict::to_json`); `crates/deep-app/src/lib.rs` (`new_runtime`,
  `mount_panel`); gpui-kit `e97fe43`'s `crates/kit/src/lib.rs` (`open_window`) and `vendor/gpui-pre`'s
  `HeadlessAppContext` and `App::open_window`.

## Old test → new test → criterion

| Old test | New test | Criterion |
|---|---|---|
| `1425-redraft-4375/panels.rs` › AC2_PACK | `panels.rs` › AC2_PACK, same title | AC2 `#1425.782e7a69` |
| AC2_LOAD | AC2_LOAD, same title | AC2 |
| AC2_PLANT (plant `panel-load-unchecked`) | AC2_PLANT, same title and plant | AC2 |
| AC3_OFF | AC3_OFF, same title | AC3 `#1425.229fbfbb` |
| AC5_LOAD (`$DEEP_1425_OUT/load.json`, RUNS=5, LOADS=15) | AC5_LOAD, same title, file and shape | AC5 `#1425.30ab78a9` |
| AC7_PACK | AC7_PACK, same title | AC7 `#1425.711d0cb9` |
| AC7_PLANT (plant `panel-per-frame-unchecked`) | AC7_PLANT, same title and plant | AC7 |
| `imports.test.mjs`, `renders.test.mjs`, `panels.mjs`, `base-trees.json` | **no_counterpart here**: kept in `1425-redraft-4375/` as they are. They build `deep-app panel-check` and `deep-panel-runtime`, name no toolkit crate and don't run the Rust target | AC1, AC3 |

The file differs from the first draft in two places only: `use gpui_kit::*` is `use deep_shell::ui::*`, and the
harness window in `mount_in_window` opens with GPUI's `cx.open_window(options, build)`, turned into an
`AnyWindowHandle`, in place of gpui-kit's free `open_window(options, cx, build)`. The panel is mounted in it as before.
The `--child pack|load|time <dir>` protocol, the `{"child": …}` line, the `test <title> ... ok|FAILED` lines, the
`---- <title> ----` failure blocks and `load.json` are unchanged, so `1425-redraft-1830-4375/budgets.test.ts`, which
builds and runs this target by name, reads it as before.

## The surface the implementer provides

Kept from the base, with their toolkit types now `deep_shell::ui`'s: `deep_replica::{headless_context, repo_root,
shell::window_options, kit::panel}`, `deep_app::{new_runtime, mount_panel}` (its error formatted with `{:#}`), and the
plants `DEEP_HUB_PLANT=panel-load-unchecked` and `panel-per-frame-unchecked` behind deep-app's `env-plants`.

New, each a name GPUI gives today, under `deep_shell::ui`, with GPUI's signature:

- `App::open_window(WindowOptions, |&mut Window, &mut App| -> Entity<V>) -> Result<WindowHandle<V>>`, with
  `WindowHandle<V>: Into<AnyWindowHandle>`, and `cx.new` (GPUI's `AppContext`).
- `HeadlessAppContext::{update, update_window(AnyWindowHandle, ..) -> Result<R>, run_until_parked}`.
- `Render`, `Window`, `Context`, `IntoElement`, `div`, `AnyWindowHandle`.
- `deep-shell` as a dependency of `crates/deep-replica` (normal or dev), so a test target names `deep_shell`.

The Cargo entry in `crates/deep-replica/Cargo.toml` keeps its name and points at this file, so the callers that run
`acceptance_1425_redraft_4375` by name reach it in the first draft's place. No harness, no required features:

```toml
[[test]]
name = "acceptance_1425_redraft_4375"
path = "../../tests/acceptance/1425-redraft-4382/panels.rs"
harness = false
```

`scripts/lanes-lists.mjs`:

```js
redrafted['tests/acceptance/1425-redraft-4375/panels.rs'] = 'tests/acceptance/1425-redraft-4382/'; byHand.push('tests/acceptance/1425-redraft-4375/panels.rs');
```

`lane.json` keeps the first draft's status: alone, with `panels.rs` timed for AC5. The first draft's slow `.mjs` files
stay in `1425-redraft-4375/`, under its own `lane.json`.

## Run them

```sh
node scripts/throttle.mjs test --wait 30 -- scripts/lease cargo test --locked -p deep-replica --test acceptance_1425_redraft_4375
```

A filter argument picks tests by a part of their title, for example `-- 782e7a69`. It needs macOS; elsewhere it prints
the first draft's `INCONCLUSIVE` line and exits 1. `DEEP_1425_OUT=<dir>` makes AC5 write `load.json` there.

## Base run

`BASE-FAILURE.txt`: with the entry repointed in the worktree for the run only, the target doesn't build at the base,
because `deep_shell` is not a crate there.

## What a reviewer may revisit

- **The harness window** is GPUI's bare `App::open_window`, with no gpui-kit `Root` around it. The tests only need a
  `Window` to mount the panel in; nothing they judge is drawn by the root. If `deep_shell::ui` opens windows another
  way, `mount_in_window` is the one place to change.
- **`known-failures/acceptance-1425.json`** keys on `1425-redraft-4375/imports.test.mjs`, which stays where it is.
