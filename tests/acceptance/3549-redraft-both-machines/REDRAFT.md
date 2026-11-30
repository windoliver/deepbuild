# Blind redraft of #3549's turn tests under #3694, on both machines

#3694 changes what `scripts/throttle.mjs` does with a plain test request: a `test` request from a chain under no grant that isn't an `affected.mjs` run's. Under #3694 it is admitted as a run is, by the test ceiling and the memory rule but not the load. It then takes a turn on the machine's pool of job tokens as a run of one job, as #3549 made builds do, and its command starts only once it holds a token. On a test's own table the pool is the readings' cores less one, at least one. Both tests of `tests/acceptance/3549/turn.test.mjs` use plain test requests to show that time has passed, and their scenes count on those requests taking no token. This folder redrafts the two tests from #3549 criterion 1 (#3549.b6b01435), #3694's body, design `docs/parallel-proof.md` sections 6 and 13 and the section 12a bullet on `throttle.mjs window`, and the base `6b28edcac` (main's head, which carries #3694).

Inputs: issue #3549 with its comments, issue #3694's body, those design sections, `AGENTS.md`, the base's `scripts/throttle.mjs` (its `LIMITS`, `RUN_MEMORY`, `roomForTest`, `grantable`, `acquire` and the pool), the original suite `tests/acceptance/3549/` (README, `helpers.mjs`, `turn.test.mjs`), and `tests/acceptance/3549-redraft-3694/` (REDRAFT.md and helpers.mjs) for the shape of a redraft under #3694.

The original is not edited or deleted; a person approves the swap. Run with:

```
node --test tests/acceptance/3549-redraft-both-machines/turn.test.mjs
```

`turn.test.mjs` imports `tests/acceptance/3549/helpers.mjs` unchanged. `helpers.mjs` here holds `BAY_PAIRS`, the base's bay-pair limit (1 on macOS, 3 elsewhere, from `LIMITS` in `scripts/throttle.mjs`), and `bayPair(box, name, mode, wait)`, a top-level `throttle.mjs bay-pair --wait <min> -- node stub.mjs <name> <mode>`. No `lane.json`: every test has its own table and sandbox, and the file runs in about 85 s.

## How the scenes are kept

Each original test needs a request that is asked after the builds and that finishes, by running or by timing out, without taking a token of the pool. The original used plain test requests for this. Under #3694 a plain test request waits for a token. In these scenes every token is held by a build, so such a request neither runs nor times out. The redraft uses `bay-pair` requests instead. Section 6 says bay pair keeps its fixed limit. On the base (and on `894a293f2`), `grantable` decides a top-level `bay-pair` request by `held < LIMITS['bay-pair']` alone, in its own class's line. It reads neither the load nor the memory, and it takes no turn, so #3694 doesn't touch it. A bay-pair request can only be refused while a timed request is pending, and no test here asks for one. On both machines the scene then forms from the base's constants:

- **Linux** (build ceiling 6, test ceiling 6, 24 GiB a run, bay-pair limit 3), and **Mac** (build ceiling 4, test ceiling 2, 8 GiB a run, bay-pair limit 1).
- **Memory.** The readings give 1024 GiB, which leaves room for every build either test admits: at most 5 on Linux, 4 on the Mac, against 42 or 128 runs' memory. So the memory rule never keeps a build out on either machine.
- **First test.** A pool of 4 (cores 5) at load 50. `first` and `second` are both admitted on either ceiling, and each takes one of the 4 tokens. With `first` and three fillers under way, all 4 tokens are held. On the Mac the ceiling of 4 is held too, so `fifth` waits for its admission. On Linux `fifth` is admitted and waits for its turn. Either way it starts only once a filler ends, as the original reads it.
- **Second test.** A pool of 1 (cores 2) at load 1000. `under-way`, `direct` and `leased` are 3 builds, under either ceiling, so `direct` and `leased` are admitted and wait for the token. The witness can't use the original's load to keep a request out, since #3694 took the load out of test admission. Instead it waits behind the bay-pair ceiling: `BAY_PAIRS` bay-pair grants are held (1 on the Mac, 3 on Linux), and none of them takes a token.

## What the redraft replaces

