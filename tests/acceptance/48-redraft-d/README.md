# #48 blind redraft d: the harness budgets lane (`#48.0f909fd3`)

Criterion: "Budgets, on the reference Mac in the local preflight, compared with the merge base: a scripted session runs in under 60 s, and the whole harness in under 10 minutes".

Each test runs `node <entry> budgets --base 1de288cb4c27b33e83f75ef854d49caaaff41088 --changed scripts/agent-harness.mjs --budgets <scaled file> --claude <fake> --codex <fake> --out <scratch>` from the repo root. The base is the issue's base commit, which has no harness, so an under-budget run is `INITIAL`. The budgets file is `benchmarks/budgets.json` with its `harness.limits` replaced, so the margin and `initialReason` are the repo's.

No real agent runs. `fakes/claude.mjs` and `fakes/codex.mjs` are copied into a scratch `bin/`, each started by a shell launcher named `claude` or `codex`, beside a JSON file naming how long each session spends. Each reports the newest version in its `adapters/*.facts.json`, read at run time. The fake Claude Code runs a scripted session in a terminal with its `--settings` hooks and status line, and `-p` jobs as stream-json. The fake Codex runs `codex exec --json` and writes a rollout. Both try to write any path under their folder that the prompt names. The environment has a scratch `HOME`, `CLAUDE_CONFIG_DIR` and `CODEX_HOME`, no variable that names a key, token, secret or agent, and tripwire `claude` and `codex` first on `PATH` that record a call and exit 97. The tests check that no tripwire was called.

Run it: `node --test tests/acceptance/48-redraft-d/budgets.test.mjs`. Run it on a twin with `HARNESS_ENTRY=tests/acceptance/48-redraft-d/twins/<twin>.mjs node --test tests/acceptance/48-redraft-d/budgets.test.mjs`.

The tests decide whether this is a reference Mac from the machine itself, through `judgeMachine()` in `scripts/benchmark.mjs`. That checks the model, chip, memory, mains power, Low Power Mode and thermal state the design names.

| Test | Runs on | Fake session time, limits | Twins it must fail on |
| --- | --- | --- | --- |
| `#48.0f909fd3 a touched change under 60 s a session and 10 minutes in all, with no harness at the merge base, is INITIAL on a reference Mac` | reference Mac only, skips elsewhere | 200 ms; 60 s, 10 min | `always-initial`, `units-in-seconds` |
| `#48.0f909fd3 a scripted session over its budget fails the lane on a reference Mac` | reference Mac only, skips elsewhere | 2.5 s; 1.5 s, 10 min | `always-initial`, `ignores-session-budget`, `exits-zero` |
| `#48.0f909fd3 a whole harness over its budget fails the lane on a reference Mac though every session is under its own` | reference Mac only, skips elsewhere | 1.5 s; 60 s, 1 s | `always-initial`, `ignores-whole-budget`, `exits-zero` |
| `#48.0f909fd3 off a reference Mac a touched change under its budgets is an INCONCLUSIVE reading with its reason, never a pass` | off a reference Mac only, skips on one | 200 ms; 60 s, 10 min | `always-initial`, `exits-zero`, `reading-passes` |
| `#48.0f909fd3 off a reference Mac a session over its budget is INCONCLUSIVE and still listed over` | off a reference Mac only, skips on one | 2.5 s; 1.5 s, 10 min | `always-initial`, `ignores-session-budget`, `exits-zero`, `reading-passes` |

On a reference Mac the first three tests run and the last two skip, so each twin fails there through the first three. `reading-passes` has no effect on a reference Mac, so it is proven only off one.

The twins, in `twins/`, are written from the surface and the issue. None is a copy of the harness:

- `always-initial`: prints an `INITIAL` lane line and runs nothing.
- `units-in-seconds`: runs the harness with the limits divided by 1000, as if the file's milliseconds were read as seconds.
- `ignores-session-budget`: runs the harness with no session limit.
- `ignores-whole-budget`: runs the harness with no whole-harness limit.
- `exits-zero`: runs the harness and exits 0 whatever the lane said.
- `reading-passes`: runs the harness and turns an `INCONCLUSIVE` reading into `INITIAL` or `PASS` on a reference Mac, exit 0.

`twins/harness-run.mjs` is the wrappers' shared runner.
