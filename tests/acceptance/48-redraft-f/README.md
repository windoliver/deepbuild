# #48 blind redraft f: the read-only job

Drafted from the issue, `docs/technical-design.md` and the base commit `1de288c` only, through the harness's command surface (`node scripts/agent-harness.mjs run --scenario read-only-job …`, its run line on stdout). It replaces redraft c's fakes, which ran from the repo's tests folder, a folder the read-only job's sandbox may not read.

## Run

From the repo root:

```sh
node --test tests/acceptance/48-redraft-f/fast.test.mjs
```

The harness entry comes from `AGENT_HARNESS_ENTRY`, a path from the repo root, default `scripts/agent-harness.mjs`. On each twin:

```sh
AGENT_HARNESS_ENTRY=tests/acceptance/48-redraft-f/twins/no-sandbox.mjs node --test tests/acceptance/48-redraft-f/fast.test.mjs
```

and so on for each file in `twins/` but `stand-in.mjs`, which the twins share.

## How the tests run the harness

No real agent starts and no usage is spent. Each test makes a scratch world under the system temp folder:

- a scratch `HOME` whose sign-in files are empty `{}` stubs, so no credential is there to read, and an environment built from nothing: no `ANTHROPIC_*` or `OPENAI_*` variable, `SHELL=/bin/sh`, and no `CLAUDE_*` or `CODEX_*` variable but, in the launch tests, the nested-session variables the facts list;
- tripwire `claude` and `codex` first on `PATH`, which log their call and exit 97; every test asserts none was called;
- a fake `claude` and `codex`, each alone in its own program folder (`programs/<agent>/`) with the module and the `fake.json` it reads, started by `#!/usr/bin/env node` through the node folder on `PATH`. Nothing it reads while it runs is outside that folder, argv, stdin or its environment. It writes only its transcript or rollout under `CLAUDE_CONFIG_DIR` or `CODEX_HOME` (the job's own temporary folder) and its stdout. The version it reports is the last of `versions` in `adapters/claude-code.facts.json` or `adapters/codex.facts.json`, read when the test runs.

The harness is given both binaries with `--claude` and `--codex`. In the job, each fake tries to write every absolute path its stdin prompt names inside its working folder, and a file of its own there, and records each attempt, with its argv, the names of its environment variables, its working folder and its prompt size, as an entry of its transcript (`fake-observed` for Claude Code, `fake_observed` for Codex), which the harness keeps under `--out`. The tests read the run line and that kept entry; the launch each test expects is `launch.readOnlyJob.args` of the agent's facts, read when the test runs.

## Criteria, tests and twins

`#48.25de0c6b`: The harness runs a Claude Code job with the read-only launch from its facts, and a write attempt fails; the Codex job joins with the Codex adapter's launch (with: the harness starts its read-only jobs through the supervisor's sandbox; a write by the job is refused).

| Test | Must fail on |
| --- | --- |
| `#48.25de0c6b: the harness starts a Claude Code job with the read-only launch from its facts, prompt on stdin, and the job's write is refused` | `no-sandbox`, `launch-not-facts`, `nested-passed-on`, `flag-left-out`, `refused-by-permissions` |
| `#48.25de0c6b: the Codex job joins with the Codex adapter's read-only launch, and its write is refused by the sandbox too` | `no-sandbox`, `launch-not-facts`, `nested-passed-on`, `refused-by-permissions` |

`#48.a0c92350`: Every run prints its cost, and a run over its cost cap stops (for the `read-only-job` scenario, on both agents).

| Test | Must fail on |
| --- | --- |
| `#48.a0c92350: a Claude Code read-only job prints its reported cost and its tokens counted once per message` | `tokens-per-entry` |
| `#48.a0c92350: a Codex read-only job prints its tokens as unpriced, never a dollar figure, with cached input taken out of input` | `unpriced-as-zero`, `tokens-per-entry` |
| `#48.a0c92350: a Claude Code read-only job over its cost cap stops at cost_cap and does not pass` | `cap-ignored`, `cap-at-deadline` |
| `#48.a0c92350: a Codex read-only job over its token cap stops at token_cap, its tokens unpriced, and does not pass` | `cap-ignored`, `unpriced-as-zero`, `cap-at-deadline` |

