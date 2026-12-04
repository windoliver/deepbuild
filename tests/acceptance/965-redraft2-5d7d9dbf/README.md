# #965 AC2, second blind redraft (`AC2 #965.5d7d9dbf`)

Written blind. Inputs: the body of issue #965, `docs/technical-design.md`, and the code at base commit `b6f389210`
(main). It reuses the shared harness of the #965 suite, `tests/acceptance/965/helpers.ts` and its
`fixtures/agent.mjs`, and reads none of that suite's tests, README or base-failure notes.

## The criterion, word for word

> In the same session, the second turn calls `deep_claim` (and in a twin, in which the ask you typed also says to open a PR, runs `gh pr create`). Its green stop starts the journey on its snapshot, and the third turn's stop holds again. In a third twin you type a message while the second turn runs, with no claim, and that turn's stop starts the journey. **Wrong programs:** a runner that holds a claim's stop for the loop fails, naming the claim. A runner that counts your words only when they start a turn fails, naming the stop.

## How a session runs

Each test starts `deep hub run` with two check slots and a stepped clock (`test.clock`), on the harness's world: one
ask whose definition names a 2 s fast-lane check and a 300 s journey, with seeded clean runs so the gate runner expects
those times. A Claude Code session is played through the real `deep-hook` binary and its own `deep mcp`.

The session types its ask and ends that turn with no tool call. Then come three `/loop` turns, each from a `scheduled`
prompt: it changes `src/cart.ts`, schedules its next wake-up in 60 s and ends on a green stop. Between turns the hub's
clock moves to 55 s after the stop, before the wake-up is due. In the second turn only:

- the deep_claim session calls `deep_claim` for the task through its `deep mcp`;
- the PR twin's typed ask is "make the cart total round each line to cents, and open a pull request for it", and its
  second turn runs `gh pr create` through `Bash`;
- the words twin's second turn has the message "Keep the rounding in one place." typed while it runs (Claude Code's
  queue entry in the transcript), and makes no claim.

A tool call deep-hook or the hub refuses, a hub that doesn't start, or a stop the hub never judges throws `BLOCKED:`.

## What each test asserts

- `a /loop turn that calls deep_claim ...`: at stop 1 no journey runs on S1 and the line contains
  "1 check waits for the loop · wake-up"; at stop 2 exactly one journey run starts on S2, in the slow lane, and none on
  S1; at stop 3 no journey runs on S3 and the line contains the same wake-up text.
- `(twin) the ask you typed also says to open a PR ...`: the same, with `gh pr create` in the second turn.
- `(twin) a message you type while a /loop turn runs ...`: the same, with your typed message in the second turn.
- `(wrong program) ... holds-claim-stop-for-loop ...`: the deep_claim session on a hub with that plant fails, and the
  failure reads "stop 2: deep_claim, the claim".
- `(wrong program) ... words-only-at-turn-start ...`: the words twin on a hub with that plant fails, and the failure
  reads "stop 2: your words typed mid-turn".
