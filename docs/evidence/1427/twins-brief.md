# The brief the twins job saw

The job that wrote `tests/acceptance/1427-redraft-panel/twins.json` and `twins/*/lines.json` was a background subagent of the
session finishing PR 3028, briefed blind: the folder, the lane rules and an example redraft's twins, and nothing of the
dispute or of the PR's fix. Its worktree sat at f0e2baa42, the PR's head, since a twin's `find` lines must match the files
as the change holds them. Both are deviations from a separate session at the merge base, accepted by the merger. The three
messages it was given follow, as sent (the scratch path shortened).

## 1. The brief

You are the blind job that owns the acceptance folder `tests/acceptance/1427-redraft-panel/` in the deepbuild repo. Work
only in the git worktree at `<scratchpad>/bt1427` (detached at f0e2baa42). Use /usr/bin/git (a hook mangles plain `git` in
compound commands) and Node 24.

Goal: add the planted wrong programs ("twins") that this folder's tagged tests are proven against, so the proof's before
lane can prove each test. Write nothing else.

Why: the folder's tests (ac1-journeys, ac2-reader, ac3-reduced, ac5-repeat, ac6-pacing; scope-recording too if it carries a
#1427.<sha8> tag) carry #1427 criterion IDs (#1427.<sha8> in their titles). They pass on the merge base, because #1427's
motion check has already shipped. The before lane (`scripts/proof-runs.mjs`, function `wrongProgram` and `before`) proves a
passing test only if it failed at its assertion on the merge base, or on a planted twin named for its criterion. With no
twins.json, all 33 tagged tests read "passed on the merge base".

Read first: AGENTS.md; docs/technical-design.md, section "Wrong programs"; the folder's README.md and tests; how twins are
declared and laid (`scripts/proof-runs.mjs`, `scripts/twins-lint.mjs`); an example redraft with twins
(tests/acceptance/1156-redraft-1813/twins.json and its twins/*/lines.json); and the program under test,
crates/deep-replica/src/drive/motion.rs and what it calls, and the deep-drive binary.

Do NOT edit any existing file in the folder (tests, helpers, fixtures, README, lane.json). Do not edit sources outside the
folder.

What to add: `tests/acceptance/1427-redraft-panel/twins.json` mapping each criterion ID the folder's tests carry to the
twin names that prove it, and one `twins/<name>/lines.json` per twin with line edits (`{"<path>": [{"find": [...],
"wrong": [...]}]}`), every `find` matching exactly one place in the file as this commit holds it. No whole-file twins.

Every tagged test must fail AT ITS ASSERTION on at least one twin of its criterion (examples: a twin that never reports
pop_in; one that reports pop_in even for a fade, so the "twins that pass give nothing" tests fail; one that ignores the
reader line; one that ignores reduced motion; one whose findings depend on element order for AC5; one that prints a pacing
PASS for AC6). Keep each twin small and plausible: a real mistake a person could make in that code.

Verify on this Mac before committing: `node scripts/twins-lint.mjs` passes; for each twin, lay its lines, build deep-drive
through `node scripts/throttle.mjs build --`, run its criterion's files, and confirm each of that criterion's tests fails
at an assertion, not by a crash or build error; then restore the sources and confirm the suite passes 41/41 unchanged.
Record a short table (twin → tests it fails) in the commit message. Cargo only through throttle.mjs; stop your own
processes by PID only; stop and report if free disk is under 60 GB.

Commit once, do not push, run `node scripts/proof.mjs guard`, and report the commit, the table, any test it could not make
fail and why, the guard line, and the free disk.

## 2. Hold

Don't start any cargo build, npm ci or vitest run until "GO verify": the Mac's test runs go one at a time through a run
coordinator. Until then, read and write the twins and run `node scripts/twins-lint.mjs`; when they are drafted, send the
twin list and wait.

## 3. Added rules

1. Add only tests/acceptance/1427-redraft-panel/twins.json and twins/<name>/lines.json. Edit no test, helper, fixture,
   lane.json, tag or source file.
2. Each tagged test must fail at its assertion, for the reason its criterion names. A twin that fails by not compiling, by
   crashing or by timing out proves nothing.
3. Twins are find/wrong line edits only, never whole-file replacements. Added files carry 0 comments. Don't run cargo fmt
   over anything.
4. If no honest twin can make some test fail, name that test and its criterion in the report. Don't weaken, move or skip
   it.
