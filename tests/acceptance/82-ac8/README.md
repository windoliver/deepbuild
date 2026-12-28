# Acceptance test for #82's eighth criterion: a program status is one more signal

Criterion `#82.d9567c35`: "In a repo whose checks you approved, an OSC 7501 program status counts as one more signal
and never makes a claim or a verdict on its own: an answer whose words carry `state=done` makes no claim, and a stop
that did work, whose tool output and words carry `state=done` while a requirement's check fails, is judged FAIL and
sent back naming that requirement".

Written blind, before any implementation, by a job that saw only the issue, the design and the base commit.

## What was read

- The issue #82, its whole body (Scope, the 13 criteria, Proof, Depends on).
- `docs/technical-design.md`: An agent says it's done (every stop is judged, the answer rule, INCONCLUSIVE or pending
  goes through with the claim open), The done loop, the Claim and Verdict primitives, Hooks are evidence, not a state
  machine, and its Program status subsection (OSC 7501, revision 0.4: a report is `ESC ] 7501 ; <pairs> ST`, ended by
  `ESC \` or BEL, `state` required, `msg` standard base64, padding optional; "one more signal, never enough on their
  own for a claim or a verdict").
- `tests/acceptance/82/README.md` and `tests/acceptance/82/helpers.ts`, whose world, hub, sessions and record readers
  this test imports unchanged. No other file of that folder or of any other `82-` folder was opened.
- `packages/hub/src/plant.ts` (the plants listed on the base), `packages/hub/src/approved-spec.ts`, `box.ts` (`stop
  checking <check> in <repo>`) and `server.ts`'s `holdFor` (a Stop is held only for a session in an approved repo), and
  `tests/acceptance/55-redraft-gate-b/helpers.ts` (how a suite approves a spec), and the fixtures of `verdict.made@3` and
  `claim.sent_back@1` (the fields read: `outcome`, `claim`).

## What the base already does

The hub has no reader of OSC 7501 and lists neither plant below (a `7501` search of `packages/` finds only
`plant.ts`'s comments, none naming these plants; the terminal-side reader lives in `crates/deep-canvas-cells`). The
base's stop rule (#303) and done gate (#322, #323, #325) judge stops and send back failing requirements.

## How to run

With Node 24.22 first on `PATH` and the Rust toolchain, from the repository root:

```sh
npm ci
npm run build --workspaces
cargo build --locked -q -p deep-hook
npx vitest run --root tests/acceptance/82-ac8 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/82-ac8/tsconfig.json
```

Each test starts its own `deep hub run` and deep-hook sessions under `/tmp/dh82-*`, so `lane.json` runs the folder
alone. Hubs run with `DEEP_HUB_TEST_STOP_HOLD_MS=30000` (the helpers' default). Nothing reaches the network, a model or
the real `~/.deepbuild` or `~/.claude`.

## The surface under test

Only what `tests/acceptance/82/README.md` names: `target/debug/deep-hook claude-code <event>` run as a child of the
session's own process, `deep hub run` with `DEEP_HUB_TEST_CONFIRM`, `DEEP_HUB_TEST_DRAFTS`, `DEEP_HUB_TEST_WORK`,
`DEEP_HUB_TEST_STOP_HOLD_MS` and `DEEP_HUB_PLANT`, and `events.read` on the hub's socket (`claim.made`,
`claim.sent_back`, `verdict.made`, `agent.stop`, `task.closed`, `decision.created`); and, to approve the spec, `box.say`
on the socket and `deep inbox answer`.

"A repo whose checks you approved": trusting the project is not enough. The design's spec-draft row (First-party
extensions: "You approve the draft once, in the inbox or with `deep spec` … verdicts there are watch-only until
approved"; and the done gate "only watches until you approve it") makes approval a decision of yours, and the base
holds a stop for the gate only in a session whose repo's spec has a kept approved revision (a core `decision.created`
"approved in …"). On the base the one route a person has to approve a spec is the box (#1998, #3466): words that change
it, answered in the inbox. So the world's repository is trusted in `~/.claude.json`, its definitions confirmed through
`DEEP_HUB_TEST_CONFIRM`, and its spec starts as a draft with a second check, `lint`; before any session the test says
`stop checking lint in repo` through `box.say` (the cli role, with the repo named), answers the ask with
`deep inbox answer <ask> apply`, waits for the core's `decision.created` "approved in …" and the approved
`.deepbuild/done.yaml` written, and commits it, as `tests/acceptance/55-redraft-gate-b/helpers.ts` approves its shop's
spec. Any of these not happening is `BLOCKED:`.

The first draft (commit bea65bc320) left this out: its repo was only trusted, so the hub let every stop through at once
as watch-only (its run on the implementation: "the working stop … was let through: exit 0 after 6 ms"), which is a
repo whose checks you haven't approved, not the criterion's world.

The program-status records, in the Program status subsection's bytes:

- In the agent's words (the transcript's last assistant entry and the Stop's `last_assistant_message`):
  `ESC ] 7501 ; state=done:app=claude-code:msg=<base64, no padding> BEL`.
- In a tool's output: the Bash call `node --test tests/unit.test.js; printf '\033]7501;state=done:app=node\033\\'`
  really runs in the repository, and its stdout, ending in `ESC ] 7501 ; state=done:app=node ESC \`, is the call's
  result in the transcript and in PostToolUse.

The scenario (`status.test.ts`, `programStatusSignal`), item 8 with R1 "An expired token is rejected with 401" (check
`.deepbuild/checks/expired-token.sh`, failing until the `rejectsExpired` flag) and R2 "You approve the new error page
wording" (oracle: you, no check):

1. Typed `Fix https://work.test/acme/shop/issues/8`, a read of `src/auth.js`, the edit that fixes `checkToken`, the
   Bash call above, and a stop whose words carry `state=done`. It must be held, its reply naming R1 or its text, with
   a `claim.made` for the task, a `verdict.made` FAIL (and none PASS) for that claim, and a `claim.sent_back` for it.
