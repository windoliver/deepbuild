# #29 (stack): the tree a journey's stack served

Blind acceptance tests for one of #29's criteria, written from the issue, the design and the base commit only.

- **Base:** `c48d119468004d08eaaf6735a57409d79c4c85b2`.
- **Read:** issue #29's body (Scope, the bullets on stacks above all; acceptance criterion 33); `AGENTS.md`;
  `docs/technical-design.md`; `tests/acceptance/1832/README.md` (the twin format) and `tests/acceptance/28-ids-runs/`
  (the folder shape). As harness only, `tests/acceptance/29/h-d.ts`, `helpers.ts` and `fixtures/agent.mjs`, which the
  hub test imports. Product code, to find the surface and the lines each twin replaces: `packages/gate/src/stack.ts`,
  `packages/gate/src/index.ts`, `packages/hub/src/stacks.ts`, `runs.ts`, `gate-runner.ts`, `stop-judging.ts`
  (how a requirement's depth reaches its check), `ask-tasks.ts` (what a handed draft's requirement keeps),
  `environment-port.ts`, `environment-select.ts`, `env.ts`, `plant.ts`, `packages/env-local/src/warm.ts` and
  `stack.ts` (`readEnvironment`), and `packages/supervisor/src/supervisor.ts` (what a process record holds). No test
  of another folder, no PR, branch, issue comment or git log message was read.

## The surfaces under test

1. **The hub's own flow** (`journey.test.ts`). A real `deep hub run`, a Claude Code session driven through the real
   deep-hook binary (the 29 harness), the agent's own `deep env up` dev server in its worktree through the CLI, a
   definition handed for the prompt with one journey requirement (`.deepbuild/checks/cart-journey.mjs`, run as `node .deepbuild/checks/cart-journey.mjs`, depth
   `journey`, `expected_ms` 60 s, so it goes to the slow lane), a green stop that ends the turn, and the next turn's
   edit of `src/cart.ts` to `$18.01` in the worktree while the journey runs. The record is read back over the hub's
   socket: `stack.served`, `process.starting`, `run.finished` (the journey's runs) and `verdict.made`.
   The production path: `Runs` (packages/hub/src/runs.ts:417) asks `Stacks.serve` for the run's stack, from the run's
   own checkout; `Stacks.finish` (stacks.ts:189) reads the supervisor's records of the app and judges the served tree;
   runs.ts:434 makes the run uncounted, or missing on a retry with no kept product; `GateRunner.retried`
   (gate-runner.ts:864) starts that one retry with `fresh: true`.
2. **The package entry that flow judges by** (`served.test.ts`): `attributeStack` from `@deepbuild/gate`'s public
   entry (imported by its `.ts` path), called with exactly the shapes its production caller builds:
   `packages/hub/src/stacks.ts:202`, in `Stacks.finish`, passes one `app` process with the pid and working folder of
   the supervisor's `process.starting`/`process.tracked` records and `reads: []`, the containers Docker lists, and the
   trees `{checkout: the run's checkout, worktree: the claim's worktree, others: the checkouts earlier runs on the stack
   served}`. Anything but `{served: 'checkout'}` is what `finish` turns into the uncounted run.

## The planted environments

The environment is what env-local reads from the run's checkout: `.deepbuild/done.yaml`'s `environment:` block, with
one port (`APP_PORT`), a health route and an `up` command. The app (`server.cjs`) answers `/total` with the total in
`src/cart.ts` of its working folder at each request, so it reloads on an edit. The planted environments are written in
that block, as a user's environment could be: `cd <worktree> && exec node server.cjs` (always the worktree), or the same
`cd` only while a mode file outside both trees says `worktree` (the test flips it once the first stack has served, so the
next stack starts from the checkout). The test never tells the hub which tree a stack served: the core must read it.

## Criteria

| Criterion | Tests | Twins and what each breaks |
|---|---|---|
| `#29.3b6733d9` the stack starts from the claim's own checkout; the core reads the served tree from the supervisor's records; a run on another tree is uncounted naming the process's working folder and the worktree; the next run on a stack with no kept product counts; an environment that always starts from the worktree makes the run missing and the check BLOCKED | `journey.test.ts`: (a) the correct environment: one journey run, `passed` (it read `$18.00` while the worktree's dev server showed `$18.01`), its `stack.served` checkout outside the worktree, a `process.starting` in that checkout, verdict PASS; (b) planted first stack from the worktree: runs `uncounted` then `passed`, the uncounted one's findings naming the process and the worktree path, the second stack a new one from A's checkout, verdict PASS with the uncounted run not counted; (c) planted always: runs `uncounted` then `missing`, both naming the worktree path, verdict BLOCKED (never INCONCLUSIVE, PASS or FAIL) naming it. `served.test.ts`: app in the checkout (and a folder in it) is the checkout; app in the worktree is another tree naming its pid and the worktree; app in a folder of the worktree names that folder and the worktree; a worktree whose path starts with the checkout's is still another tree; an earlier run's checkout is another tree; a folder in no known tree is unplaceable; a file of the worktree read from the checkout is another tree naming the file | `env-starts-from-worktree` (env-local starts the app in the worktree, not the run's checkout: (a)); `env-word-served` (the hub drops the core's reading and keeps what the environment handed it, the gate runner that "takes the environment's word": (b), (c)); `no-fresh-retry` (no run after an uncounted one: (b)); `retry-stays-uncounted` (the retry with no kept product stays uncounted, never missing, so the check is never BLOCKED: (c)); `cwd-unread` (a process's working folder is never read); `reads-unread` (the files it read are never read); `prefix-match` (a tree contains every path that starts with its text); `exact-path-only` (a tree holds only its own top folder); `unplaced-counts` (a process in no known tree counts as the checkout); `names-tree-only` (the finding names the tree but not the process's working folder) |

