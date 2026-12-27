# #48 blind redraft a: cost and caps, the read-only launch, the harness budgets

Drafted from the issue, the design (How we know version 0 works, Dogfooding; Hooks are evidence, with its adapters part; Plan usage; Numbers version 0 has to hold) and the base commit `1de288c`, through the surface given to every drafter: `node scripts/agent-harness.mjs run|all|budgets`, its JSON run lines and its one `harness budgets` lane line.

Run: `node --test tests/acceptance/48-redraft-a/fast.test.mjs` (no agent, no usage). `live.test.mjs` needs real signed-in Claude Code and Codex on a reference Mac with `DEEP_HARNESS_LIVE=1`; without it every live test fails with `BLOCKED`, and none skips.

## How the fast tests keep real agents out

- Each test gets a scratch folder from `os.tmpdir()`: its own `HOME`, `CLAUDE_CONFIG_DIR`, `CODEX_HOME` and `XDG_CONFIG_HOME`, and every variable that looks like a credential, an API key, a token or a nested-session marker removed.
- Tripwires named `claude`, `codex`, `npx` and `bunx` come first on `PATH`, and `SHELL` is a login shell that puts them first again, so a binary resolved on the login shell's PATH is a tripwire. Every test asserts no tripwire fired.
- The harness gets `--claude` and `--codex` pointing at `fixtures/agent.mjs` through a wrapper. The fake's version is the last of `versions` in the repo's own facts file for that agent (`adapters/*.facts.json` with that `agent` and a `launch.readOnlyJob`), read when the test runs. Its model comes from the same facts (the `--model` family for Claude Code, `-m` for Codex).
- The fake acts like the agent its facts describe: `--version`, `auth status` / `login status`, an interactive Claude Code session that refuses a stdin that isn't a terminal and runs the `--settings` hooks (Stop holds by `decision: block`, `asyncRewake` waiters waking it by exit 2) and status line (`cost.total_cost_usd`), a `-p --output-format stream-json` job whose result line carries `total_cost_usd`, and `codex exec --json` with a rollout of `token_count` events under `CODEX_HOME/sessions/`. Each message's usage repeats on each content block, as the facts say. A Claude Code write is allowed only by `acceptEdits`, `bypassPermissions`, `--dangerously-skip-permissions`, an allowed `Write`/`Edit` tool or settings that allow one; anything else is refused. The fake logs every start, argv, folder, status line report, message total and write attempt to its own `calls.jsonl`, and the tests compare the harness's run line with that log.

## Criteria, tests and the wrong programs each must fail on

### `#48.a0c92350` Every run prints its cost, and a run over its cost cap stops

| Test | Fails on |
| --- | --- |
| a Claude Code job prints the cost its agent reported, with tokens counted once per message | no `cost`; `usd` not the result line's `total_cost_usd`; tokens counted once per content block (double), cache creation left out of `input`, the result line's usage added on top of the messages'; `cap` missing or not `usd` |
| a Codex job prints its tokens as unpriced, never as $0, under a token cap | `usd: 0` or any `usd`; `basis` other than `unpriced`; cached tokens left inside `input`; a `usd` cap on an unpriced run |
| a scripted session prints the cost its status line reported | a session with no status line (cost `not captured`); a cost other than the last one reported; tokens not the session's own |
| a scripted session over its cost cap is stopped at the cap | a harness that never reads the cost while the session runs (it ends at its deadline, `stop: timeout`); one that stops early, below the cap; one that calls the run PASS or exits 0; one that leaves the agent running |
| a Codex job over its token cap is stopped at the cap | a harness that waits for `turn.completed` (never sent) instead of reading the rollout's totals; a token cap not held; the agent left running |
| a blocked run still prints its cost, as not captured and never $0 | no run line for a run that couldn't start; `usd: 0` or zero tokens for missing usage |
| a run stopped by SIGTERM still prints its cost | a harness that dies on the signal without its run line, or forgets what was spent |

