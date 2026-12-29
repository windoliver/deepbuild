# Acceptance tests for #6357: going back to a covered version, and the other approved agent

A blind redraft of two criteria, written from the body of issue #6357, the design section it links and the base commit
`563f4173e2` only. The job saw no implementation, pull request, comment or other draft. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

| ID | Criterion, in short | Test | Wrong program |
| --- | --- | --- | --- |
| `#6357.5b533588` | the first issue starts at the next try, as attempt 1 | `goes-back.test.ts`, "the start" | the base |
| `#6357.5b533588` | the wait is 10 s again after that | `goes-back.test.ts`, "the wait after it" | the base |
| `#6357.91c0c3d7` | the other agent's issues start as they do today | `other-agent.test.ts` | the twin `one-agents-version-refuses-all`; the base passes |

**No run of this suite has been made**, nor a type check: this job builds and installs nothing.

## Sources read

- The issue's body, and `docs/technical-design.md#attempt-and-plan` as `scripts/design-section.mjs` prints it.
- At the base: `packages/hub/src/work.ts`, `starts.ts`, `work-bounds.ts`, `beat.ts`, `adapter-facts.ts`,
  `process-versions.ts`, and the `test.clock` method in `core.ts` and `server.ts`.
- The suites `tests/acceptance/1332/`, `6359/`, `6363/` and `5168-redraft-a/`, `tests/acceptance/29/h-d.ts`, and
  `tests/acceptance/1832/README.md` for the twin's form.

## Surfaces

- `World` of `tests/acceptance/1332/helpers.ts`: a real hub (`deep hub run`), the played forge and played agents. Its
  forge numbers issues from #100, so the three ready issues are #100, #101 and #102.
- `deep work "<scope>"`, `deep inbox answer`, `deep work show --json`, and the record's `work.attempt` and
  `start.refused`.
- `test.clock`, which the hub serves under `DEEP_HUB_TEST_CLOCK_STEPS=1`. The hub's clock is the wall clock plus the steps.
- The agent's `--version`. The issue counts these calls, so a call is read here as a try. `PlayedVersion` changes one
  line of #1332's played agent: its version comes from a file a test replaces whole, and each `--version` call is
  logged with its version and time. `deep work` itself asks for the version once, before the approval, and is not counted.

## Time

The clock steps 8 s at a time, about once a second, since the hub reads a jump of 10 s as the machine's sleep. The
waits before the agent goes back are 10, 20, 40, 80 and 160 s, so the next one is the 5 minutes the issue's scope caps it at.

- "Not before the next try" is read for 30 s of real time with no step, against a wait of 5 minutes.
- "10 s again" is read from two `--version` calls on the hub's clock. The second must come at least 9 s after the first
  (1 s is left for the played agent's own start) and within about 75 s, where a wait that was not reset is 5 minutes.
  A wait reset to some other length under that is not told apart from 10 s.

## What each test should fail on

**The start, on the base.** Each pass refuses all three issues and the next pass 2 s later does it again, so every setup
step holds. Once the version is covered the next pass starts an attempt. The first `must` after `goBack()` fails:
`#100 started as attempt 1 at once, not at the next try, ...`. It names #101 or #102 if the version changed in the
middle of a pass.

**The wait after it, on the base.** The setup holds the same way. Attempt 1 is killed in its turn with the agent on
99.0.0 again. The pass that settles it refuses #100 and at once the next issue, a second `--version` call well under 9 s
later. The last `must` fails: `the first wait after a start is 10 s, and claude-code on 99.0.0 was asked for its version
again after 0.x s`.

**The other agent, on the base.** It passes: a refused start frees its slot and the pass goes on to the next issue.

**The other agent, on `one-agents-version-refuses-all`.** One line of `begin` in `packages/hub/src/starts.ts` asks
whether every approved agent is on a covered version, not whether the agent whose turn it is is. #100 starts, since both
are covered then. Codex moves to 99.0.0, #100's attempt is killed, and #101 is refused although its turn is Claude
Code's. The `must` in `startsInItsTurn` fails after 4 minutes: `#101 never started: its turn is claude-code's, ...`.

## Readings where the issue leaves something open

- **The next try** is the one already due when the agent went back; nothing makes it come sooner.
- **After that** is after the start. The attempt that started is killed, since the run has one slot, and the first
  refusal after it is followed by a try 10 s later.
- **The issues whose turn is the other agent's.** Approved agents take turns by an issue's attempts, so a first attempt
  is Claude Code's and a second is Codex's. #100's first attempt is killed to make its turn Codex's. #101 is read in the
  pass that refuses Codex, and #102 later, once Codex has been refused.

## Running

```
npm run build --workspaces
cargo build --locked -p deep-hook -p deep-evidence
node scripts/throttle.mjs test --wait <min> -- npx vitest run --root tests/acceptance/6357-redraft-ac2-ac3-a --no-file-parallelism
node_modules/typescript/bin/tsc -p tests/acceptance/6357-redraft-ac2-ac3-a/tsconfig.json
```
