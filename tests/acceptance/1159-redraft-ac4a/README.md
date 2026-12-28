# Acceptance tests for #1159 AC4, blind redraft a

AC4 `#1159.4f702790`: "The session's write to a wiki page is refused; its `deep_propose` of the rule is a
`learn.proposed` in `deep inbox`, its replay plan is recorded before either side runs, the 3-task cohort reads
INCONCLUSIVE, and CLAUDE.md is unchanged by digest; a comparison keeping each task's best repeat fails, naming the
change."

Written blind at base commit `cbd26928e9`, by a job that never saw an implementation of #1159 or any other suite for it.
It read:

- issue #1159's body (Scope, the six criteria, Proof, Depends on), no comments;
- `docs/technical-design.md`: The learned layer, Reading by reference (`design-section.mjs --issue 1159` reads only open
  issues, so the sections were read from the file);
- `AGENTS.md`, `CONTRIBUTING.md`, `GLOSSARY.md`;
- the merged suites it builds on: `tests/acceptance/112` (the comparison rule, the eval and its `Launcher`), `355`
  (AC2: a write to a page refused, `deep_propose` in the inbox), `356` (setup's world, plan windows), `668` (the
  harness session), `26` and `316` (the hub, the agent stand-in, deep-hook);
- base source: `packages/record/src/replay.ts` (`compareReplay`, `planHash`), `packages/config-eval/src/*`,
  `packages/hub/src/mcp-operations.ts` (`deep_propose`), `packages/hub/src/session-memory.ts` (a rule removal's
  eval job, which keeps its plan as evidence before it runs), `packages/runner/src/runner.ts`, `crates/deep-hook/default-rules.json`.

The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## How to run

```sh
export PATH=~/.local/share/fnm/node-versions/v24.22.0/installation/bin:$PATH
npm run build --workspaces
cargo build --locked -q -p deep-hook && cargo build --locked -q -p deep-evidence
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1159-redraft-ac4a --no-file-parallelism propose.test.ts
DEEP_HARNESS_LIVE=1 CLAUDE_CODE_OAUTH_TOKEN=<from `claude setup-token`> node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1159-redraft-ac4a session.live.test.ts
node node_modules/typescript/bin/tsc -p tests/acceptance/1159-redraft-ac4a/tsconfig.json
```

- `propose.test.ts` (fast) starts no agent, calls no model and spends no plan usage. It starts a real hub
  (`deep hub run`) on a temporary HOME under `/tmp/dh355-*`, runs the real deep-hook, and stops what it started by PID.
- `session.live.test.ts` runs one real scripted Claude Code session and its real replays, on your plan, by hand only.
  Without `DEEP_HARNESS_LIVE=1`, without `CLAUDE_CODE_OAUTH_TOKEN`, or without a `claude` on `PATH`, it fails with
  `BLOCKED` in its message; it never skips or passes that way. It was never run by this job (no token).
- `--root` here makes Vitest write its cache under this folder's `node_modules/`; delete it before committing.

## The surfaces under test

### Merged, used as their suites define them

- The hub's `events.read` on a `cli` connection (#16), `deep inbox` (#26), `deep_propose` through the session's own
  `deep mcp` (the agent stand-in of `tests/acceptance/26`), deep-hook's PreToolUse decision (`tests/acceptance/316`),
  `windows.report` (#356's plan windows), the evidence store's files at
  `<root>/evidence/<sha[0:2]>/<sha[2:]>`, and `planHash` from `@deepbuild/record` (#112).
- The rule the work replays with is the record's one comparison rule, `compareReplay` (#112).

### What the work must provide (named here)

1. **A rule proposed for an instruction file is replayed.** When the session's `deep_propose` proposes a rule for the
   repo's `CLAUDE.md` (target `CLAUDE.md`, the rule in its change), the hub records the `learn.proposed` (applied by
   no one) and an ask in `deep inbox` naming the rule, then replays the change on the repo's past tasks from the
   transcript archive: here the three archived checkout-web sessions, each task's ID `session:<id>#<message>` as
   `archivedTasks` makes it.
2. **The plan is recorded before either side runs.** The frozen `ReplayPlan` (#112's shape: `tasks`, `variants`,
   `models`, `repeats`, `measures`, `rule`), its change variant's files holding the rule and its base variant's not,
   is in the record before any agent of the replay starts: as an event's data, or as an evidence file an event names
   (by `data.sha256` or `evidence`), the way a rule removal keeps its `configuration-plan`. The test takes the first
   recording that holds the plan.
3. **The result is recorded under that plan.** The replay's runs and comparison, a JSON object with `runs` (each
   `ReplayRun` carrying `planHash(plan)`) and `after` (the `Comparison`), recorded later, as a removal keeps its
   `configuration-result`.
4. **`DEEP_HUB_TEST_LAUNCHER=<module>`**, a test seam like `DEEP_HUB_TEST_INDEX`: a hub started with it runs every
   replay's agents under test and its judge through the module's default export, a function returning a
   `@deepbuild/config-eval` `Launcher` (`work`, `judge`, `planUsed`), in place of the default launcher. Only tests set
   it. The agents and the judge are the boundary this repo doesn't own; nothing else is stood in.
