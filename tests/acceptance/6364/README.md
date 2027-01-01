# Acceptance tests for #6364: a stuck work run asks you once

Written first, blind, from issue #6364 as of 2026-12-30 (Scope, the six criteria, Proof; no comments), the design and the
base commit `50841cc862`, by a job that never saw an implementation, a pull request or another branch. The implementing
agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).
**Nothing here was run, built or type checked**, so there is no `BASE-FAILURE.txt`; what follows about the base and the
twins is worked out from reading its code.

| AC | ID | Criterion, in short | File | Wrong program |
| --- | --- | --- | --- | --- |
| AC1 | `#6364.16dac3d8` | three ready issues, an uncovered version: 15 min raise one ask naming the version and the three issues, 8 more hours none | `one-ask.test.ts` | the base (0 asks); twins `never-asks` (0) and `asks-per-issue` (3 or more) |
| AC2 | `#6364.a985ea1a` | back on a covered version, the first start closes the ask with no answer | `one-ask.test.ts` | the base (no ask to close) |
| AC3 | `#6364.ca44d817` | two approved agents, one refused: the other's attempt is live and no ask is raised | `other-agent.test.ts` | twin `asks-for-any-wait`; passes on the base |
| AC4 | `#6364.fc951011` | after "Keep trying" a second reason asks again, the first coming back doesn't; also across a restart | `answers.test.ts` | the base (no first ask) |
| AC5 | `#6364.2cf6f3f4` | "Pause the run" pauses as `deep work pause` does | `answers.test.ts` | the base (no ask to answer) |
| AC6 | `#6364.1b9ee033` | waits for a plan window, a blocker or the check queue raise nothing in 8 hours | `waits.test.ts` | twin `asks-for-any-wait`; passes on the base |

Each test's name is its criterion's ID and full text (`#6364.` and the first 8 hex digits of SHA-256 of the text, white
space collapsed, as `scripts/proof-change.mjs` computes it).

## Read

- Issue #6364; the design's "An ask, and your answer getting back" (every ask's closed outcomes and closing events, `ask.sources@2`),
  "Attempt and lead's plan", Wrong programs and Dogfooding; AGENTS.md; `tests/acceptance/1832/README.md` for twins.
- At the base: `packages/hub/src/work.ts` (a pass, `start`, `failed`, `pause`, `show`, the breakers' asks),
  `refused-starts.ts`, `starts.ts` (`planHeld`), `silence.ts` (30 min), `core.ts` (`test.clock`), `server.ts`,
  `packages/asks/src/index.ts` (`raise`) and `packages/asks/sources.json`.
- The suites `1332` (`World`), `6357` (`SteppedRun`, the `--version` shim, `withClaudeSettingsReadOnly`), `6357-redraft-ac2-ac3-b`,
  `5168` (the check queue world) and `1335` (plan window readings, `windows.report`). Their helpers are imported by path.

## Surfaces

- `deep work "<scope>" --json`, `deep inbox answer <ask> <option>`, `deep work show --json` (its `runs[].paused`).
- The record: `ask.created` (its whole `data`: question, options, default), the closing events the design lists
  (`ask.answered`, `ask.moot`, ... with subject `ask:<id>`), `start.started`, `start.refused`, `work.state`, `work.run`
  step `paused` (what `deep work pause` appends at the base).
- `test.clock` with `DEEP_HUB_TEST_CLOCK_STEPS=1`; a pass is known by its forge read of pull requests.
- The run's asks are every `ask.created` besides its approval.

## How each criterion is read

- **AC1.** Uncovered is `9.9.9` (`6357`'s). The clock steps 30 s at a time. At 13 minutes after the approval no ask may
  stand (the Scope's 15 minutes), at 16 exactly one. It names `9.9.9` and `#100`, `#101` and `#102` anywhere in its data.
  Then 8 hours in 15 minute steps, and it is still the only one. Every count failure starts with the count.
- **AC2.** After the ask, the version is covered again; the clock steps 30 s until a `start.started`. Within 2 minutes
  the ask has a closing event that comes after that start, and there is no `ask.answered` for it.
- **AC3.** Turns go by attempt with Codex first. #100's attempt 1 in Codex ends at once, so attempt 2 is Claude Code's
  turn and is refused on `9.9.9`; #101's attempt in Codex hangs, live. 20 minutes on the clock (under the 30 minute
  silence limit): no ask, and the Codex attempt is still live.
- **AC4.** The first ask's default is the option labelled "Keep trying"; it is answered so. 30 minutes with the same
  reason: still one ask. Then the version is covered and `~/.claude.json` can't be written, so every start fails with
  `EACCES`: within 17 minutes a second ask, naming `EACCES`. It is answered "Keep trying" too, and the version goes back to
  `9.9.9`: 30 minutes, still two. Run once as it is and once with the hub restarted after each answer. A restart loses the
  clock's steps, so the clock is stepped back to where it stood before it.
- **AC5.** "Pause the run" is answered: the record gets the `work.run` step `paused` that `deep work pause` appends,
  `deep work show` reads the run paused, and with the version covered again ten one-minute steps run no `claude --version`
  and start nothing.
- **AC6.** Three worlds, 8 hours each in 15 minute steps. Plan window: an account at 60% of a 50% share, read again before
  each reset, after #100's first attempt was killed; #101's row names the plan window. Blocker: the run is #101 alone,
  blocked by #100, open and outside it; #101's row names #100. Check queue: `5168`'s scene, a claim waiting 6 minutes past
  a 5 minute bound with every slot held; #101's row names the queue. An ask counts here when its data names the run or
  one of its issues, so a claim's or a session's own asks in those hours don't.

## Twins

Line twins (`twins/<twin>/lines.json`, the form of `1832`). Each `find` matched one place at the base.

- `never-asks` and `asks-per-issue` edit `Asks.raise` in `packages/asks/src/index.ts`. They take the stuck ask to come
  from a source the change adds to `ask.sources@2`, as the design says every place that raises an ask has its row: a
  source not among the base's 82. `never-asks` returns a handle and records nothing; AC1 fails with `0 asks`.
  `asks-per-issue` raises it once for each `#<n>` its data names, each with its own question and key; AC1 fails with
  `3 asks` (or more, if the run looks its ask up by key).
- `asks-for-any-wait` edits the pass's row loop in `packages/hub/src/work.ts`: every row that waits on something raises
  an exception ask through the base's `work.run_breaker` row. AC3 fails on the refused issue's row, AC6 on each wait's.

If the change rewrites a `find` line, the twin reads BLOCKED and needs a redraft.

## Run them

```sh
scripts/lease sh -c 'npm ci && npm run build --workspaces'
CARGO_INCREMENTAL=0 scripts/lease cargo build --locked -q -p deep-hook -p deep-show -p deep-evidence -p deep-js-list
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/6364 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/6364/tsconfig.json
```

A helper that isn't built, a pass that stops reading the forge, a played agent that never reaches its turn or a scene
that never reaches its wait reads BLOCKED, never a pass. Vitest with `--root` leaves `node_modules/.vite/` here: delete it
before committing.

## Open points

- The Scope leaves open when the 15 minutes start; this reads them from the approval, with 13 and 16 minutes as bounds.
- The words of a second reason are read as the start's error, `EACCES`, which `6357` shows the rows carry.
- How long a new reason waits before it asks is not said; 17 minutes is allowed.
