# REDRAFT: #4483 criterion 1 with a 20 ms macOS budget for open-files-under-dir

The owner reworded #4483's first criterion on Dec 3 (#4635): open-files-under-dir's budget on macOS is now < 20 ms
p95, where it was < 1 ms, because macOS has no kernel-side filter for open files under a folder and reading each open
file's path over the reference Mac's ~9,700 open files takes 8.7–12.3 ms. The other five reads on macOS, and all six
on Linux, keep < 1 ms p95. The rest of the criterion is unchanged.

Its ID moves from `#4483.2b9b19aa` to `#4483.75bedc76`: the first 8 hex digits of the SHA-256 of the reworded `- [ ]`
text, trimmed and with white space collapsed, worked out with `criterionId`'s formula (`scripts/proof-change.mjs`) by
node from the text the brief quoted; the live issue body wasn't read. Criterion 2 `#4483.71e64d8e` is unchanged and
stays in `tests/acceptance/4483/suites.test.ts`.

Written blind, by a job that read only the reworded issue text the brief gave, the design sections it links (#arch,
#privacy, #perf, printed by `node scripts/design-section.mjs`), the design's Dogfooding section and its rule on the
reference Macs, AGENTS.md, GLOSSARY.md, the first draft at `tests/acceptance/4483/`, `scripts/proof-runs.mjs`
(`twinsOf`, `twinOverlay`, how a redrafted first draft is retired), `scripts/lanes-lists.mjs` (`lane.json`),
`scripts/twins-lint.mjs`, `scripts/benchmark.mjs` (`judgeLimit`) and, for the house form of a budget redraft,
`tests/acceptance/4481-redraft-ac1/`, at base commit `6616e1fa6`. It saw no implementation, branch, worktree, pull
request or later commit. The implementing agent doesn't edit these files (AGENTS.md, Proof).

## Replaced tests

Each test file here runs in place of the file of the same name in `tests/acceptance/4483/`, test for test. Every test
keeps its scene, assertions and expected values; only the ID and, in `latency.test.ts`, open-files-under-dir's macOS
limit and the titles that state a budget change.

| Here | Replaces | Change |
|---|---|---|
| `spawns.test.ts` | `tests/acceptance/4483/spawns.test.ts` (10 tests) | the ID, and its sandboxed rerun runs this file, `tests/acceptance/4483-redraft-75bedc76/spawns.test.ts`, where the first draft's ran its own |
| `latency.test.ts` | `tests/acceptance/4483/latency.test.ts` (6 tests) | the ID; open-files-under-dir judged at 20 ms on macOS and 1 ms on Linux, the other five at 1 ms on both; each title says the budget it holds, and each reading line names the limit and the platform. Warm-up, five runs, `judgeLimit`, the INCONCLUSIVE skip and memory pressure spaced 1.05 s apart are the first draft's |
| `helpers.ts` | | the new ID, which both test files use; everything else is imported unchanged from `../4483/reads.ts` |
| `twins.json`, `twins/` | `tests/acceptance/4483/twins.json`'s criterion-1 entry | the new ID mapped to the first draft's two criterion-1 twins, `eperm-reads-absent` and `liveness-asks-ps`. Their `lines.json` are copied byte for byte: `twinsOf` finds a twin only as `<the test's suite folder>/twins/<name>`, a name with no `/`, so a twin of another folder can't be named, and `twinOverlay` refuses a `lines.json` that is a link. `table-reads-empty` is criterion 2's and stays there |
| `lane.json`, `tsconfig.json` | | runs alone (timing, and a second vitest under `sandbox-exec`); `latency.test.ts` is timed, no file is slow (`spawns.test.ts` takes seconds, the slow `suites.test.ts` isn't redrafted); the type check in the house form |
| `BASE-FAILURE.txt` | | the folder run once at the base, and each twin's run |

`tests/acceptance/4483/spawns.test.ts` and `latency.test.ts` then prove nothing for `#4483.75bedc76`: they carry the
old ID. Retiring them (a `redrafted` entry in `scripts/lanes-lists.mjs`, as for other redrafts) is the landing PR's,
not this job's, which edits nothing outside this folder.

## Readings where the text leaves a choice (mine)

- **Which budget a platform gets.** The 20 ms holds for open-files-under-dir on macOS only (`process.platform ===
  'darwin'`); on Linux it is judged at 1 ms, as are the other five reads on both. `judgeLimit` counts a budget only on
  a reference Mac (and needs a macOS build), so every Linux reading is skipped `INCONCLUSIVE`, as the issue's "Runs on:
  the reference Mac for latency budgets" has it. The Linux limit is still the one each line prints.
- **One test for open-files-under-dir on both platforms**, its title naming both budgets, so the test's name is the
  same everywhere and the proof lane matches it across runs.
- **The ~9,700 open files and the 8.7–12.3 ms** are the owner's reason for the number, not a condition: the test times
  the reference Mac as it stands and doesn't count its open files.
- Every other reading is the first draft's (its README, "Readings where the issue leaves a choice"), unchanged.

## The wrong programs

| Wrong program | Which program it is | Fails |
|---|---|---|
| `ps`, `lsof` and `sysctl` spawned for the reads; launchd's token read as none; the C helpers present | **the merge base** | 9 tests of `spawns.test.ts` (`BASE-FAILURE.txt`) |
| open-files-under-dir slower than 20 ms at p95 on a reference Mac | **the merge base** (715–1,162 ms in this folder's base run) | the open-files-under-dir test of `latency.test.ts`, as `FAIL` on a reference Mac in a fit state; elsewhere it reads `INCONCLUSIVE` and is skipped |
| `processAlive` reads EPERM as absent | twin `eperm-reads-absent` | "pid 1 is alive by EPERM" |
| `processAlive` asks `ps -p` | twin `liveness-asks-ps` | "pid 1 is alive by EPERM" (its spawn detector) |

Each twin is its wrong lines in `twins/<twin>/lines.json` over `packages/supervisor/src/procs.ts`, the first draft's
lines. When a `find` no longer matches the change's `procs.ts` once, the first draft's README says what stays the wrong
program.

## Run them

On macOS or Linux, after `npm ci`, `npm run build --workspaces` and `node packages/supervisor/build-helper.mjs` while
the base's helper still exists:

```sh
node node_modules/vitest/vitest.mjs run tests/acceptance/4483-redraft-75bedc76/spawns.test.ts
node node_modules/vitest/vitest.mjs run tests/acceptance/4483-redraft-75bedc76/latency.test.ts
node node_modules/typescript/bin/tsc -p tests/acceptance/4483-redraft-75bedc76/tsconfig.json
```

Nothing needs the network, a sign-in or a model.

## The base run

`BASE-FAILURE.txt` holds the folder's run at `6616e1fa6` on 2026-12-03 on a Mac17,10 (M5 Max, 18 cores) on mains
power, each file under its throttle grant (`test` for `spawns.test.ts` and the twins, `timed` for `latency.test.ts`),
and the type check (exit 0). 13 failed, 1 passed, 2 skipped:

- `spawns.test.ts`: 9 of 10 fail at their assertions for the issue's reason: `ps`, `lsof` and `sysctl` are spawned,
  `tokenOf(1)` is `null`, the two C files are there, and the sandboxed rerun, which ran this folder's file, fails with
  `spawn EPERM`. The EPERM/ESRCH liveness test passes at the base, which already reads EPERM as alive: it proves
  nothing there, and both twins fail it (at its value and at its spawn detector).
- `latency.test.ts`: under the timed grant the machine was in a fit state (load 11.8 to 17.8, thermal nominal), so
  these are verdicts. `FAIL`: the table, group members and group CPU at 19 to 37 ms against 1 ms, and open-files-under-dir
  at 715 to 1,162 ms against 20 ms. Skipped `INCONCLUSIVE` by `judgeLimit`'s margin: the run-token read (1.5 to 2.2 ms)
  and memory pressure (2.5 to 4.9 ms), over 1 ms on every run but within limit × (1 + the runs' spread).

Not run: Linux (no Linux host here), so the Linux limits and the `/proc` side are unexercised; `node
scripts/repo-rules.mjs` runs at the base but its cargo checks are `FAIL`/`BLOCKED` with `spawn cargo ENOENT` (no cargo on
this machine), none naming this folder, and its other checks pass.
