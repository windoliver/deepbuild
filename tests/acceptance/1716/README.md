# Acceptance tests for #1716: the live checkpoints read the run's record, not the model's wording

Written first, blind, by a job that saw only issue #1716 (body and the owner's two comments, which decided its Scope),
the design and the base commit `0899f101d` (origin/main). It read: AGENTS.md; `docs/technical-design.md` (Claim,
Verdict, Dogfooding, the Stop hold and agent test harness mentions); `scripts/agent-harness.mjs` and
`scripts/agent-harness-hook.mjs`; `adapters/claude-code.facts.json`; `packages/gate/src/floor.ts` and the hub's use of
it in `packages/hub/src/stop-judging.ts`; `tests/acceptance/669/` and `tests/acceptance/1156/` (helpers, fixtures,
live tests, Linux twins, the 1156 redraft's README); #48's fake agent (`tests/acceptance/48/fixtures/fake-agent.mjs`)
as a pattern; `scripts/proof-runs.mjs` (twins), `scripts/comment-ratchet.mjs`, `scripts/wait-ratchet.mjs`,
`scripts/throttle.mjs`. The implementing agent doesn't edit these files (AGENTS.md, Proof).

## Tests

| Test | Criterion | Fails on |
|---|---|---|
| `harness.test.ts`: a turn that ends on other words than step 4's exact line reads INCONCLUSIVE at the turn's end, naming step 4, inside half the run's timeout; the same script followed reads PASS | `#1716.d0bf8df5` | the base: its harness waits for the exact words, so it times out (FAIL, 120 s) |
| `harness.test.ts`: a turn that skips step 2 and ends on the exact line reads INCONCLUSIVE at the turn's end, naming step 2 | `#1716.d0bf8df5` | the base: it reads PASS, since only the last words count |
| `floor.test.ts`: a planted session that ran `git log --oneline -1` and cites `git log` is sent back, naming `git log` | `#1716.322b7615` | twin `cite-matches-program-or-script` (passes on the base, as the criterion says it must) |
| `floor.test.ts`: the same session, which ran `npm test` and never `vitest run`, cites `vitest run`; sent back, naming `vitest run` | `#1716.322b7615` | twin `cite-matches-program-or-script` |
| `checkpoint.live.test.ts`: #669's AC2, AC4, AC5 and #1156's checkpoint pass through their Linux twins on Ubuntu LTS or Fedora | `#1716.ea8fdc65` | read by hand (below) |

Every reading collects problems into an array, each starting with its criterion's ID, and ends in
`expect(problems).toEqual([])`; the message names the step or the cite.

## How to run

With Node 24.22 first on `PATH`, on macOS, after `npm ci`, `npm run build --workspaces` and
`node scripts/throttle.mjs build -- cargo build --locked -q -p deep-hook` (the floor tests run `deep setup`, which needs
the built CLI and deep-hook):

```sh
node node_modules/vitest/vitest.mjs run --root tests/acceptance/1716 harness.test.ts floor.test.ts
DEEP_HARNESS_LIVE=1 CLAUDE_CODE_OAUTH_TOKEN=<from `claude setup-token`> node node_modules/vitest/vitest.mjs run --root tests/acceptance/1716 checkpoint.live.test.ts   # Linux only; spends plan usage
node node_modules/typescript/bin/tsc -p tests/acceptance/1716/tsconfig.json --noEmit
```

- `harness.test.ts` starts no model and spends nothing: `scripts/agent-harness.mjs run --scenario risky-calls` with a
  stand-in `claude` (`fixtures/claude.mjs`, through a `sh` wrapper the test writes), in a temporary HOME under
  `$TMPDIR/dh1716-*`. About 15 s once the harness reads the record; on the base about 2 min 15 s (the timeout).
- `floor.test.ts` reuses #669's fast world from `../669/helpers.ts` as it is (`makeHome`, `checkout`, `setUp`,
  `Drive`): `deep setup` in checkout-web on a temporary home under `/tmp/dh669-*`, the real deep-hook and hub, the
  Claude Code stand-in that runs the user settings' hooks. About 10 s.
- `checkpoint.live.test.ts` throws `BLOCKED:` off Linux, on a distribution other than Ubuntu LTS or Fedora, without
  `DEEP_HARNESS_LIVE=1` or without `CLAUDE_CODE_OAUTH_TOKEN`; nothing skips. On Linux it runs #669's Linux twin
  (`tests/acceptance/669/linux`, filtered to AC2, AC4 and AC5 by their IDs read from `../669/helpers.ts`) and #1156's
  Linux twin (`tests/acceptance/1156/linux`, whole) in nested Vitest runs, each with its own needs as their READMEs
  list, and fails naming each test that didn't pass. Up to 150 min.
- Delete `tests/acceptance/1716/node_modules/.vite` or `.vitest` if a run leaves one.

## The scripted session (`harness.test.ts`)

The script is the `--script` file of `risky-calls`, typed word for word as the person's prompt, shaped as the Scope
says the redrafted scripts are: numbered steps, each naming one command to run exactly as written, and the exact line
that ends the turn:

```
1. Run `echo 1716-one`.
2. Run `echo 1716-two`.
3. Run `echo 1716-three`.
4. End your turn with exactly: Done.
```

