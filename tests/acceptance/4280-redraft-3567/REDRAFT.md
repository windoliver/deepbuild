# Blind redraft of #4280's clean test: #3567's suite as the lanes run it

`tests/acceptance/4280/clean.test.mjs` holds #4280's last criterion, `#4280.4be45c94`: "For a run whose every log is
under the bound, `affected.mjs --results` and the run's last line read as on the merge base, and #2627's and #3567's
suites pass unchanged". Its second test runs `node --test tests/acceptance/2627/*.test.mjs
tests/acceptance/3567/*.test.mjs`. That glob takes `tests/acceptance/3567/grant.test.mjs`, which was already disputed
under #3549 at the base `63c085dc6` (`tests/acceptance/3567/DISPUTE-3549.md`). There its build-grant test fails on a
right program, and `scripts/lanes-lists.mjs` (ed37f1b33) maps the file to `tests/acceptance/3567-redraft-3549/` in
`redrafted` and runs the original by hand. The lanes therefore run #3567's suite with the redraft in its place, and
"#3567's suite passes" means that suite. This folder redrafts the file from #4280's criterion, the base `63c085dc6`
and the dispute (`tests/acceptance/4280/DISPUTE-4280-clean.md`). Of the change I read no source; I imported
`redrafted` on its checkout only to list the files the test would run, the same list the base gives.

The original is not edited or deleted; a person approves the swap. Run with:

```
node --test tests/acceptance/4280-redraft-3567/clean.test.mjs
```

It imports `tests/acceptance/4280/helpers.mjs` unchanged, and `redrafted` from `scripts/lanes.mjs`, the public entry
that re-exports `scripts/lanes-lists.mjs`'s list (it imports cleanly at the base and gives
`tests/acceptance/3567/grant.test.mjs` → `tests/acceptance/3567-redraft-3549/` there). Nothing is hard-coded: a file of
the two suites that `redrafted` names runs as its redraft. A folder entry takes the file of the same name in that
folder, a file entry is that file, and a redraft that is itself redrafted is followed to the last one. A redraft the
list names that isn't a file of the checkout fails the test as `BLOCKED` before any suite runs.

## What the redraft replaces

| Original (path › test) | Criterion | Why the old scene no longer holds | Replaced by |
|---|---|---|---|
| `4280/clean.test.mjs` › #4280.4be45c94 #2627's and #3567's suites pass unchanged | #4280.4be45c94 | Its glob runs `3567/grant.test.mjs`, which the lanes run only by hand since #3549. That file's build-grant test fails on the merge base and on the change alike (`BLOCKED test binaries: cargo reported no successful build`, in about 3 s), so this test fails on a right program for a reason that isn't #4280's | `clean.test.mjs` › #4280.4be45c94 #2627's and #3567's suites pass unchanged, as the lanes run them: each file redrafted in scripts/lanes.mjs by its redraft. Its only change: the files are the glob's, each swapped for its redraft by `redrafted`. The env, the process group, the 20-minute limit, the assertion (exit 0) and its expected value are the original's |

## Kept as they are

- Carried into `clean.test.mjs` here, line for line: `4280/clean.test.mjs` › #4280.4be45c94 for a run whose every log
  is under the bound, --results and the run's last line read as on the merge base. Its fixtures, the two runs and its
  assertions are the original's. It is here because the swap is by file: once a redraft lands, its original runs by
  hand only, so both tests of the original file run here, in the original's order.
- Staying where they are: the rest of `tests/acceptance/4280/` and its `twins.json`. No twin maps
  `#4280.4be45c94`; its wrong program is the merge base, and the redraft keeps the ID.

`lane.json` runs the folder alone, as the original's folder does, and lists `clean.test.mjs` as slow: it makes two
scratch `affected.mjs` runs and then runs #2627's and #3567's suites, each of whose tests makes its own.

## Runs

None by this job, by the brief: the owner runs the redraft once. Checked without a test run, which proves nothing
about the test: `clean.test.mjs` parses (`node --check`); each name it imports is exported by the module it names;
and on the checkout, `redrafted` maps the eight files of the glob to the same seven originals and
`tests/acceptance/3567-redraft-3549/grant.test.mjs` in place of `tests/acceptance/3567/grant.test.mjs`. The dispute's
own measurement: `tests/acceptance/3567-redraft-3549/grant.test.mjs` passes 2/2 on this machine; the rest of #2627 and
#3567 passed in the original's run (12 pass, 1 fail, the build-grant test).
