# Acceptance tests for #1121's folded criteria

The twelve criteria of #1121 marked `(from #n)`, which no test on main named. Drafted blind from the issue body, the
design (`docs/technical-design.md`; `docs/parallel-proof.md` sections 3 and 8) and the base `e78fd92d8`. Nothing here
was run: the job had no machine slot. `../1121/` holds the issue's other five criteria and is untouched; its helpers
(`sandbox`, `run`, `PLATFORM`, `CHECKOUT`) are imported, not copied.

## Run

```sh
npm ci                     # once
node --test --test-concurrency=1 'tests/acceptance/1121-folded/*.test.mjs'
```

Each test builds what it needs (`npm run build --workspaces` or one package's closure, `cargo build`), then runs the
suite the criterion names as a child, exactly by file, and reads its report: Vitest's JSON report, or `node --test`'s
summary and a per-case reporter (`cases.mjs`). A skipped, pending, todo or cancelled case is never counted as a pass.
On a machine a criterion doesn't name, the test skips with a note starting `INCONCLUSIVE:` that names the platform it
needs. `lane.json` puts the folder in `alone` (it runs other suites' hubs, hosts, windows and builds) and
`lists-mac.test.mjs` in `timed` (it runs #1477's timed files).

## Criteria, tests and machines

| Criterion | Test (file › name starts) | Machine | Twin |
|---|---|---|---|
| `#1121.0caf1c3b` 351 guide passes 6 of 6 with the distro `python3` first on PATH | `python.test.mjs` › `#1121.0caf1c3b on Linux…` | The Spark (Linux) | `distro-python-hidden` |
| `#1121.2bf6e9e2` 348 jsonrpc AC4 tests pass, same machine | `python.test.mjs` › `#1121.2bf6e9e2 on the same machine…` | The Spark (Linux) | `distro-python-hidden` |
| `#1121.571f23e3` no install grant for an interpreter under home or holding the package | `grant.test.mjs` › `#1121.571f23e3 …` | The Spark and a reference Mac (any Linux or macOS) | `home-install-granted` |
| `#1121.b5b700b7` macOS scene still yields `PrimitiveBatch::Chrome`; #1434's suites pass | `chrome.test.mjs` › headless (ac1-ac5, redraft-ac4) and live (ac6-ac8, by hand) | macOS with Metal; the live half a reference Mac's screen with `DEEP_1434_LIVE=1` | `chrome-batch-dropped` |
| `#1121.b19c4794` Linux: on `loaded`, the package's process is tracked | `tracked.test.mjs` › `#1121.b19c4794 …` | The Spark (Linux) | `load-before-tracked` |
| `#1121.8a098019` 348 places passes on Linux, unchanged | `tracked.test.mjs` › `#1121.8a098019 …` | The Spark (Linux) | `load-untracked-slow-scan` |
| `#1121.fb8be588` off macOS `lists_1477`'s memory verdict INCONCLUSIVE/BLOCKED naming the platform | `lists-linux.test.mjs` | The Spark (Linux), with a display | `footprint-off-mac` |
| `#1121.57264dc8` on macOS `lists_1477` judges as today; #1477's tests pass | `lists-mac.test.mjs` | A reference Mac, quiet (timed) | `mac-footprint-unread` |
| `#1121.7ac41325` (retired: amended to `#1121.67106686`, tested in `tests/acceptance/1121-amended/`) | `conformance.test.mjs` › `#1121.7ac41325 …`, listed retired in `scripts/known-failures.json` | — | — |
| `#1121.2d3f8ad4` a failing lint fails packaging; a wrong-code mutation fails AC15 | `conformance.test.mjs` › `#1121.2d3f8ad4 …` | Either (Linux or macOS) | `lint-swallows-findings` (lint half only) |
| `#1121.2c3ed7a4` (retired: amended to `#1121.e837fd7c`, tested in `tests/acceptance/1121-amended/`) | `hub-suite.test.mjs` › `#1121.2c3ed7a4 …`, listed retired in `scripts/known-failures.json` | — | — |
| `#1121.5414dc3f` (retired: amended to `#1121.51b03bba`, tested in `tests/acceptance/1121-amended/`) | `hub-suite.test.mjs` › `#1121.5414dc3f …`, listed retired in `scripts/known-failures.json` | — | — |

Reference Macs are the models in `crates/deep-show/reference-macs.json` (as `scripts/benchmark.mjs` names them),
read with `sysctl -n hw.model`. "The Spark" is any Linux machine to these tests; the issue's runs are on linux-arm64.

## How each test reads its criterion

- **python**: a temp folder first on PATH holds `python3 → /usr/bin/python3` and `node → this Node`; the test checks
  `command -v python3` resolves to the distribution's, builds the workspaces, and runs the named file.
- **grant** and **tracked (b19c4794)**: `probe.mjs` opens a real record, asks, supervisor and extension host from the
  packages' built `dist/` (in a child, so no product file is imported). For grants it wraps the supervisor's `start` to
  read each run's `grant.read`, as #2419's unit test does, and installs a `main` package three times with a copy of Node
  as its interpreter: in an install of its own (the control, which must be granted), in the user's home folder itself,
  and in the host's home, which holds the installed package. For tracked it loads a TypeScript package that reports
  its `process.pid`, reads `process.tracked` for the load's run at the moment `load` returns, then asks the pid.
- **lists-linux**: builds `lists_1477` as #1477 does, runs `arm blank`, and reads its JSON verdict.
- **conformance (2d3f8ad4)**: copies the checkout (tracked and untracked files, `node_modules` linked), plants a schema
  `t1121.planted@1` with a keyword no node type has, checks the conformance lint really fails on it, then runs
  `packaging.test.ts`'s lint case in the copy and expects it to fail; then plants `enum_off_list: 'required'` in the
  copy's generator and expects AC15's two code cases to fail.
- **hub-suite**: builds the workspaces and deep-hook. On the Mac it runs the criterion's command as written and reads
  the summary; on Linux it adds the spec reporter and `cases.mjs` to read each case's state, failure type and message.

## The base and the twins

The issue says the folded fixes merged in November, so every test here is expected to **pass on the base** on its
machine (2c3ed7a4 is the exception to watch: `scripts/lanes-lists.mjs` keeps three 1334 files by hand behind their
redrafts, and the criterion's command still runs them). So each criterion needs a planted wrong program.

Twins are in the **line form** (`twins/<name>/lines.json`, `tests/acceptance/1832/README.md`), not whole files.
`scripts/twins-lint.mjs --listed` refuses any twin added to `scripts/whole-file-twins.json` ("a twin is never added to
the list"), so that list is unchanged. No twin edits a file under the test paths.

| Twin | Edits | The fault | Fails |
|---|---|---|---|
| `distro-python-hidden` | `packages/supervisor/src/bubblewrap.ts` | the Linux sandbox binds `/dev/null` over the distribution's python3 | the JSON-RPC example and pycheck on Linux |
| `home-install-granted` | `packages/extension-host/src/package-process.ts` | `interpreter()` grants any install three folders deep, home and package folder included | grant |
| `load-before-tracked` | `packages/extension-host/src/package-process.ts` | the Linux load no longer waits for `supervisor.lives(run)` | tracked |
| `load-untracked-slow-scan` | `packages/extension-host/src/package-process.ts`, `packages/supervisor/src/supervisor.ts` | the Linux load no longer waits for `supervisor.lives(run)`, and the supervisor scans for new processes once a minute | places on Linux |
| `chrome-batch-dropped` | `vendor/gpui-pre/src/scene.rs` | the batch iterator skips a chrome primitive on macOS too | #1434's suites |
| `footprint-off-mac` | `crates/deep-app/lists_1477.rs` | off macOS the working set reads 0, so the arm reads measured | lists-linux |
| `mac-footprint-unread` | `crates/deep-app/lists_1477.rs` | on macOS the footprint is never read | #1477's tests |
| `lint-swallows-findings` | `scripts/conformance-lint.mjs` | the lint prints PASS for every check whatever it found | 2d3f8ad4 at its first lint assertion |

## Ambiguities and gaps

- **`#1121.571f23e3`, "under the user's home folder".** Read as #2419's unit test reads it: an interpreter whose
  install is the home folder (or holds it). At the base an interpreter deeper under home, such as
  `~/.pyenv/versions/3.12/bin/python3`, gets its own install (`~/.pyenv/versions/3.12`) granted; if the criterion
  means no path under home at all, the base fails it. That case isn't asserted here.
- **`#1121.2d3f8ad4`, the AC15 half, has no honest twin.** What would let a wrong-code mutation pass AC15 is AC15's own
  code table in `tests/acceptance/313/generator.test.ts`, a test file no twin may replace. The test asserts both halves
  in one test, so it fails on `lint-swallows-findings`, but the AC15 assertions themselves are never shown failing.
- **`#1121.fb8be588` needs a display.** With no window the arm reads INCONCLUSIVE without reaching memory; the test
  then skips INCONCLUSIVE, and the twin can't be shown failing there.
- **`#1121.b5b700b7`'s live files** run only by hand on a reference Mac with `DEEP_1434_LIVE=1`; until then the
  criterion stays open.
- **`#1121.57264dc8`, "#1477's tests"**: the lane-run files, `built.test.ts` and `redraft/record.test.ts`;
  `record.test.ts` is by hand behind its redraft.
- **`#1121.7ac41325`'s "or recorded as not judged by the owner's decision"** isn't a test: without a Linux pass the
  criterion stays open unless the owner records that decision.
- **`#1121.b19c4794`'s twin** depends on the scan not having tracked the package by the time `load` returns; expected,
  not shown.
- `lane.json` is new here; whoever lands the folder may move its entries into `scripts/lanes-lists.mjs` instead.
