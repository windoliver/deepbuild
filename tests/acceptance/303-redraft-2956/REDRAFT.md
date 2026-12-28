# Blind redraft of #303's budget criterion under #2956

## The criterion, word for word

`#303.447eb97a`: "Budgets, on the reference Mac in the local preflight, compared with the merge base: turning a message into a task adds under 5 ms to the prompt hook"

## Why it was redrafted

The first draft keeps its own list of reference Macs with only the two M3s (Mac15,7 and Mac15,12). The design now names
four ("The reference Macs are four": Mac15,7 M3 Pro 36 GB, Mac15,12 M3 16 GB, Mac17,10 M5 Max 64 GB, Mac18,1 M6 32 GB),
and #2956 says a test that keeps its own copy of the list keeps it, and a criterion that needs the Mac18,1 to count goes
to that test's blind redraft. The only machine in reach is a Mac18,1. This folder writes the test afresh; the first
draft is not edited or deleted, and a person approves the swap.

## Inputs

Read: issue #303 (its text as handed to this job); `docs/technical-design.md`: "Every task carries its own budgets",
"The reference Macs", the budget table (Hook overhead row), the Load rule (Sessions that know about each other),
Dogfooding and Repo guards (the comment and wait ratchets); base commit `58c845f6b` (`origin/main`):
`scripts/benchmark.mjs`, `scripts/perf.mjs`, `benchmarks/budgets.json` (its `hub-prompt` task, whose reason names #303),
`benchmarks/hub.mjs` (`prompt` mode), `packages/hub/src/core.ts` (where a prompt's `user.ask` is drafted and when a hook
is verified), `adapters/claude-code.facts.json` (covered versions), `scripts/wait-ratchet.mjs`,
`scripts/lanes-lists.mjs` and `scripts/lanes.mjs`; `tests/acceptance/303/README.md` ("How to run" and "The surface under
test"), `helpers.ts` and `fixtures/agent.mjs`; for conventions only, `tests/acceptance/262-redraft-1830/budgets.test.ts`
and `tests/acceptance/1113-redraft-3296/`.

Disclosed: the permitted README sections also say how the first draft times this criterion (README lines 52-53, "AC11's
timing test builds the merge base", and the "INCONCLUSIVE (AC11)" subsection: five runs, the same deep-hook on both
sides, change prompts with a unique suffix, no handed definition). This redraft read them there and nowhere else.

Not read: any `*.test.ts` in `tests/acceptance/303/` (the first draft's `budgets.test.ts`, `checkfile-redraft.test.ts`
and the rest), its `BASE-FAILURE.txt`, `AC12-REDRAFT.md`, `twins.json`, the git history of those files, and GitHub
issues, PRs and comments.

## The surface

- **The prompt hook as Claude Code runs it**: `deep-hook claude-code UserPromptSubmit`, its JSON on stdin, run as a child
  of the session's own long-lived process, `tests/acceptance/303/fixtures/agent.mjs` (imported unchanged through the
  suite's `AGENT`), which times each hook from spawn to exit. A typed prompt is a transcript entry with
  `turnOrigin: human` and `origin.kind: human`, at the newest Claude Code version the facts cover, then its
  UserPromptSubmit, after the session's SessionStart, as #303's suite plays Claude Code.
- **`deep hub run`** of two builds, each on its own home made by the suite's `makeWorld` (a git repository on `main`,
  the shipped guards, your ask settings), with the suite's test settings (`DEEP_HUB_TEST_CONFIRM`,
  `DEEP_HUB_TEST_DRAFTS`, `DEEP_HUB_TEST_WORK`); no handed definition matches a timed prompt, so each task's definition
  waits, as at a real prompt.
