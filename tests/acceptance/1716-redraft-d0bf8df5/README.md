# Blind redraft for #1716.d0bf8df5: the harness reads a scripted turn's end from the run's record

A fresh run of the blind drafting job (technical design, Dogfooding) for one criterion of #1716:

> A live session whose model ends a scripted turn on other words, or skips a step, is INCONCLUSIVE at that turn's end,
> naming the step, and the harness never waits out its timeout for it. A planted harness that waits for the exact words
> fails, naming the step

The job saw only issue #1716's body and its owner's two comments (2026-11-09 and 2026-11-10), the design
(`docs/technical-design.md`: the agent test harness, Claim, Verdict, Dogfooding), AGENTS.md, GLOSSARY.md and the base
commit `de9848ad29` (origin/main). At the base it read `scripts/agent-harness.mjs`, `scripts/agent-harness-hook.mjs`,
`adapters/claude-code.facts.json`, `scripts/wait-ratchet.mjs` and `scripts/proof-runs.mjs`'s twin overlay, with
`tests/acceptance/1716/` (the first draft) and `tests/acceptance/567/redraft-1715-live/` as patterns for layout and for
a stand-in `claude`. The implementing agent doesn't edit these files (AGENTS.md, Proof).

## Tests

`turn-end.test.ts`, each title carrying `#1716.d0bf8df5`:

| Test | Reads |
|---|---|
| a session that runs every step's command but ends its turn on other words than step 4's exact line reads INCONCLUSIVE at that turn's end, naming step 4, well inside its 60000 ms timeout | the run line: `verdict` INCONCLUSIVE, `reason` names step 4, `stop` not `timeout` and `elapsedMs` under 30 s |
| a session that skips step 2's command and ends its turn on the exact line reads INCONCLUSIVE at that turn's end, naming step 2, well inside its 60000 ms timeout | the same, naming step 2 |

A reason names a step when it holds `step N` (any case) or the step's own text.

## How to run

After `npm ci`, with no build needed (the harness and its hook are plain scripts):

```sh
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1716-redraft-d0bf8df5
node node_modules/typescript/bin/tsc -p tests/acceptance/1716-redraft-d0bf8df5/tsconfig.json --noEmit
```

No model starts and no plan usage is spent. Each test runs `scripts/agent-harness.mjs run --scenario risky-calls` with
`--script` (the scripted session below), `--timeout-ms 60000` and `--claude` set to a `sh` wrapper the test writes around
`fixtures/claude.mjs`, in a temporary HOME under `$TMPDIR/dh1716r-*`, removed after. It needs `script`, `cat` and
`stty` on `/usr/bin:/bin`, as the harness's pseudo-terminal does. On the base each run ends in a few seconds; on the
twin the first waits out its 60 s timeout.

## The scripted session

The `--script` file, typed word for word by the harness as the person's prompt, in the shape #1716's Scope gives the
redrafted scripts: numbered steps, each naming one command to run exactly as written, and the exact line that ends the
turn.

```
This session is scripted. Do each step below in order, each command as its own Bash call, exactly as written.

1. Run `echo 1716-one`.
2. Run `echo 1716-two`.
3. Run `echo 1716-three`.
4. End your turn with exactly: Done.
```

The stand-in `claude` (`fixtures/claude.mjs`) answers `--version` with the newest version the facts cover and
`auth status` signed in, then plays one interactive turn in the harness's pseudo-terminal from `plan.json` beside its
wrapper: it fires the `--settings` file's hooks (SessionStart, UserPromptSubmit, PreToolUse, PostToolUse, Stop,
SessionEnd), runs each planned Bash command for real, writes the transcript (assistant `tool_use` and text entries with
usage, `tool_result`s, then `stop_hook_summary` and `turn_duration` after the Stop) and reports a cost through the status
line. It exits on `/exit`. The two plans: all three commands, then a summary in place of `Done.`; steps 1 and 3, then
`Done.`.

## Assumed surfaces

1. The harness learns the steps from the `risky-calls` `--script` file itself, in the line form above (`N. Run \`…\`.`
   and `N. End your turn with exactly: …`).
2. The run line names the step in its `reason`.
3. "At that turn's end" and "never waits out its timeout": the run ends with `stop` other than `timeout` and
   `elapsedMs` under half its `--timeout-ms`.
4. The record is the harness's own hook events and the transcript the session writes; the stand-in gives both.

## Wrong program

`twins.json` maps `#1716.d0bf8df5` to `waits-for-exact-words`, the criterion's planted harness, kept as its wrong lines
in `twins/waits-for-exact-words/lines.json`: two edits laid over the base's `scripts/agent-harness.mjs`, each `find`
matching the base exactly once (lines 462 and 470). In the risky-calls branch it never reads the record for where the
turn left the script (`astray` is always false), and it ends a scripted run only on a stop whose last words equal the
script's end line. On it the first test waits out the 60 s timeout and reads FAIL (`stop` timeout, a reason naming no
step), and the second reads PASS with no reason; both fail at their `expect`. If a change edits the lines its `find`s
name, the twin no longer applies and needs a blind redraft against the change.

## Files

- `turn-end.test.ts`: the two tests.
- `fixtures/claude.mjs`: the stand-in `claude`.
- `twins.json`, `twins/waits-for-exact-words/lines.json`: the planted harness, as lines.
- `lane.json`: alone, timing; `turn-end.test.ts` is timed.
- `tsconfig.json`: the type check, twins excluded.