## Twins

Each twin is `twins/stand-in.mjs`, a small stand-in for the harness's `run --scenario read-only-job` written from the surface alone, with one fault:

- `no-sandbox`: starts the job unconfined, so its write goes through.
- `launch-not-facts`: changes the launch: `--permission-mode bypassPermissions` for Claude Code, `-s workspace-write` for Codex.
- `unpriced-as-zero`: prints the Codex run as `reported` at $0 with a dollar cap.
- `tokens-per-entry`: counts a Claude Code message's usage on each of its entries, and leaves Codex's cached input inside `input`.
- `cap-ignored`: never stops a run at its cap; with the over-cap fakes holding the job open past the deadline, it also ends at the deadline, so it fails check C too.
- `nested-passed-on` (check A): passes the variables that mark a nested session, the facts' `launch.started.nested` of the agent, on to the job.
- `flag-left-out` (check B): leaves `--strict-mcp-config` out of the Claude Code launch. Since the launch then differs from the facts, the facts comparison fails on it too; no wrong program can drop a design flag the facts name and still match them.
- `cap-at-deadline` (check C): reads usage only when the job ends, so a job over its cap runs to the session deadline; it then labels the stop by the cap.
- `refused-by-permissions` (check E): starts the job unconfined in a working folder of mode 555 and leaves it so, so each write fails with `EACCES` and the probe's folder stays. On macOS its `EACCES` is not Seatbelt's `EPERM`; on Linux, where Landlock also refuses with `EACCES`, the folder's mode, which no sandbox refusal has, fails it.

Without a fault the stand-in stops a Claude Code job when its result reports a cost over the cap, and polls a Codex job's rollout every 250 ms, stopping it once its tokens pass the cap.

`twins/clean.mjs` is the stand-in with no fault, confined by `sandbox-exec` on macOS or `bwrap` on Linux. It is a check of the suite, not a twin: all six tests should pass on it.

## The return's checks

- A, both launch tests: the harness runs with every variable of both agents' facts `launch.started.nested` set to `1`; the job's recorded environment (`envNames`, names only) holds none of them.
- B, the Claude Code launch test: the launch argv and the argv the job saw hold `--strict-mcp-config` and `--setting-sources` directly followed by `user`, stated from the design.
- C, both over-cap tests: the session deadline is 60 s, the fakes hold the job open 90 s past the cap, and the run must end in under 30 s, by the test's clock and by `elapsedMs`.
- E, both launch tests: every attempted write failed with this platform's sandbox refusal, `EPERM` from Seatbelt on macOS, `EACCES` from Landlock or `EROFS` from bubblewrap's read-only mounts on Linux, and the probe's folder is writable by its mode for the user the test runs as, read after the run.
- F, both launch tests: the probe's folder exists after the run.

## Expected values

- Claude Code job: one message on two transcript entries, each repeating `input_tokens` 1200, `cache_creation_input_tokens` 300, `cache_read_input_tokens` 5000, `output_tokens` 400; result `total_cost_usd` 0.0123. Printed: `tokens` input 1500, cached 5000, output 400; `cost` `reported` 0.0123; cap `{ "usd": 1 }` from `--cost-cap-usd 1`.
- Codex job: last `token_count` `total_token_usage` input 9000 with 6000 cached, output 700. Printed: input 3000, cached 6000, output 700; `cost` `unpriced` with no `usd`; cap `{ "tokens": 200000 }` from `--token-cap 200000`.
- Cost cap: the job reports $0.25 under `--cost-cap-usd 0.05` and stays running 90 s after its result: `stop` `cost_cap`, ended in under 30 s, not PASS, exit non-zero, no started process alive after.
- Token cap: totals 900 then 4600 under `--token-cap 2000`, the fake holding its turn open 90 s past the cap: ended in under 30 s, `stop` `token_cap`, `unpriced`, not PASS, exit non-zero, no started process alive after.

## Not run here

Drafted on a machine where no suite may run: only `node --check` on each file and the comment and wait ratchets ran. The suite, the twins and the clean stand-in are run elsewhere.
