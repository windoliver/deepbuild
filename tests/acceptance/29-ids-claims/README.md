# #29: a claim per open ask touched (claims group)

Blind acceptance tests for one of #29's criteria, written from the issue, the design and the base commit only.

- **Base:** `c48d119468004d08eaaf6735a57409d79c4c85b2`.
- **Read:** the issue's text as saved for this job (Scope, Fields, Acceptance criteria); `AGENTS.md`;
  `docs/technical-design.md`, Claim (Fields) and An agent says it's done (Every stop is judged, Slow runs start when the
  turn ends); `tests/acceptance/1832/README.md` (the twin line form) and `tests/acceptance/28-ids-runs/` (folder
  shape). As harness only: `tests/acceptance/29/h-d.ts`, `helpers.ts`, `h-a.ts`, `h-c.ts`, `fixtures/agent.mjs`. Product
  code, to find the surface and the lines the twins replace: `packages/gate/src/claims.ts`, `index.ts`, `README.md`;
  `packages/hub/src/stop-rule.ts`, `core.ts` (the hook drafts and the stop's claim), `ask-tasks.ts` (`claim`, `judge`,
  `claimEarly`), `stop-judging.ts` (`judging`, `claimed`, `turnTaskOf`, `openedPr`), `mcp-operations.ts` (`claim`,
  `claimDefaults`), `mcp.ts` (`runMcp`), `tools.ts` (`deep_claim`), `server.ts` and `hookmap.ts` (the `gh pr create`
  paths), `named.ts`, `crates/deep-hook/default-rules.json` (`pr-needs-ask`). No other suite's tests, PR, branch, issue
  comment or git log message was read.
- **Run with** the suite's usual setup (`target/debug/deep-hook` and `packages/cli/dist/main.js` built, as h-d.ts
  needs): `npx vitest run tests/acceptance/29-ids-claims`. Nothing was run on the drafting machine.

## The surface under test

The hub's own flow, end to end: `deep hub run` as a process (h-d.ts `startHub`, with the test drafts handed through
`DEEP_HUB_TEST_DRAFTS`), a Claude Code session played through the real `deep-hook` binary (this folder's `hub.ts`
`Session`), `deep_claim` called through the session's own `deep mcp` process (a child of the session's Claude Code
process, as a real stdio MCP server is, so the hub binds it to the session), and the record read back through the hub's
socket (`events.read`). A claim is a `claim.made` event of the session; the tests count them by `data.task_ref` over a
turn, after the record has been quiet of new claims for 3 s.

Production callers: a stop's claim is made in `packages/hub/src/core.ts` (the stop rule `stopRule`, which calls
`@deepbuild/gate`'s `claimsFor` in `packages/hub/src/stop-rule.ts`, then `AskTasks.claim` in `ask-tasks.ts`, one
`judge` per task); `deep_claim` is `McpOperations.claim` in `mcp-operations.ts`; `gh pr create` reaches the hub as a
Bash call (`hookmap.ts` reads its PR URL, `stop-judging.ts` `openedPr` records it) and its turn's stop claims.

This folder has its own `fixtures/agent.mjs` (h-d.ts's agent with a `cmd` field) because h-d.ts's agent fixture starts
only deep-hook, and the hub binds a `deep mcp` to a session only when its parent is that session's Claude Code process.

## Criteria

| Criterion | Tests (`it`) | Twins and what each breaks |
|---|---|---|
| `#29.f6b33c54` each claim source creates exactly one claim per open ask it touched | `claims.test.ts`: (1) one open ask, a stop with work: exactly one claim on it, at HEAD, none on anything else; (2) two open asks both touched by the turn: exactly one each; (3) two open asks, the turn touches only the second: one on it, none on the first; (4) a stop with no work since its turn began (a peer-started turn, last message "Done: … finished and complete"): no claim; (5) an answer (a typed question, a Read, a stop): no claim; (6) `deep_claim` naming the ask: exactly one claim, the one it answers, and the turn's stop with no work since adds none; (7) a turn that commits and runs `gh pr create`: exactly one claim on its ask, at the PR's commit | `two-per-ask`: `AskTasks.claim` judges each task twice, two claims per ask (fails 1, 2, 3, 6, 7); `no-claim-on-work`: the stop rule reads no turn as work (fails 1, 2, 7); `turn-task-only`: a stop claims only the turn's own task (fails 2); `claims-without-work`: the stop rule reads every stop past startup as work (fails 4); `claims-on-words`: a stop whose last message says done/finished/complete is read as work (fails 4); `claims-on-answers`: nothing is an answer (fails 5); `deep-claim-twice`: `deep_claim` appends two `claim.made` (fails 6) |

Each twin is one line edit (`twins/<name>/lines.json`); every `find` was checked to occur exactly once at the base with
`node -e`. Every test is meant to fail at an assertion on at least one twin under the id; tests 1 to 5 build turn 1 the
same way, and its own assertion (one claim on the first ask) is not what a twin is aimed at, except `no-claim-on-work`
and `two-per-ask`, which fail there first for tests 2 to 5 (still an assertion, naming the turn).

## Readings where the criterion leaves a choice

- **"Touched".** An open ask is touched by a turn when the turn's prompt opened it, or the turn edited a file its
  definition names as a deliverable. Test 3's turn does neither for the first ask (its prompt opened the second ask, and
  it edited only `src/users.ts`, the second's deliverable), so the issue's "per open ask it touched" gives no claim on
  the first. The design's "Every stop is judged … against the definitions of the session's open tasks" can be read as
  claiming every open task; the issue's Fields ("for each open ask-task it touched") and the design's sequence diagram
  ("a claim for each open task the turn touched") are kept here.
- **A claim made inside a turn.** The Scope says "a claim made inside a turn waits for that turn's stop", and the hub's
  own comment in `ask-tasks.ts` says a claim that stands for the turn "is judged as itself, never claimed anew". So
  "exactly one claim per open ask" is read per turn: `deep_claim` makes one, and its turn's stop with no work since makes
  none beside it (test 6); `gh pr create` and its turn's stop make one between them (test 7). A turn that changes code
  after its `deep_claim` is a new snapshot, and its stop claiming anew is not tested here.
- **No-work stop.** Tested on a turn another session's message began, so the answer rule cannot be what excludes it.

## Round 2 (Spark reading i29s)

- Tests 2 to 5 read `.ref` of turn 1's task while `firstTurn` answered a string (a test fault: the assertion compared
  `undefined`); `firstTurn` now answers `{ ref }`.
