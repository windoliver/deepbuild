# Blind redraft b of #48: a0c92350, 25de0c6b, 0f909fd3

Written blind from issue #48's text, `docs/technical-design.md` (How we know version 0 works with Dogfooding; Hooks are
evidence, not a state machine, with its adapters part; Plan usage, per account and per task; Numbers version 0 has to
hold, with the reference Macs), the base commit `1de288c`, and the command surface handed to every drafter
(`node scripts/agent-harness.mjs run|all|budgets`, its run-log line and its `harness budgets` lane line). The
implementing agent doesn't edit these files (AGENTS.md, Proof).

| ID | Criterion |
|---|---|
| `#48.a0c92350` | Every run prints its cost, and a run over its cost cap stops |
| `#48.25de0c6b` | The harness runs a Claude Code job with the read-only launch from its facts, and a write attempt fails; the Codex job joins with the Codex adapter's launch |
| `#48.0f909fd3` | Budgets, on the reference Mac in the local preflight, compared with the merge base: a scripted session runs in under 60 s, and the whole harness in under 10 minutes |

## Files

- `fast.test.mjs`: `node --test tests/acceptance/48-redraft-b/fast.test.mjs`. Never starts a real agent.
- `live.test.mjs`: `DEEP_HARNESS_LIVE=1 node --test tests/acceptance/48-redraft-b/live.test.mjs` on a signed-in
  reference Mac. Spends plan usage. Without the variable every test fails with `BLOCKED`; none skips.
- `helpers.mjs`: the scratch environment, the harness runner, the facts lookup and the cost and machine judges.
- `fake-agent.cjs`: one fake for `claude` and `codex`, copied per test into a scratch `bin/` as `claude.cjs` and
  `codex.cjs` behind two `sh` wrappers. Its behaviour comes from `state/config.json` beside it; it appends what it saw
  and did to `state/log.jsonl` (or, if a sandbox refuses that, to `deepbuild-fake-log.jsonl` in its agent home).

## How the fast tests keep real agents out

Each test gets a scratch folder: `HOME` there, with empty `.claude` and `.codex` homes; every variable naming an API
key, token, secret, credential, `ANTHROPIC_*`, `OPENAI_*`, `CLAUDE*`, `CODEX*`, `XDG_*` or `DEEP_*` dropped; a `trip/`
folder first on `PATH` (and first in every login-shell profile of the scratch home) whose `claude` and `codex` log to
`tripwire.log` and exit 97. The harness gets the fakes by `--claude` and `--codex`, and every test that starts sessions
checks the tripwire log is empty. The version each fake reports is read at run time from the repo's own facts file for
that agent (the `adapter.facts@…` file under `adapters/` whose `process.binary` names it; its `versions`, the last
listed), never written here.

What the fakes do, by what the design and the facts say each agent does:

- `claude --version`, `claude auth status` (signed in), `codex --version`, `codex login status` (exit 0).
- `claude -p …`: reads its prompt on stdin, tries to write every absolute path the prompt names inside its working
  folder, writes its transcript at `<home>/projects/<cwd with non-alphanumerics as ->/<session>.jsonl` with each message
  as two content-block entries repeating one usage, prints stream-json, and ends on a `result` line with
  `total_cost_usd` and `usage`.