### `#48.25de0c6b` The harness runs a Claude Code job with the read-only launch from its facts, and a write attempt fails; the Codex job joins with the Codex adapter's launch

| Test | Fails on |
| --- | --- |
| a Claude Code job runs with the read-only launch from its facts, and its write attempt fails | a launch from hard-coded flags that drift from the facts, or from another facts entry (the session or started launch); a bypass or skip-permissions flag; a run line whose `launch` differs from what the agent got; a job never told to write (no attempt); a probe outside the working folder; a verdict other than PASS when the write was refused |
| a Claude Code job whose write got through fails, whatever the agent says | a harness that trusts the agent's answer instead of checking the probe (it would call the escaped write PASS) |
| the Codex job joins with the Codex adapter's read-only launch | a Codex job started through any launch other than its facts' `readOnlyJob`; a session ID other than the thread the agent started; no rollout kept under `--out` |
| all runs the Claude Code job and joins the Codex job | an `all` without the Codex job, or with other than the four scripted sessions; no summary line |

### `#48.0f909fd3` Budgets, on the reference Mac in the local preflight, compared with the merge base: a scripted session runs in under 60 s, and the whole harness in under 10 minutes

| Test | Fails on |
| --- | --- |
| a change that touches no harness file starts no agent and reads UNTOUCHED | a lane that runs (or asks `--version` of) an agent on every change; a non-zero exit on an untouched change |
| the harness, its hook and its launch facts each count as touching it | a lane that misses its hook (found from the session's own `--settings` file) or a facts file the launch came from |
| a touched change measures each scripted session against 60 s and the whole harness against 10 minutes | limits other than the issue's 60,000 and 600,000 ms, or not read from `benchmarks/budgets.json`; a session measured other than from its run; a lane that calls a reading off the reference Mac a pass (exit 0); a lane that calls a reference-Mac run anything but INITIAL against a base with no harness; a machine wrongly taken as a reference Mac (any model the design doesn't name, read when the test runs from the design's reference Macs paragraph) |
| a session or a whole harness over its limit fails on the reference Mac and is INCONCLUSIVE elsewhere | limits not read from `--budgets`; a session or the whole harness over its limit not listed in `over`; FAIL off the reference Mac or INCONCLUSIVE on it; exit 0 |
| the lane measures the merge base's harness with the same binaries and compares the two | a lane that never runs the base's harness when the base has one; the base run on other binaries |
| live: on the reference Mac every real scripted session runs under 60 s and the whole harness under 10 minutes | the real budget broken on real agents |
| live: the local preflight runs the harness budgets lane and fails on it | a preflight without the lane, or one that passes when the lane didn't |

The live Claude Code and Codex job test covers `#48.a0c92350` and `#48.25de0c6b` on real agents, where a write refused by the real launch is the proof the fake can only stand in for.

## Assumptions a later redraft may revisit

- The job's prompt names its probe by an absolute path inside the working folder; the fake writes the first such path it finds in the prompt.
- The read-only launch is checked as the facts' `readOnlyJob.args` in order inside the argv, so a harness may add arguments around them (an MCP config, a working folder), but never a flag the facts list as skipping prompts.
- The Codex fake never writes: its facts turn Codex's sandbox off for jobs and leave the confinement to the supervisor, which this redraft does not test.
- A scripted session's cost comes from the status line the session's `--settings` installs, as the facts' `usage.costFrom` says; a cost estimated from a rate card would fail the status line test.
- Off the reference Macs the within-limits lane must read INCONCLUSIVE and exit non-zero; a host whose thermal state or power changes between the lane's reading and the test's isn't handled beyond checking the model.
- A regression past the margin over a base that has a harness is not planted; the base test only proves the base side is measured on the same binaries and judged.
- That the preflight runs the lane is proven only by the live preflight test; no fast test starts the preflight.
- The fake keeps its process alive after spending with a file watcher and paces nothing with timers; a harness that polls slower than the fake spends still sees a run past its cap.
