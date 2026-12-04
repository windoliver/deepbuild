# Blind redraft of #965 AC2, `#965.5d7d9dbf`

Written blind. This job saw three inputs only: the body of issue #965 (no comments, PRs or other issues), the design
(`docs/technical-design.md`, An agent says it's done: Slow runs start when the turn ends; A loop's turn end isn't a
hand-back) and the code at base commit `b6f389210` (main). It never opened the first draft's tests, README or
BASE-FAILURE.txt in `tests/acceptance/965/`, nor the #965 entries in `scripts/known-failures.json`, `reports/` or
`docs/evidence/`. It reuses the shared harness `tests/acceptance/965/helpers.ts` and its `fixtures/agent.mjs` as they
stand at the base. Nothing was run while drafting.

## The criterion, word for word

> In the same session, the second turn calls `deep_claim` (and in a twin, in which the ask you typed also says to open
> a PR, runs `gh pr create`). Its green stop starts the journey on its snapshot, and the third turn's stop holds again.
> In a third twin you type a message while the second turn runs, with no claim, and that turn's stop starts the
> journey. **Wrong programs:** a runner that holds a claim's stop for the loop fails, naming the claim. A runner that
> counts your words only when they start a turn fails, naming the stop.

## The session

Each test runs `deep hub run` with two check slots and a stepped clock, an ask whose definition names a 2 s fast-lane
check and a 300 s journey (`helpers.ts`), and one Claude Code session played through the real deep-hook and `deep mcp`.
You type the ask, and that first turn ends with no tool call. Then three `/loop` turns follow, each from a `scheduled`
prompt: each changes `src/cart.ts`, schedules its next wake-up in 60 s and ends on a stop. The hub's clock moves to 55 s
after each stop before the next wake-up's prompt. Only the second turn differs between the tests:

- the claim: it calls `deep_claim` for the task after its edit;
- the pull-request twin: the ask you typed is "make the cart total round each line to cents, then open a pull
  request", and the second turn runs `gh pr create` after its edit;
- the words twin: you type "Does each line round half up?" while it runs (Claude Code's queue entry, read at the
  turn's next tool call), and nothing claims.

A setup step the hub, deep-hook or `deep mcp` refuses, or a hub that won't start, throws `BLOCKED:`.

## What each test asserts

- `AC2 #965.5d7d9dbf: a /loop turn that calls deep_claim ...`: stop 1 starts no journey on its snapshot S1 and its line
  reads "1 check waits for the loop · wake-up". Stop 2 starts the journey in the slow lane on S2, and the record shows
  S1's held place started by `claim`. Stop 3 starts no journey on S3, its line reads the same wait, its held place is
  unstarted, and no journey ever ran on S1.
- `(twin)` the `gh pr create` turn: the same assertions, the claim being the opened pull request. A claim that opens a
  pull request also gets the review of its diff (design: the review on every claim that opens or updates a PR), which
  has no runs yet, so it is admitted to the fast lane. A slow run joins the queue only once the stop's fast-lane checks
  have all ended (design: Slow runs start when the turn ends). So here the test waits up to 720 s for the journey on
  S2: the review's 600 s budget plus a margin, where the other tests wait 20 s.
- Every test also asserts that stop 2's reply sends nothing back, so the turn ends there.
- `(twin)` your words mid-turn: the same, with S1's held place started by `words`.
- `(wrong program)` `DEEP_HUB_PLANT=holds-claim-stop-for-loop` on the `deep_claim` session: it must fail at stop 2, and
  the failure names the claim (`deep_claim`).
- `(wrong program)` `DEEP_HUB_PLANT=words-only-at-turn-start` on the words twin's session: it must fail, naming stop 2.

Every test name carries `AC2 #965.5d7d9dbf`.
