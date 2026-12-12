# Acceptance tests for #5569: an agents file made after the subscribe is pushed on every later write

Written first, blind, by a job that saw only issue #5569, `docs/technical-design.md` and the base commit `5a2aa8ea13`.
The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this job
(design: Dogfooding).

## What was read

- Issue #5569: its body and its two checklist lines, taken as its acceptance criteria.
- `AGENTS.md` and `docs/technical-design.md` (Wrong programs, Dogfooding, Criteria in a checked shape).
- The base, for surfaces only: `packages/hub/src/file-watch.ts` (`FileWatch`: `set(read, run)`, `close()`, the
  callback on a change) and `packages/hub/src/pushes.ts` (`Pushes`: `subscribeAgents`, `unsubscribe`, the
  `PushSources` it is built from), and the tests the issue names, `packages/hub/test/pushes.test.ts` and
  `packages/hub/test/file-watch.test.ts`.
- For conventions: the suites of #5440, #5448, #5145 and #5146, #1832's README (the line form), and
  `scripts/proof-runs.mjs`, `scripts/lanes.mjs`, `scripts/twins-lint.mjs` and `scripts/alone-lint.mjs`.

No investigation of the cause was read. The issue says the cause is unconfirmed, and none is assumed here.

## Criteria to tests

| ID | Criterion (short) | Test | What it holds |
| --- | --- | --- | --- |
| `#5569.7eb1029c` | the unchanged test receives all three writes, including the one right after the first push | `second-write.test.ts` "an agents file made with its folder after the subscribe…" | The issue's test, through `Pushes`. One app subscribes to agents while `<tmp>/agents/servers.json` and its folder are missing. The test then makes the folder and writes the file three times, adding `probe-one`, `probe-two` and `probe-three`. It writes each one as soon as the previous push arrives. Each write must be pushed within 15 s, as `{ agents: { servers: [...] } }` with every name written so far, and nothing else may be pushed. |
| `#5569.7eb1029c` | same | `second-write.test.ts` "an agents file made in a folder that existed at the subscribe…" | The same three writes, but the `agents` folder exists at the subscribe and only the file is missing. This covers the other handoff from watching a folder to watching the new file. |
| `#5569.7eb1029c` `#5569.d2c24464` | the test is unchanged; the original timeout is kept | `second-write.test.ts` "the issue's test in packages/hub/test/pushes.test.ts is unchanged…" | `packages/hub/test/pushes.test.ts` must still hold two blocks line for line, as they stand at the base (`fixtures/unchanged.json`). One is the issue's test, ending `}, 30_000);`. The other is its `arrivals` helper, with the 15 s bound on each push. |
| `#5569.d2c24464` | the existing behavior for replacements | `file-watch.test.ts` "a watched agents file replaced by a rename…" | The file exists at the subscribe. A rename replaces it, and that is pushed. An in-place write to the file that replaced it is pushed too. |
| `#5569.d2c24464` | removals | `file-watch.test.ts` "a watched agents file removed…" | Removing the file pushes `servers: []`. Making the file again is pushed, and so is the next in-place write. |
| `#5569.d2c24464` | programs | `file-watch.test.ts` "a watched program installed…" | A program (`run`) under a `bin` folder that is missing at the subscribe. Installing it, replacing it by a rename and removing it are each pushed. |
| `#5569.d2c24464` | unsubscribes | `file-watch.test.ts` "an unsubscribed app is pushed nothing…" | Two apps subscribe and one unsubscribes. A write is pushed only to the app still subscribed. That app then unsubscribes, which leaves no subscriber. A third app subscribes, gets the current model in its reply, and is pushed the next write. |

Each test name starts with its ID(s): `#5569.` and the first 8 hex of the SHA-256 of the checklist line, trimmed, with
white space collapsed. Each wait waits for a push and is bounded at 15 s, the issue's own bound. The test asserts after
the wait, so a push that never comes fails at an `expect` and not at a hang. Each test keeps the issue's 30 s per-test
timeout (`TEST_MS`). No timeout is lengthened.

## Wrong programs