- Test 7 was BLOCKED in setup: the Closes rule (#322) cannot read `gh pr create --fill` on a repository whose commit is on
  the base branch itself. The call is now `gh pr create --title … --body …`, whose body the rule reads from the line; the
  expected value (one claim on the ask, at the PR's commit) is unchanged.
- Test 6 failed at its own assertion with two `claim.made` on the ask, the gap predicted below; left as it is.

## Round 3 (Spark reading i29u)

- Test 3 failed at its own assertion: the stop claimed the untouched first ask (`attempt` 2 on `#0`). Test 6 failed at
  its own assertion: two `claim.made` on the ask. Both are the product gaps below, left failing.
- The comment and wait ratchets: the code files carry no comments now (what they said is here). `hub.ts` and
  `fixtures/agent.mjs` follow h-d.ts's `Session` and `tests/acceptance/29/fixtures/agent.mjs` (same repo, same license).
  The polls wait on the record, each a `while` bounded by a clock with its `// deadline:` marker: `lockedTask` until the
  task's definition locks (90 s, then BLOCKED), and `claimsSince` until no new `claim.made` has landed for 3 s (30 s
  cap). The 3 s window stays: the stop isn't held in this world (no approved done.yaml, no `DEEP_HUB_TEST_SORTER`), so
  the hub makes a stop's claims after its reply, and "no second claim" has no event to wait for. This folder doesn't set
  `DEEP_HUB_TEST_SORTER`: the stop's reply is not what the criterion reads, only the claims made.
- Twins `claims-on-words` and `turn-task-only` keep `plantedStatusClaim` and `standsInWorkspace` in use, for
  `noUnusedLocals`.

## Expected on the base (product gaps, reported, not hidden)

Read from the code, not run:

- Test 3 is expected to fail on the base: `AskTasks.claim` makes a claim on every open task of the thread with a locked
  definition (`lockedIn`), skipping another task only when it is a workspace task whose PASS stands; nothing reads
  whether the turn touched it. `@deepbuild/gate`'s `claimsFor` has a `touched` flag, but the hub calls it with a single
  stand-in ask (`{ task_ref: 'turn', touched: true }`) only to decide whether the stop is a claim at all.
- Test 6 is expected to fail on the base: the stop after `deep_claim` still runs the stop rule (the `deep_claim` call
  counts as work), and `AskTasks.claim` calls `judge` with no existing claim for every locked task, appending a second
  `claim.made` on the ask; the `standing` claim is passed only to the unlocked-definition path (`claimEarly`).
- `gh pr create` makes no claim of its own at the call: its turn's stop does. Test 7 counts the turn, so it holds either
  way.

## Not proven here

- Codex, Cursor or paseo sessions, and a claim with no stop DeepBuild answers (a PR from an agent with no adapter).
- A stop right after startup, resume or `/clear` (the "no work since the turn began" rule is tested on a peer turn only).
- That the claim's checks, validity gate or verdict are right: only how many claims each source makes, on which ask
  and at which commit.
- `node node_modules/typescript/bin/tsc` was not run: the worktree has no `node_modules`.
