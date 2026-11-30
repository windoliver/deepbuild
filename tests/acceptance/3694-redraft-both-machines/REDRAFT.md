# Blind redraft of #3694's admission, turns and drain tests for both machines

The suite in `tests/acceptance/3694/` plants the issue's readings, `{"load": 57, "cores": 18, "memory": 50e9}`, in every test. The throttle admits a test grant past the first only while the memory available, less a run's memory for each held test grant still settling (younger than 5 minutes), leaves a run's memory for one more (section 6, Test grants by the machine's readings; Builds on the pool). A run's memory is 8 GiB on the Mac and 24 GiB on the Linux machine (`RUN_MEMORY` in the base's `scripts/throttle.mjs`, #2980), and the test ceiling is 2 on the Mac and 6 on Linux (`LIMITS`, section 6's table). 50 GB is room for two runs at 8 GiB but not at 24 GiB (48 GiB is 51.5 GB), so on Linux the plain request beside one run's grant is refused by memory, and the second run of the ceiling scene is never admitted. The scenes the criteria describe form only on the Mac. This folder redrafts the four tests of the three files so that each scene forms on either machine, from criteria #3694.28023738, #3694.b252ab9d and #3694.2f5b9fe1, the issue's body, design sections 6 and 13 and the base `6b28edcac`.

The originals are not edited or deleted; a person approves the swap. Run with:

```
node --test tests/acceptance/3694-redraft-both-machines/admission.test.mjs
node --test tests/acceptance/3694-redraft-both-machines/turns.test.mjs
node --test tests/acceptance/3694-redraft-both-machines/drain.test.mjs
```

Each file imports `tests/acceptance/3694/helpers.mjs` unchanged (sandbox, stubs, requests, samples, `TEST_CEILING`, `POOL`, `ISSUE_READINGS`). `helpers.mjs` here holds:

- `RUN_MEMORY`: a run's memory, 8 GiB on macOS and 24 GiB elsewhere, the base's constant and section 6's numbers, read from `process.platform` as the original helpers read the test ceiling.
- `readingsWithRoomFor(runs)`: the issue's readings with `memory` raised to `runs × RUN_MEMORY` where 50 GB is less. On the Mac every test here plants the issue's 50 GB unchanged (the most any test asks is 3 runs, 25.8 GB). On Linux, room for 2 runs is 51.5 GB and room for 7 is 180.4 GB. The load (57) and cores (18, a pool of 17 tokens) are the issue's on both.
- `described(readings)`: the readings in a failure message, with the runs they leave room for.

No `lane.json`: like the original suite, every test has a table and a sandbox of its own and no timed file.

## What the redraft replaces

| Original (path › test) | Criterion | Why the old scene doesn't form on Linux | Replaced by |
|---|---|---|---|
| `3694/admission.test.mjs` › #3694.28023738 at load 57 on 18 cores with 50 GB available and one run's test grant held, a plain test request is granted as a top-level test grant and its command runs | #3694.28023738 | Beside one settling run's grant a second needs 48 GiB, more than 50 GB: the plain request is refused by memory on any program, the base's change included | `admission.test.mjs` › #3694.28023738 at load 57 on 18 cores with memory for two runs available (the issue's 50 GB where that is room for two) and one run's test grant held, …. Readings `readingsWithRoomFor(2)`. The run, the request, its wait and every assertion are the original's |
| `3694/turns.test.mjs` › #3694.b252ab9d with the pool's 17 tokens all dealt to a run's jobs and three more of its jobs waiting, a plain test request asked after them … | #3694.b252ab9d | Same: the plain request is never admitted beside the run's grant, so it never waits for a token | `turns.test.mjs` › #3694.b252ab9d …, at load 57 on 18 cores with memory for two runs, …. Readings `readingsWithRoomFor(2)`; 17 dealt jobs and 3 waiting jobs as before; the rest is the original's |
| `3694/drain.test.mjs` › #3694.2f5b9fe1 with a timed request waiting beside a run's test grant, … | #3694.2f5b9fe1 | Its first half (refused while a timed request waits) passes on memory alone, so it can't tell the drain; its control, a plain request after the timed one has left, is refused by memory | `drain.test.mjs` › first test, readings `readingsWithRoomFor(2)`. So the control's grant shows the earlier refusal was the drain's on both machines |
| `3694/drain.test.mjs` › #3694.2f5b9fe1 with the test ceiling's grants held by admitted runs, … | #3694.2f5b9fe1 | The ceiling is 6 runs on Linux; with 50 GB the second run is not admitted, so the ceiling is never held | `drain.test.mjs` › second test, "… held by admitted runs and memory for one run more, …". Readings `readingsWithRoomFor(TEST_CEILING + 1)`: every run of the ceiling is admitted, and while they are held there is room by memory for one more, so the plain request's wait is the ceiling's alone; when one run ends, the 5 (Linux) or 1 (Mac) still settling leave room for it |