The issue reproduced the fault on macOS with Node 26. It names no machine where it always happens, so the base may pass
these tests on some machines. Each criterion is proven by twins planted in the line form. Each twin is a `lines.json`
in `twins/<name>/`, listed under its tag in `twins.json`:

| Twin | What it plants | Fails |
| --- | --- | --- |
| `made-file-left-to-folder` | `FileWatch.set` skips watching a file while any folder is watched. At the handoff, the file found by its folder is never watched itself, and the folder is then dropped. | both `#5569.7eb1029c` write tests, at `probe-two is pushed`; the removal test, at the next write |
| `made-file-not-rewatched` | `Pushes` no longer calls `set` again when a change is reported, so a file made after the subscribe stays watched only through its folder. An in-place write doesn't change that folder. | both `#5569.7eb1029c` write tests, at `probe-two is pushed`; the replacement test, at the write after it |
| `missing-file-unwatched` | a read file that doesn't exist is watched through no folder | both `#5569.7eb1029c` write tests, at `probe-one is pushed`; the removal test, at the file made again |
| `replaced-file-kept` | a `rename` event no longer drops the file's watcher, so a replaced or removed file keeps a watch on what is no longer at its path | the replacement test, at the write after it; the removal test, at the file made again |
| `programs-unwatched` | `run` programs are watched through no folder | the programs test, at the install |
| `unsubscribed-still-pushed` | `unsubscribe` keeps the app's agents subscription | the unsubscribes test: the unsubscribed app is pushed too |
| `closed-watch-held` | `FileWatch.close` closes its watchers but keeps them listed, so a later subscribe never watches the file again | the unsubscribes test, at the write after the new subscribe |
| `test-timeout-lengthened` | the issue's test in `packages/hub/test/pushes.test.ts` gets `120_000` in place of `30_000` | the unchanged-test test |
| `push-bound-lengthened` | that file's `arrivals` bound is 60 s in place of 15 s | the unchanged-test test |

Each twin edits lines that the base holds exactly once. If the change rewrites one of those lines, that twin goes
stale, and the before lane reports it `BLOCKED` with the twin's name. The `FileWatch` and `Pushes` twins were laid on
scratch copies of the two files, and each type-checks under the repository's `tsconfig.json`. None was run (see Run).

## By hand

The second criterion also asks to "verify the adjacent file-watch and push tests" and to "run once under load". These
are runs, not behaviour a test here can observe. They are checked by hand:

- The issue's own command, run once under the test grant on a loaded machine, with the workspace packages and deep-hook
  built. It must report all nine tests of `packages/hub/test/pushes.test.ts` passed, the issue's test included:
  `node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run packages/hub/test/pushes.test.ts --no-file-parallelism`
- The same run for the adjacent file-watch tests (`packages/hub/test/file-watch.test.ts`) must report every test passed.
- The reviewer reads both outputs, with the load the grant recorded. They don't count as a test of this suite.

The first criterion's "the unchanged test" is held two ways. The first test in the table runs that test's steps here
through the same public entry, and the unchanged-test test checks that the file holds it unedited. Running that file
itself is the first by-hand item.

## Not encoded

- A program's own file firing its watch when the program runs (the reason `FileWatch` watches programs through their
  folder). Proving that no push comes would take a fixed wait, which the wait ratchet refuses. No twin of the programs
  test stands for a program watched as a read file.

## Run

Pure Node. It uses no hub, no binary and no build, and runs in the parallel block, with no `lane.json`:

```sh
node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run tests/acceptance/5569 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/5569/tsconfig.json
node scripts/comment-ratchet.mjs && node scripts/wait-ratchet.mjs && node scripts/twins-lint.mjs
```

Nothing in this suite was run on the drafting machine, whose run line forbids test runs there. The folders the tests
make are under the OS temporary folder (`deep-5569-*`) and are removed in a `finally`.

## Files

`helpers.ts`, `second-write.test.ts` (`#5569.7eb1029c`, and the unchanged-test test for both IDs), `file-watch.test.ts`
(`#5569.d2c24464`), `fixtures/unchanged.json`, `twins.json`, `twins/*/lines.json`, `tsconfig.json`.