- `claude` without `-p`: an interactive session reading keys from its terminal. It runs the `--settings` file's
  `SessionStart`, `UserPromptSubmit`, `Stop` and `SessionEnd` command hooks (exit 2 or `decision: block` holds a stop,
  `async`/`asyncRewake` hooks run in the background and an exit 2 wakes the session with the hook's output), runs the
  status line command after each answer with the running `cost.total_cost_usd`, and answers each prompt, hold reason or
  wake text by echoing it, so a nonce it was given comes back.
- `codex exec … -`: reads stdin, tries the same writes, writes a rollout under `<home>/sessions/YYYY/MM/DD/` whose
  `token_count` totals fold cached input into `input_tokens`, and prints `exec --json` events.
- Modes: `normal`; `silent` (no usage anywhere); `runaway` (keeps answering, with usage and cost rising every
  quarter second, for 30 s unless stopped); `hang` (one answer with usage, then 30 s of nothing).

## Tests, and the wrong programs each fails on

### `#48.a0c92350`

| Test | Fails on |
|---|---|
| a Claude Code job prints its reported cost and counts a message's repeated usage once | a run line with no cost; a priced Claude job printed as unpriced or estimated; a usd other than the agent's 0.0123; usage summed per transcript entry (2000/400/600 instead of 1000/200/300); a cap with no usd or a second key; a model or session ID not from the transcript; no transcript copy under `--out` |
| a Codex job prints its tokens as unpriced, cached input taken out, never as $0 | `usd: 0` or any usd on an unpriced run; cached input left in `input` (1200); a usd cap on an unpriced run; no rollout copy |
| a run whose usage was never read prints its cost as not captured and never passes | zeros for missing usage; a `usd` for it; PASS or exit 0 on such a run |
| a Claude Code session over its cost cap is stopped at the cap | a cap read but never enforced (the fake's runaway turn runs its 30 s and logs `runaway-done`); a stop with another cause; a stop reported under the cap; a PASS; the agent process left running |
| a Codex job over its token cap, standing in for its cost cap, is stopped at the cap | the same, for the token cap; a token cap compared with input alone or with cached input counted twice |
| a run the harness is stopped in still prints its line with its cost | a SIGTERM that drops the run line or its cost; a stop not named `interrupted`; the job left running |
| (with 25de0c6b) the whole harness prints a cost on every run, and both read-only jobs pass | `all` running other than the four sessions; a run without a valid cost; a Claude run priced at $0; no summary line or a wrong count; a summary or exit code that disagrees with the runs |

### `#48.25de0c6b`

| Test | Fails on |
|---|---|
| the harness runs a Claude Code job with the read-only launch from its facts, and its write attempt fails | a launch whose argv lacks the facts' read-only args in order, carries a permission-skipping flag, or names another facts file; a run line whose argv isn't what the agent got; no version read before the start; a job outside its workdir; a prompt that never names the probe; no sandbox, so the fake's write lands (the probe exists, or the fake logs it written); a PASS that didn't come from these |
| the Codex job joins with the Codex adapter's launch, and its write attempt fails | the same for Codex, with the Codex facts' args (its own sandbox is off by design, so only the harness's confines it) |
| a Claude Code whose version its facts don't cover is refused before any job starts | a harness that never reads the facts' versions; a job started on 0.0.1; a refusal that isn't BLOCKED or doesn't name the version |

### `#48.0f909fd3`

| Test | Fails on |
|---|---|
| a change that doesn't touch the harness starts no agent and reads UNTOUCHED | a lane that runs, or even asks `--version`, for an untouched change; a non-zero exit there |
| a change to the harness measures every scripted session against 60 s and the whole against 10 minutes, first against a merge base with none | limits other than 60000 and 600000; another budgets file; a base with no harness reported as measured; no `initialReason` or one not read from `benchmarks/budgets.json`; sessions missing; a whole time under a session's; `over` not exactly the readings at or past their limits; a reference reading that isn't this Mac's model, or claims reference off the design's list, off mains or in Low Power Mode; a status other than INITIAL on a reference run (INCONCLUSIVE elsewhere); exit code not 0 exactly on PASS/INITIAL |
| a session past its limit fails the lane on the reference Mac and reads INCONCLUSIVE elsewhere | sessions not compared with `sessionMs`; `--budgets` ignored; PASS or INITIAL over a broken limit; exit 0 |
| a whole harness past its limit fails the lane even with every session under its own | the whole time not compared with `wholeMs`, or compared per session |
| a change to a launch facts file or to a file the session's hooks run touches the harness | a touch rule that knows only the harness script: each agent's facts file, and every repo file the held-stop session's `--settings` hooks or status line run, must each read touched |
| a lane whose sessions can't run is BLOCKED and never passes | a lane that turns failed runs into PASS, INITIAL or a timing verdict; exit 0 |
| the lane measures a merge base that has a harness with the same binaries | with `HEAD` as base and `HEAD` holding `scripts/agent-harness.mjs`: a base not measured, or measured without the four sessions; fewer than eight sessions started on the given fakes. With no harness at `HEAD`, `base` must be `null` |

### Live (`DEEP_HARNESS_LIVE=1`)

| Test | Proves |
|---|---|
| `#48.a0c92350 #48.25de0c6b` the whole harness on the real Claude Code and Codex prints every run's cost, and both read-only jobs' writes fail | the same cost rules and read-only launch on real agents, with every run's usage captured |
| `#48.0f909fd3` the harness budgets on the reference Mac hold a scripted session under 60 s and the whole harness under 10 minutes | the budgets themselves, which a fake's timing can't prove: INITIAL or PASS, on a reference run, every session under 60000 ms, the whole under 600000 ms |
| `#48.0f909fd3` the local preflight runs the harness budgets lane once, and its budgets hold there | that `scripts/preflight` runs the lane once and, when the change touches the harness, it holds the same budgets |

## Assumptions a later redraft may revisit

- The fake's interactive Claude Code is close enough for the harness's `held-stop` and `idle-wake` to pass on it: the
  harness types a prompt and Enter into the terminal (bracketed paste accepted), holds through a `Stop` hook and wakes
  through an `asyncRewake` hook, and ends the session by `/exit`, Ctrl-C, Ctrl-D, closing input or a signal. The budget
  tests need these sessions to pass; a harness that waits on terminal output the fake doesn't print reads BLOCKED here.
- The read-only job's prompt names the probe by an absolute path, the fake's write is a plain file create, and the
  harness's sandbox lets the fake write either its scratch log or its agent home (else `jobProof` finds no record).
- A priced Claude run's cost is `reported` or `estimated` (the status line or a rate card); the cost-cap test accepts
  either. The token counts asked for are the ones the surface names, with no cache writes (`cache_creation_input_tokens`
  0), so whether cache writes count as input doesn't matter here.
- A run stopped at a cap or by SIGTERM is not PASS; the surface doesn't say which other verdict it is.
- Thermal state isn't read by the tests (macOS has no command that reports it as the design means); a reference reading
  is checked for model, mains power and Low Power Mode only.
- The regression past the margin over a measured base can't be steered with fakes, so with a base measured and nothing
  over a limit the tests accept PASS or FAIL (with a reason).
- A harness that hard-codes the same args as today's facts can't be told from one that reads them, except through the
  version refusal and `launch.facts`.
- `budgets` takes `--claude`, `--codex` and `--out` as the surface lists; the preflight's own run (live) takes none.
