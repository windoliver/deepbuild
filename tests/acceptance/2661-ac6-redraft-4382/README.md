# Blind redraft of #2661 AC6 after #4382

#4382 moves the app off gpui-kit onto `crates/deep-shell`. #326's two suites that read the items a frame drew,
`acceptance_326_panels` and `acceptance_326_panels_redraft`, keep their `[[test]]` names, arguments and output, but
their source files move from `tests/acceptance/326/panels/` to `tests/acceptance/326-panels-redraft-4382/`. The first
draft of #2661 AC6 (`../2661/ac6-canvas-record.test.mjs`) compares each test's ending with a fixture that holds the
failing assertion's file, line and column, so the move alone reads as a changed ending. This folder judges the same
criterion without the source file's place. It was written by a redraft job that saw only issue #2661, issue #4382,
`tests/acceptance/2661/` and the base commit (origin/main `66ea68178`). It never saw #4382's implementation. The
implementer doesn't edit these files.

## What was read

- Issue #2661's body: criterion 6, "The shipping app's build holds neither thread-local map, and a paint builds no
  JSON value for them, counted by the test. The replica's build still reads every item it read, on
  `tests/acceptance/326/panels/`'s suites, unchanged". Its design sections could not be printed:
  `node scripts/design-section.mjs --issue 2661` answers BLOCKED, as #2661 is closed.
- Issue #4382's body (scope and criteria).
- `tests/acceptance/2661/`: `README.md` (its AC6 row and Open points 4 and 5), `ac6-canvas-record.test.mjs` and
  `fixtures/326-panels-at-base.json`.
- At the base: `tests/acceptance/326/panels/common.rs` (`run`, the harness-free runner that prints libtest's
  `test <name> ... ok|FAILED` lines), `panels.rs` (the `session-readout` reads and their two panic messages),
  `redraft/BASE-FAILURE.txt` (a panic site printed as `crates/deep-replica/../../tests/...`),
  `crates/deep-replica/Cargo.toml` (the two `[[test]]` targets), `scripts/lanes-lists.mjs` and `scripts/lanes.mjs`
  (`tests/acceptance/2661/` runs alone for `binary`; `ac6-canvas-record.test.mjs` is neither timed, slow nor by hand).

## Old test → new test → criterion

| Old test | New test | Criterion |
|---|---|---|
| `../2661/ac6-canvas-record.test.mjs` › #2661 AC6 the shipping app holds neither canvas map, and the replica still reads every item #326 suites read | `ac6-canvas-record.test.mjs` › same title. Same build, same `nm` check of `deep_app::canvas::DRAWN` and `PLACED`, same two targets by name, same `session-readout` check. Each ending is `ok` or `FAILED: <the panic's first message line>`, wherever the panic sits | AC6 |
| `../2661/fixtures/326-panels-at-base.json`: endings as `FAILED at <file:line:col>: <message>` | `326-panels-at-base.json`: the same base `b6b99ad8c`, the same tests and the same messages, each `FAILED at <file:line:col>: ` turned into `FAILED: ` | AC6 |
| `outcomes` exported from the test file; it read a panic only under `tests/acceptance/`, so one raised in a helper elsewhere ended as `FAILED at null` | `endings.mjs` › `outcomes`: a panic at any file, line and column; `changedEndings`: the comparison, as a pure function | AC6 |
| (the first draft had no planted twin) | `ac6-judge-twin.test.mjs` › the AC6 judge matches #326 tests that ended with the base's outcomes and messages at another file and line | AC6 |
| (none) | `ac6-judge-twin.test.mjs` › planted: a #326 test that failed with another message fails the AC6 judge, naming the test and both messages | AC6 |
| (none) | `ac6-judge-twin.test.mjs` › planted: a #326 test that no longer runs fails the AC6 judge, naming it as not run | AC6 |

Unchanged from the first draft: a test that passes where it failed at the base still counts as unchanged; a suite that
runs no test is BLOCKED; a build or `nm` that fails is BLOCKED; anything but macOS is INCONCLUSIVE. "A paint builds no
JSON value for them" stays undrafted, for the first draft's reason (its Open point 4).

The judge sits in `endings.mjs`, not in the test file, so the twin imports it without registering the AC6 test, which
would build the app and both suites.

## The surface the implementer provides

None new. The test reaches what the first draft reached: `cargo build -p deep-app --bin deep-app` (a debug build
whose symbols name `deep_app::canvas`), and `cargo test -p deep-replica --test acceptance_326_panels` and
`--test acceptance_326_panels_redraft`, printing `test <name> ... ok|FAILED` lines with each failing test's panic
(`panicked at <file>:<line>:<col>:` and its message on the next line) before its line.

## Run them

```sh
node scripts/throttle.mjs test --wait 30 -- node --test tests/acceptance/2661-ac6-redraft-4382/ac6-judge-twin.test.mjs
scripts/lease node --test tests/acceptance/2661-ac6-redraft-4382/ac6-canvas-record.test.mjs
```

The second needs `cargo` on `PATH` and macOS; it builds the shipping app and #326's two suites.

## Registration

`lane.json` keeps the first draft's lane: the folder runs alone for `binary`, with no timed, slow or by-hand file.
`scripts/lanes-lists.mjs`:

```js
redrafted['tests/acceptance/2661/ac6-canvas-record.test.mjs'] = 'tests/acceptance/2661-ac6-redraft-4382/';
```

## Base run

See `BASE-FAILURE.txt`. The twin was run at the base and passes: the judge is pure and reaches no build. The full AC6
test was not run at the base: it builds the shipping app and both suites. At the base the suites' files sit where the
first draft's fixture says, and the shipping app still holds both maps, so it is expected to fail on the maps.

## What a reviewer may revisit

- The `nm` check still names `deep_app::canvas`. If #4382 moves the canvas record out of `deep_app::canvas`, the test
  answers BLOCKED for want of that module's symbols rather than passing; the first draft's Open point 5 applies too.
- The missing-item check reads the base's two messages, "drew no session-readout item" and "readout is not a count".
  If the moved suites word them otherwise, that line no longer catches them; the ending comparison still does, since
  their message would differ from the base's.
- A message is the panic's first line. For `assert_eq!` the `left:` and `right:` lines are not compared, as in the
  first draft.