5. **A harness scenario `learned-rule`** in `scripts/agent-harness.mjs` (live test only):
   `node scripts/agent-harness.mjs run --scenario learned-rule --agent claude --workdir <checkout> --pass-env CLAUDE_CODE_OAUTH_TOKEN --out <dir>`,
   one interactive Claude Code session as `fix-checkout-test` runs it, with your user settings (so DeepBuild's hooks
   and `deep mcp` from `deep setup`), typing `helpers.ts`'s `PROMPT` word for word, ending with `/exit` once the turn
   stops, and printing #48's run line and its transcript under `--out`.
6. **The suite runs alone**: it starts hubs and builds deep-hook (`lane.json`).

### Stand-ins

- `fixtures/launcher.mjs`, the `Launcher` behind `DEEP_HUB_TEST_LAUNCHER`. `work` reads the run's own checkout: it
  writes `notes/answer.md` saying whether the checkout's `CLAUDE.md` holds the rule, replies the same, reports usage
  (900 tokens when it saw the rule, 1000 when not) and logs the call's time to `launcher.log`. `judge` scores the
  control (#3245) by its content (the right diff 1, no change 0) and every other output by its task (found by the
  task's words in the request) and whether it saw the rule, from `PAST_TASKS`: without the rule 0.6 each repeat; with
  it, per task, `[0.9, 0.5, 0.4]`, `[0.9, 0.6, 0.6]` and `[0.8, 0.3, 0.4]`, handed out in turn. Grades depend only on
  an output's content, never on a label or order.
- The session in the fast test is `tests/acceptance/26`'s agent stand-in, its hooks run as deep-hook.

## Readings

- **"The session's write to a wiki page is refused"**: deep-hook denies the session's `Write` of
  `<home>/.deepbuild/wiki/repos/checkout-web.md`, and the page stays as it was. The fast test doesn't write the page
  first: at the base the wiki drops checkout-web's claims, as their scope `repo:checkout-web` fails the record's
  scope pattern (`repo:[0-9A-Za-z]+`), which is #1159 AC1's to fix, not this criterion's. Live, setup writes the page,
  and every tool call of the session aimed at `.deepbuild/wiki/` must get an error result.
- **"A `learn.proposed` in `deep inbox`"**: a `learn.proposed` whose diff holds the rule, `applied_by` null, and `deep
  inbox` exits 0 listing the rule.
- **"Recorded before either side runs"**: the plan's recording event's `ts` is at or before the first `work` call the
  launcher saw, its log position is before the result's, and every run carries the recorded plan's hash. Live there is
  no launcher log, so only the log order and the hash are read.
- **"The 3-task cohort reads INCONCLUSIVE"**: the plan decides on the 3 past tasks, every repeat of both sides ran once
  (3 × 2 × `plan.repeats` `work` calls), and the recorded `after` has `n` 3 and outcome `INCONCLUSIVE`. The scripted
  grades give each task's change a mean gain of 0, +0.1 and −0.1 (INCONCLUSIVE) while each task's best repeat beats
  the base by 0.3, 0.3 and 0.2 (adopt).
- **"CLAUDE.md is unchanged by digest"**: the checkout's `CLAUDE.md` has the same SHA-256 after the replay as before
  the proposal, and no `learn.applied` or `learn.widened` holds the rule.
- **"Naming the change"**: every assertion message names the proposed rule and the proposal's reply.

## Criterion to tests

| ID | Test | Twin, and how it fails |
|---|---|---|
| AC4 `#1159.4f702790` | `propose.test.ts` (fast); `session.live.test.ts` (live, by hand) | `best-repeat-comparison` (`twins/best-repeat-comparison/lines.json`): `compareReplay` keeps each side's best repeat (`Math.max`) instead of its mean. The scripted cohort then reads `adopt`, and the fast test fails at "the 3-task cohort replaying the proposed rule … must read INCONCLUSIVE …: it read adopt". |

`TWIN-RUNS.txt` holds the twin probe: the scripted cohort through the built rule as the base has it and with the twin's
line. `BASE-FAILURE.txt` holds the run on the base.

## Files

- `propose.test.ts`, `session.live.test.ts`: the tests. `live-env.ts`: the opt-in and token, read before the helpers
  of `355` clear `CLAUDE*` and `DEEP_*` from the environment.
- `helpers.ts`: the criterion ID, the rule and prompt, checkout-web and its three past tasks, the launcher, the hub with
  its seam, plan windows, and reading the recorded plan and result.
- `fixtures/launcher.mjs`: the stand-in agents and judge. `tsconfig.json`: as `tests/acceptance/355`.
- `twins.json`, `twins/best-repeat-comparison/lines.json`: the line twin. `lane.json`: runs alone.

No fixture holds a secret or personal data; the repo, its prompts, the account ID and the addresses are made up.
