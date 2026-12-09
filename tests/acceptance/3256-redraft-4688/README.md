# #3256's budget criterion, blind redraft for #4609's rule

Criterion `#3256.029810e0`: "Budget, on the reference Mac in the local preflight, compared with the merge base: the
three crates' unit lanes take under 5 s more, drafted, with no GPU device opened and no dependency added".

Drafted blind at `8bb1ff2e8` (main). The issue's own test folders and evidence were not read.

## What was read

Issue #3256's body and this criterion; issue #4609's body (a run counts by the cores it left idle, not by the load);
`AGENTS.md`; `GLOSSARY.md`; `docs/technical-design.md` ("How we know version 0 works"); `docs/parallel-proof.md` 12a;
`scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, `references`); `scripts/lanes.mjs`'s unit
lane (`cargo test --workspace --locked --no-fail-fast`); `scripts/loads-lint.mjs`; `scripts/throttle.mjs`'s header;
`benchmarks/canvas.mjs`'s header; the three crates' `Cargo.toml`, `src/shader_layout.rs` heads and
`crates/deep-gpu/src/layout.rs`'s head and `paired!` (for the test names the lane makes); and, for conventions,
`tests/acceptance/191/helpers.ts` (`mergeBasePhysics`), `1015-redraft-4644a/` (`mergeBase`, `baseHook`),
`4291-redraft2-merge-base/`, `1832/README.md` (the line form), `2365/reads.ts`, `3551/helpers.mjs` and
`1830/twins/machine.mjs` (planting `os.loadavg`).

## How to run

```
npx vitest run tests/acceptance/3256-redraft-4688/ --no-file-parallelism
```

`lane.json` runs it alone, as a timing file. It needs git (an `origin/main`), cargo, and on macOS `cc` (Xcode's
command-line tools). Type-check: `npx tsc -p tests/acceptance/3256-redraft-4688/tsconfig.json`.

## The tests (all tagged `#3256.029810e0`, in `budget.test.ts`)

1. **No dependency added.** The change's `Cargo.lock` holds no `name version` the merge base's lacks, and none of the
   three crates' `Cargo.toml` names a dependency (in any `dependencies`, `dev-dependencies` or `build-dependencies`
   table, target tables included) the merge base's doesn't. Expected: both lists empty.
2. **No GPU device opened.** `metal-probe.c` is built with `cc` into a dylib that interposes Metal's device calls
   (`MTLCreateSystemDefaultDevice`, `MTLCopyAllDevices`, `MTLCopyAllDevicesWithObserver`) and writes a line for each to
   a log. A control program (`metal-control.c`) that opens the default device must be recorded, so the probe is shown
   to see a device opened. Then each of the change's release test executables of the three crates runs with the
   filter `shader_layout` under `DYLD_INSERT_LIBRARIES`. Expected: each exits 0, each crate runs one or more
   `shader_layout` tests, and the log stays empty. Off macOS it skips `INCONCLUSIVE`.
