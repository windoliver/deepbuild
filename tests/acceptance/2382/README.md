# Acceptance tests for #2382: the canvas crates' std float, HashMap and clock calls are fixed in their crates

Written first, blind, from issue #2382 as saved on 2026-11-29 (title, opening paragraphs, table, "By call", "What each
fix is", Scope, three acceptance criteria, Proof, Depends on; it has no comments), the two issues it names, the design
and base commit `12b436cdb` ("Merge pull request #3691 …", main), by a job that never saw an implementation: no other
branch, worktree, pull request or session was read. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

| AC | ID | File (tests) |
|---|---|---|
| AC1 | `#2382.36fb0a99` | `ac1-warn-run.test.mjs` (1): the issue's clippy run over each scope crate, then the same lints over a planted crate |
| AC2 | `#2382.b6342716` | `ac2-unchanged.test.mjs` (2): the suites' files against the merge base; one `cargo test` over the scope crates' unit tests and the suites built into them |
| AC3 | `#2382.2c55cef0` | `ac3-known-failures.test.mjs` (1): what `scripts/known-failures.json` lists |

IDs are `scripts/proof-change.mjs`'s `criterionId` over each criterion's text in the issue's body as GitHub returns
it, checked against that body. Each test's name starts `AC<n> #2382.<id>`. `judges.mjs` holds the functions that
decide a criterion from what a command printed or a file holds, and nothing else; `drive.mjs` runs cargo and git.
Node built-ins only: no package, no `node_modules`.

## What was read

- Issue #2382; #2144 and #2381 for the words #2382 cites (the lint's line form, "A crate outside the scope could host
  it instead", the lines #2381 holds).
- `docs/technical-design.md`: "Seeded and replayable" and the row "CPU math that feeds a check"; under "How we know
  version 0 works": Criteria to tests, Wrong programs, Known failures are waivers, Dogfooding, Tests written first.
  `docs/parallel-proof.md`, sections 5 to 7. The issue links no design section by anchor.
- At the base: `AGENTS.md`; `scripts/canvas-lint.mjs` (`readScope`, the five lints, `clippyRun`), `lint/canvas/clippy.toml`,
  `tests/canvas-lint.test.mjs` (a planted workspace under the system temp folder); `scripts/known-failures.json`
  (`lint`, `lintIssues`), `scripts/affected.mjs` (`lintFindings`, `classify`), `scripts/known-failures-check.mjs`;
  `scripts/lanes.mjs` (`stateOf`, `cargoResults`), `scripts/lanes-lists.mjs` (`lane.json`), `scripts/proof-change.mjs`
  (`criterionId`, `readChange`); the scope crates' `Cargo.toml` files and the lines the base's findings name.
  Suites `2144/`, `3507/` and `3562/` (how "unchanged" is read from git), `3625-redraft-ac1/` and `3799/` for form.
- The run the issue quotes, made at the base, and the lint's own run there, as the job was given them.

## Run them

```sh
export PATH=/opt/homebrew/opt/rustup/bin:$PATH    # when cargo isn't on PATH
node --test tests/acceptance/2382/ac1-warn-run.test.mjs
node --test tests/acceptance/2382/ac2-unchanged.test.mjs
node --test tests/acceptance/2382/ac3-known-failures.test.mjs
```

