# Blind redraft of #1015 AC8's timing tests for #4609: judgeLimit gets each run's loads and idle

Written blind at base `9ed09eace` for one criterion of issue #1015 ("Route an agent's heavy shell commands through the
lease table"). The implementing agent doesn't edit these files (AGENTS.md, Proof). A person approves the swap.

The criterion, AC8 `#1015.6118ebcf`:

> Budgets, on the reference Mac in the local preflight, compared with the merge base: matching adds under 1 ms at p95
> to a PreToolUse call. With the hub stopped, a matched command runs as written within deep-hook's fail-open time,
> and its session's row reads "ran unleased".

`budgets.test.ts` here replaces `../1015-redraft-4644a/budgets.test.ts`, and `judging.ts` replaces that folder's
`machineProblem` and `judge` in `helpers.ts`. `../1015-redraft-4644a/unleased.test.ts` (no timing) stays where it is.

## Why

The first redraft calls `scripts/benchmark.mjs`'s `judgeLimit` (`helpers.ts` lines 184 and 191) with no `loads` and
no `idle`. Since #1555 a call with no `loads` reads INCONCLUSIVE, and since #4609 a call with no `idle` reads
INCONCLUSIVE ("the cores weren't read"); `node scripts/loads-lint.mjs` fails both lines. So its timing tests read
INCONCLUSIVE on every machine and can never pass.

## What was read

AGENTS.md, GLOSSARY.md; the bodies of #1015 and #4609 (`node scripts/design-section.mjs --issue 1015` prints nothing,
#1015 being closed; #4609's design was not needed past its body); the whole of `../1015-redraft-4644a/`;
`scripts/benchmark.mjs` (`fingerprint`, `judgeLimit`, `idleMark`, `idleSince` and its 100 ms floor),
`scripts/loads-lint.mjs`, `scripts/wait-ratchet.mjs`, `scripts/twins-lint.mjs`, `scripts/alone-lint.mjs`'s header;
"The line form" in `../1832/README.md`; `../311-redraft-4609/` and `../1830-redraft-4609/` for shape; and
`crates/deep-hook/src/heavy.rs`'s `matched_in`, only to place the twin's line.

## What changed from the first draft

| | First draft (`../1015-redraft-4644a/`) | Here |
|---|---|---|
| `judgeLimit`'s inputs | `limit`, `runs`, `fingerprint` | the same, plus `loads` (one `{ start, end }` per run, `os.loadavg()[0]` at the run's start and end) and `idle` (one reading per run: `idleMark()` before the run's first call, `idleSince(mark)` after its last), in the runs' order |
| Fit gate | `judgeLimit` on five zero runs with no loads or idle, then a skip when the one-minute load is at or above the cores | `judgeLimit` on five zero runs with the loads and idle of five spans of 50 matched calls through this tree's deep-hook, read before the merge base's build (matching test only). The load-against-cores skip is gone: under #4609 a run is loaded by its idle, "whatever the one-minute load reads" |
| Fail-open test's judging | gate, then judge | one `judgeLimit` call on the five runs; it is its own gate, since it reads the machine, power, Low Power Mode, thermal state and each run's idle |
| Fail-open calls a run | 20 | 100. `idleSince` gives no reading for a run under 100 ms (#4609: "a run shorter than the counters resolve ... is never unloaded"), and a fail-open call is a process start that ends within milliseconds, so 20 of them could end under that on a fast reference Mac and read INCONCLUSIVE there too. Not measured on a reference Mac: this one was loaded throughout. Each run's value is still its slowest call; more calls only check more calls against the same 50 ms |
| Every timed call let through as written | asserted inside the timed loop | collected inside it and asserted after the five runs, before judging |
| `BLOCKED` from `judgeLimit` | fell through to the PASS assertion | fails as `BLOCKED: ...` |

Unchanged: the titles and criterion ID, the setup (shipped `default-rules.json` as `rules.json`, a sample repo, the
real hub and deep-hook), `cargo test --workspace` as the matched command, five warm-up calls, the "ran unleased" row
check after the fail-open runs, the `deep lease` rewrite check before the matching runs, the merge base and its build,
20 warm-up pairs, five runs of 100 interleaved pairs, p95 of this tree's less the merge base's (0 when negative), the
limits (50 ms, 1 ms) and the outcomes below. Helpers that don't judge are imported from `../1015-redraft-4644a/helpers.ts`.

## Run it

```sh
npm ci --ignore-scripts --no-audit --no-fund       # once, if node_modules is missing
npm run build --workspaces                         # the hub runs from packages/cli/dist
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/1015-redraft-4609 --no-file-parallelism --disable-console-intercept
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/1015-redraft-4609/tsconfig.json
```

cargo must be on PATH: the imported helpers build deep-hook through `scripts/throttle.mjs build` in a `beforeAll`,
which gives up after 900 s, a wait for the machine's build slot included, so on a busy machine build it first with
`node scripts/throttle.mjs build -- cargo build --locked -p deep-hook`. The hub needs `deep-evidence` built too
(`node scripts/throttle.mjs build -- cargo build --locked -p deep-evidence`), or it doesn't start.
`lane.json` runs the folder alone and marks `budgets.test.ts` timed. On a reference Mac the fail-open test takes a few
seconds and the matching test about 30 s plus one deep-hook build at the merge base. Both print each run's values, idle
and loads.

## Outcomes

- Only `judgeLimit`'s PASS passes; its FAIL fails; its INCONCLUSIVE, at the fit gate or at judging, skips with a reason
  starting `INCONCLUSIVE:`; its BLOCKED, or a merge base that can't be named, fails starting `BLOCKED:`.
- The functional checks come first on any machine: every timed fail-open call let through as written and the row
  reading "ran unleased"; the matching probe rewritten to `deep lease` with the command as written.

## Twin

`twins.json` names `matches-nothing` for `#1015.6118ebcf`: one line of `crates/deep-hook/src/heavy.rs`'s `matched_in`
gains `&& words.is_empty()`, so no entry covers any command. The fail-open test then fails on the row (no "ran
unleased"), and the matching test on the probe (no `deep lease` rewrite), before any timing.

## Runs

`TWINS-RUN.txt` holds them. At the base, on a loaded Mac (load about 286 on 18 cores, thermal "fair"), with everything
built: both tests' functional checks passed, then both skipped as INCONCLUSIVE, the fail-open test at judging (idle
`[0,0,5,0,0]`) and the matching test at the fit gate (idle `[0,0,0,0,0]`), before the merge base's build. Two earlier
runs never reached a judgement: one ran out of its 900 s build deadline waiting for the build slot, and in the other the
hub didn't start because `deep-evidence` wasn't built. Under the twin both tests failed at their functional checks. No
timing verdict was read on a reference Mac.
