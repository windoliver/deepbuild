# Acceptance tests for #5382: a lane file in a subfolder of an acceptance suite

Drafted blind from issue #5382 and the base commit `fe5c2e690b` (origin/main). The issue links no design section
(`node scripts/design-section.mjs --issue 5382` prints none); I read `docs/parallel-proof.md`, section 7's paragraph
"A suite's own lane file (#1327, #3419)". For surfaces only, I read `scripts/lanes-lists.mjs` (`LANE_FILE`, the lane
folder scan, `fromLaneFiles`, the lane file's `timed` and `slow` lists), `scripts/lanes.mjs` (`aloneReasons` and its
reason pattern), `scripts/alone-lint.mjs` (its `REASON`), `scripts/affected.mjs` (`--list`, `plan`),
`scripts/proof-change.mjs` (`criterionId`) and `scripts/proof-runs.mjs` (how twins are laid). For conventions I read
`tests/acceptance/3419/` and `tests/lane-suffix.test.mjs`, and I import `tests/acceptance/3419/helpers.mjs` read-only.
I read `tests/acceptance/125/{jobs,checks,probe}/lane.json` as they stand. Per AGENTS.md the implementing agent doesn't
edit these tests; a dispute goes to a blind redraft by this job.

```sh
npm ci                                                   # once, if node_modules is missing
node scripts/throttle.mjs test --wait 30 -- node --test --test-concurrency=1 tests/acceptance/5382/
```