- **The record** through the socket (`events.read`, the suite's `settle`): each prompt's `user.ask` and its `tasks`, and
  the `task.created` under the session's thread.
- **The perf lane**: `benchmarks/budgets.json`, `validateBudgets` and `approvedItems`.

Imported unchanged from `../303/helpers.ts`: `AGENT`, `COVERED`, `DEEP_HOOK`, `NODE`, `REPO`, `childEnv`, `cleanup`,
`makeWorld`, `own`, `parseObject`, `settle`, `tempDir` and the `Ev`, `Hub`, `Line`, `World` types. New here: starting a
hub from a given build (the suite's `startHub` always starts this checkout's), and a session that runs a given hook binary
(the suite's `Session` always runs `DEEP_HOOK`).

## What the tests assert

1. The perf lane has a task whose reason names #303, `benchmarks/budgets.json` passes `validateBudgets` against the
   merge base's, and the task's command runs to exit 0.
2. **Turning a message into a task adds under 5 ms to the prompt hook, compared with the merge base.** Two hubs run side
   by side: this checkout's, and the merge base's (`git merge-base HEAD origin/main`, built in a temp folder with
   `git archive`, this checkout's `node_modules` cloned in and `npm run build --workspaces`; when this checkout's tree
   outside `tests/` equals the merge base's, its own build is the merge base's). Each run opens one new session on each
   hub and types 100 prompts into each, interleaved and alternating which goes first: on this checkout's hub a prompt
   that asks for a change (`make the auth middleware reject expired tokens in the r<run>p<i> handler`), on the merge
   base's a question (`explain how the auth middleware checks expiry in the r<run>p<i> handler`). A run reads the p95
   of the change prompts' hooks less the p95 of the questions'. One warm-up run, then five, judged against 5 ms.
   After each run, every timed change prompt must have been turned into a task (its `user.ask` naming one task, a
   `task.created` with that `task_ref` under the session's thread), or the test fails: a hook that turned nothing into a
   task timed something else. And every question on the merge base must be recorded with no task, or the test fails
   BLOCKED: the baseline must be a prompt hook that turns nothing into a task.
3. The wrong program (below) reads FAIL on the same rule.

Why a question on the merge base is the baseline: "adds ... compared with the merge base" asks what turning a message
into a task costs the prompt hook over the merge base's. A merge base without ask-tasks turns no prompt into a task, and
one with them (as `58c845f6b` has) turns no question into one, so the merge base's hook for a question is its prompt
hook without that work, on either. Timing the change prompt on both sides instead would read 0 whenever the merge base
already turns messages into tasks, and so prove nothing about the cost.

The same deep-hook binary, this checkout's `target/debug/deep-hook`, runs both sides: deep-hook doesn't turn messages
into tasks (the hub does), so only the hub's work differs.

## The timing rule, and why

The design's, through `judgeLimit`: five runs after warm-up; PASS when all five are within 5 ms; FAIL when all five are
over it by more than the margin (the larger of 5% and the runs' spread); otherwise INCONCLUSIVE with all five attached.
A run counts only on one of the design's four reference Macs (model, chip and memory all matching one row of this test's
own copy of the design's list), on mains power, Low Power Mode off and the thermal state nominal. Anywhere else, or when
the merge base or deep-hook can't be built (then `BLOCKED`), the test skips with every reading printed, never passes.

**Load.** The design's Load rule makes a timing run under load past the core count count neither way, and the perf lane's
limits read INCONCLUSIVE under load. The one-minute load is read at each run's start and end; above the core count the
result is INCONCLUSIVE. The test never waits for the load; `lane.json` runs the folder alone.

**p95.** The prompt hook is a hook, and the design states hook time at p95 ("Under 10 ms at p95 on top of process
start"), so a run reads p95 less p95.

## The wrong program

No selectable slow plant exists on the base: the hub's `DEEP_HUB_PLANT` values include none that slows the prompt hook.
The wrong program is a twin hook, written by the test into its temp folder: a shell script that starts Node with an empty
program, then `exec`s this checkout's deep-hook with the same arguments and stdin. It runs on this checkout's side only,
so every change prompt's hook pays a Node start (tens of ms) the merge base's question doesn't. The prompts still turn
into tasks, so the check after each run holds. Expected on a reference Mac: every run's added time far above 5 ms: FAIL,
and the third test passes. A PASS fails the third test, naming the readings.

It slows the whole prompt hook, not the hub's turning alone: a slow seam inside the hub can't be planted on the base. A
hub that took more than 5 ms to turn a message into a task is caught the same way, since the hook's reply waits on it.

## Gaps and assumptions

- The merge base's build reuses this checkout's `node_modules` (cloned): a change that changes dependencies builds the
  merge base against the change's dependencies.
- If a change changes the hook protocol, this checkout's deep-hook may not talk to the merge base's hub; the run then
  fails BLOCKED, naming the hook's output.
- Prompts are typed one after another in one turn per prompt with no Stop between them, as the base's `hub.mjs prompt`
  sends them, so no stop hold enters the timing.
- Not run here (no test slot on this machine): vitest, the type-check
  (`node node_modules/typescript/bin/tsc -p tests/acceptance/303-redraft-2956/tsconfig.json`) and the lint lane's
  ratchets on these files.

## How to run

```sh
npm ci                                   # once: the merge base's build clones this node_modules
npm run build --workspaces               # this checkout's hub
npx vitest run --root tests/acceptance/303-redraft-2956 --no-file-parallelism
```

The test builds `target/debug/deep-hook` (`cargo build --locked -q -p deep-hook`) and the merge base itself; the merge
base build takes minutes.

## Files

- `budgets.test.ts`: the three tests.
- `lane.json`: runs the folder alone, as a timed file.
- `tsconfig.json`: the suite's own shape.
