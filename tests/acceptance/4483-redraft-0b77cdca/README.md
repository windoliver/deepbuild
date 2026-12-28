# REDRAFT: #4483 criterion 1 with open-files-under-dir at 20 ms on macOS, while this user holds at most 15,000 open files

The owner reworded #4483's first criterion on Dec 3 (#4635): open-files-under-dir's p95 budget on macOS is now < 20 ms,
where it was < 1 ms, and it holds only while this user's processes hold at most 15,000 open files; more, such as a VM's
file cache, is machine state like load, and the reading is INCONCLUSIVE. The other five reads, and all six on Linux,
keep < 1 ms with no open-file condition. The rest of the criterion is unchanged, so its ID moves from
`#4483.2b9b19aa` to `#4483.0b77cdca` (the first 8 hex digits of the SHA-256 of the criterion's "- [ ]" text, trimmed,
white space collapsed, as `criterionId` in `scripts/proof-change.mjs` works it out; checked with node against the
reworded text the brief quoted, which gives `0b77cdca`, and `71e64d8e` for criterion 2). Criterion 2
`#4483.71e64d8e` is unchanged and stays in `tests/acceptance/4483/suites.test.ts`, with its twin.

Written blind, by a job that read only the reworded issue text the brief quoted (its opening paragraph, Scope, two
criteria, Proof and the two owner notes of Dec 3), the design sections it links (#arch, #privacy, #perf, printed by
`node scripts/design-section.mjs`), the design's Dogfooding section and its rule on the reference Macs, AGENTS.md,
GLOSSARY.md, the first draft at `tests/acceptance/4483/` (all of it), `scripts/benchmark.mjs` (`judgeLimit`),
`scripts/proof-change.mjs` (`criterionId`, `tagsWithImports`), `scripts/proof-runs.mjs` (`twinsOf`, `twinOverlay`),
`scripts/twins-lint.mjs`, `scripts/lanes-lists.mjs` (`lane.json`), and the redraft `4481-redraft-ac1/` for the house
form, at base commit `6616e1fa6`. It saw no implementation, branch, other worktree, pull request, stash or later
commit. The implementing agent doesn't edit these files (AGENTS.md, Proof).

## Replaced tests

Each file here runs in place of the file of the same name in `tests/acceptance/4483/`, test for test. Only
open-files-under-dir's latency test changes in what it judges; every other test keeps its scene, assertions and
expected values, under the new ID.

| Here | Replaces | Change |
|---|---|---|
| `spawns.test.ts` | `tests/acceptance/4483/spawns.test.ts` (10 tests) | the ID only, and its `sandbox-exec` rerun runs this file, `tests/acceptance/4483-redraft-0b77cdca/spawns.test.ts` |
| `latency.test.ts` | `tests/acceptance/4483/latency.test.ts` (6 tests) | the ID; open-files-under-dir judged at 20 ms on macOS (1 ms on Linux), with this user's open files counted at each run's start and end and shown in the reading line, and a count above 15,000 or unread making the verdict INCONCLUSIVE; titles name each test's budget. Warm-up, five runs of up to 40 calls (2 s cap), `judgeLimit`, the INCONCLUSIVE skip by machine and load, and memory pressure spaced 1.05 s apart are the first draft's |
| `reads.ts` | `tests/acceptance/4483/reads.ts` | the new ID; everything else is imported unchanged from `../4483/reads.ts` |
| `twins.json`, `twins/` | `tests/acceptance/4483/twins.json`'s criterion 1 entry | the new ID, with the first draft's two criterion-1 twins, `eperm-reads-absent` and `liveness-asks-ps`, their `lines.json` copied unchanged: `twinsOf` reads `twins.json` only from the failing test's own suite folder, and `twinOverlay` lays only the files of `<that folder>/twins/<twin>/`, refusing a link, so the twins must live here. `table-reads-empty` is criterion 2's and stays in the first draft |
| `lane.json`, `tsconfig.json` | | why the folder runs alone and its timed file; the type check, as the first draft's |
| `BASE-FAILURE.txt` | | the folder run once at the base, and each twin's run |

`suites.test.ts` (criterion 2) isn't redrafted.

## Readings where the text leaves a choice (mine)

- **What "open files" counts.** The test counts the file descriptors of type vnode (`PROX_FDTYPE_VNODE`) that
  `proc_pidinfo(pid, PROC_PIDLISTFDS)` lists for every process `proc_listpids(PROC_UID_ONLY, getuid())` lists: the
  open files of this user's processes, counted once per process that holds them, sockets, pipes and kqueues left out.
  They are the files whose paths an open-files-under-dir read on macOS must ask for one by one
  (`PROC_PIDFDVNODEPATHINFO`), which is why the owner bound the budget by them. It is fit: on this Mac, at the time of
  this redraft, it counted 109,236, of which colima's VM process (`com.apple.Virtualization.VirtualMachine`) held
  99,519, the owner's figure exactly, and the rest, 9,717, the owner's "~9,700". Counting every descriptor instead
  gave 115,174 (15,655 without the VM), past the bound in a state the owner's note puts inside it.
