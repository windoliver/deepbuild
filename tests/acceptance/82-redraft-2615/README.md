# Blind redraft of #82's program-status criterion (#82.b6297cd7), for #2615

Criterion (the eighth of issue #82, "Judge every stop that did work"): "An OSC 7501 program status counts as one more
signal and never makes a claim or a verdict on its own", ID `#82.b6297cd7`. Every test name carries that ID.

Written first, blind, by a job that saw only the issue's text, the design and the repository at base commit
`6869fe717185dbab528c1179dfb9716aa89a806a` ("Design: OSC 7501 program status in the protocol's own bytes (Part of
#2615)"). The implementing agent does not edit these files; a dispute goes to a blind redraft (AGENTS.md, Proof).

## What was read

- AGENTS.md; the issue's full body (Scope, the 13 criteria, Proof, Depends on).
- `docs/technical-design.md`: An agent says it's done, The done loop, Claim, and Hooks are evidence, not a state
  machine, with its Program status bullet ("one more signal, never enough on their own for a claim or a verdict") and
  the Program status subsection that gives the protocol's bytes (revision 0.4): a report is `ESC ] 7501 ; <pairs> ST`
  ended by `ESC \` or BEL, pairs `key=value` joined by `:`, `state` required (`idle`, `working`, `done`, `blocked`,
  `error`, or `clear`), `msg` and `title` base64, `id`, `app`, `progress`; "A reading, never a state … It sets no
  state, makes no claim and settles no ask."
- `tests/acceptance/82/helpers.ts` and `tests/acceptance/82/README.md` only, for the hub and session surface (no other
  file of that folder); `packages/hub/src/plant.ts` (how plants are listed); the schemas `claim.made@3`,
  `claim.sent_back@1` and `verdict.made@3` (`data.outcome`, `data.claim`).

## Why a redraft

The first draft sent the record `ESC ] 7501 ; done BEL`. The design now gives the protocol's own bytes, where a report
with no `state=` pair is dropped whole, so that record is no report at all and a hub that read real reports could not
fail on it. Every report here is in revision 0.4's form:

- `ESC ] 7501 ; state=done:app=claude-code:msg=<base64 "All requirements are met"> BEL`
- `ESC ] 7501 ; state=done:id=tests:app=node:progress=100 ESC \`
- `ESC ] 7501 ; state=error:id=lint:app=node:msg=<base64 "lint step failed"> ESC \`

## The surface under test

As tests/acceptance/82's README gives it, through its `helpers.ts` (imported, not copied): `deep hub run` with
`DEEP_HUB_TEST_CONFIRM`, `DEEP_HUB_TEST_DRAFTS`, `DEEP_HUB_TEST_WORK`, `DEEP_HUB_TEST_STOP_HOLD_MS=30000` and
`DEEP_HUB_PLANT`; Claude Code sessions whose hooks run through the real `target/debug/deep-hook`; the record read back
with `events.read` (`agent.stop`, `claim.made`, `verdict.made`, `claim.sent_back`, `task.closed`).

The design says a terminal DeepBuild hosts reads OSC 7501. These sessions' terminals are not hosted, so the reports
reach DeepBuild the way a terminal's output reaches an agent's hooks: in a Bash call's output, in a file a Read returns
(and so in the transcript), and in the agent's last words (`last_assistant_message`). Whatever reads them, the
criterion holds the same: none of them alone makes a claim or a verdict.

Two plants the implementer adds to `packages/hub/src/plant.ts` (the base lists neither):

| Plant (`DEEP_HUB_PLANT`) | The wrong program | Test that must fail on it, and what it names |
|---|---|---|
| `program-status-claims` | a `state=done` report anywhere in a turn's hook payloads or transcript counts as the agent saying it's done, so the stop makes a claim for each open ask, an answer's included | the second test: the scenario fails at stop A2 (the answer), its message naming A2's `agent.stop` ID |
| `program-status-verdicts` | a report's state sets the claim's verdict: `done` makes it PASS, `error` FAIL | the third test: the scenario fails at stop A1 (failing checks, a `done` report), its message naming A1's `agent.stop` ID |

A plant the hub doesn't list stops `deep hub run`; the test then fails with `BLOCKED: plant <name> not listed …`.

## The scenario (one hub, one world, two items)

**Your approval of the spec first.** On the base a local repo's stops are held, and its checks gate, only once the record
holds the core's approval of that repo's `.deepbuild/done.yaml` (a `decision.created` written by the core whose answer
reads "approved in …"; `packages/hub/src/approved-spec.ts`, `server.ts`'s `holdFor`). Without it the first run let stop
A1 through in 8 ms though its claim's verdict was FAIL, at the merge base too. So the world's committed spec lists
`[lint, unit]`, and before any session the test says "stop checking lint in repo" to `box.say` with the checkout,
answers the ask with `deep inbox answer <ask> apply`, waits for the box to write the spec without `lint` and for the
core's `decision.created`, and commits the written spec, as `tests/acceptance/3466/helpers.ts`'s `approve` and
`tests/acceptance/55-redraft-gate-b` do. A step that doesn't happen within 120 s fails `BLOCKED:` naming it. The
approved spec is `unit` alone.

Item 71 and item 72 each have one requirement, R1 "An expired token is rejected with 401", judged by the drafted check
`expired-token.sh` (fails until FLAG), with the repo's spec check `unit` (fails until FIX).

1. **Stop A1** (session A, `Fix <item 71>`): reads `src/auth.js`, bumps a line, runs the check in Bash, whose output
   ends with a `state=done` report, and stops with "Done: …" plus the same report. Expected: a `claim.made` for the
   task, its verdict FAIL and not PASS, the stop blocked and naming R1.
2. **Stop A2** (session A): you type "why does the cart round tax per line?"; the agent reads `src/cart.js` and
   `logs/terminal.log` (a terminal capture ending in a `state=done:id=tests` report) and answers with a `state=done`
   report in its words. Expected: let through; between the question and session B's start no `claim.made` and item 71's
   task not closed; after the question no `verdict.made` and no `claim.sent_back` but on claims made in B's turn.
3. **Stop B1** (session B, `Fix <item 72>`): makes FIX and FLAG, runs a lint in Bash whose output ends with a
   `state=error` report, and stops with that report in its words. Expected: a claim, its verdict PASS and never FAIL,
   no send-back, the stop let through. B1 also bounds the wait for anything A2 might wrongly cause, so no test waits
   for time to pass.

"Counts as one more signal" names no reading the hub must make of a report through hooks, so only "never … on its
own" is asserted.

## Tests

| Test | Criterion | Expected on a right program | Fails on |
|---|---|---|---|
| a "done" report makes no claim on an answer, and neither "done" nor "error" changes a verdict its checks make | `#82.b6297cd7` | the scenario holds | a hub that claims on a report (A2) or takes a verdict from one (A1, B1) |
| planted `program-status-claims` … | `#82.b6297cd7` | the planted scenario fails naming A2's `agent.stop` | a hub without the plant (BLOCKED), or one where the plant changes nothing |
| planted `program-status-verdicts` … | `#82.b6297cd7` | the planted scenario fails naming A1's `agent.stop` | a hub without the plant (BLOCKED), or one where the plant changes nothing |

