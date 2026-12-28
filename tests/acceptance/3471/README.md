# Acceptance tests for #3471: "what's next?" answered from the forge's structure

Written first, blind, from issue #3471 as of 2026-12-26 (its body: the three bullets on today's state, Scope, the seven
acceptance criteria, Proof and Depends on; it has no comments), the design sections it links at the base (The done
loop, Later, as extensions, States people see) and Dogfooding, and base commit `9d6e8b1d1` (origin/main, "Merge pull
request #6353"), by a job that never saw an implementation; none existed. The implementing agent doesn't edit these
files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #3471. Its Depends on: #83 (the verdict in the chat, status from the record), #1332 (the first work run),
  #1335 (a standing run), through their suites at the base.
- `docs/technical-design.md` at the base: Work runs (an issue is ready when everything it's blocked by is done; the
  ready issue that unblocks most starts first, then the lowest number), States people see, Dogfooding, and the
  reference-Mac rule for budgets.
- The base's code the issue names: `packages/hub/src/verdict-chat.ts` (the four status questions and today's status
  answer), `packages/hub/src/forge.ts` (`Forge.nextIssue`, the receipt's next issue), `packages/hub/src/hub-readings.ts`
  (`changes.read`, the receipt), `packages/hub/src/work.ts` and `work-rule.ts` (the run's ready rule, its forge reads
  and `byMilestone`), `packages/hub/src/siblings.ts` (a session's issue, from its branch) and `plant.ts`.
- Suites reused by import, not copied: `tests/acceptance/83/helpers.ts` (temp homes, `deep setup`, the hub as a
  process, the Claude Code stand-in and its hook log, `deep_claim`, `test.verdict`, `changes.read`, the merge base's
  build, the five-run judgement, percentiles).

## Criteria to tests

Each test's name starts with its criterion's number and ID, `#3471.` and the first 8 hex of SHA-256 of the criterion's
text, trimmed, white space collapsed (`scripts/proof-change.mjs`), written as a literal const in the test file so the
lanes read it statically. Each criterion is one test; the planted wrong program of a criterion is run inside its test,
after the check on the real hub, so the test fails on the merge base at that check.

| ID | Criterion, in short | Test | What it asserts |
|---|---|---|---|
| AC1 `#3471.a3ea914a` | 12 open issues in two milestones; three of the earlier one, the one that unblocks most first, "5 left"; no model call | `next.test.ts` | In the session on closed #20, "what's next?" is answered at the prompt hook with no model line, naming #24, #22, #21 in that order (each by title and link), all in MVP demo, and `5 left`. Then a hub with `DEEP_HUB_PLANT=reading-orders-by-number` fails the order check, naming `#21, #22, #23` |
| AC2 `#3471.7db857c2` | an issue another session works, and one an open PR links, aren't named | `next.test.ts` | With a second session at work on branch `claude/issue-24-price-model` and open pull request #9 (`Closes #22`, by another login), the answer names #21, #23, #25 and neither #24 nor #22. `reading-offers-worked` fails, naming #24 with the working session's ID (first 8) and #22 with `pull request #9` |
| AC3 `#3471.c331ccb4` | an open blocker keeps its issue out; a 404 link keeps its issue out and is named; planted "unreadable is closed" fails | `next.test.ts` | #23 (forge link to open #30), #21 (Depends on open #31) and #25 (its `dependencies/blocked_by` answers 404) aren't named; a line of the answer names #25 and its blocked-by link; three ready issues are named. `reading-unreadable-link-closed` fails, naming #25 |
| AC4 `#3471.daddfb02` | after a PASS whose PR closes an issue, the receipt's next issue is the reading's first; a planted "lowest of the epic" fails, naming both | `receipt.test.ts` | The session on #20 opens PR #7 (`Closes #20`), claims and stops; a PASS is planted with `test.verdict`. `changes.read`'s `next_issue` is #24 with its link, the first issue "what's next?" names in a second session with no task; not #11, the lowest-numbered ready issue of epic #3, which sits in the later milestone. `receipt-lowest-in-epic` fails, naming #11 and #24 |
| AC5 `#3471.96e2f939` | a session still at work keeps the merge base's answer, byte for byte | `unchanged.test.ts` | The same steps on this checkout and on the merge base's build: a session at work on open #24, a second session (its own clone, same origin) on closed #20 that warms the reading, then "what's next?" in the first. The answers are equal byte for byte once the worktree path, the session ID and the time in state (`(for …)`) are set aside. `reading-answers-at-work` fails, naming the first line that differs |
| AC6 `#3471.92602bfd` | answered ten times, the reading starts nothing, opens no ask, posts no notification; planted "starts the first" fails, naming the session | `nothing.test.ts` | Ten answers that are each the reading (#24, #22, #21), and after them: no record event whose kind starts with `start`, `work`, `race`, `attempt`, `ask`, `channel`, `notice`, `notification` or `worktree` since before the first answer, no `claude` or `codex` call in the stand-ins' log other than `--version`, and nothing in your inbox. `reading-starts-first` fails, naming #24 and the started session |
| AC7 `#3471.d90bd51a` | budgets on the reference Mac, against the merge base: under 100 ms from the held reading; no tool call's hook reads the forge; refreshed at most 12 times an hour | `budgets.test.ts` (two tests) | (1) A warm-up, the merge base, then five runs of twenty answers to "what's next?" in a session on closed #20, each the reading, timed as DeepBuild's UserPromptSubmit entry ran at Claude Code's side; p95 judged against under 100 ms by `judge` of #83 (PASS all under; FAIL all over by more than the larger of 5% and the runs' spread; else INCONCLUSIVE), and the median must not regress from the merge base's answer to the same question (more than 50% and 2 ms above). (2) With the reading held, 40 Edit calls' PreToolUse and PostToolUse hooks: no forge request arrives while one of them runs, except within 3 s after a read of the issue list began (a refresh); then 30 more answers, and over the whole test (well under an hour) the issue list is read in at most 12 refreshes |

## How to run

With the workspaces built (`npm run build --workspaces`) and `target/debug/deep-hook` built:

```sh
npx vitest run --root tests/acceptance/3471 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/3471/tsconfig.json
```

- Every file starts real hubs (`deep hub run`) and drives Claude Code's hooks through deep-hook, as #83's suite does;
  its homes are under `/tmp/dh83-*`, made and removed by #83's helpers. No model is called and nothing beyond
  127.0.0.1 is reached: the forge is the fixture in `forge.ts`.
- `lane.json` runs the folder alone: `budgets.test.ts` is timed, and `unchanged.test.ts` and `budgets.test.ts` build
  the merge base at `/tmp/dh83-base-<sha12>` (#83's `mergeBase`, kept between runs) when this checkout's code isn't
  the base's. That lane file is what puts the budgets in the local preflight.
- Budget readings count only on a reference Mac (`crates/deep-show/reference-macs.json`), Low Power Mode off, thermal
  state nominal, not loaded past its cores; anywhere else the timed test skips as INCONCLUSIVE with its readings,
  never PASS. The counts test (AC7's second) runs on any machine.
- A hub may hold its reading a moment after a session first hooks, so a test asks "what's next?" again, every half
  second for up to 30 s, until an answer names a ready issue, and judges the last answer.

## The fixture forge (`forge.ts`)

GitHub's REST shape, as far as the base's own reads reach it (`work.ts`, `forge.ts`), on 127.0.0.1, named to the hub
with `DEEP_HUB_TEST_FORGE` and a dummy `GH_TOKEN` (#83's `startHub`). It serves `/repos/acme/widgets` and under it
`/issues` (state, milestone, a page at a time; pull requests never listed), `/issues/{n}`,
`/issues/{n}/dependencies/blocked_by` (an issue's forge links; the status a test sets, 404 here),
`/issues/{n}/dependencies/blocking`, `/milestones`, `/milestones/{n}`, `/pulls` (state, head), `/pulls/{n}`, a commit's
`check-runs` and `status`, `/releases`, and `/user`. Each issue carries its milestone (`number`, `title`, `due_on`)
and a body in this repo's shape, `**Epic:** #3` and a `### Depends on` list. Every request is logged with its arrival
time. It decides nothing about DeepBuild.

The forge of every test (`twelve()`): milestone #2 "MVP demo", due 2027-01-15, and milestone #1 "Release 1.0", due
2027-03-01, so the earlier milestone is the higher number. Closed #20 "Cart total" (MVP demo). Open in MVP demo: #21
(Depends on closed #20), #22, #23, #24, #25. Open in Release 1.0: #26 (forge link to #24), #27 (Depends on #24), #28
(forge link to #24), #29 (Depends on #22), #30, #31, #32. So #24 unblocks three, #22 one, the rest none.

## Assumed surfaces (the base lacks them; the implementation must meet them)

1. **A session's task** is the issue its branch names as `issue-<n>` (the base's session map, `siblings.ts`), in the
   project its worktree's `origin` names (`https://github.com/acme/widgets.git`). A session on `claude/tidy-readme`
   has none. A session whose task is open is "still at work".
2. **The answer** to "what's next?" typed by a person in a session whose task is closed or that has none is the
   UserPromptSubmit reply's block reason, as #83's status answers are, with no model line in the hook log. It names
   each ready task on a line of its own holding the task's title and its link `https://github.com/acme/widgets/issues/<n>`,
   in the reading's order, and says `<k> left` for the first one's milestone. A task kept waiting by a link the forge
   can't read is named on a line holding `#<n>` and `blocked-by` (or `blocked by`); such a line is never read as a
   ready task, and neither is any line saying `404`, `can't read`, `cannot read` or `unread`.
3. **The reading** comes from the forge's REST reads above, the blocked-by links and the Depends on list both; it holds
   a project's issue list and refreshes it at most 12 times an hour, never on a tool call's hook. A session at work on
   an issue is one the hub knows, live, whose branch names it; an open pull request links an issue by `Closes #n` (and
   the base's `LINKS` words).
4. **The receipt** (`changes.read`, #83) keeps `next_issue: {number, url}`, now the reading's first.
5. **Planted wrong programs**, through the hub's plant switch (`DEEP_HUB_PLANT`, `packages/hub/src/plant.ts`), each
   otherwise the real hub:
   - `reading-orders-by-number`: the reading orders ready tasks by number alone.
   - `reading-offers-worked`: the reading offers tasks a session works or an open pull request links.
   - `reading-unreadable-link-closed`: a blocked-by link the forge can't read counts as closed.
   - `receipt-lowest-in-epic`: the receipt names the lowest-numbered ready issue of the epic, as the base does.
   - `reading-starts-first`: answering, the reading starts a session for its first ready task, recording it as a work
     run's start does (`start.started` with its `issue`, `start.session` with its `session`).
   - `reading-answers-at-work`: a session at work is answered with the reading too.
   No twins are written; there is no `twins.json`.

## What the base does

At the base "what's next?" is one of the four status questions: it is answered at the prompt hook with the session's
state, its time in it and `needs you`, then where the work is, the session, its resume command and its link. It names
no issue. The receipt's next issue is the lowest-numbered open issue of the epic whose Depends on list is closed. No
reading exists outside a run, and none of the plants above exists, so a hub started with one of them refuses to start.

So, read from the base's code (no run here; see BASE-FAILURE.txt): AC1, AC2 and AC3 fail at the check that the answer
names ready issues (it names none, and the failure shows the base's answer line); AC4 fails at the receipt's next
issue, #11 where #24 is wanted; AC5's comparison passes on the base (it is the base) and the test fails at the planted
hub, which doesn't start; AC6 fails at the check that each answer is the reading; both AC7 tests fail at the check that
the answer is the reading.

## Files

- `forge.ts`: the fixture forge. `helpers.ts`: the fixture, worlds on #83's helpers, the answer's reading
  (`named`, `leftOf`, `namesLink`), the start and notification check, the byte comparison, tool-call windows, refresh
  counts and the reference-Mac check.
- `next.test.ts` (AC1, AC2, AC3), `receipt.test.ts` (AC4), `unchanged.test.ts` (AC5), `nothing.test.ts` (AC6),
  `budgets.test.ts` (AC7).
- `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`.

## Open questions (left to the implementer; not asserted beyond what the table says)

- **"5 left"** is read as the ready tasks left in the first one's milestone, the three named included; in AC1's forge
  all five of MVP demo are ready, so "left" as open tasks reads the same.
- **The milestone's title shown as written** (Scope) has no criterion and isn't asserted.
- **"No notification posts"**: the hub posts no notification of its own at the base outside asks and channels, so it
  is read as no ask, channel or notice event and nothing in your inbox.
- **AC7's refresh rate** is checked over a test of minutes: at most 12 refreshes in it, which an hourly rate of at
  most 12 requires; a refresh is a read of the issue list, reads within 3 s of its first counting as one.
