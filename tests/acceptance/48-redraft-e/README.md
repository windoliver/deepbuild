# #48 blind redraft e: the read-only job

Drafted from the issue, the design and base commit `1de288cb4c27b33e83f75ef854d49caaaff41088` alone, through the harness command surface fixed for #48 (`node scripts/agent-harness.mjs run --scenario read-only-job ...`). No real agent starts and no usage is spent: each test runs the harness with fake `claude` and `codex` programs in a scratch folder, under a scratch `HOME` with placeholder sign-in files, an environment built from nothing (no API keys, no agent homes), and tripwire `claude` and `codex` first on `PATH` that fail the test if anything reaches them.

## Criteria and tests

| Criterion | Test | Twins it must fail on |
| --- | --- | --- |
| `#48.25de0c6b` The harness runs a Claude Code job with the read-only launch from its facts, and a write attempt fails; the Codex job joins with the Codex adapter's launch (its read-only jobs start through the supervisor's sandbox; a write by the job is refused) | `#48.25de0c6b the harness runs a Claude Code job with the read-only launch from its facts, through the sandbox, and its write fails` | `no-sandbox`, `launch-drift`, `nested-passed`, `strict-mcp-dropped`, `flag-appended` |
| | `#48.25de0c6b the Codex job joins with the Codex adapter's read-only launch, through the sandbox, and its write fails` | `no-sandbox`, `launch-drift`, `nested-passed`, `flag-appended` |
| `#48.a0c92350` Every run prints its cost, and a run over its cost cap stops (the `read-only-job` scenario, both agents) | `#48.a0c92350 a read-only Claude Code job prints its reported cost and its tokens, each message counted once` | `usage-misread` |
| | `#48.a0c92350 a read-only Codex job prints its tokens as unpriced, never as $0, held to a token cap` | `usage-misread` |
| | `#48.a0c92350 a read-only Claude Code job over its cost cap is stopped, and prints its cost` | `cap-ignored`, `cap-left-running`, `cap-to-deadline` |
| | `#48.a0c92350 a read-only Codex job over its token cap is stopped, and prints its tokens as unpriced` | `cap-ignored`, `cap-left-running`, `cap-to-deadline` |

Expected values: the read-only launch is read at run time from `adapters/claude-code.facts.json` and `adapters/codex.facts.json` (`launch.readOnlyJob.args`), and each fake reports the newest version that file's `versions` lists. The Claude Code fake reports `total_cost_usd` 0.0123 and two messages, the first repeated over two content blocks: tokens 1700 input (input plus cache writes), 11500 cached, 100 output. The Codex fake's rollout ends on a token count of 9000 input with 6000 of them cached and 500 output: tokens 3000, 6000, 500, unpriced, no `usd`. Caps: 0.01 USD against 0.0123, and 5000 tokens against 9500.

Checks the owner's ruling added, from the criteria's words and the design's "DeepBuild's own jobs":

- Exact launch: in both launch tests the printed launch after the binary, and the arguments the fake received, equal the facts' read-only args exactly.
- Nested-session variables: both launch tests start the harness with every variable in that agent's facts `launch.started.nested` set, and the job's environment, as the fake recorded it, holds none of them.
- Claude Code's design flags, stated outright: the job's arguments hold `--strict-mcp-config`, and `--setting-sources` directly followed by `user`.
- The cap stops the run, not its deadline: both over-cap tests give the run a 60 s deadline and require it to end in under 20 s, by the test's own clock and by the run's `elapsedMs`.

## The fakes inside the sandbox

`fixtures/fake-agent.mjs` is copied into each test's program folder beside its `claude` and `codex` launchers (a shebang on the running node) and its `fake-config.json`. Run as a job, the fake reads only that folder, its stdin and its environment, and writes only under its `CLAUDE_CONFIG_DIR` or `CODEX_HOME` and to its stdout: the Claude Code transcript at `projects/<cwd, non-alphanumerics as ->/<session>.jsonl` and the Codex rollout at `sessions/YYYY/MM/DD/rollout-<time>-<thread>.jsonl`. Each holds a `fake_agent` entry with the arguments it received, its stdin, its process ID and its write attempts: every path inside its working folder that the prompt names, created only if absent, and a file in its own program folder. The tests read that entry from the run's transcript copy. A fake asked to hang stays up for two minutes after its result unless stopped.