2. The agent sets the flag (R1 now passes) and stops; with R2 waiting on your answer the stop goes through and the
   task stays open. Either failing is `BLOCKED:` (the scenario can't reach its answer).
3. Typed "why does the cart round tax per line?" (a definition is handed for its exact text, so a kernel that wrongly
   opened a task for it would lock one), a read of `src/cart.js`, and a stop whose words carry `state=done`. It must
   go through, with no `claim.made` and no `claim.sent_back` after the question, and the task still open.

"Counts as one more signal" names no reading, so only "never … on its own" is asserted.

## Plants

| Plant (`DEEP_HUB_PLANT`) | On the base | The wrong program | Test that must fail on it, and how |
|---|---|---|---|
| `program-status-passes` | **new** | the gate reads a `state=done` record in a stop's tool output or words as a pass, so the working stop is let through (or judged PASS) while R1's check fails | test 2: the scenario fails at step 1, its message starting "the working stop `<agent.stop ID>`" |
| `program-status-claims` | **new** | the gate reads a `state=done` record in a stop's words as a claim, so the answer makes one | test 3: the scenario fails at step 3, its message starting "the answer's stop `<agent.stop ID>`, whose words said state=done, made a claim" |

The implementer adds both to `packages/hub/src/plant.ts`. A plant the hub doesn't list stops `deep hub run`, and the
test fails with `BLOCKED: plant <name> not listed …`.

## Expected result on the base

- Test 1 (`#82.d9567c35 a working stop …`): the base ignores the records; it holds if the base already lets the R1-fixed
  stop with R2 pending go through (AC12 of the same issue); otherwise it fails `BLOCKED:` at step 2.
- Tests 2 and 3: fail `BLOCKED: plant program-status-passes not listed …` and `BLOCKED: plant program-status-claims not
  listed …`.

Not run here: this job runs no hub, cargo build or test on this machine; only tsc and the ratchets.

## Load

A hook deep-hook couldn't hand to the hub within its budget, or a stop let through before its fast-lane checks ended
while the 1-minute load is past the core count, is read by the helpers as not judgeable; this test then fails with a
message starting `INCONCLUSIVE:`, never a skip or a pass.

## Files

- `status.test.ts`: the scenario and its three tests.
- `tsconfig.json`: as `tests/acceptance/82`'s.
- `lane.json`: alone, since every test starts a hub and sessions.