Offline. It needs `git` and `cargo` on PATH (`cargo metadata` only: 3419's scene holds an empty workspace, and
`affected.mjs` reads this checkout's). Its run time is unmeasured, since no test grant came (below); the `--list` in
this checkout alone took 37 s on the base. No `lane.json`: the scene is a temp repository with its own
HOME, TMPDIR and throttle table, the run in this checkout only lists (`--list` returns before any grant, shard or
build), and the reason test only imports `scripts/lanes.mjs`, so the files can run beside others.

## Criteria and tests

| Criterion | Tag | File | Test |
|---|---|---|---|
| 1. A `lane.json` in `tests/acceptance/<n>/<sub>/` is read for the files under that subfolder, so #125's `jobs/`, `checks/` and `probe/` lanes take effect | `#5382.7b2d0e80` | `subfolder-lanes.test.mjs` | "a lane file in a subfolder of a suite runs that subfolder's files alone, ..." and "#125's jobs/, checks/ and probe/ lane files take effect: ..." |
| 2. `tests/acceptance/125/probe/lane.json` gives a `why` the lane reason pattern reads | `#5382.06d9535a` | `probe-reason.test.mjs` | "#125's probe/ lane file gives a why whose first words lanes.mjs reads as the folder's alone reason: ..." |

The tags are `criterionId` of `scripts/proof-change.mjs` over each criterion's text as the issue words it, without its
list number.

### 1. `subfolder-lanes.test.mjs`

**A planted suite.** 3419's `scene` (a scratch git repository with this checkout's `scripts/`) gets a change adding
`tests/acceptance/9419/jobs/` with `plain`, `budgets` and `build` test files, a `fixture.mjs` they import and a lane
file naming `budgets.test.mjs` timed and `build.test.mjs` slow, and a sibling `tests/acceptance/9419/checks/` with a
test file and its own `fixture.mjs`, and no lane file. The scene's own `node scripts/affected.mjs --list` runs with
the two `fixture.mjs` files as the change, so no test file counts as edited (`affected.mjs` runs a slow file the change
edits in its folder's block). Asserted: `plain` in `alone node` only, `budgets` in `timed node` only, `build` in
`slow node` only, and the sibling's file in `parallel node` only.

**#125's folders.** In this checkout, `node scripts/affected.mjs --list --settled --wide` with
`tests/acceptance/125/{jobs,checks,probe}/helpers.ts` as the change (every test file of the three imports its folder's
`helpers.ts`). Each test file of the three folders must sit in exactly one block: `timed` when its folder's lane file
names it timed, else `slow` when it names it slow, else `alone`. The expected blocks are read from the three lane files
as the tree under test holds them; the runner part of the block name (`vitest`) isn't compared.

### 2. `probe-reason.test.mjs`

Imports this checkout's `scripts/lanes.mjs` and reads `tests/acceptance/125/probe/lane.json` as the tree under test
holds it. Asserted: `aloneReasons['tests/acceptance/125/probe/']` is one of `binary`, `timing` or `shared: <resource>`
(alone-lint's `REASON`, `/^(?:binary|timing|shared: \S.*)$/`), and the lane file's `why` starts with it.

## What I chose where the issue leaves things open

- **The tags.** The issue lists its criteria as a numbered list under `## Acceptance criteria`. `readIssue` in
  `proof-change.mjs` reads `- [ ]` lines under `### Acceptance criteria`; if the issue is reworded so, with the same
  text, the tags hold.
- **"Read for the files under that subfolder"** means what a lane file at a suite's root means for its folder: the
  subfolder's files run alone, the files its `timed` and `slow` lists name go to those blocks, and nothing outside the
  subfolder changes block. So a sibling subfolder with no lane file stays in the parallel block.
- **One level.** The criterion spells `tests/acceptance/<n>/<sub>/lane.json`. No test plants a deeper subfolder, a
  subfolder of a `<n>-<suffix>/` suite, or a subfolder whose name holds `redraft` or `oracle` (read on the base).
- **A file both timed and slow.** `jobs/lane.json` names `ac17-budgets.test.ts` in both lists. It's expected in the
  timed block, where `affected.mjs`'s `plan` puts a timed file first.
- **The selection.** `--settled` because #125 is closed, so the main watch's settled list may hold its folders back,
  and `--wide` so a file that reaches a package's process isn't held as WIDE. Neither changes a block.
- **"The lane reason pattern reads"** is read as `lanes.mjs`'s `aloneReasons` taking a reason for the folder from the
  first words of its lane file's `why`, one the alone lint accepts. The entry is the folder,
  `tests/acceptance/125/probe/`, as for every folder alone by its own lane file. `aloneReasons` reads lane files only
  for entries of `alone`, so this test also needs criterion 1's fix for `probe/`.
- **Which reason.** None is asserted: `binary`, `timing` or any `shared: <resource>` passes.

## Twins

`twins.json` names one planted wrong program a criterion, each a `lines.json` laid over the change. Each applies at
the base: its `find` line matches the base file at exactly one place (`scripts/lanes-lists.mjs` line 1098,
`scripts/lanes.mjs` line 269). On the base itself each is a no-op, since the base reads no subfolder lane file.

- **`subfolder-lists-unread`** (criterion 1): `lanes-lists.mjs` reads the `timed` and `slow` lists only of lane files
  at a suite's root or in a redraft or oracle folder, so a subfolder's lane file runs its folder alone but its timed and
  slow files go to the alone block.
- **`subfolder-reason-unread`** (criterion 2): `lanes.mjs`'s `aloneReasons` reads a `why` only from a lane file at a
  suite's root or in a redraft or oracle folder, so `probe/` has no reason, whatever its `why` says.

If the change rewrites one of those lines, the twin no longer applies and needs a blind redraft of its `lines.json`.

## On the base

**The suite has not run.** I asked the throttle for a test grant twice (30 and 25 minutes) and none came, so the base
run, the run on a planted fix and the twin runs are all INCONCLUSIVE for want of a grant. `BASE-FAILURE.txt` says so
and records what I could read without running a test:

- `affected.mjs --list` in this checkout, the command criterion 1's second test runs, puts all 18 files of #125's
  `jobs/`, `checks/` and `probe/` in `parallel vitest`. The test is expected to fail at its `deepEqual`. The planted
  suite runs on the same code, so its first block assertion is expected to fail the same way.
- `scripts/lanes.mjs`'s `aloneReasons['tests/acceptance/125/probe/']` is `undefined` on the base, so criterion 2's test
  is expected to fail at its `assert.match`.
- With a planted fix laid in this worktree and then taken back (`LANE_FILE` reading any one-level subfolder, and
  `probe/lane.json`'s `why` starting `shared: the GPU; `), `lanes.mjs` lists the three folders alone, `ac17-budgets`
  timed, the slow files slow and `probe/`'s reason as `shared: the GPU`. With `subfolder-lists-unread` laid over that,
  no file of the three is timed or slow. With `subfolder-reason-unread`, the three reasons are `undefined`.

Still owed, once a grant comes: the suite on the base, on a fix, and each twin's file with its twin laid over the fix.
