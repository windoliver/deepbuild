# Blind redraft of #25 AC10 (the stop-hook continuation cap)

A blind redraft (design, Dogfooding) standing in for `../25/fallbacks/cap.test.ts`. It never saw an implementing
change, a pull request, an issue comment or #25's git history.

- AC10 `#25.3d50cff2` "With the cap at 8, in one turn with no tool call between them, eight continuations, a mix of
  held-stop answers and planted send-backs, each go back through the Stop hook, and a ninth goes by the next prompt,
  the session's row saying why; with one tool call after the fourth, all nine go through the Stop hook. A counter that
  never resets sends the ninth of the second run by the next prompt and fails, and one with no counter blocks the
  ninth stop, which Claude Code overrides, and fails this test, naming the turn": `cap.test.ts`, one test.
  Twins: `counter-never-resets`, `no-counter`, `ninth-dropped`, `row-says-nothing`.

## What it read

Issue #25's body (no comments); `AGENTS.md`; `docs/technical-design.md`: An ask, and your answer getting back; What
each agent gives us (the Claude Code row and the rows and bullets after it); Hooks are evidence, not a state machine;
the Timing relations table's Stop continuations row; How we know version 0 works; Dogfooding. At the base commit:
`adapters/claude-code.facts.json` (`continuation`: cap 8, reset at a tool call), `tests/acceptance/25/fallbacks/`
(`helpers.ts`, `fixtures/claude.mjs`, `README.md`, `cap.test.ts`), `tests/acceptance/25-redraft-3289/` for the layout,
`scripts/proof-runs.mjs` (`atAssertion`, `twinsOf`, `twinOverlay`), `scripts/proof-guard.mjs` (`laneFileProblem`),
`scripts/lanes-lists.mjs` (`LANE_FILE`), `scripts/repo-rules.json`, `packages/hub/src/plant.ts`, and, to place the
twins' lines, the hub's per-session continuation count in `packages/hub/src/answer-delivery.ts` (its reset at a tool
call) and `packages/hub/src/stop-judging.ts` (the stop hold's cap check, what it parks for the next prompt and its
reading).

## The surface under test

All reached as `../25/fallbacks/helpers.ts` reaches them, through that file's exports:

- the hub, `deep hub run` under a temporary `HOME`, its socket on a `cli` connection: `events.read`, `sessions.read`,
  `inbox.read`, and the test-only `test.send_back` (served with `DEEP_HUB_TEST_SEND_BACK=1`), which plants a send-back
  for the session's next stop;
- `deep setup` writing DeepBuild's hook entries into the temporary Claude Code user settings, and deep-hook as those
  entries run it;
