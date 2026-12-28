# Blind redraft of three of #2652's criteria

| ID | Criterion | File |
| --- | --- | --- |
| `#2652.8e8af2a5` | After a command check that prints 8 MB, the hub's retained heap is under 64 KB above its value before the run | `retained-output.test.ts` |
| `#2652.71abd7a1` | `outputOf` gives the last 2,000 characters a run printed, standard error before standard output | `output-tail.test.ts` |
| `#2652.a3e2a15d` | A hub started on 3,000 kept runs with 500 paths each retains under 20 MB for them | `kept-runs.test.ts` |

## What the base does

`#2652.71abd7a1` and `#2652.a3e2a15d` pass on the base. Both tests of `#2652.8e8af2a5` fail on it: the output stays in
the hub. Letting it go may not be enough to pass, since the limit sits inside what any check leaves.

- **The output stays in the hub.** A passing check that printed 8 MB left 8.05 to 8.08 MB, a failing one 16.05 to
  16.08 MB. A heap snapshot shows two holders:
  - The host keeps the newest 64 runs it has cleaned up after. A listener on each run's process holds the run's spec,
    and the spec's output handlers (`packages/checks-command/src/index.ts`) share a scope with the ended run's whole
    output.
  - A failing command's whole output is also its failure's `stack`, and the gate runner's `records` keeps failures uncut.

  With both let go in a copy of the built hub, the output's own part read under 64 KB for both kinds of check: the middle
  of five growths, less the middle of five that one-line checks left.
- **The limit is inside what any check leaves.** A check that printed one line left 42 to 106 KB, over 64 KB in six of
  ten readings. So a hub that lets all of the output go can still fail this criterion as worded: it passes only once
  what any finished check leaves is under 64 KB too. The limit is the issue's and stands.

## What I read

Issue #2652's text; the design's How runs become one of five verdicts, Numbers version 0 has to hold, How it installs
and Dogfooding, in part; `AGENTS.md`, `GLOSSARY.md`; and the base commit `0f880034dd`. At the base: in
`packages/hub/src/`, `gate-runner.ts`, `shown-output.ts`, `shared-runs.ts`, `stop-judging.ts`, `stop-reply.ts`,
`runs.ts`, `settle.ts`, `admission.ts`, `hook-replies.ts`, `spec-checks.ts`, `context-fit.ts` and parts of `core.ts`,
`server.ts` and `plant.ts`; `packages/checks-command/src/index.ts`; parts of `packages/supervisor/src/supervisor.ts`,
`packages/gate/src/` and `packages/verdicts/src/engine.ts`; and for the worlds and conventions
`tests/acceptance/2652/helpers.ts`, `322/helpers.ts`, `322-redraft-a/`, `323/helpers.ts`, `3466/helpers.ts`,
`1832/README.md`, `packages/hub/test/approve-checks.ts` and `benchmarks/hub-churn.mjs`.

My context opened with commit titles from another checkout and an index of session notes. I used neither. The job that
started this one sent one note while I wrote: judge the growth over the 8 MB check itself, as the criterion words it.

## The world

- `heap-world.ts`: a temp home and the real hub (`deep hub run --inspect`), read through its inspector. The hub starts
  itself again in place, so the last address it prints is the one read. `openPrinter` starts command checks with
  `test.run`; `recordsMapOnStart` writes kept runs into the record before the hub starts.
- `stop-world.ts`: a temp home, a git repository, trust, your approval of the repo's spec through the box, and one
  Claude Code session whose hooks go through the real deep-hook. The four checks print and fail only once the session
  has made its change, so no failure is inherited from the merge base.
- A helper program missing from `target/debug`, or a step that didn't happen, fails `BLOCKED:`. A hook the loaded
  machine made late fails `INCONCLUSIVE:` with the load. Neither passes.

## What each test drives and reads

| ID | Drives | Reads |
| --- | --- | --- |
| `8e8af2a5` | Five checks that each print 8 MB, with one-line checks between them; one test for checks that pass, one for checks that fail | The hub's retained heap before and after each check. The most any of the five left is under 64 KB |
| `71abd7a1` | One stop with four failing checks, whose runs printed 100 characters, 2,000, 2,001 and 8 MB | The stop's reply: what it shows of each run is the last 2,000 characters the same program prints when the test starts it itself |
| `a3e2a15d` | A hub started on 3,000 kept runs of one check, with 500 paths of 60 characters each | A heap snapshot: the retained size of the gate runner's `records` map is under 20 MB |

## Wrong programs

| Wrong program | What it does | Fails with |
| --- | --- | --- |
| Plant `keeps-output-head` | Keeps a run's first 2,000 characters | `must show the last 2,000 characters …`, naming the runs that printed 2,001 characters and 8 MB. The second test of `output-tail.test.ts` requires it, and it does on the base |
| Twin `keeps-whole-output` | The gate runner keeps every run's whole output and cuts it when it's read | `must leave the hub's retained heap under 64 KB above its value before the run`, over 8 MB. The base fails there too, so this twin shows nothing until the base passes |
| Twin `stdout-before-stderr` | Standard output comes before standard error | `must show the last 2,000 characters …`, naming the runs that printed 100 characters and 8 MB |
| Twin `own-copy-of-every-path` | Each kept run keeps its own copy of its 500 paths | `the … of 3000 kept runs with 500 paths each retains …`, about 130 MB by count |

The twins are kept as lines (`twins.json`, `twins/<twin>/lines.json`). This job type-checked them and did not run them.

## How I read the criteria

- 1 KB is 1,000 bytes and 1 MB is 1,000,000, as in `tests/acceptance/2652/helpers.ts`.
- The hub's retained heap is that suite's `settledHeap`: all the hub's threads, after full collections, without array
  buffers, the least of three readings.
- "After a command check" holds for each of the five, so the most any of them left is judged. The one-line checks are
  only named in the message, to tell the output apart from what any check leaves.
- One 8 MB check and two one-line checks come first and aren't judged, since the hub loads its check code then. The
  judged checks have one one-line check between them, not two, so a hub that keeps only its last few outputs is caught
  however many it keeps.
- `outputOf`'s text is read where it leaves the hub, in the send-back. Neither the issue nor the design says whether a
  line break joins the two streams, so both forms are right. The runs of 2,000 and 2,001 characters use one stream.
- All 3,000 kept runs are on one key: on separate keys the hub keeps only 64 of them in memory.

## How to run

```sh
node node_modules/typescript/bin/tsc -p tests/acceptance/2652-redraft-1223-a/tsconfig.json
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/2652-redraft-1223-a --no-file-parallelism --testTimeout=600000 --hookTimeout=600000
```

`BASE-RUN.txt` holds each test's last result on the base.
