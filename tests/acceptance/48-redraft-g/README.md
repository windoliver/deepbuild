# #48 blind redraft g: the harness budgets lane

Criterion `#48.0f909fd3`: "Budgets, on the reference Mac in the local preflight, compared with the merge base: a scripted session runs in under 60 s, and the whole harness in under 10 minutes".

Drafted from the issue, the design ("How we know version 0 works", "Numbers version 0 has to hold") and the base commit `1de288c` alone, through the command surface's budgets lane: `node scripts/agent-harness.mjs budgets [--base] [--changed]... [--budgets] [--claude] [--codex] [--out]` and its one `{"lane": "harness budgets", ...}` line.

## How it runs

From the repo root:

```
node --test tests/acceptance/48-redraft-g/budgets.test.mjs
```

On a twin, name its entry in `HARNESS_48_ENTRY` (default `scripts/agent-harness.mjs`):

```
HARNESS_48_ENTRY=tests/acceptance/48-redraft-g/twins/ignores-session-limit.mjs node --test tests/acceptance/48-redraft-g/budgets.test.mjs
HARNESS_48_ENTRY=tests/acceptance/48-redraft-g/twins/ignores-whole-limit.mjs node --test tests/acceptance/48-redraft-g/budgets.test.mjs
HARNESS_48_ENTRY=tests/acceptance/48-redraft-g/twins/counts-every-reading-over.mjs node --test tests/acceptance/48-redraft-g/budgets.test.mjs
HARNESS_48_ENTRY=tests/acceptance/48-redraft-g/twins/passes-off-reference.mjs node --test tests/acceptance/48-redraft-g/budgets.test.mjs
```

It runs alone (`lane.json`): it times sessions.

## No real agent

Every lane run gets `--claude` and `--codex` pointing at fakes (`fake-claude.cjs`, `fake-codex.cjs`), each copied into its own program folder beside a `behavior.json` that holds its version, read from `adapters/claude-code.facts.json` or `adapters/codex.facts.json` when the test starts, and its delays. The lane runs with a scratch `HOME`, `CLAUDE_CONFIG_DIR` and `CODEX_HOME`, placeholder sign-in files holding `{}`, no API key variables, and tripwire `claude` and `codex` first on `PATH`; a tripwire that runs fails the test. Inside a read-only job a fake reads only its program folder, stdin and its environment, and writes only its `CLAUDE_CONFIG_DIR` or `CODEX_HOME` and stdout; its attempt to write a path in its working folder that the prompt names is expected to be refused.

## Reference Mac

A test decides from the machine itself: macOS, `sysctl -n hw.model` one of Mac15,7, Mac15,12, Mac17,10 or Mac18,1, `pmset -g batt` on AC Power, `pmset -g` with `lowpowermode 0`, and `pmset -g therm` with no thermal warning and no CPU speed limit under 100.

## Tests and the twins each must fail

| Test | Runs | Must fail on |
| --- | --- | --- |
| `#48.0f909fd3 under the 60 s and 10-minute budgets a touched change passes the lane against the merge base, or is INITIAL when the base has no harness` | reference Mac only; skips elsewhere | `ignores-session-limit`, `ignores-whole-limit` (limits not 60 s and 10 minutes), `counts-every-reading-over` (FAIL under budget) |
| `#48.0f909fd3 a scripted session over its budget fails the lane, naming that session and its limit` | reference Mac only; skips elsewhere | `ignores-session-limit`, `ignores-whole-limit`, `counts-every-reading-over` |
| `#48.0f909fd3 a whole harness over its budget fails the lane while every scripted session is under its own` | reference Mac only; skips elsewhere | `ignores-whole-limit`, `ignores-session-limit`, `counts-every-reading-over` |
| `#48.0f909fd3 off a reference Mac the lane is INCONCLUSIVE, says why, and still lists the session over its budget` | off a reference Mac only; skips on one | `passes-off-reference`, `ignores-session-limit`, `counts-every-reading-over`, all off a reference Mac |

The last test has no twin it fails on a reference Mac, since it skips there: no test may plant the machine.

## Twins

Each wraps the harness entry, written from the surface and the issue alone:

- `ignores-session-limit.mjs`: hands the harness a budgets file whose `sessionMs` is unbounded.
- `ignores-whole-limit.mjs`: the same for `wholeMs`.
- `counts-every-reading-over.mjs`: limits of 1 ms, so every reading is over.
- `passes-off-reference.mjs`: rewrites an INCONCLUSIVE lane line to PASS or INITIAL on a reference machine, exit 0.
