# Blind redraft of #4264's AC1 golden store half: the planted twin reads cargo's own output

Written blind from issue #4264 (its body; it links no design section), `AGENTS.md`, commit `9e3d08fff1` (the base
`1c55869618` plus the original blind suite `tests/acceptance/4264/`) and the dispute below, by a job that saw no
implementation of #4264. The implementing agent does not edit these files, and this redraft does not edit
`tests/acceptance/4264/` (AGENTS.md, Proof).

Read at that commit for surfaces only: `tests/acceptance/4264/` (README, `helpers.ts`, `unit-tests.test.ts`,
`lane.json`, `tsconfig.json`), `tests/acceptance/4155/helpers.ts` (what `../4264/helpers.ts` re-exports),
`crates/deep-show/src/kit/goldens.rs` (`save`, the `store_unreadable` and `store_unwritable` refusals) and
`crates/deep-show/src/tests.rs` (the golden store test).

## The dispute and what this redraft changes

The original suite's last test, the planted twin `saved-anyway` of AC1, could not read PASS on any program. On a
Windows 11 arm64 machine, against the implementation, the right program's golden store test ran and passed, and the
twin's run reported the golden store test not `ok`. But the twin matched its regex
(`FAILED: … panicked … store_unwritable`) against the message `failureOf` returned from `refusesAsOnUnix`'s
`expect(told).toEqual([])`, and the assertion library shortens the array in that message to `[ Array(1) ]`. cargo's
own words never reached the regex.

This redraft keeps the criterion's golden store half only (the compile half and its `unix-store` twin stay the
original suite's) and changes one thing: both tests judge a text built straight from cargo's output,
`goldenStoreReading` in `helpers.ts`, never an assertion message.

- `goldenStoreReading(r)` finds every `test <name> ... <state>` line whose name holds
  `a_golden_store_that_cant_be_read_or_written`. With none, it reads `no golden store test … ran` and cargo's error
  lines. Otherwise it is one line per run that isn't `ok`: the test's name, its state, and the test's own
  `---- <name> stdout ----` section (its panic), up to 4,000 characters. It is empty only when the golden store test
  ran and every run of it read `ok`.
- The right program's test expects that text to be empty, and on failure prints it in full in its message.
- The twin's test matches that text, not a message, against
  `^<name> FAILED: … panicked at … store_unwritable`.

A probe on this Mac (below) ran `goldenStoreReading` on a recorded `cargo test` output and kept the panic and
`store_unwritable`; the original's path, on the same output, gave `expected [ Array(1) ] to deeply equal []`.

The ID as `scripts/proof-change.mjs` computes it (SHA-256 of the text after `- [ ] `, trimmed, white space collapsed).
Each test's title starts with its criterion and ID.

| Criterion | ID | File | Tests |
|---|---|---|---|
| AC1: On Windows, `cargo test -p deep-show` compiles. The golden store test proves the same refusal there with a store Windows won't let it read or write (its golden store half) | `#4264.0945bed6` | `golden-store.test.ts` | 1 + 1 planted twin |

## How to run

On the reference Windows machine (Windows 11 on aarch64), in a checkout, with Node from `.node-version` first on
`PATH`, cargo in `~/.cargo/bin` with the toolchain `rust-toolchain.toml` names, and clang on `PATH`, after
`npm ci` and `npm run build --workspaces`:

```sh
node node_modules/vitest/vitest.mjs run --no-file-parallelism --testTimeout=600000 tests/acceptance/4264-redraft-ac1
node node_modules/typescript/bin/tsc -p tests/acceptance/4264-redraft-ac1/tsconfig.json
```

- Every missing thing fails with `BLOCKED` at the start of its message, naming what is missing; nothing skips. Off
  Windows both tests read BLOCKED at their first line. A run the machine stops (a killed compiler, a full disk, a run
  past its bound) reads INCONCLUSIVE.
- The run uses `../4264/helpers.ts` as the original does: a view of the checkout at `<tmp>\dh4264-view` with
  `crates\deep-show\src` and `tests` copied and everything else a junction, cargo building into
  `<tmp>\dh4264-target`, and the cargo environment that file sets. The checkout is never written; the twin is laid
  over the view's copy and taken off at once.