- **How it counts.** The count is the test's own measurement, not one of the six reads, so it doesn't run through the
  supervisor and isn't timed. Node 24 can't call libproc, and a C counter would bring back what the issue retires, so the test runs
  `/usr/bin/python3 -I -c` with a ctypes script against `/usr/lib/libproc.dylib`: no `ps`, `lsof` or `sysctl`, about
  0.1 s a count, run outside the timed calls, after the load is read at a run's start and before it at the end. A
  process that ends between the list and its read (`ESRCH`) is left out; any other error, an unreadable list or a
  python that doesn't run makes the count unread, never a smaller number, and an unread count is INCONCLUSIVE, as an
  unreadable load is in `judgeLimit`.
- **The verdict.** `judgeLimit` judges the five p95s at 20 ms as before; when any count at a run's start or end is above
  15,000 or unread, a `PASS`, `FAIL` or `INCONCLUSIVE` becomes INCONCLUSIVE, skipped with its readings and the verdict
  the runs would have had alone, never a pass and never a fail. `BLOCKED` (five readings that can't be judged) still
  fails, as the test's own fault. The condition is macOS's only: on Linux open-files-under-dir is judged at 1 ms and
  nothing is counted, as with the other five reads everywhere.
- Everything else is the first draft's reading, unchanged: the six reads' surfaces, "zero spawns", the started Node
  processes, "unknown, never empty" and "`ESRCH`-only" (see `tests/acceptance/4483/README.md`).

## The wrong programs

| Criterion | Wrong program | Which program it is | Fails |
|---|---|---|---|
| 1 | `ps`, `lsof` and `sysctl` spawned for the reads; launchd's token read as none; the C helpers present | **the merge base** | 9 tests of `spawns.test.ts` (`BASE-FAILURE.txt`) |
| 1 | `processAlive` reads EPERM as absent | twin `eperm-reads-absent` | "pid 1 is alive by EPERM" |
| 1 | `processAlive` asks `ps -p` | twin `liveness-asks-ps` | "pid 1 is alive by EPERM" (its spawn detector) |

The twins are the first draft's, unchanged; its README says how each `find` follows `processAlive` if it moves. No twin
is planted for the 20 ms budget: a slow program is judged only on a reference Mac in a fit state, where a twin's run
can't be counted on, and off it the test reads INCONCLUSIVE, which proves nothing either way.

## Run them

On macOS or Linux, with Node 24.22.0, after `npm ci`, `npm run build --workspaces` and, while the base's helper still
exists, `node packages/supervisor/build-helper.mjs`:

```sh
node node_modules/vitest/vitest.mjs run tests/acceptance/4483-redraft-0b77cdca --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4483-redraft-0b77cdca/tsconfig.json
```

The latency file needs `/usr/bin/python3` on macOS (the Command Line Tools'); without it the open-file count is unread
and open-files-under-dir reads INCONCLUSIVE. Nothing needs the network, a sign-in or a model.

## The base run

`BASE-FAILURE.txt` holds the redraft's run at `6616e1fa6` on 2026-12-03 on a Mac17,10 (M5 Max, 18 cores), macOS 27.2
(26B8119), on battery power, Low Power Mode off, thermal state nominal, at a one-minute load of 11 to 26 during the timed run, with Node
26.14.0. 9 failed, 1 passed, 6 skipped:

- `spawns.test.ts`: 9 of 10 fail at their assertions for the issue's reason, as in the first draft's base run:
  `/bin/ps -A`, `/usr/sbin/lsof` and `/usr/sbin/sysctl -n kern.memorystatus_vm_pressure_level` are spawned,
  `tokenOf(1)` is `null`, the two C files are there, and the sandboxed rerun, of this file, fails its six reads with
  `spawn EPERM` or their spawn detector. The EPERM/ESRCH liveness test passes; its twins fail it.
- `latency.test.ts`: all six skip INCONCLUSIVE (on battery, and for two of them load above the cores). As readings, the
  base's p95s were 23 to 50 ms for the table, group members and group CPU, 1.5 to 3.7 ms for the run-token read and
  3.2 to 3.8 ms for memory pressure, all over 1 ms, and 698 to 818 ms for `openUnder` (three calls a run, each over the
  2 s cap), over 20 ms. For `openUnder` this user's processes held 109,104 to 109,134 open files at the runs' starts
  and ends, past 15,000 (colima's VM held 99,519 of them), so it would read INCONCLUSIVE on a fit reference Mac too,
  and the line shows the verdict the runs would have had alone. The budgets are unproven until a run on a reference
  Mac on mains power with the VM's file cache gone.

After the run come the two twin runs, each failing "pid 1 is alive by EPERM": `eperm-reads-absent` with
`[false, false, false, false]` for `[true, true, false, false]`, and `liveness-asks-ps` with `/bin/ps -p 1` among the
spawns. `procs.ts` was restored after each.