One file at a time, from the checkout's root; under the machine's throttle a file's command goes after
`node scripts/throttle.mjs test --wait 10 --` (`build --wait 20` for a file whose cargo has something to compile).
Each cargo starts with `CARGO_INCREMENTAL=0` and `CARGO_PROFILE_DEV_DEBUG=0` unless the environment sets them (the
clippy run sets the first whatever the environment says, as the issue's command does), into the checkout's `target/`,
which is why `lane.json` runs the folder alone.

| File | Needs built | Took at the base (1-minute load 200 to 360 on 18 cores) |
|---|---|---|
| `ac1-warn-run.test.mjs` | nothing; its clippy run checks the scope crates, all targets and features, itself | 62 s with the 20 scope crates checked again and the dependencies' check builds kept; 5 s with every check fresh. The run the job was given, which checked the dependencies too, took 44 s at load 13 |
| `ac2-unchanged.test.mjs` | the scope crates' test binaries, which its own `cargo test` builds when they aren't: `cargo test --locked --no-run -p <each scope crate>` | 57 s and 103 s, built (26 unit-test binaries, 11 suite binaries, 1,079 tests); that build took 17 minutes of cargo, cold |
| `ac3-known-failures.test.mjs` | nothing | 10 ms |

Limits: AC1 75 minutes (the run 55, the planted crate 10, `cargo metadata` 5), AC2's cargo test 100 minutes (90 for
cargo), each a bound that turns a hang into `INCONCLUSIVE` and stops cargo's process group by the PID the test started.
Temporary folders (each run's log, the planted crate and its `target/`) are made under the system temp folder and
removed when the run ends.

## Criteria to tests

| Criterion | ID | Test | What it holds | Wrong program it fails on |
|---|---|---|---|---|
| The run above prints no `disallowed_methods`, `disallowed_types`, `iter_over_hash_type`, `fn_to_numeric_cast_any` or `static_mut_refs` warning | `#2382.36fb0a99` | `ac1-warn-run.test.mjs` | The issue's command, from the checkout's root, over every scope crate, finishes (exit 0, cargo's `Finished` line) and prints no diagnostic that names one of the five lints. The same five `-W` flags and the same `lint/canvas` config over a planted crate print a warning for each call the issue lists and for each of the five lints. | The merge base: 180 warnings in 47 files. On planted output: one call left; a finding printed as an error; a crate that doesn't compile (`BLOCKED`); `f64::sqrt`, or every entry, off `lint/canvas/clippy.toml` (the planted crate's half). |
| The scope crates' unit tests, and the acceptance suites of the readings each fix moves, pass unchanged | `#2382.b6342716` | `ac2-unchanged.test.mjs`, first test | No file under `tests/acceptance/` that the merge base holds is edited, deleted or changed in type. | **The work with one byte of `tests/acceptance/3799/base-pixels.json` changed** (an expected value of a moved reading's suite, recorded again): the message names `tests/acceptance/3799/base-pixels.json is edited`. |
| (the same) | `#2382.b6342716` | `ac2-unchanged.test.mjs`, second test | One `cargo test` over each scope crate's `lib` and `bin` unit tests and the suite targets the merge base builds into a scope crate: every binary runs, every test is `ok`, none is ignored, and every `#[test]` function the merge base holds under a scope crate's `src/` is among the passed, by name. | On planted output: a unit test that fails (a call routed to the wrong ops function), is ignored or is deleted; a suite test that fails; a suite that is no test target any more; a binary that never ran (`BLOCKED`). |
| `scripts/known-failures.json` lists no `(clippy::` line under `canvas-lint:` | `#2382.2c55cef0` | `ac3-known-failures.test.mjs` | No key or string anywhere in the file starts `canvas-lint:` and holds `(clippy::`. | The merge base: 70 lines. On planted records: one line left under `lint`, or under `lintIssues` alone; a file that isn't JSON (`BLOCKED`). |

Criterion 2 says what must stay, so both its tests pass at the merge base. Its wrong program is the bold one: plant it
by changing any byte of that file in the work's tree. "On planted output" means the judge alone, given a planted
command output or file in the job's scratch folder, outside this suite: 54 checks, each judge passing its good input
and failing each wrong one for the reason named.

## Readings where the issue and the design leave a choice

- **"The run above"** is the command in the issue's code block with nothing added, read as cargo prints it (stdout and
  stderr together): `CARGO_INCREMENTAL=0 CLIPPY_CONF_DIR=lint/canvas cargo clippy --locked -p <each scope crate>
  --all-targets --all-features -- -W clippy::disallowed_methods -W clippy::disallowed_types -W
  clippy::iter_over_hash_type -W clippy::fn_to_numeric_cast_any -W static_mut_refs`.
- **"Each scope crate"** is the canvas lint's scope in the tree under test, from `cargo metadata --locked` by the rule
  `readScope` states: a workspace crate named `deep-canvas…` or with a `check_kinds` entry, and every workspace or path
  crate in the normal-dependency closure of one. `scripts/canvas-lint.mjs` exports nothing and lints when it is loaded,
  so `judges.mjs` restates the rule (`scopeOf`); at the base it gives the lint's own 20 crates. A scope crate outside
  the workspace gets no clippy from `-p`, so the test is then `INCONCLUSIVE`, naming it.
- **"Prints no … warning"**: a diagnostic is a line starting `warning:` or `error:` and the lines to the next blank
  one; it is of a lint when it names the lint, as clippy's help link does (`#disallowed_methods`) or the compiler's
  note (`-W clippy::disallowed-methods`, `-W static-mut-refs`, the edition guide's page on references to a
  `static mut`). A finding printed as an error counts as a warning does.
- **Every warning counts, in whatever file.** The criterion lists no file, and the base's run prints 180 where the
  issue counts 145: 143 are in the 29 files its table names, and 37 are in 18 it doesn't. Those are `stored.rs`
  (deep-canvas, `Path` and `PathBuf`), deep-text's `main.rs` (`Instant`), scene3d's `surface.rs`, `inset.rs`,
  `trail.rs`, `spans.rs` and `tiles.rs`, media's `cut.rs`, marks' `select.rs`, `grid_image.rs` and `diff.rs`, loop's
  `paths.rs`, effects' `values.rs` and `shipped.rs`, cells' `recording.rs`, and three files of blind suites that are
  test targets of scope crates: `tests/acceptance/1397/common.rs` and `tests/acceptance/3799/common.rs`
  (`SystemTime::now`) and `tests/acceptance/2662/check_allocations.rs` (`Path`). The Scope sends a finding that is the
  lint's mistake to #2381; the test exempts none, since the criterion's words don't, so such a finding leaves
  criterion 1 open (`Part of #2382`) until the run stops printing it. The suite files can't be edited; #2381's own
  words are that a crate outside the scope could host such a target.
- **The planted crate.** A silent run proves a fix only while the run can still print the warning, and the Scope has
  each finding "fixed in its crate". So the test runs `cargo clippy` with the same five `-W` flags and the same
  `lint/canvas` config over a throwaway crate holding each call the issue lists under "By call" (the fourteen float
  methods on `f64`, a `HashMap`, an `Instant` with `now` and `elapsed`) and one construct for each of the three other
  lints (a `for` loop over a `HashMap`, a function cast to `usize`, a reference to a `static mut`), and asks for a
  warning of each. The crate sits under the system temp folder, so it takes the checkout's toolchain by
  `RUSTUP_TOOLCHAIN`, the channel `rust-toolchain.toml` names.
- **"The scope crates' unit tests"** are Cargo's unit tests: each scope crate's `lib` and `bin` targets
  (`cargo test --lib --bins`), not the integration tests under `crates/<crate>/tests/` and not doc tests.
- **"The acceptance suites of the readings each fix moves"**: which readings a fix moves isn't known before the work.
  *Unchanged* is therefore read for every suite, from git as #3507's and #3562's suites read it:
  `git diff --name-status --no-renames <merge base> -- tests/acceptance/`, the working tree against
  `git merge-base HEAD origin/main`, lists additions only. *Pass* is read for the suites that read a scope crate's
  numbers in process: the test targets the merge base's scope crates build from files under `tests/acceptance/`. At the
  base those are 11 targets of four suites: #1397 (5) and #3799 (4) in deep-canvas-effects, where the issue's table
  has `interp.rs` and `chrome_fx.rs`, #3799's `pixels.rs` comparing every pixel's bits with the base's; #2662 (1) and
  #3023 (1). Each runs wherever the tree under test builds it: one moved to a crate outside the scope runs in a
  `cargo test` of its own, and one that is a test target of no workspace crate fails.
- **"Pass unchanged" for unit tests.** A fix edits the files that hold them (by cargo's own counts, six of scene3d's
  warnings at the base are in its test code alone), so their bytes can't be held. Read: every `#[test]` function under
  a scope crate's `src/` at the merge base (1,065 at this base) is, by its function's name and crate, among the tests
  cargo reports `ok`; none fails and none is ignored (the base ignores none).
- **"Lists no `(clippy::` line under `canvas-lint:`"**: any key or string in the file, in `lint`, `lintIssues` or a
  section the work adds, that starts `canvas-lint:` and holds `(clippy::`. That is every such line: the base's 70
  hold two that `lintIssues` gives #2381 (`recording.rs` and `tests/acceptance/2662/check_allocations.rs`, both
  `std::path::Path`), and the criterion names no issue. A recorded line of a lifted lint (`allow(clippy::…)
  incompatible with previous forbid`) holds `(clippy::` too. A file with no `canvas-lint:` entry lists none and passes.