- The folder runs `cargo test -p deep-show --bin deep-show -- a_golden_store_that_cant_be_read_or_written` once for
  the right program and once with the twin laid over. A cold run builds deep-show's dependencies and its binary's
  test target once; the twin's run rebuilds deep-show only. On the dispatch-only Windows runner the original's cold
  `--no-run` of every target took 15 minutes and one golden store run with a twin laid over about 1 minute, so this
  folder, alone on a cold runner, fits the job's 60 minutes.
- `lane.json` says the folder runs alone (a whole cargo build of deep-show) and that its file is slow.
- The run on this Mac got no test grant in 30 minutes and was not run bare (BASE-FAILURE.txt).

## What each test drives

- **AC1, the golden store test.** The golden store run above, on Windows. `goldenStoreReading` of its output is empty:
  at least one test whose name holds `a_golden_store_that_cant_be_read_or_written` ran (a test compiled out on Windows,
  ignored there or renamed away proves nothing), and every such run reads `ok`.
- **AC1, the planted twin.** Runs only when the right program's reading is empty, else BLOCKED. With the twin laid
  over, `goldenStoreReading` of the run's output names a golden store test `FAILED` whose own section holds
  `panicked at` and then `store_unwritable`.

## The planted twin

| Twin | What it changes | Seen |
|---|---|---|
| `saved-anyway`, laid over the view | `goldens.rs`'s `save` keeps its body as `save_as_asked`, calls it, and answers `Ok(())` whatever it returned: a golden store reports a save as written when Windows refuses the write, so a record and a decision against a store Windows won't let it write read `recorded` and the decision's own outcome, not `store_unwritable` | the golden store test reads `FAILED` in cargo's output, its panic names `store_unwritable`, and the twin's check matches that text. A `save` whose first line isn't `fn save(path: &Path, store: &Value) -> std::io::Result<()> {` once reads BLOCKED |

What the twin's check can't tell: when the golden store test asserts both halves in one assertion, as the base's does,
its panic prints the expected `store_unwritable` whichever half failed, so a panic naming `store_unwritable` places
the failure in that assertion, not in its write half alone.

## The probe on this Mac

Not Windows and not deep-show: a one-file crate in the job's scratch folder, a package `deep-show` whose binary holds
a test `tests::a_golden_store_that_cant_be_read_or_written_refuses_a_record_and_a_decision` that asserts the base's
tuple shape, run with `cargo test -p deep-show --bin deep-show -- a_golden_store_that_cant_be_read_or_written` on the
toolchain 1.99.1, once passing and once with its save answering `Ok(())`. Its recorded output (exit 101):

```text
test tests::a_golden_store_that_cant_be_read_or_written_refuses_a_record_and_a_decision ... FAILED

failures:

---- tests::a_golden_store_that_cant_be_read_or_written_refuses_a_record_and_a_decision stdout ----

thread 'tests::a_golden_store_that_cant_be_read_or_written_refuses_a_record_and_a_decision' (334783555) panicked at src/main.rs:29:9:
assertion `left == right` failed
  left: (["refused store_unreadable", "refused store_unreadable"], "{", ["recorded ", "recorded "])
 right: (["refused store_unreadable", "refused store_unreadable"], "{", ["refused store_unwritable", "refused store_unwritable"])
```

A node script imported this folder's `helpers.ts` and read both recordings: the passing one's reading is empty; the
failing one's reading is the test's name, `FAILED`, and that section, panic and `store_unwritable` kept, and
`FAILED_AT_UNWRITABLE` matches it. On the same recording the original's path (the `told` array through the
assertion library's deep-equal) gave `the original path: expected [ Array(1) ] to deeply equal []`, which the
original regex doesn't match. The toolchain's panic line carries the thread's number after its name, so the check
matches `panicked at`, not `thread '…' panicked`.

## What isn't covered

- AC1's compile half and its `unix-store` twin, and AC2: the original suite's, unchanged.
- Whether the golden store test still passes on macOS and Linux; that is the unit lane's.
