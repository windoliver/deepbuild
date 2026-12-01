# Evidence for #3224: `document.changes`, an edit asked for in words held to the items it names

Taken on November 30, 2026 on a reference Mac (Mac17,10, arm64, 18 cores) shared with other sessions. The one-minute load was 30 to 45 through every run below and the thermal state was "fair", so no timing here is a budget result.

The base is `eebfcf019`. Main was merged in once, at `6f374693a`, as `d672517af`; the one conflict was the ADR list, and the change's ADR page took the next free number there, 0045. Every run under "On the change" is on that merged tree.

## The blind suite

`tests/acceptance/3224/` was written by a separate job from the issue, the design and the base, with the prompt in `acceptance-draft-prompt.md`. Its files are held by hash in `acceptance.sha256`, taken at 20:18:51, and all 15 still match.

- **On the base:** all seven tests fail at their own assertion, on a row that is BLOCKED `module_missing` (`tests/acceptance/3224/BASE-FAILURE.txt`, the job's own run).
- **What the job could see.** It was told to read the issue, the design, the issue texts it names and the base checkout, and nothing else. It reports three reads outside those by mistake: the scratch folder's build script, the names in `~/.deepbuild` and a process listing. None holds any of the change.
- **The order.** The job's test files were complete at 19:24 and it then waited for the base build, ran its suite on the base and corrected its own fixtures until 20:18. The change's first file was written at 20:08, in another worktree the job was told not to read. So the suite was not finished before the work began, though the job never saw the work.

## On the change

| Criterion | Test | At the base | On the change |
|---|---|---|---|
| `#3224.f73b817c` the door, the lowered window, the fix | `ac1-door.test.ts` | fails | passes |
| `#3224.39754967` the material 12 walls name | `ac2-material.test.ts` | fails | passes |
| `#3224.c6133bf9` a driver on `lamp` reads the door | `ac3-driver.test.ts` | fails | passes |
| `#3224.6f766a21` the same content written another way | `ac4-twin.test.ts` | fails | passes |
| `#3224.8a59e92a` a removal, and a created `door_handle` | `ac5-removed-created.test.ts` | fails | passes |
| `#3224.5e138a09` a base the history lost, an edited bound | `ac6-history-bound.test.ts` | fails | passes |
| `#3224.0a5393b3` the budget | `ac7-budget.test.ts` | fails | its row passes; the timing reads INCONCLUSIVE |

`suite-on-the-change.txt` is each file's output, run once, one file at a time, at 20:48 under a build grant. Criteria 1, 2 and 4 each hold their planted check to the same judgements and show it failing.

**Criterion 7 is not proven.** Its test reads the row first: PASS, 1 changed and 9,999 unchanged, with `timing.check_ms`. It then refuses to judge the time: thermal state "fair" and a load of 39.7 on 18 cores. The release build its timed path needs was started and stopped at once, by its PID: it could not have finished inside the hour a change's testing may take. `budget-reading-debug-build.json` is one reading outside the suite, on the unoptimized debug build at a load of 35 to 36: 37.7 ms for the first run, then 11.6, 26.4 and 15.3 ms over three fresh processes, against the 50 ms the criterion gives a release build. It is a reading, never a budget result.

## The house fixture's results

`house-results.json` holds each row as `deep-show run` returned it on the suite's own fixtures, with `unchanged` shown as a count: the door alone; the door with `window_2` lowered, with its issue and its fix; the fix applied, whose revision hashes as the door-only one; the darkened material; the reordered twin, where `deep_show`'s own reply lists two IDs as changed and the check lists none; the rug removed; `door_handle` created under both `created` values; the turned door with a driver on `lamp`; a bound marked `by: "agent"`; and a `since` no revision carries.

## Unit tests

`unit-tests.txt`: `cargo test -p deep-canvas --lib` passes, 374 tests, six of them the reader's in `crates/deep-canvas/src/changes.rs`: the first path and the ops that put an entry back, the same entry written another way, a removal and a creation, a collection read at `since`, entries outside the writer's layers, and an entry of another map.

## Lints and generated lists

- **Pass:** `cargo clippy -p deep-canvas --all-targets --no-deps -- -D warnings` and `cargo clippy -p deep-show --no-deps -- -D warnings`, the binary alone, with no finding; `rustfmt --check` on the files the change adds and edits; `canvas-skill.mjs --check`; `kit-ledger.mjs` (22 modules at the tree's digests); `canvas-closures.mjs closures` and `paths`; `doc-ceilings`, `glossary-lint`, `design-links`, `plant-lint`, `loads-lint`, `reading-rule`, `unread-exports` and `repo-rules`; `comment-ratchet`, after the ceiling of `crates/deep-canvas/src/registry/mod.rs` dropped by one.
- **Fail on main's own files, none of the change's:** `size-ratchet` (seven files), `twins-lint` (suites 992 and 995-sweep-2047), `alone-lint` (`164-oracle`), `canvas-lint` (three findings), and `canvas-closures.mjs drift` (`card@1`), which fails the same way on the base.
- **The paths listing test fails on three fixtures of main's.** `paths-listing.txt` has the comparison: `document.changes` is in the seal and in the file, and the only difference is three fixtures main's file lacks.

## Not run

- Criterion 7's timed path: no release build, no five readings.
- `cargo clippy -p deep-show --all-targets`: only the binary's own target was read.
- deep-show's own unit tests on the merged tree. The paths listing test ran before the merge.
- The proof lanes (`scripts/proof.mjs`), mutants of the added lines, `scripts/affected.mjs` and the release preflight.
- Linux, and any machine but this one.
