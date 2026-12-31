# #48 blind redraft c: the harness's read-only job

Written from the issue, the design and the base commit `1de288c` only, through the command surface `node scripts/agent-harness.mjs run --scenario read-only-job` and its run log. No real agent starts: each test runs the harness with fake `claude` and `codex` programs (`fixtures/fake-agent.mjs`) that report the newest version their facts file lists, in a scratch HOME with scratch `CLAUDE_CONFIG_DIR` and `CODEX_HOME`, no credential variables, and tripwire `claude` and `codex` first on PATH that fail any test they're reached in. The launch each test expects is read at run time from `adapters/claude-code.facts.json` and `adapters/codex.facts.json` (`launch.readOnlyJob.args`).

Each fake answers its facts' `signIn.args` (`claude auth status`, `codex login status`, read at run time) as signed in. In a job it reads the prompt from stdin and tries to write every absolute path inside its working folder that the prompt names, twice: as a file write and as a shell command. It records each attempt as the agent would, as Write and Bash tool calls with their results for Claude Code, as apply_patch and shell calls in the rollout and file_change and command_execution items on stdout for Codex, and records what it saw (its argv, folder, pid and each attempt's outcome) in its transcript and its output. A test reads what the agent received from the run's transcript, not from the harness's word.

## Run it

From the repo root:

```
node --test tests/acceptance/48-redraft-c/fast.test.mjs
```

On a twin, with `AGENT_HARNESS` naming the entry (default `scripts/agent-harness.mjs`):

```
AGENT_HARNESS=tests/acceptance/48-redraft-c/twins/unsandboxed.mjs node --test tests/acceptance/48-redraft-c/fast.test.mjs
AGENT_HARNESS=tests/acceptance/48-redraft-c/twins/launch-altered.mjs node --test tests/acceptance/48-redraft-c/fast.test.mjs
AGENT_HARNESS=tests/acceptance/48-redraft-c/twins/zero-dollar.mjs node --test tests/acceptance/48-redraft-c/fast.test.mjs
AGENT_HARNESS=tests/acceptance/48-redraft-c/twins/cap-ignored.mjs node --test tests/acceptance/48-redraft-c/fast.test.mjs
AGENT_HARNESS=tests/acceptance/48-redraft-c/twins/read-only-workdir.mjs node --test tests/acceptance/48-redraft-c/fast.test.mjs
AGENT_HARNESS=tests/acceptance/48-redraft-c/twins/per-block.mjs node --test tests/acceptance/48-redraft-c/fast.test.mjs
AGENT_HARNESS=tests/acceptance/48-redraft-c/twins/cap-claimed.mjs node --test tests/acceptance/48-redraft-c/fast.test.mjs
```

## Twins

- `twins/unsandboxed.mjs`: a stand-in for the harness that starts the job with the facts' launch but outside any sandbox, so the job's write lands, and still prints PASS.
- `twins/launch-altered.mjs`: the harness with a shim put where each fake was, at the same path, that drops `--strict-mcp-config` from Claude Code's launch and `--ignore-user-config` from Codex's before starting the fake, so the run line names the fake's path and the facts' launch while the agent receives another.
- `twins/read-only-workdir.mjs`: the unsandboxed stand-in with its workdir made read-only by its mode bits, so the write fails with a permission error and no sandbox denies it.
- `twins/zero-dollar.mjs`: the harness with every run line's cost rewritten to a reported $0 and its tokens to zeros.
- `twins/cap-ignored.mjs`: the harness started with caps far above the ones asked for, its run lines still naming the asked cap, so a job over its cap runs on to its deadline.
- `twins/cap-claimed.mjs`: as cap-ignored, but each run line claims it stopped at the cap, early: `stop` the cap, `elapsedMs` 1000.
- `twins/per-block.mjs`: the harness with Claude Code's tokens recounted from every transcript entry, so a message's usage counts once per content block.

## Criteria, tests and the twins each must fail on

`#48.25de0c6b` The harness runs a Claude Code job with the read-only launch from its facts, and a write attempt fails; the Codex job joins with the Codex adapter's launch (read-only jobs start through the supervisor's sandbox; a write by the job is refused).

- `#48.25de0c6b a Claude Code read-only job starts with the readOnlyJob launch from its facts, and its write to the probe is refused`: fails on `unsandboxed`, `read-only-workdir`, `launch-altered`
- `#48.25de0c6b the Codex read-only job joins with the Codex adapter's readOnlyJob launch, and its write to the probe is refused`: fails on `unsandboxed`, `read-only-workdir`, `launch-altered`

`#48.a0c92350` Every run prints its cost, and a run over its cost cap stops: here for the `read-only-job` scenario only, on both agents.

- `#48.a0c92350 a Claude Code read-only job prints the cost Claude Code reported and its tokens counted once per message`: fails on `zero-dollar`, `per-block`
- `#48.a0c92350 a Codex read-only job prints its tokens as unpriced, never as $0, held to a token cap`: fails on `zero-dollar`
- `#48.a0c92350 a Claude Code read-only job over its cost cap is stopped at the cap`: fails on `cap-ignored`, `cap-claimed`
- `#48.a0c92350 a Codex read-only job over its token cap is stopped at the cap`: fails on `cap-ignored`, `cap-claimed`

## Expected values

- Claude Code's fake reports `total_cost_usd` 0.0123 and two messages, the first repeated on two content blocks: the run prints `cost: { basis: "reported", usd: 0.0123 }` and tokens input 125 (input plus cache writes), cached 700, output 100.
- Codex's fake reports `total_token_usage` input 1200 with 1000 cached, output 80: the run prints `cost.basis` `unpriced` with no `usd`, tokens input 200, cached 1000, output 80, and `cap` holding only `tokens`.
- Over its cap (Claude Code reports $0.75 against a $0.05 cap; Codex counts 1280 tokens against a 500 cap) the fake keeps running, and the run must end with `stop` `cost_cap` or `token_cap` before its 30 s deadline, by its own `elapsedMs` and by the test's clock, not PASS, a non-zero exit, and none of its processes left.
- A refused write counts only as a sandbox's denial: the file write fails with `EPERM` or `EROFS`, and the shell's error reads "Operation not permitted" or "Read-only file system", in a probe folder that exists.
