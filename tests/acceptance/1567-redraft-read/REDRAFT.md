# #1567 read.test.ts and reserve.test.ts blind redraft: a run is over when its readings are recorded

## What was disputed

Two frozen files judge a read run over at the same moment, and a right program can fail both for it.
`read.test.ts` (AC1, AC2, AC4, AC6) is below. `reserve.test.ts` (AC5) is the same dispute, raised later by the
coordinator: after `reportWindow(st.hub, 5)` its `scene()` sets `ranAfter` with `readAfterTen` and reads
`learnedAfter` straight away, so a right program can fail its positive test with "the read that ran once the window
opened left the repo's page without the `PORT=4100` claim", the reading's findings not yet on the page.

### read.test.ts

The frozen `tests/acceptance/1567/read.test.ts` judges the first automatic read over, and takes its snapshot
(`afterFirst`: the wiki's claims and the repo page's text), as soon as `job.list` shows every job ended
(`readAfterTen`, then `jobsSettled`). The same moment feeds `firstReports` (the fake agent's reports, from
`job.output`) and, through the scene, the events AC6 reads. On the base, a reading's runner job ends before the
reading does: `openReading`'s `run` (`packages/reading/src/index.ts`) waits for the job with `runner.wait`, then reads
its output, checks each quote at its handle, hands the findings to `wiki.learn`, appends a `reading.dropped` for each
drop, and appends `reading.finished` last, its `runs` naming the job. So `job.list` reads `finished`
(`packages/runner/src/types.ts`'s `JobState`; `hub-control.ts`'s `job.list` is `runner.list()`) while the hub is still
installing that job's findings. A right program can then fail AC4's positive test with "the second run added the
claim <page> <text>", naming the first run's own claims (reported: `api` needs `PORT=4100` to start, and the
`STAGING_FAST=1` claim), because `afterFirst` was taken before they reached the wiki. The second run after `wiki.build`
was judged over the same way (`jobsSettled`).

## What changed

One thing: when a read run is judged over, for read.test.ts's two runs and reserve.test.ts's run once the window
opens.

- **The first run** is over once a read job has started since the ten sessions began to end (as the frozen
  `readAfterTen` asks) and every read job started since then has a `reading.finished` in the record whose `runs` names
  it (`readAfterTenRecorded`, `readingsRecorded`). The check must hold on two probes `RECHECK_MS` (2 s) apart, since the
  base reads a build's batches one job after another, each submitted once the previous reading has ended, so a moment
  with every started job's reading recorded can come between two batches. The bound is the frozen `READ_BOUND_MS`, and
  `ran` is false when no job starts or the readings aren't all recorded within it, as the frozen file's `ran` was
  false when no job started or the jobs didn't settle.
- **The second run** (setup's `wiki.build`) is over when every read job started since `beforeSecond` has its
  `reading.finished`, by the same check (`readingsRecorded`), in place of `jobsSettled`. When no job starts, as a right
  program's second run should, it is over at once.
- **reserve.test.ts's run once the window opens** is judged over by `readAfterTenRecorded` in place of
  `readAfterTen`, with the same set of jobs to leave out (those from before the sessions ended and those started
  inside the reserve). A job that waited inside the reserve isn't in that set, so its `reading.finished` is waited for.
  The checks inside the reserve (`startedInside`, `waiting`, `learnedInside` and `finishedInside`, after `WATCH_MS`)
  are unchanged.

The two helpers (and the probe they share) live in `readings.ts`, the redraft's one addition to the frozen helpers, since both files call them.

Why `reading.finished`: the issue says the job hands back candidates "through the wiki's existing learn path", and on
the base that path is `openReading`'s `run`, whose last act is `reading.finished`, after `wiki.learn` has written and
after every `reading.dropped`. It is the record's own mark that a reading has ended, it names the job it read with
(`runs`), and the frozen suite already treats it as the reading's surface (its README reads "starts" as including a
`reading.finished`, and "dropped with its reason" as `reading.dropped`). The design names no other end: "Reading by
reference" says findings are checked "before writing anything", and the learned layer says each source keeps a read
position, but neither names a mark that a run is over. A read position (the base's `wiki.read` events in
`packages/hub/src/wiki-build.ts`) is written after `reading.finished`, by the build that ran the reading; the redraft
doesn't wait on it, since its event kind is the base's build, not a surface the issue or design names for the
automatic read. On the base a session stays in the build's `reading` set until its position is written, so a build
started in that gap doesn't read it again.