3. **Budget.** Both sides' three crates are built with `cargo test --release --locked --no-run --tests -p
   deep-scene3d-render -p deep-gpu-layer -p deep-groups-render` (through `scripts/throttle.mjs build`, side by side,
   each in its own `CARGO_TARGET_DIR`). A timed run is one `cargo test --release --locked --no-fail-fast --tests` of
   the same three packages on each side, built already, the order swapped each run. One warm-up, then five runs. A
   run's reading is the change's milliseconds less the merge base's (0 when lower), judged by `judgeLimit` against
   5000 ms with each run's `idle` (`idleMark()` before both sides, `idleSince(mark)` after) and `loads`. Expected:
   PASS. The change's timed lanes must also print one or more `shader_layout ... ok` lines, so the lane the issue adds
   is in what is timed.

## Which commits are compared

The change side is always this checkout's working tree, so a twin laid over it is what the tests read and build.

- **On a branch** (the merge base, `git merge-base HEAD origin/main`, has no
  `crates/deep-scene3d-render/src/shader_layout.rs`): the working tree against an export of the merge base
  (`git archive`, kept under the temporary folder's `deep-acceptance-3256-redraft-4688/<sha12>/`, outside any
  checkout: cargo merges every `.cargo/config.toml` above a build's folder, so an export inside this checkout took its
  `[patch]` table and could not build under `--locked`; a cargo config above the export, other than cargo's home, is
  BLOCKED).
- **On main after the change landed** (the merge base already holds that file): the base is the first parent of the
  first-parent commit that adds it (`git log --first-parent --diff-merges=first-parent --diff-filter=A`), the tree
  #3256 landed on. The budget then also counts what main took after #3256 in the three crates' lanes (the risk
  `4291-redraft2-merge-base/README.md` records); a later commit that adds seconds there can fail it.
- **The dependency test** builds nothing and reads files from git: on a branch, the working tree against the merge
  base; on main, the commit that adds the lane against its first parent, and the working tree against HEAD. So
  dependencies main took after #3256 are not counted against it.
- The builds start on the first test that needs them (the device test, else the budget), so a build that fails leaves
  the dependency test to run and fail or pass on its own assertions.

## Timing rule (#4609)

- Every run lasts both sides' whole unit lanes (cargo's start and freshness check plus every test target of three
  render crates), seconds each, far over 100 ms.
- The load is pinned: before `scripts/benchmark.mjs` is imported, `os.loadavg` answers the core count plus 8 and
  `syncBuiltinESMExports()` is called, while `os.cpus()` stays real. Each run's `loads` is read from it, so every run's
  load is above the cores. A judge that decides by the load reads INCONCLUSIVE; `judgeLimit` as #4609 has it decides by
  `idle`.
- Whether the machine can judge is asked of `judgeLimit` itself: five 0 ms runs against 1 ms with loads of 0 and every
  core idle. PASS there means a fit reference Mac.
- FAIL fails. PASS passes. INCONCLUSIVE on a fit reference Mac with every run's `idle` at 1000 or more fails (the judge
  read something other than the cores). Any other INCONCLUSIVE skips with a message starting `INCONCLUSIVE`.

## Wrong programs

`twins.json` maps `#3256.029810e0` to three line-form twins. Each `find` matches once at `8bb1ff2e8`.

- `decides-by-load` (`scripts/benchmark.mjs`): `judgeLimit` reads a run as loaded when its load at start or end is at
  or above `cpus().length`, and ignores `idle`. Its lines hold no `$`, backtick or single quote. The edited file passes `node --check`. The fitness ask still reads PASS
  (loads of 0), the planted loads make the verdict INCONCLUSIVE, and on a fit reference Mac with each run's idle at a
  core or more the budget test fails at its last `expect`.
- `adds-a-dependency` (`crates/deep-groups-render/Cargo.toml`): adds `sha2 = "0.11"` under `[dependencies]`, after
  `serde_json`. The dependency test fails at its manifest `expect`, naming `deep-groups-render: sha2`. (The lock no
  longer matches under `--locked`, so the builds read BLOCKED in the other two tests.)
- `layout-opens-a-device` (`crates/deep-gpu/src/layout.rs`): at the top of `Lane::closed`, which every crate's
  `shader_layout::closed` test calls, on macOS it declares Metal's `MTLCreateSystemDefaultDevice` and calls it. The
  device test fails at its last `expect`, the probe's log naming that call.

## Readings where the issue leaves a choice

- **"The unit lanes"** are timed as `cargo test --release --tests` of the three packages: the unit lane's command for
  those packages, in the release profile, since 12a gives no result from a timed debug build. Doctests are left out
  (`--tests`): the layout lane is `#[cfg(test)]` code, and rustdoc compiles each doctest anew on every run.
- **"Under 5 s more"** is each run's change less base, against a 5000 ms limit.
- **"No dependency added"** is read two ways, both required: no new package in `Cargo.lock`, and no new dependency
  name in the three crates' manifests.
- **"No GPU device opened"** is read for the layout lane (`shader_layout` tests), not for the crates' whole unit
  lanes, whose pixel tests open devices; it is observed through Metal on macOS.

## What this does not prove

- The device check sees Metal's C entry points only; a device opened another way (a Vulkan or GL loader, an Objective-C
  call that bypasses them) would not be recorded. Off macOS the device check skips.
- The budget is the release profile's, not the debug profile the preflight's unit lane builds.

## Expected wall time

Two cold release builds side by side, about 5 to 10 minutes on a reference Mac (about a minute when the kept trees
and targets are warm); the device check under a minute; six rounds of both sides' lanes (twelve lane runs), about
2 to 6 minutes. About 8 to 16 minutes cold, 4 to 7 warm.
