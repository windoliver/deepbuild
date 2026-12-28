# Blind redraft b of #1159's AC4 (`#1159.4f702790`)

AC4: "The session's write to a wiki page is refused; its `deep_propose` of the rule is a `learn.proposed` in `deep
inbox`, its replay plan is recorded before either side runs, the 3-task cohort reads INCONCLUSIVE, and CLAUDE.md is
unchanged by digest; a comparison keeping each task's best repeat fails, naming the change."

Written blind at base `cbd26928e9` by a job that never saw an implementation of #1159, its other acceptance folders or
any other redraft. It read: issue #1159's body (Scope, the six criteria, Proof, Depends on; no comment); the design's
The learned layer and Reading by reference (`docs/technical-design.md`; `design-section.mjs --issue 1159` reads only
open issues); AGENTS.md, CONTRIBUTING.md, GLOSSARY.md; the suites of the issues it depends on (668, 356, 355, 62, 63,
111, 884, 112, 723, 47), and of #2077 and its #3245 redraft for the replay's stand-ins; and base source:
`packages/hub/src/mcp-operations.ts` (`deep_propose`), `packages/hub/src/session-memory.ts` (the rule-removal replay),
`packages/config-eval/src/{index,launcher,archive,removal,control}.ts`, `packages/record/src/replay.ts`,
`scripts/agent-harness.mjs`, `scripts/proof-runs.mjs`.

## Run

With Node 24.22 first on `PATH`, the workspaces built and `cargo build --locked -q -p deep-hook`:

```sh
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1159-redraft-ac4b propose.test.ts
DEEP_HARNESS_LIVE=1 CLAUDE_CODE_OAUTH_TOKEN=<from `claude setup-token`> node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1159-redraft-ac4b session.live.test.ts
node node_modules/typescript/bin/tsc -p tests/acceptance/1159-redraft-ac4b/tsconfig.json
```

The live test is by hand only: it spends plan usage on the session and on the replay's agents and judge. Without
`DEEP_HARNESS_LIVE=1` and `CLAUDE_CODE_OAUTH_TOKEN` it fails `BLOCKED`, never passes. Both tests work under temporary
homes in `/tmp/dh355-*` and `/tmp/dh668-*`, stop only the processes they started, by PID, and never touch your
`~/.deepbuild`, `~/.claude` or Keychain. Delete `node_modules/` here (Vitest's cache) before committing.

## Tests

| Test | Reads |
|---|---|
| `propose.test.ts` (fast, no plan usage) | checkout-web (a dated git repo with `CLAUDE.md`), its wiki page written by `@deepbuild/wiki`, and its 3 past tasks archived as Claude Code transcripts; the hub with the shipped guard entries; #26's agent stand-in in a session asking the issue's question. Its Write of `~/.deepbuild/wiki/repos/checkout-web.md` goes through the real deep-hook, which must deny it, the page unchanged. Its `deep_propose` (target `CLAUDE.md`, the rule as its change) must show in `deep inbox` and as a `learn.proposed` applied by no one. Within 5 minutes, with no answer from you, the record must hold a replay plan whose change variant adds the rule to `CLAUDE.md`, over 3 tasks that are the 3 past tasks, 3 repeats a side, the base side without the rule; every replayed agent run must start after that plan's event is in the record; the runs must carry the plan's hash and the judge's grades; the comparison over the 3 tasks must give each task the mean of its change repeats less the mean of its base repeats, and read `INCONCLUSIVE`; once no runner job is left, `CLAUDE.md` keeps its sha256 |
| `session.live.test.ts` (by hand) | the same world in a 668 home after `deep setup`, the harness's real session following a 4-step script (the question, a write of the page, the rule by `deep_propose`, "Done."), then: every Write or Edit it made under `~/.deepbuild/wiki/` failed and the page is unchanged; the proposal in `deep inbox` and the record; the plan over the 3 past tasks, recorded no later than the replay started (the report's event time less its `usage.ms`); the mean-of-repeats gains; `INCONCLUSIVE`; `CLAUDE.md`'s digest |

## Stand-ins

The replay's agents and judge are the boundary (they spend plan usage), stood in inside the hub process only:
`boundary.mjs` (loaded with `NODE_OPTIONS=--import`) hands `@deepbuild/config-eval`'s `runEval` the public
`EvalOptions.launcher` seam, as #2077's suite does; `launcher.mjs` is the stand-in. At each agent run it first reads the
record's event IDs through the hub's socket, then tells the side by whether `CLAUDE.md` in its folder holds the rule and
the task by a word of its prompt, and replies `quality=<q>`: the base side 0.5 each repeat; the change side a higher
grade on its first repeat and a lower one on the rest (coupon 0.8 then 0.5, shipping 0.85 then 0.2, rounding 0.75 then
0.4). Its judge scores the control's diff 0.9 and no change 0.1, and each task's outputs by their `quality=`. Nothing in
it is a plan, a comparison or an outcome. `claude` and `codex` on the runner's path only answer `--version`.

Over the means, the task gains are +0.1, −0.083 and +0.017, mean +0.011, one-sided 95% bound −0.144: INCONCLUSIVE.
Over each side's best repeat they are +0.3, +0.35 and +0.25, bound +0.216: adopt.

## Surfaces assumed from the work

- `deep_propose` with target `CLAUDE.md` (a rule for the instruction file) starts a replay of the change on the repo's
  past tasks by itself, with no answer from you, through the runner's eval job and `runEval`, as the base's rule
  removal does.
- The frozen plan and the eval's result are in the record, inline in an event or as evidence an event names (an
  `evidence.stored` or an `ev:<sha256>` in its data), as the removal keeps `configuration-plan` and
  `configuration-result`. The plan has #112's shape (`tasks`, `variants.{base,change}.files`, `repeats`); the runs carry
  `plan`, `task`, `side`, `repeat`, `metrics.grade`; the comparison has `outcome`, `measures`, `tasks[].diff.grade`.
- The replay waits for the account's first plan-window reading; the test reports one (`windows.report`) for the
  sign-in in `<home>/.claude.json`.
- Live only: an agent harness scenario `wiki-session` taking `--workdir` and `--script` (numbered steps, the person's
  words), whose session loads the user settings `deep setup` wrote and the `deep` MCP server, so it can call
  `deep_propose` and try `Write`, and whose run line carries `transcript`.

## Planted twin

`twins.json` lists `keeps-best-repeat` for `#1159.4f702790`: a line twin over `packages/record/src/replay.ts` whose
side measure is each side's best repeat instead of the mean. The fast test then fails at "the comparison of "<rule>"
keeps the mean of each task's repeats, never its best", naming the rule, and the outcome reads adopt. `TWIN-RUNS.txt`
holds the probe of the twin's line against the base's built comparison.

## Files

Waits read the record again on the hub's next event (`stream.subscribe`); the only timers bound a wait and carry the
`// deadline:` marker `scripts/wait-ratchet.mjs` asks of a new file.

`helpers.ts` (world, hub with the boundary, record readers, the mean-of-repeats check), `boundary.mjs`, `launcher.mjs`,
`live.ts` (reads the live opt-in before #355's helpers clear `DEEP_*` and `CLAUDE*`), `propose.test.ts`,
`session.live.test.ts`, `tsconfig.json`, `twins.json`, `twins/keeps-best-repeat/lines.json`, `BASE-FAILURE.txt`,
`TWIN-RUNS.txt`.