- `deep mcp` and its `deep_ask` (with `MCP_TOOL_TIMEOUT=30000`, so the call ends "still waiting" at once);
- `deep inbox answer <ask> <option>`, your answer;
- the Claude Code stand-in `../25/fallbacks/fixtures/claude.mjs`, Claude Code's side of the hook contract: it continues
  a turn on each blocking Stop reply, counts blocks in a row, resets that count at a tool call or a typed prompt, and
  overrides the block that would be the 9th (cap 8, the facts' default), ending the turn with its reason lost.

Readings of the criterion's words:

- "goes back through the Stop hook": DeepBuild's Stop reply blocks with that continuation's text (the planted
  send-back's reason, or the answer's option) and the stand-in continues the turn, not overriding it.
- "a held-stop answer": a Stop the hub holds while the session's ask is open, answered with `deep inbox answer`
  during the hold.
- "the ninth goes by the next prompt": DeepBuild's reply to the session's next typed UserPromptSubmit carries it, does
  not block, no wake of the idle session carries it, and no later stop sends it back again.
- "the session's row saying why": within 20 s of the 9th stop, text new since that stop in the session's row
  (`sessions.read`), the inbox, or a non-hook event about the session (a `session.reading`) names 8 or eight, the
  continuations or the cap, and the next prompt.
- "with the cap at 8": the facts' `continuation.cap` is 8 and nothing sets another; otherwise the world is BLOCKED.

## The world

One session, one Claude Code process. Turn 1: a typed prompt, four `deep_ask` calls (tool calls, all before the
stops), then eight stops with no tool call between them, in the order send-back, answer, answer, send-back, answer,
send-back, send-back, answer, each of which must go back through the Stop hook. A ninth send-back is planted and the
ninth stop must not block (so Claude Code doesn't override it), the row must say why, and turn 2's typed prompt must
carry it. Turn 2: four more asks, then nine stops (answer, send-back, send-back, answer, then a `Bash` `ls -a` call,
then send-back, answer, send-back, send-back, answer), all of which must go back through the Stop hook.

## Failing, and not running

Every failure of the program is a Vitest `expect` in `cap.test.ts`, whose message's first line starts with the turn,
`turn <n> (prompt_id <id>) of session <id>`, and says what went wrong. Anything else ends the test as a thrown `Error`
whose message starts `BLOCKED` or `INCONCLUSIVE`, never as a pass or a failed assertion:

- a hub that won't start, a setup that writes no waiter pair, a deep-hook that won't build, a stand-in that can't run,
  an ask the hub never records, or any helper's timeout: BLOCKED with the helper's own text;
- facts with another cap: BLOCKED;
- the turn-2 `Bash` call not recorded by the hub within 10 s, or recorded late through the spool: BLOCKED, since the
  count then had nothing to reset at;
- a stop that should have gone back through the Stop hook but didn't, where the hub recorded the answer delivered by
  the stop hold: BLOCKED (deep-hook missed the hub's 50 ms acknowledgement);
- such a stop, or a next prompt that carries nothing, with no row text saying the cap held it back and the 1-minute
  load above the core count: INCONCLUSIVE, naming the load. When the row does say the cap held it back, the program
  decided so, and it fails at the assertion whatever the load.

## Twins

Each is a line twin in the `{ "<path>": [{ "find": [...], "wrong": [...] }] }` form `twinOverlay` lays; each `find`
was checked to match exactly once at the base. Each replaces whole lines and leaves nothing unused, so
`npm run build --workspaces` should still build with `noUnusedLocals` and `noUnusedParameters` (not run here).

| Twin | Plants | Fails at |
|---|---|---|
| `counter-never-resets` | `answer-delivery.ts`: the count's reset at a `PreToolUse` runs only under the `stop-count-never-resets` plant, so unplanted it never resets at a tool call (a typed prompt still starts it again) | turn 2, continuation 9: "turn 2 (prompt_id …) of session …: continuation 9, after the tool call that followed the 4th, the answer to ask:… (…), must go back through the Stop hook …; DeepBuild held it for the next prompt instead, its row saying …" |
| `no-counter` | `stop-judging.ts`: the stop hold's cap check runs only under the `no-stop-count` plant, so unplanted there is no counter and every stop it has something for is blocked | turn 1, the 9th stop: "turn 1 (prompt_id …) of session …: DeepBuild blocked the 9th stop in a row with no tool call between and Claude Code overrode it past its cap of 8, so the send-back "…" was lost …" |
| `ninth-dropped` | `stop-judging.ts`: at the cap, the parked send-backs are discarded instead of kept for the next prompt | turn 2's prompt: "turn 1 (prompt_id …) of session …: the 9th continuation, "…", must go by the next prompt, DeepBuild's reply to turn 2 (prompt_id …)'s UserPromptSubmit …" |
| `row-says-nothing` | `stop-judging.ts`: at the cap, the session's reading saying why is never appended | turn 1, after the 9th stop: "turn 1 (prompt_id …) of session …: within 20 s of the 9th stop the session's row must say why …" |

The first two are the wrong programs the criterion names. They flip the existing plant conditions rather than set
`DEEP_HUB_PLANT`, so they act with no environment variable and touch only the hub's TypeScript.

## How to run

From the clone root, with Node 24, `npm ci`, `npm run build --workspaces` and `cargo build --locked -p deep-hook` done
(setup builds deep-hook itself if the path its entries name is missing):

```sh
node node_modules/vitest/vitest.mjs run --no-file-parallelism tests/acceptance/25-redraft-cap/cap.test.ts
node node_modules/typescript/bin/tsc -p tests/acceptance/25-redraft-cap/tsconfig.json
```

To run a twin, lay its `twins/<name>/lines.json` as `twinOverlay` does, run `npm run build -w packages/hub`, run the
file, then restore the file and rebuild. `lane.json` runs the folder alone; the file isn't timed (the criterion sets no
time budget) and isn't slow (it should end well inside the before lane's 20 minutes: seventeen stops, eight held only
until an answer, and one 20 s window at most).

## Not run

Nothing was run: no Vitest, no `tsc`, no build, no cargo, no twin. The folder has no `node_modules`. The test, its
types, its expected messages and each twin's build and failure are unverified until a queued run.