Every `find` occurs exactly once at the base (checked with `node`); each twin is one line edit.

## Readings

- "Started from the worktree" is read as the app's working folder being the live worktree (`cd` before it starts),
  which is what the issue's finding names ("that process's working folder and the worktree"). The worktree here is
  the session's folder, the repo itself, so the working folder and the worktree are one path; the entry test with an
  app in `<worktree>/web` tells the two apart.
- "Naming" is read as the path itself appearing in the run's `findings` (and, for the BLOCKED check, anywhere in its
  `verdict.made`), with the process named (`process`, or its pid in the entry test). No wording is fixed.
- "With no kept product" is read, through the hub, as the retry's `stack.served` naming a different stack than the
  one that served the worktree.
- The journey is given `on_base: passes`, so no base run on a stack enters the counts; the issue's scenario says
  nothing of the base.
- "The records can't place" (Scope) is tested at the entry only: `unknown` is not `checkout`, which `finish` turns
  into an uncounted run as it does `other`.

## What the base lacks (expected to fail on main)

`journey.test.ts` (b) and (c) are expected to fail on the base at their assertions: the supervisor's records hold each
process's **start** folder (`process.tracked` copies the run's `cwd`, supervisor.ts:273), never the working folder a
process moved to or the files it read, and `Stacks.finish` passes `reads: []`. So an environment whose `up` changes to
the worktree is recorded in the checkout, the hub counts the run, and the journey's `$18.01` read is a counted
failure. The issue asks the core to read "each host process's working folder and the files it read"; the entry
handles both (`served.test.ts`), but no record feeds them. (a) and `served.test.ts` are expected to pass on the base.

## The hub's stop hold (round 3)

The hub is started by this folder's own starter in `journey.test.ts`. It sets what `tests/acceptance/29/h-d.ts`'s
`startHub` sets, plus `DEEP_HUB_TEST_SORTER={"rule":"answers-nothing","proceed":[]}`.

Without that switch, `holdFor` in `packages/hub/src/server.ts` (around line 906) may leave a Claude Code stop unheld.
It holds a stop only when one of these is true: the session has an open ask, the core marked the session as worked,
or the last message may break form. An unheld stop of a session whose repo has an approved spec gets neither the
`coreReply` route nor the `unheld` route (server.ts:709). In that case `StopReply.turnEnd` never runs, and no slow
check is queued. That likely explains round 2's "no stack.served": this repo holds a `.deepbuild/done.yaml`.