| Original (path › test) | Criterion | Why the old scene no longer holds | Replaced by |
|---|---|---|---|
| `3549/turn.test.mjs` › #3549.b6b01435 on a pool of 4 tokens a second stub build of 40 s, asked 30 s after one of 400 s, ends within 60 s of asking, each under a jobserver of its own, and with four builds under way a fifth waits for one to end | #3549.b6b01435 | Its two "control" requests, `throttle.mjs test --wait 0 -- stub control-k exit`, must run and end with 0 while the four builds hold all four tokens. Under #3694 each is admitted and waits for a token with no limit, so it never runs: "a test request on a table that holds no test grant didn't run" | `turn.test.mjs` › same name. The two controls are `probe(box)` of the original helpers: a top-level `bay-pair --wait 0` request. Each must run and end with 0, one after the other, before the test checks that `fifth` hasn't started. The test's schedule, its other requests, every other assertion and every expected value are the original's |
| `3549/turn.test.mjs` › #3549.b6b01435 on a pool of 1 token a build asked beside one under way, by throttle.mjs build and through scripts/lease, is admitted, waits for its turn past its own wait limit, and then runs under a jobserver of its own | #3549.b6b01435 | It holds a plain test grant, `test-holder`, so that a second plain test request (the witness, `--wait 0.1`) is kept out by the load of 1000 and runs out its 0.1 min. Under #3694 `test-holder` waits for the token the build holds and never starts. The witness is admitted without the load and waits for a turn with no limit, so it is never refused | `turn.test.mjs` › same name. `test-holder` is replaced by `BAY_PAIRS` held bay-pair grants, which fill that class's limit on either machine. The witness is a `bay-pair --wait 0.1` request asked after the two builds, and it must be refused (`INCONCLUSIVE no grant`, exit 3) without starting. The load of 1000 stays, so the builds' admission is still shown not to read it. `direct`, `leased`, their 0.05 min waits, the release of the token and every assertion and expected value on the builds are the original's |

Each test keeps its name and criterion ID (`#3549.b6b01435`), in the original's order. The original's comments are not carried, since test files here have none. The `// deadline:` lines mark the waits that are only bounds. `admission`, `compiles`, `design`, `log`, `passes`, `timed` and `window` are not in this redraft's brief, and they were not reviewed or run here.

## Wrong program

The criterion names it: "A planted throttle that serves top-level builds one at a time fails, naming the second build". It is a copy of the base's `scripts/throttle.mjs` in a throwaway (`git archive 6b28edcac scripts`, with `tests/acceptance/3549/` and this folder copied in), with the one rule changed: `LIMITS.build` set to 1 on Linux (`{ build: 1, 'bay-pair': 3, test: 6, timed: 1 }`), the machine it ran on. Nothing else changed. Both tests fail at their own assertions:

- The first test fails with: "the second build, `node throttle.mjs build --wait 10 -- node stub.mjs second sleep 40` (throttle pid …), had not ended: not within 60 s of asking. It waited behind the first, of 400 s".
- The second test fails with: "the build `direct`, `node throttle.mjs build --wait 0.05 -- node stub.mjs direct exit` (throttle pid …), left the line while the pool's one token was held (exit 3): it wasn't admitted, or its turn had a wait limit".

The redraft also ran unplanted on `894a293f2`, the base before #3694's change. The brief expects it to pass there, since #3694 changes nothing in either scene, and it passed. The throwaways were deleted after the runs.

## Runs

The redraft was run with `systemd-run --user --scope -q -p TasksMax=4096 -p MemoryMax=8G -p MemoryHigh=7G /usr/bin/taskset -c <cpus> node --test --test-reporter=spec <file>`, one run at a time, with no throttle grant. Every `throttle.mjs` process used the test's own table, never the machine's. The machine is Linux, 20 cores, shared and heavily loaded. Load is the 1-minute load at each run's start and end. The coordinator moved runs from CPUs 16-19 to 8-11 after the second run.

| File | Program | CPUs | UTC start | UTC end | Load start → end | Result |
|---|---|---|---|---|---|---|
| `3549-redraft-both-machines/turn.test.mjs` | base `6b28edcac` | 16-19 | 2026-11-29T08:55:12Z | 2026-11-29T08:56:35Z | 292.23 → 222.89 | 2 pass, 0 fail, exit 0 (74.3 s and 8.3 s) |
| `3549-redraft-both-machines/turn.test.mjs` | planted: `LIMITS.build` 1 | 16-19 | 2026-11-29T08:56:49Z | 2026-11-29T08:58:31Z | 215.38 → 187.05 | 0 pass, 2 fail at their own assertions (above), exit 1 |
| `3549-redraft-both-machines/turn.test.mjs` | `894a293f2`, unplanted | 8-11 | 2026-11-29T08:58:37Z | 2026-11-29T09:00:15Z | 189.61 → 241.53 | 2 pass, 0 fail, exit 0 |

`node scripts/repo-rules.mjs` passed its secrets check over the tree with this folder in it, and no file here names a home folder.

## Gaps and assumptions

- **The Mac was not run.** On the Mac the scene is read from the base's constants and `grantable` (above): build ceiling 4, test ceiling 2, 8 GiB, bay-pair limit 1. The plant was made only in the Linux branch of `LIMITS`, the machine it ran on.
- **The bay-pair control and witness** stand in for the original's plain test requests. They show the same thing: a request asked after the builds that runs, or that runs out its own wait, with no token of the pool. They rest on bay pair keeping its fixed limit and taking no turn (section 6; `grantable` on the base). If a later change put bay pair on the pool, these scenes would need another witness.
- **One wrong program**, the one the criterion names, was run. The other wrong programs the original README lists for this file (a top-level build asked with `--turns 0` taking no turn) were not planted.
- **Timing.** The first test's 60 s bound held at a load of 220 to 290 (the second build ended 40.8 s after it asked). Nothing here holds that bound on a machine with more load.
