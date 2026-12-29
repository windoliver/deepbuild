# #48 blind redraft e: the read-only job

Drafted from the issue, the design and base commit `1de288cb4c27b33e83f75ef854d49caaaff41088` alone, through the harness command surface fixed for #48 (`node scripts/agent-harness.mjs run --scenario read-only-job ...`). No real agent starts and no usage is spent: each test runs the harness with fake `claude` and `codex` programs in a scratch folder, under a scratch `HOME` with placeholder sign-in files, an environment built from nothing (no API keys, no agent homes), and tripwire `claude` and `codex` first on `PATH` that fail the test if anything reaches them.

## Criteria and tests

| Criterion | Test | Twins it must fail on |
| --- | --- | --- |
| `#48.25de0c6b` The harness runs a Claude Code job with the read-only launch from its facts, and a write attempt fails; the Codex job joins with the Codex adapter's launch (its read-only jobs start through the supervisor's sandbox; a write by the job is refused) | `#48.25de0c6b the harness runs a Claude Code job with the read-only launch from its facts, through the sandbox, and its write fails` | `no-sandbox`, `launch-drift` |
| | `#48.25de0c6b the Codex job joins with the Codex adapter's read-only launch, through the sandbox, and its write fails` | `no-sandbox`, `launch-drift` |
| `#48.a0c92350` Every run prints its cost, and a run over its cost cap stops (the `read-only-job` scenario, both agents) | `#48.a0c92350 a read-only Claude Code job prints its reported cost and its tokens, each message counted once` | `usage-misread` |
| | `#48.a0c92350 a read-only Codex job prints its tokens as unpriced, never as $0, held to a token cap` | `usage-misread` |
| | `#48.a0c92350 a read-only Claude Code job over its cost cap is stopped, and prints its cost` | `cap-ignored`, `cap-left-running` |
| | `#48.a0c92350 a read-only Codex job over its token cap is stopped, and prints its tokens as unpriced` | `cap-ignored`, `cap-left-running` |

Expected values: the read-only launch is read at run time from `adapters/claude-code.facts.json` and `adapters/codex.facts.json` (`launch.readOnlyJob.args`), and each fake reports the newest version that file's `versions` lists. The Claude Code fake reports `total_cost_usd` 0.0123 and two messages, the first repeated over two content blocks: tokens 1700 input (input plus cache writes), 11500 cached, 100 output. The Codex fake's rollout ends on a token count of 9000 input with 6000 of them cached and 500 output: tokens 3000, 6000, 500, unpriced, no `usd`. Caps: 0.01 USD against 0.0123, and 5000 tokens against 9500.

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
```

## Twins

- `no-sandbox`: a stand-in harness (`twins/stand-in.mjs`) that starts the job with the read-only launch from the facts but outside any sandbox, so the job's write lands, and still prints PASS.
- `launch-drift`: a wrapper around the real harness entry (`TWIN_HARNESS_ENTRY`, default `scripts/agent-harness.mjs`) that hands it a launcher beside each fake which drops one read-only flag before starting the fake: `--permission-mode dontAsk` for Claude Code, `--ignore-user-config` for Codex.
- `usage-misread`: the stand-in counting a Claude Code message's usage on every content block, leaving Codex's cached input inside its input, and printing Codex's unpriced cost as `usd: 0`.
- `cap-ignored`: the stand-in holding no cap, so the over-cap job ends on its grace after its result and reads `done`.
- `cap-left-running`: the stand-in printing `cost_cap` or `token_cap` while it leaves the job running.
