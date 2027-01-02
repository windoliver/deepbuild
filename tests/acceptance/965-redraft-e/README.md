# #965, a claim or your words in a loop's turn: redraft e

Criterion `#965.5d7d9dbf`. Nothing was run.

## What was read

- The issue: its second criterion, and the first, whose session it shares.
- At `d9d324236c`: `AGENTS.md`; `docs/technical-design.md`, An agent says it's done (Every stop is judged, Fast and
  slow lanes, Slow runs start when the turn ends, A loop's turn end isn't a hand-back, Latest snapshot wins), States
  people see (the watch-only flag), the done-gate and Setup entries, Lease, Stops, send-backs and loops on a controlled
  clock, and Dogfooding; parts of `docs/parallel-proof.md`.
- `tests/acceptance/965/helpers.ts`, its `fixtures/agent.mjs` and `tests/acceptance/29/h-d.ts`, imported unchanged.
- For how a surface is driven: how `tests/acceptance/324-redraft-a` and `324-redraft-b` approve a repo's checks, parts of
  the #82 and #84 suites on `gh pr create`, and `packages/hub/test/approve-checks.ts`, `approved-loop.ts`,
  `loop-starters.test.ts` and `loop-transcript.test.ts`.
- The hub's code, for the surfaces' names and where the wrong lines go.

## The starting state

1. **You have approved the repo's checks.** Setup: "The hooks start watch-only, so no verdict blocks and no stop is held
   until you approve something, such as a repo's drafted checks when an agent first starts there." Done-gate: "In a repo
   with no spec yet, it asks spec-draft for one, and only watches until you approve it." The repo commits a drafted
   `.deepbuild/done.yaml`, you say "stop checking lint in repo" in the box and answer its ask with `deep inbox answer`,
   and the approved file is committed before the session starts. Its done claim then lists no check, so the
   definition's two checks are a stop's only ones.
2. **Two check slots**, a 2 s fast-lane check and a 300 s journey on one ask, as the issue says above its criteria. The
   record holds five clean runs of each at those times, which is where the lanes read an expected time.
3. **The turn you typed has ended** before the first wake-up. It did no work, so its first stop may be sent back once
   ("A stop that leaves a task open with nothing done gets one send-back"); the agent then stops again.
4. In the `gh pr create` scenario the typed ask also says to open a PR, as the amended criterion does.

A starting state that isn't reached throws `BLOCKED:`, and so does a stop that isn't green or doesn't end its turn.

## The scenarios

Each loop turn starts from a `scheduled` prompt when its wake-up is due, changes `src/cart.ts`, schedules the next in
60 s and stops. The hub's clock is stepped to each due time.

- Stop 1 holds the journey for the wake-up, as in the first criterion. Without that, a runner that starts a journey at
  every stop could pass for one that starts it for the claim.
- In turn 2 the agent calls `deep_claim`, or runs `gh pr create`, or you type a message. The stop starts the journey, and
  the only journey in the record is the one on that stop's snapshot.
- Stop 3 holds again: no journey on its snapshot, and its held place names the wake-up.

## How unclear words are read

- **"The third turn's stop holds again"**: in the first criterion the third turn schedules no wake-up, which would pause
  the loop. Here it must hold, so it schedules its next in 60 s. In the design's `/loop` fixture, too, the turn after
  your message holds and a later one with no wake-up ends the loop.
- **Held, not queued**: the second stop's journey is still running at stop 3, and slow runs hold at most one of two slots.
  A journey merely queued behind it would not run either, so the held place's reason must name the wake-up.
- **The message you type** is a question, which opens no task, so the session keeps one ask. The third stop is checked in
  that scenario too, as the same session's.
- **What the record says started the second journey** is not checked: the criterion doesn't say it, and the issue leaves
  open whether the first stop's place reads as started or replaced.
- **The verdict line** is not checked: the first criterion quotes it, and a PR can add a review check to its count.

## Wrong programs

`twins.json` lists three. "Starts" is the expectation in `expectOnlyJourneyOn`, at stop 2.

| Test | Fails on | Where |
|---|---|---|
| deep_claim | `holds-claim-stop` | Starts, "stop 2: the claim deep_claim made" |
| gh pr create | `holds-claim-stop` | Starts, "stop 2: the claim gh pr create made" |
| your message | `words-only-start-a-turn` | Starts, "stop 2: the message you typed" |
| plant `holds-claim-stop-for-loop`, deep_claim | `plants-do-nothing` | its own `toContain`: every expectation held |
| plant `holds-claim-stop-for-loop`, gh pr create | `plants-do-nothing` | its own `toContain`: every expectation held |
| plant `words-only-at-turn-start`, your message | `plants-do-nothing` | its own `toContain`: every expectation held |

- `holds-claim-stop`: a runner that holds a claim's stop for the loop.
- `words-only-start-a-turn`: a hub that takes no note of a message typed mid-turn, so your words count only as a prompt.
- `plants-do-nothing`: a hub in which those two plants change nothing, so a test that expects a planted failure sees none.
  The criterion doesn't name it; it is there because the other two can't fail a test that drives a plant.

Each `find` line occurs once in its file at the base.
