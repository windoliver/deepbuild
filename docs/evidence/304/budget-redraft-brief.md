# Brief the budget redraft job saw (2026-11-30T09:20:47Z), verbatim

You are the blind redraft job for four budget criteria in the repo checked out at <worktree> (detached at base commit 58c845f6b, origin/main). Each criterion's first-draft test keeps its own list of reference Macs with only the two M3s (Mac15,7 and Mac15,12). The design now names four reference Macs (docs/technical-design.md line ~2699, "The reference Macs are four": Mac15,7 M3 Pro 36 GB, Mac15,12 M3 16 GB, Mac17,10 M5 Max 64 GB, Mac18,1 M6 32 GB), and issue #2956 says "Acceptance tests that keep their own copy of the list keep it. A criterion that needs the Mac18,1 to count goes to that test's blind redraft." The only machine in reach is a Mac18,1. You write each criterion's test afresh from its issue, the design and the base. You do not edit or read the first drafts.

## The four criteria, word for word (ID first)
- `#236.d19f1cac` (issue #236): "Budgets, on the reference Mac in the local preflight, compared with the merge base: sandbox setup adds under 300 ms per check"
- `#237.5459ad56` (issue #237): "Budgets, on the reference Mac in the local preflight, compared with the merge base: a lease is granted in under 50 ms"
- `#303.447eb97a` (issue #303): "Budgets, on the reference Mac in the local preflight, compared with the merge base: turning a message into a task adds under 5 ms to the prompt hook"
- `#304.cabba859` (issue #304): "Budgets, on the reference Mac in the local preflight, compared with the merge base: matching every installed entry adds under 2 ms at p95 to the hook path, inside deep-hook's hook overhead budget of 10 ms at p95 on top of process start (#17), and checking one entry's planted call and twin at install runs the check mode twice, each inside that budget"

## Inputs (and only these)
- Issue texts: <scratchpad>/blind/issue-{236,237,303,304}.md
- `docs/technical-design.md`: "Every task carries its own budgets" and "The reference Macs" (around lines 2697-2699), the budget table (Hook overhead row etc.), Dogfooding (disputes go to a blind redraft), Repo guards (comment and wait ratchets).
- Base code: `scripts/benchmark.mjs` (its reference list and `validateBudgets`), `benchmarks/budgets.json` and the benchmark scripts its tasks name, `scripts/perf.mjs`, the packages each budget times (`packages/supervisor`, `packages/leases`, `packages/hub`, `crates/deep-hook`), and each suite's shared files: `tests/acceptance/<n>/helpers.ts`, `world.ts` where present, `README.md` ("How to run" and "The surface under test" sections), `fixtures/`, `tsconfig.json`.
- NOT to be read: any `budgets.test.ts` in tests/acceptance/236, 237, 303, 304, their `BASE-FAILURE.txt`, any other `*.test.ts` in those four folders, git history of those files, GitHub issues/PRs/comments. Don't open them.

## What to write
For each issue n, a new folder `tests/acceptance/<n>-redraft-2956/` holding `budgets.test.ts`, a `tsconfig.json` (copy the shape of the suite's own), and `REDRAFT.md` (the criterion word for word, why redrafted: the design's four reference Macs and #2956, inputs read and not read, the surface, the timing rule you apply and why, the wrong program, gaps). Import the original suite's shared helpers by relative path (`../<n>/helpers.ts`, `../<n>/world.ts`) unchanged where they serve; put anything new in the redraft folder. Don't edit any existing file.

Rules for each test:
- It counts a timing only on a run whose fingerprint is one of the design's four reference Macs (model, chip and memory all matching one row), on mains power, Low Power Mode off, thermal state nominal, per the design. Anywhere else, the timing is measured and printed and the test is skipped as INCONCLUSIVE with the reading, never passed. Follow the design for whether load gates a reading; say what you decided and why in REDRAFT.md.
- The timing rule is the design's: five runs after warm-up; PASS when all five are within the limit; FAIL when all five are over it by more than the margin (larger of 5% and the five runs' spread); otherwise INCONCLUSIVE with all five attached.
- "Compared with the merge base": the perf lane's comparison (benchmark.mjs, budgets.json: a task for the budget, valid against the merge base's budgets via `validateBudgets`), and where the criterion's number is an addition ("adds under ..."), measure against a build of the merge base (`git merge-base HEAD origin/main`) as the design says. Read the base to see whether budgets.json already has a task for each; test what the criterion asks.
- Every test name and failure message starts with its criterion ID literal. Write no other criterion ID literal.
- A wrong program each test fails on (e.g. a planted slow path the implementer can select, or a twin); name it and its expected failure in REDRAFT.md. If a timing test can only be shown failing by a plant that doesn't exist on the base, say so plainly.
- Zero comment lines in each new file (only `// deadline: <why>` markers on timers that bound waits), no home-folder path or key-shaped string, tests wait for events not time.
- If the suite needs `lane.json` to run alone (timing), add `tests/acceptance/<n>-redraft-2956/lane.json` = `{ "alone": true, "why": "timing: ..." }` (the `why` must start with `timing`).

## Running
No test slot on this Mac: do NOT run vitest, cargo, npm ci, or any build or benchmark. Read-only commands only (grep, reading files, `git show 58c845f6b:<path>`). `git status --short` at the end must list only your four new folders.

## Report
End with: files written per issue, what each test asserts and on which surface, the reference-Mac rule and load decision, each wrong program and expected failure, and assumptions/gaps. Do not commit.
