# Blind draft of #236's budget criterion, judged with each run's idle cores (#4609)

Criterion `#236.d19f1cac`: "Budgets, on the reference Mac in the local preflight, compared with the merge base: sandbox
setup adds under 300 ms per check".

A first draft, written blind from issue #236's body, issue #4609's body (the rule for how a timing run's load is judged)
and the repository at base `98d8c9d0e`. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute
goes to a blind redraft of this job.

## What was read

- AGENTS.md, GLOSSARY.md; `docs/technical-design.md` (How we know version 0 works: Dogfooding, Wrong programs, Failing
  on an assertion, Criteria to tests; the checks-command row); `docs/parallel-proof.md`.
- `scripts/benchmark.mjs`: `judgeLimit`, `fingerprint`, `idleMark`, `idleSince`, `measureOnce`, `references`.
- `packages/supervisor`: README, `src/index.ts` (public entry), `src/types.ts` (`StartSpec`, `own_sandbox`, `Host`),
  `src/supervisor.ts` (`start`, `launch`: `sandboxed` is false only for `own_sandbox` or a plant), `src/seatbelt.ts`,
  `src/check-host.ts`, `src/procs.ts` (`HELPER`), `src/supervisor.test.ts` (how a supervisor is opened).
- `packages/checks-command/src/index.ts`: how a command check starts its run through `host@1` (`/bin/sh -c`, cwd its
  checkout, `inherit: false`, grant read of the Node install and write of its checkout and temp folder, and
  `own_sandbox: true` for a check marked `outside`).
- `scripts/lanes-lists.mjs` (`lane.json` shape), `tests/acceptance/1832/README.md` (line twins), and the suites
  `311-redraft-4609` and `1015-redraft-4644a` for conventions.

## How to run

On a reference Mac (mains power, Low Power Mode off, thermal state nominal):

```sh
npm ci
npm run build --workspaces
NO_COLOR=1 node node_modules/vitest/vitest.mjs run tests/acceptance/236-redraft-4688/ --no-file-parallelism --disable-console-intercept --reporter=verbose
node node_modules/typescript/bin/tsc -p tests/acceptance/236-redraft-4688/tsconfig.json
```

The build matters for the supervisor's native helper (`packages/supervisor/dist/helper`); without it the test fails
`BLOCKED`. Off macOS the test skips `INCONCLUSIVE` at once. Run time on a Mac: a few seconds to open the supervisor
(its denial stream's warm-up), then 88 short checks, about 10 to 30 s in all. No network, model or sign-in.
`lane.json` runs the folder alone and marks `budgets.test.ts` timed.

## The test

`budgets.test.ts`: `#236.d19f1cac sandbox setup adds under 300 ms per check, on the reference Mac in the local preflight`

1. Opens a supervisor (`openSupervisor`) on a fresh record and asks core in a temporary folder.
2. Shows that the two sides differ by the sandbox: a check that writes a file outside its grant is refused on the
   sandboxed side (the file is absent) and writes it on the side without the sandbox. Otherwise `FAIL`.
3. Each check is what checks-command starts: `/bin/sh -c "exec <node> -e 0"`, in a checkout folder of its own,
   `inherit: false`, grant read of the Node install and write of the checkout and its temp folder, started, waited for
   and cleaned up through `checkHost(supervisor)`, timed from the start call to the scope's close. Each must exit 0.
4. Three warm-up pairs, then five runs. A run is eight pairs of one sandboxed check and one with `own_sandbox: true`,
   the order alternating. A run's value is the mean time of its sandboxed checks less the mean of the others (0 when
   negative): what sandbox setup adds per check. Each run is well over 100 ms.
5. Before the first run the one-minute load is planted at four times the core count (`os.loadavg` patched in the
   test's process and `module.syncBuiltinESMExports()` called; `os.cpus()` stays real), and restored at the end. Each
   run's `loads` ({ start, end }) are read from it and its `idle` from `idleMark()`/`idleSince()`, imported from
   `scripts/benchmark.mjs`, around the run.
6. `judgeLimit({ limit: 300, runs, fingerprint, loads, idle })` with `fingerprint()` read after the runs.

## Expected values and outcomes

| | Value |
|---|---|
| Limit | 300 ms per check, the issue's |
| Runs | 5, each 8 sandboxed and 8 unsandboxed checks, after 3 warm-up pairs |
| Planted load | `4 × os.cpus().length`, at every reading |
| Loaded run | `idle` under 1000 thousandths of a core, as `judgeLimit` reads it |

- PASS passes. FAIL fails at an assertion whose message starts `FAIL`. BLOCKED throws.
- INCONCLUSIVE on a fit reference Mac (a probe `judgeLimit` of five zero runs with zero loads and one core idle each
  reads PASS under the same fingerprint) with every run's `idle` at or above 1000 fails at an assertion saying the
  judge read the load. Any other INCONCLUSIVE (off the reference Macs, unfit, a run with `idle` under 1000 or unread)
  is a skip whose message starts `INCONCLUSIVE`.

## Twin

`twins.json` maps `#236.d19f1cac` to `judge-reads-load`. Its `lines.json` replaces `judgeLimit`'s three lines that
read `idle` in `scripts/benchmark.mjs` with one that calls a run loaded when its `loads` start or end is at or above
`cpus().length`, and ignores `idle`. With the load planted above the cores, that judge reads INCONCLUSIVE on a fit
Mac with every run's idle at or above one core, so the test fails at its assertion.

## Readings where the issue leaves a choice

- **"Compared with the merge base."** Sandbox setup is the thing the issue added, so a merge base after it holds the
  same sandbox and a base export would time sandbox against sandbox. The program without the sandbox is the supervisor
  starting the same check with `own_sandbox: true`, the path checks-command itself takes for a check marked `outside`
  (the supervisor applies no Seatbelt profile, no denial wait and no scan to it). Both sides run in the same process on
  the same tree, interleaved, so they see the same machine.
- **"Sandbox setup adds … per check."** Read as the mean added time per check over a run, from the host's start call
  to the check scope's close (start, wait, cleanup), so everything the sandbox puts on a check's path counts. The
  supervisor's open (its denial stream's warm-up) is once per hub, not per check, and is left out.
- **"A check."** A command check's run shape from checks-command, with `node -e 0` as its command, so the sandboxed
  side loads Node under the profile that grants Node's install and libraries, as a real check does.
- **INCONCLUSIVE on a fit Mac with idle cores** fails whatever the judge's reason, as the brief for this draft asks;
  the message carries the judge's reason.
- **`lane.json`'s `timed`** names the file relative to the folder (`budgets.test.ts`), the form
  `scripts/lanes-lists.mjs` reads; a repo path there would make the lane file invalid.

## Checks run while drafting

- `node --check tests/acceptance/236-redraft-4688/budgets.test.ts`: exit 0 (Node 22, type stripping).
- The twin's `find` matched exactly one place in `scripts/benchmark.mjs`; the file with the twin laid passed
  `node --check`.
- `tsc -p` in the export: the export's `node_modules` is a link to another checkout, so `@deepbuild/*` resolved to
  that checkout's packages; it reported errors throughout `packages/` and one in this file, `Asks` from the export's
  `packages/asks/src` not assignable to the other checkout's `Asks`, the same mismatch. Not run in a tree whose
  `node_modules` is its own; run it there.
- Nothing was run against the supervisor or on a reference Mac.
