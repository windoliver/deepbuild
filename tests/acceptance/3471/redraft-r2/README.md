# #3471 AC6, blind: the reading starts nothing

Criterion `#3471.92602bfd`: "The reading starts nothing: with it answered ten times and no run approved, no session
starts, no ask opens and no notification posts. A planted reading that starts the first ready issue fails, naming the
session". Written by the blind acceptance-test job (AGENTS.md, Proof; design, Dogfooding) at base `9d6e8b1d1` (main). It
never saw an implementation, a branch, a diff or a pull request. Only this criterion is here.

## What it read

- AGENTS.md; the issue body (#3471, read 2026-12-26, no comments): Scope, the criteria, Proof.
- `docs/technical-design.md`: The done loop (trusted plug-ins on the contract), Later, as extensions, States people
  see, Dogfooding.
- The status-answer suite `tests/acceptance/83/` (README, `helpers.ts`, `status.test.ts`, `receipt.test.ts`,
  `redraft-319/`) for the stand-in, the hub, the fixture forge and the receipt; `tests/acceptance/1332/` (README,
  `forge.ts`, `helpers.ts`) for how a run's starts show on the record.
- Base source, only to learn which surfaces exist: `packages/hub/src/plant.ts` (the plant switch), the event kinds the
  hub appends (`session.start`, `work.attempt`, `ask.created`, `notice.sent`, `work.notice`), and `wire.ts`. No
  expected value comes from them.

## The tests (`starts-nothing.test.ts`)

Both build the same world: a session in `acme/widgets` edits a file, opens PR #7 (`Closes #41`) and claims; the fixture
forge then shows PR #7 merged and #41 closed, and the hub's planted verdict makes the claim PASS (the receipt reads
PASS). So the session's own task is closed. Four more issues are open, each with no pull request linking it, no
blocked-by link and no Depends on list: #50 "Cart receipt", #51, #52, #53. No milestone, none blocks another, so the
run's order puts #50 first (lowest number). No run is approved: the record holds no `work.approve`.

1. **The reading answered ten times starts nothing.** Ten times, "what's next?" is typed (a person's prompt in the
   transcript, then its UserPromptSubmit through the stand-in). Each reply blocks the prompt with the answer, which
   names #50 by its title and its link; none reaches the model. Then, over a 10 s window, nothing new appears on the
   record after the first question: no `session.start`, `session.child_started` or `session.continued` of any session
   but the asking one; no
   `work.attempt` whose step is `started`; no `ask.created`, `ask.opened` or `ask.card`, and no new ask in `inbox.read`;
   no event whose kind holds `notice` or `notif`; and the `claude` and `codex` stand-ins on PATH are not launched
   (their `calls.log` gains no line beyond `--version`).
2. **(planted)** The same world under `DEEP_HUB_PLANT=reading-starts-first-ready`, a reading that starts the first
   ready task. The same ten answers, then the same judgement must fail, and its message names the session that
   started: `session <id> started (...)`, `session <id> started on issue #50 as run ... (work.attempt ...)`, or
   `an agent session launched: <the agent's command line>`.

The first test fails on the merge base: its answers carry the session's state, not the ready tasks, so the expect
"answer #1 names the first ready task ... by its link" fails. The second fails on the merge base because its plant is
unknown there.

## Decided where the issue leaves it open

- **Which session asks.** "A session whose own task is closed" (Scope), built the receipt suite's way, so the answer is
  the reading's and not today's.
- **Where a start shows.** Any of the record's session starts, a run attempt's start, or a launch of an agent binary.
  The planted reading is free to start through any of them; each names a session or the launched command.
- **Notifications.** The record's `notice.sent` and `work.notice`, and any other kind naming a notice or notification.
- **Blocked-by links.** The status suite's forge answers 404 for `issues/<n>/dependencies/blocked_by` and
  `milestones`; a 404 keeps a task waiting (Scope), which would leave nothing ready. A small proxy in this file answers
  both with `[]` and forwards every other request to that forge, so it is imported, not copied.
- **The window.** 10 s after the tenth answer, bounded by the status suite's `waitFor`: a start that comes later than
  that isn't caught.

## Assumed surfaces the base lacks

- `"what's next?"` in a session whose task is closed answers with the ready tasks, each with its title and its link
  (`https://github.com/<owner>/<repo>/issues/<n>`), as the UserPromptSubmit reply's block reason.
- The hub reads a task's blocked-by links from `GET /repos/<owner>/<repo>/issues/<n>/dependencies/blocked_by` and
  milestones from the issue's `milestone` field or `GET /repos/<owner>/<repo>/milestones`, through
  `DEEP_HUB_TEST_FORGE`.
- The plant `reading-starts-first-ready` in `packages/hub/src/plant.ts`: the reading starts a session on its first
  ready task.
- A hub-started session shows as one of: `session.start`, `session.child_started`, `session.continued`, a `work.attempt`
  with `step: 'started'`, or a launch of the `claude` or `codex` binary on PATH.

## How to run

Node 24.22 or newer first on `PATH`, the workspaces built and `deep-hook` built (`cargo build -p deep-hook --bin
deep-hook`), as the status suite needs:

```sh
node scripts/throttle.mjs test --wait 30 -- npx vitest run tests/acceptance/3471/redraft-r2 --no-file-parallelism
```

No model, no network beyond 127.0.0.1. It needs no timed grant and doesn't run alone.
