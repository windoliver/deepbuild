# Dispute: `clean.test.mjs` (#4280's last criterion, the run of #2627's and #3567's suites)

The second test of `tests/acceptance/4280/clean.test.mjs`, "#4280.4be45c94 #2627's and #3567's suites pass
unchanged", runs `node --test tests/acceptance/2627/*.test.mjs tests/acceptance/3567/*.test.mjs`. The glob takes
`tests/acceptance/3567/grant.test.mjs`, whose build-grant test was already disputed under #3549 at the base `63c085dc6`
(`tests/acceptance/3567/DISPUTE-3549.md`). It fills the build class with two neighbours, but #3549 sets the Mac's build
ceiling to 4, so the run gets its grant. On the merge base and on the change alike, it fails in about 3 s:

```
#3567.f4411929 a run still waiting for the build grant of its binaries at the bound ends INCONCLUSIVE naming the build class, and holds no request in the throttle's table afterwards
  BLOCKED test binaries: cargo reported no successful build
```

`scripts/lanes-lists.mjs` at the base (ed37f1b33) maps that file to `tests/acceptance/3567-redraft-3549/` in
`redrafted` and runs the original by hand, so the lanes run #3567's suite with the redraft in its place. Measured on
this machine: the redraft's `grant.test.mjs` passes 2/2, and the original fails 1/2 (the build-grant case). The rest
of #2627 and #3567 passed in the clean run (12 pass, 1 fail). The test fails on a right program for a reason that isn't
#4280's. BASE-FAILURE.txt in this folder already listed this failure as main's, not proven.

The criterion still holds, read as the lanes run the two suites. The file's first test (`--results` and the last line
against the merge base) passes on the change; the swap is by file, so it is carried into the redraft line for line.

The blind redraft that runs in this file's place is `tests/acceptance/4280-redraft-3567/`. Its second test takes the
same glob and swaps each file `redrafted` in `scripts/lanes.mjs` names for its redraft, so it follows the lanes'
list rather than a path written in the test. The criterion ID is kept, and `twins.json` here maps no twin to it.

The original file moves to the by-hand list (`scripts/lanes-lists.mjs`) until the owner rules on the swap.