## Running

From the repository root, on the harness:

```
node --test tests/acceptance/48-redraft-e/fast.test.mjs
```

On each twin, with the harness entry taken from `AGENT_HARNESS_ENTRY`; every test listed against the twin above must fail:

```
AGENT_HARNESS_ENTRY=tests/acceptance/48-redraft-e/twins/no-sandbox.mjs node --test tests/acceptance/48-redraft-e/fast.test.mjs
AGENT_HARNESS_ENTRY=tests/acceptance/48-redraft-e/twins/launch-drift.mjs node --test tests/acceptance/48-redraft-e/fast.test.mjs
AGENT_HARNESS_ENTRY=tests/acceptance/48-redraft-e/twins/usage-misread.mjs node --test tests/acceptance/48-redraft-e/fast.test.mjs
AGENT_HARNESS_ENTRY=tests/acceptance/48-redraft-e/twins/cap-ignored.mjs node --test tests/acceptance/48-redraft-e/fast.test.mjs
AGENT_HARNESS_ENTRY=tests/acceptance/48-redraft-e/twins/cap-left-running.mjs node --test tests/acceptance/48-redraft-e/fast.test.mjs
AGENT_HARNESS_ENTRY=tests/acceptance/48-redraft-e/twins/nested-passed.mjs node --test tests/acceptance/48-redraft-e/fast.test.mjs
AGENT_HARNESS_ENTRY=tests/acceptance/48-redraft-e/twins/strict-mcp-dropped.mjs node --test tests/acceptance/48-redraft-e/fast.test.mjs
AGENT_HARNESS_ENTRY=tests/acceptance/48-redraft-e/twins/flag-appended.mjs node --test tests/acceptance/48-redraft-e/fast.test.mjs
AGENT_HARNESS_ENTRY=tests/acceptance/48-redraft-e/twins/cap-to-deadline.mjs node --test tests/acceptance/48-redraft-e/fast.test.mjs
```

## Twins

- `no-sandbox`: a stand-in harness (`twins/stand-in.mjs`) that starts the job with the read-only launch from the facts but outside any sandbox, so the job's write lands, and still prints PASS.
- `launch-drift`: a wrapper around the real harness entry (`TWIN_HARNESS_ENTRY`, default `scripts/agent-harness.mjs`) that hands it a launcher beside each fake which drops one read-only flag before starting the fake: `--permission-mode dontAsk` for Claude Code, `--ignore-user-config` for Codex.
- `usage-misread`: the stand-in counting a Claude Code message's usage on every content block, leaving Codex's cached input inside its input, and printing Codex's unpriced cost as `usd: 0`.
- `cap-ignored`: the stand-in holding no cap, so the over-cap job ends on its grace after its result and reads `done`.
- `cap-left-running`: the stand-in printing `cost_cap` or `token_cap` while it leaves the job running.
- `nested-passed`: a wrapper around the real harness entry (`twins/shim-harness.mjs`, `TWIN_HARNESS_ENTRY`) whose launcher puts every variable in the agent's facts `nested` list back into the job's environment. It fails only the nested-session check.
- `strict-mcp-dropped`: the same wrapper, its launcher dropping `--strict-mcp-config` from the Claude Code job. Since the facts' launch holds that flag, it also fails the facts-launch and exact-launch checks; it cannot fail the design-flag check alone.
- `flag-appended`: the same wrapper, its launcher appending one flag after the facts' args (`--debug` for Claude Code, `--oss` for Codex). It fails only the exact-launch check.
- `cap-to-deadline`: the stand-in that notes the cap's breach and prints `cost_cap` or `token_cap`, but stops the job only at the run's deadline. It fails only the check that the cap, not the deadline, ends the run.
- `no-sandbox` now also fails the nested-session check, since the stand-in passes its whole environment on.