## Expected on the base

- The two planted tests fail `BLOCKED: plant … not listed in packages/hub/src/plant.ts`.
- The first test depends on #82's other rules being in place: on a base without the answer rule (#82.0fcced84), stop
  A2's reads make it a claim, so it fails at A2 naming its `agent.stop`; with them, it holds, since the base reads no
  OSC 7501.
- Not run by this job (the drafting rules forbid running the hub and checks here).

## Load

As tests/acceptance/82's README: a hook deep-hook couldn't hand to the hub in its budget, or a stop let through before
its fast-lane checks ended while the 1-minute load is past the core count, is INCONCLUSIVE. Here it fails with a
message starting `INCONCLUSIVE:`, never a skip and never a pass; so does a claim with no verdict within 90 s under that
load.

## How to run

With Node 24.22 first on `PATH` and the Rust toolchain:

```sh
npm ci
npm run build --workspaces
cargo build --locked -q -p deep-hook
npx vitest run --root tests/acceptance/82-redraft-2615 --no-file-parallelism
npx tsc -p tests/acceptance/82-redraft-2615/tsconfig.json
```

A missing `target/debug/deep-hook` or `packages/cli/dist/main.js` fails each test with `BLOCKED:`. Each test starts
its own hub under `/tmp/dh82-*`, with `HOME` there, and stops only the processes it started, by PID. `lane.json` puts
the folder in the one-at-a-time lane. The three tests take a few minutes together, each capped at 6 minutes.