- **Nothing missing passes.** A cargo that can't start, a run that doesn't finish, a crate that doesn't compile, a test
  binary that never ran, a git that can't read the merge base and a `scripts/known-failures.json` that can't be read
  are `BLOCKED`; a run stopped at its bound, a suite that runs no test and a scope crate outside the workspace are
  `INCONCLUSIVE`. Each names what it is.

## Base results

`BASE-FAILURE.txt` is each file's run at the base `12b436cdb`, through the throttle, with the bytes this folder holds.

- **AC1 fails**, as it must, at its assertion: the run exits 0 and prints 180 warnings of the five lints in 47 files
  (128 `clippy::disallowed_methods`, 52 `clippy::disallowed_types`). The planted crate's half holds there: every
  planted call and each of the five lints is printed.
- **AC2 passes**, as it should: nothing under `tests/acceptance/` differs from the merge base, and the 37 test
  binaries pass with all 1,065 unit tests the base holds among them.
- **AC3 fails**, as it must, at its assertion: 70 `(clippy::` lines under `canvas-lint:`, each in `lint` and
  `lintIssues`.

## Not asserted, because no criterion says so

- The form of a fix ("What each fix is": the ops function, `ops::powi`, a BTreeMap or a sorted Vec, the clocks gone):
  the criteria ask for the run's silence and the tests' passing, not for how.
- An attribute that lifts a lint (`#[allow(clippy::disallowed_methods)]`), which the warn-level run doesn't print. The
  lint's own run forbids the five lints and fails one as a new line in the lint lane, and recording that line fails AC3.
- `node scripts/canvas-lint.mjs` itself, the Proof line's second run: its output before and after is the work's to
  save. Nor that the lint's other lines, #2381's, stay as they are.
- The issue's counts (145; by crate; by call): they describe #2144's head, and no criterion holds them.
- The suites that reach a scope crate through a built binary (the CLI, deep-show, the renderers), whether a reading
  moved in its last bit, and the scope crates' integration and doc tests: the main watch and the release preflight run
  those. An expected value edited inside a unit test that still passes under its name is the edit guard's to refuse.
- Whether each `lintIssues` entry names an open issue and a date: `scripts/known-failures-check.mjs` reads that.

## Outside this folder

Nothing. `lane.json` runs the folder alone; no `[[test]]` entry, lane list or package is needed.