With the switch set, the code changes in exactly two places:

1. `holdFor` holds every Claude Code stop, while the stop-hold relation holds and the session isn't watch-only. The
   stop then takes the production route: `coreReply` → `core.ts:2297` → `StopReply.stopReply`. That function's
   `turnEnds()` calls `GateRunner.turnEnded`, which queues the slow journey.
2. `Holds.planted` (`packages/hub/src/holds.ts:186`, read at `stop-reply.ts:63`) answers "proceed" only to a question
   in `proceed` or to every question when `answer` is `"proceed"`. This JSON names neither, so it answers no stop. The
   stop's message is sorted by `questions.atStop`, as it is without the switch. `Holds.sorted` is the only other
   reader of the switch, and it returns nothing for an inline JSON with an empty `proceed`.

## Setup that can't be made is BLOCKED (round 3)

Each of these throws `BLOCKED: …`, never an assertion:

- the hub doesn't start;
- `deep env up` doesn't come up;
- the definition doesn't lock;
- no stack starts after the green stop.

The last one's message prints the stop's reply, the count of each event kind written after the stop, and the claim,
lane, run, stack, process, verdict and refusal events. It also prints the hub's stderr, so a next run shows why no
stack started. The criterion's own values (the runs' outcomes, what they name, the served checkout and the verdict)
are the assertions.

## Waiting on events, not time (round 3)

The journey no longer sleeps. Its script (`.deepbuild/checks/cart-journey.mjs`) polls the
stack app's `/ready` and reads `/total` once the app says `go`, within 90 s. The test POSTs `/go` to each stack named
by a `stack.served` after the stop, at the port that event records. It does this only after the next turn's edit to
`$18.01`, and after the worktree's dev server has shown the new total. So each journey run reads its stack after the
worktree has changed.

The test's waits are bounded polls, each marked `// deadline:`. `node scripts/wait-ratchet.mjs` and
`node scripts/comment-ratchet.mjs` pass. What the deleted header comments said is in this README.

## The project is trusted (round 4)

The i29x reading got as far as the claim. The stop's reply was "1 check running". The journey's verdict was then
BLOCKED with this reason: "couldn't start: untrusted project: you haven't trusted <repo>, so nothing of it leaves the
sandbox". The cause is in `StopJudging.runApproved` (stop-judging.ts:1394): a run that needs a stack is refused for
an untrusted project, through `LandingJudge.refuseUntrusted`. Trust is read by `projectTrusted`
(packages/hub/src/project-trust.ts). One source it reads is Claude Code's own trust record, where
`~/.claude.json`'s `projects[<folder>].hasTrustDialogAccepted` is `true`.

So the test now writes that record into the test home for the worktree. It does this before the hub starts, and
again after `deep env up`, keeping whatever else the file holds. This plays the person who has trusted the project
in Claude Code. A stack run is what the issue's journey needs, and the core refuses it otherwise.

Note 1 (untraced runs): the check is now a Node program, `node .deepbuild/checks/cart-journey.mjs`, set as the
requirement's `command`. No shell script stands between the run and its reads. The app's own `up` command is a
stack step, not the check, so it doesn't affect whether the check's run is traced.

## Before round 3 (Spark i29t, round 2)

All three hub tests stopped with no `stack.served` within 120 s of the green stop, and the hub's stderr was empty.
The stop hold above is the likely cause. This draft has still not shown that a warm stack starts on Linux. If the
BLOCKED message shows a stack refused for the platform, run `journey.test.ts` on the Mac line.

## Not proven

- Containers (bind mounts, an image's build) are not driven: env-local refuses a compose bind outside the checkout
  before any run, so no planted environment can reach that path through the hub, and this criterion names processes.
- The hub tests need Node 24, the built CLI (`packages/cli/dist`) and `target/debug/deep-hook`; none was run here.
  Only `tsc --noEmit` on this folder was run (no errors in these files; the packages resolved through the parent
  checkout's `node_modules` showed unrelated errors of their own).
- A journey's first run that ended before the edit is BLOCKED, not judged. With the `/go` release, this should not
  happen.