## What didn't change

The criteria and their tags (`tagOf` with the issue's exact text), the scenes, the fake agent and its settings, the
plants (`gates-by-word-list`, `rereads-all`, `job-writes-wiki`), every problem function (`learnedProblems`,
`receivedProblems`, `rereadProblems`, `checkedProblems`), every assertion and message, the tests and their titles and
timeouts, and the per-plant scene cache; in `reserve.test.ts` likewise its criterion tag, scene, plant
(`starts-inside-reserve`), `reserveProblems`, assertions, messages and titles. `read.test.ts` here is the frozen file
with its import moved to `../1567/helpers.ts` (dropping `readAfterTen` and `jobsSettled`), `readings.ts` imported,
and its two boundary lines changed; `reserve.test.ts` is the frozen file with its import moved (dropping
`readAfterTen`), `readings.ts` imported, and its one boundary line changed. Nothing under `tests/acceptance/1567/`
was edited.

## What I read

- Issue #1567 (`gh issue view 1567 --repo windoliver/deepbuild`): its statement, Scope, the 11 criteria and Proof. No
  comment beyond what `gh issue view` prints, and no pull request.
- `node scripts/design-section.mjs --issue 1567`: Reading by reference in full; The learned layer, each line's first
  1,500 characters; the wiki row of First-party extensions that ship on by default, as far as a search for "read
  position" printed it; the whole output searched for `reading.finished`, `reading.dropped`, `wiki.read`, "read
  position" and `job.list`, which found only the wiki row's "each source keeps a read position".
- `AGENTS.md`.
- The frozen `tests/acceptance/1567/` in full: README.md, BASE-FAILURE.txt (its summary and the read.test.ts part),
  lane.json, tsconfig.json, helpers.ts, read.test.ts, reserve.test.ts and fixtures/fake-reader.pl. Not read:
  propose.test.ts, doctor.test.ts, budgets.test.ts, brief.live.test.ts.
- For form: `tests/acceptance/1676-redraft-defaults/REDRAFT.md` and `tests/acceptance/1328-redraft-3922/` (lane.json,
  tsconfig.json and the first lines of dispute.test.ts, for how it imports its original's helpers).
- At the base `7d807c634` (the merge base `6f374693a` plus the frozen suite): `packages/reading/src/index.ts` lines
  230-350 (`install` and `run`: `runner.wait`, `wiki.learn`, `reading.dropped`, `reading.finished` and its `runs`),
  `packages/runner/src/types.ts`'s `JobState` and the state lines of `runner.ts` a `grep` printed,
  `packages/hub/src/hub-control.ts`'s `job.list` and `job.output` lines, and `packages/hub/src/wiki-build.ts` lines
  100-135 (`positions`, `advance`) and 420-539 (the build's read: batches, `reading` set, `advance` after a finished
  job) with its `JOB` constant.
- Nothing of #1567's implementation, no other commit, branch or worktree.

## Run

```sh
npm ci && npm run build --workspaces
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -q -p deep-hook
node node_modules/vitest/vitest.mjs run tests/acceptance/1567-redraft-read/<file>.test.ts --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1567-redraft-read/tsconfig.json
```

`lane.json` runs the folder alone and lists both files as slow, for the frozen suite's reason. The base runs are in
`BASE-FAILURE.txt`. The type-check reports five errors, all in `packages/adapters` and `packages/asks`, none in a
test file; the frozen suite's `tsconfig.json` reports the same five on the base.
