# #1847 acceptance test, blind sweep

Issue #1847, "the pack check reads a panel's imports only as one plain quoted string". Two criteria:

- `#1847.675d2963`: a planted panel whose dynamic import names a toolkit module in a template literal, one whose
  dynamic import's name is computed, and one whose `require` takes a computed name are each refused at pack check and
  at load, naming the file and the line. The merge base loads them and fails, naming the panel.
- `#1847.fc64718b`: a panel that imports only `@deepbuild/panel` and its own relative files, with plain strings, loads
  unchanged.

## What was read

The issue body, `AGENTS.md`, `GLOSSARY.md`, `docs/technical-design.md#panel`, and the sources at 2d1be8b53:
`crates/deep-app/src/panel_module.rs`, `crates/deep-app/src/lib.rs` (`init`, `new_runtime`, `mount_panel`, `admit`),
`crates/deep-app/src/panel_rules.rs` (`held_to`), `crates/deep-app/tests/headless.rs`, `crates/deep-replica/src/kit.rs`
(`panel`, `watch`), `crates/deep-replica/src/main.rs`, `crates/deep-panel-host/src/lib.rs`, the two crates'
`Cargo.toml`, `scripts/proof-runs.mjs`, `scripts/twins-lint.mjs`, `scripts/wait-ratchet.mjs`, `scripts/lanes-lists.mjs`,
`scripts/proof-guard.mjs` (lane files), and `tests/acceptance/995-sweep-2047` and `tests/acceptance/1156-redraft-1813`
for layout. Not read: `tests/acceptance/1847/`, `crates/deep-app/src/panel_module/tests.rs`,
`docs/adr/0009-panel-import-check.md`, `docs/evidence/1847`, any PR, issue comment, or history of `panel_module.rs`.

## The surface

- Pack check: `deep_app::panel_module::check(dir)`, which the issue names as the pack check and which `panel@1`
  (`deep_replica::kit::panel`) calls for a panel's imports.
- Load: `deep_app::mount_panel(runtime, dir, window, cx)`, the app's load of a panel directory, which runs the same
  check before gpui-shell reads the panel.

Both run in `crates/deep-app/tests/sweep_1847_imports.rs`, on gpui's test context (no display, GPU or main thread),
as `crates/deep-app/tests/headless.rs` mounts its panels. Each fixture panel is copied to a temporary folder first,
since a load writes `@deepbuild/panel.js` under the panel's root.

## What it checks

The fixtures (`fixtures/<panel>/`), each a panel whose `main.js` imports `View` and `div` from `@deepbuild/panel`:

| panel | what it holds | file and line |
| --- | --- | --- |
| `template-import` | ``import(`gpui-component`)`` | `main.js:9` |
| `computed-import` | `import(toolkit)`, the name joined from two strings, in a file of its own that `main.js` imports by a plain string | `parts/loader.js:4` |
| `computed-require` | `require(toolkit)`, the name joined from two strings | `main.js:11` |
| `plain` | `import { words } from "./words.js"` and nothing else | none |

Each planted import sits in a method nothing calls, so a program that doesn't refuse the panel loads it without
running the import: the judgment is the refusal, not what gpui-shell does with the import.

`#1847.675d2963` (`planted_imports_are_refused_at_pack_check_and_at_load_naming_the_file_and_the_line`): for each of
the three planted panels, the pack check returns a refusal whose words hold `<file>:<line>` (not followed by another
digit), and the load returns an error whose words hold the same. A pass, a load, or a refusal that doesn't name the
place is a failure that names the panel.

`#1847.fc64718b` (`a_panel_importing_only_the_panel_module_and_its_own_file_by_plain_strings_loads_unchanged`): the
pack check passes `plain`; the load returns its view; drawn once, the view has no build error and its tree holds
"plain panel words", which only its own `./words.js` gives it; and after the check and the load each of the panel's
own files holds the fixture's bytes.

`imports.test.ts` (the lane's file) runs, at the repo root, once per criterion:

    cargo test --locked -p deep-app --test sweep_1847_imports <test name> -- --exact --nocapture --test-threads 1

Cargo that doesn't start, a test that doesn't build or run (no `running 1 test` and `test result:` lines), a panic
whose message starts `BLOCKED:` (a fixture that can't be read or copied, a runtime or window that doesn't open), or a
non-zero exit without the test's own `FAIL <criterion>:` panic message throws a plain `Error` starting `BLOCKED:`
before any `expect`. Otherwise it asserts at an `expect` that cargo exited 0, then that `1 passed` was reported. A
verdict counts only as a panic's message, the line after libtest's `panicked at <file>:<line>:<col>:` line.

The spawn allows two hours for a hand run. A lane stops each vitest run after 20 minutes (`scripts/proof-runs.mjs`,
`TIMEOUT`), so a cold deep-app test build past that reads as not run, never PASS. The cargo run inherits the
environment's build settings, so a warm `target/` is reused.

## Twins

`twins.json` and `twins/README.md`: one wrong program for each criterion, as lines of `panel_module.rs`.

## What it doesn't check

- The whole of `panel@1`. `deep_replica::kit::panel` is reached only through deep-replica, whose test build links
  five more binaries, and past the import check it draws the panel on a headless renderer; `deep-replica --panel-kit`
  runs on macOS only. So the pack check here is the function `panel@1` calls, not `panel@1`'s verdict line.
- The panel host's load (`deep-panel-host`, `mount_panel_unheld`) and a page's (`mount_page`), which call the same
  `admit`.
- Whether a dynamic import of a toolkit module resolves when it runs: no fixture runs its import.
- The words of a refusal beyond the file and the line.

## How to run

From the repo root, with Node and cargo on PATH: `npx vitest run tests/acceptance/1847-redraft-sweep/imports.test.ts`.
`lane.json` says it runs alone and is slow: it builds deep-app's test target into the checkout's `target/`.

## The folder's name

`scripts/lanes-lists.mjs` (`LANE_FILE`) reads a `lane.json` only in a numbered suite's folder or one whose suffix
holds `redraft` or `oracle`, and the guard refuses a lane file anywhere else, so the folder is `1847-redraft-sweep`,
not `1847-sweep`.

## Results

Nothing was run by the job that wrote this suite: not the test, not cargo, not a type check. `BASE-RUN.txt` and
`WRONG-PROGRAM.txt` say the same and hold no output.