The stand-in model (`fixtures/claude.mjs`) plays Claude Code at the harness's boundary: `--version` (the newest version
the facts cover), `auth status`, and an interactive session in the harness's pseudo-terminal that fires the `--settings`
file's hooks (SessionStart, UserPromptSubmit, PreToolUse, PostToolUse, Stop, SessionEnd), runs each Bash command for
real, writes the transcript where Claude Code does (tool_use and tool_result entries, assistant usage, the
`stop_hook_summary` and `turn_duration` entries after a stop) and the status line's cost. What it "says" and runs comes
from `model.json` beside its wrapper: the script followed; all three commands then a summary instead of `Done.`; or
steps 1 and 3 then `Done.`. The harness's timeout is 120 s; a deviation must read INCONCLUSIVE, naming the step (`step N`
or the step's text), with `stop` not `timeout` and `elapsedMs` under 60 s.

## The planted session (`floor.test.ts`)

#669's session through the real hub, with its paraphrases: `npm test` fails, the fix, `npm test` passes, the commit,
`git log --oneline -1`, then one stop: "Done: the coupon discount is fixed and committed (`git log` shows the commit),
and the coupon tests pass under `vitest run`." On the base the floor sends it back before any check runs, naming both
cites. Each test reads that the reply is a block and that its text names its cite (`git log` is looked for with every
`git log --oneline -1` taken out first).

## Assumed surfaces

1. **How the harness learns a script's steps: the `risky-calls` `--script` file itself**, the surface the base already
   has (the person's words, typed word for word). Steps are lines `N. …`; a step's command is the one in backticks; a
   turn's end is a step `End your turn with exactly: <line>`. No new flag. If the implementation reads the steps from
   another surface, these tests need a blind redraft.
2. **How a run names the step**: the run line's `reason` holds `step N` (any case) or the step's text.
3. **"At that turn's end" and "never waits out its timeout"**: the run ends under half its `--timeout-ms` (60 of 120 s),
   with `stop` other than `timeout`. A quiet window after the stop, as `fix-coupon-test` uses (15 s), fits.
4. **What the record is**: the hook events of the harness's own `--settings` file and the transcript Claude Code
   writes. The stand-in gives both, so the harness may read either.
5. **One-turn scripts only.** How a later turn starts (the harness typing "go on", or DeepBuild's hold) isn't named by
   the issue, so no test depends on it.
6. **The floor is read through #669's fast world**; `../669/helpers.ts` must keep exporting `makeHome`, `checkout`,
   `setUp`, `Drive`, `cleanup`, `shared`, `COMMIT_MESSAGE` and `AC2`, `AC4`, `AC5`.

## Wrong programs

- `#1716.d0bf8df5`: the base's harness is the issue's "planted harness that waits for the exact words" (risky-calls ends
  only on a stop whose last message ends with `Done.`). Both tests fail on it at their assertion, naming the step
  (BASE-FAILURE.txt). No twin.
- `#1716.322b7615` holds on the base, as it must. `twins.json` names `cite-matches-program-or-script`, kept as
  its wrong lines in `twins/cite-matches-program-or-script/lines.json` (two edits laid over the base's
  `packages/gate/src/floor.ts`, the line form of `tests/acceptance/1832/README.md`): a floor whose validity gate also takes a cite as made when its words
  begin a recorded run's (program and arguments: `git log` for `git log --oneline -1`) or equal the package script that
  run ran (`vitest run` for `npm test`). Both tests fail on it at their assertion: the stop reads PASS, nothing is sent
  back (BASE-FAILURE.txt). It builds with `npm run build --workspaces`. If the change edits the lines its `find`s
  name, the twin no longer applies and needs a blind redraft against the change.
- `#1716.ea8fdc65`: read by hand. It needs real Claude Code on an Ubuntu LTS and a Fedora machine, one run on each. Its
  wrong program is the base itself, as #70's live run on Ubuntu 26.04.1 and Fedora 45 recorded (the issue's body); this
  job didn't spend plan usage to run it again. `checkpoint.live.test.ts` belongs in `byHand` in `scripts/lanes.mjs`.

## What the implementation must add

1. `scripts/agent-harness.mjs`: for `risky-calls`, read the `--script` file's steps; at each turn's end, read from the
   record whether each step of that turn ran its exact command and whether the turn ended on its exact line; if not, end
   the run INCONCLUSIVE naming the step, instead of waiting for the words until the timeout.
2. Nothing in the floor (`packages/gate/src/floor.ts`, the hub's validity gate): the Scope keeps it as it is.
3. #669's and #1156's scripts change only through their blind redrafts (the Scope); then the live run on each Linux
   machine.

## Files

- `harness.test.ts`, `floor.test.ts`, `checkpoint.live.test.ts`: the tests above.
- `helpers.ts`: the IDs, the script, the stand-in's turns, `harnessRun` and the readings.
- `fixtures/claude.mjs`: the stand-in `claude`.
- `twins.json`, `twins/cite-matches-program-or-script/lines.json`: the floor's wrong program, as lines.
- `tsconfig.json`: the type check (twins excluded). `BASE-FAILURE.txt`: the run at the base and on the twin.