Every test's scene, waits, assertions and expected values are the original's; the titles name the memory planted, and the failure messages print the readings with `described` where they printed "50 GB". No test was carried unchanged: all four plant memory and all four needed the change on Linux.

## How each criterion is read

As in `tests/acceptance/3694/README.md`, "How I read each criterion", rows 1 to 3, with "50 GB available" read as "memory that leaves room by the memory rule for the runs the scene admits". The issue's 50 GB was the Mac's room for about six runs; the criterion's point is a machine whose memory admits the plain request and whose load (57 on 18 cores) is far above its cores. The load and cores, and so the pool, stay the issue's.

## Runs

The Linux machine (20 cores, node as installed), shared and heavily loaded. Each file once per program, one at a time, as `systemd-run --user --scope -q -p TasksMax=4096 -p MemoryMax=8G -p MemoryHigh=7G /usr/bin/taskset -c 16-19 node --test --test-reporter=spec <file>`. Each test's requests used only its own table in its sandbox. Load is the 1-minute load at start and end. (The coordinator moved later runs to CPUs 8-11; every run here had started on 16-19 before that word came.)

- **Base**: this worktree at `6b28edcac`, the redraft folder uncommitted on it.
- **Wrong program**: `git archive 894a293f2`, the base before #3694's change, unpacked in a scratch folder outside the worktree, with this folder and `tests/acceptance/3694/helpers.mjs` copied in; deleted afterwards.

| File | Program | UTC start | UTC end | Load start → end | Result |
|---|---|---|---|---|---|
| `admission.test.mjs` | base | 2026-11-29T08:54:47Z | 2026-11-29T08:54:49Z | 299.45 → 295.97 | 1 pass, 0 fail, exit 0 |
| `turns.test.mjs` | base | 2026-11-29T08:54:54Z | 2026-11-29T08:55:05Z | 298.22 → 296.95 | 1 pass, 0 fail, exit 0 |
| `drain.test.mjs` | base | 2026-11-29T08:55:05Z | 2026-11-29T08:55:46Z | 296.95 → 261.33 | 2 pass, 0 fail, exit 0 |
| `admission.test.mjs` | `894a293f2` | 2026-11-29T08:56:05Z | 2026-11-29T08:56:36Z | 241.91 → 222.89 | 0 pass, 1 fail |
| `turns.test.mjs` | `894a293f2` | 2026-11-29T08:56:37Z | 2026-11-29T08:57:43Z | 222.89 → 188.49 | 0 pass, 1 fail |
| `drain.test.mjs` | `894a293f2` | 2026-11-29T08:57:43Z | 2026-11-29T08:59:53Z | 188.49 → 226.23 | 0 pass, 2 fail |

Where each failed on `894a293f2`, at the suite's own assertions, with memory room for the request in every case (so the refusal is the load rule's):

- admission: "the plain test request … was not granted beside the run's test grant at load 57 on 18 cores with 51.5 GB available (2.00 runs of 24 GiB): its wait of 0.5 min ran out with INCONCLUSIVE no grant".
- turns: "the plain test request … was not granted within 60 s beside the run's test grant at load 57 on 18 cores with 51.5 GB available (2.00 runs of 24 GiB), so it never waited for a token".
- drain, first: the drain half held as on the base; then "once the timed request had left the line, the plain test request … was still not granted beside the run's grant …".
- drain, second: all six runs admitted and the plain request in line; then "once run-6 ended, leaving room under the test ceiling, the plain test request … was not granted within 60 s at load 57 on 18 cores with 180.4 GB available …".

Not run: any file on the Mac (its numbers are read from `process.platform`; on the Mac every test plants the issue's own 50 GB, the readings the original suite passed with there); the planted twins in `tests/acceptance/3694/twins/`; `scripts/affected.mjs` or a lane. `scripts/repo-rules.mjs` ran over the worktree.

## Gaps and assumptions

- **The memory rule's numbers are copied, not imported.** `RUN_MEMORY` and the ceilings aren't exported by `scripts/throttle.mjs`; `helpers.mjs` restates 8/24 GiB by `process.platform`, as the original helpers restate the test ceiling. If the base's budget changed, the readings here would need the same change.
- **Linux at the boundary.** Room for two runs on Linux is exactly 2 × 24 GiB, which `roomForTest`'s `>=` admits; the redraft plants no margin above it.
- **The criterion's "50 GB"** is read as the memory that admits the scene's runs, kept at 50 GB on the Mac and raised on Linux. If the owner reads 50 GB as fixed, criteria 1 to 3 can't form on Linux by the base's own rule.
- **log.test.mjs** (#3694.24a531af) is not in the brief and was neither reviewed nor run; it plants the same readings.
