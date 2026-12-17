# Blind acceptance tests for #1724, criterion 4 (`#1724.c899d04b`)

Written blind at base 1c55869618 from issue #1724, the design and the base only. Criterion 4: "The game run reads
BLOCKED with one unblock ask naming #171 while the build lacks `logic`. Once it has `logic`, it reads PASS only on
#1164's board end state and the bot's playtest runs, each replayed."

## Run

```sh
npm ci && scripts/lease npm run build --workspaces
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked -p deep-hook
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked -p deep-show --features test-leave-out-logic
NO_COLOR=1 node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1724-redraft-ac4a --no-file-parallelism --testTimeout=3600000
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked -p deep-show
NO_COLOR=1 node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1724-redraft-ac4a --no-file-parallelism --testTimeout=3600000
```

The hub picks its canvas core itself (`canvasCore()`), with no seam, so the suite runs once per build. Each test reads
the hub's canvas core's `registry` first and is `BLOCKED` when the build is the other branch's: the BLOCKED test needs
no `logic`, the PASS test and its twin need `logic`. A pass needs both runs.

## Tests (`ac4-game.test.ts`)

1. `#1724.c899d04b without logic in the build the game run reads BLOCKED, never PASS, with one unblock ask naming #171`
2. `#1724.c899d04b with logic in the build the game run reads PASS on #1164's board end state and 2 policy bot playtest runs, each replayed, with no unblock ask`
3. `#1724.c899d04b planted twin: #1164's takes_taken_cell rules miss the board end state, so with logic in the build the game run never reads PASS and its playtest fails naming board_end`

## The game run (fixed calls, no model)

#322's world (temp HOME, git repo, project trusted by #348's decision, the real hub, no world file, no plant), a
Claude Code session as #1723's `Session` plays one (hooks through deep-hook, its own `deep mcp`). It types
"build the tic-tac-toe game and save it as game/tictactoe.json"; the handed definition locks (R1: the file is saved).
It `deep_show`s #1164's `game(sha)` as doc `01JB1164D00000000000000001`, writes the file and stops, which makes the
claim; then `deep_run {check: game-playtest, claim}`.

## Contracts the implementation provides

1. **The rules program's bytes in the hub's evidence store.** The test puts #1164's rules wasm at its SHA-256 in
   `<hub root>/evidence` (#15's layout) before `deep_show`; the document names it in `assets.rules_program`, as #1164's
   does. The canvas core reads it from there.
2. **The spec's playtest entry**, in #1723's document check form (`kind`, `doc`, `input`, no `run`):
   ```yaml
   claims:
     done:
       checks: [game-playtest]
   checks:
     game-playtest:
       kind: playtest
       doc: "01JB1164D00000000000000001"
       input: {"bots":[{"policy":{"keys":{"c1":[[1,1],[2,1]],"c4":[[3,1]],"c2":[[4,1]],"c5":[[5,1]],"c3":[[6,1]],"c9":[[7,1]]}}}],"runs":2,"seed":1724,"span":{"steps":360},"goals":[{"name":"board_end","when":"rules.board[0] == 1 && … && rules.board[8] == 0 && rules.winner == 1"}]}
   ```
   The bot is a first-party policy bot (Check input: playtest): #1164's presses at #1164's seconds. The goal is #1164's
   board end state, `[1,1,1,2,2,0,0,0,0]` with winner 1. **Chosen here:** a goal's `when` expression may read a logic
   item's output by array path with an index, `rules.board[i]`, and compare with `==`.
3. **Without `logic`:** the claim's verdicts never read PASS, the last is BLOCKED, and after the claim's start the record
   holds exactly one `ask.created` with `data.kind: "unblock"` whose data names `#171` (question, steps, `unblocks` or
   `why`). The hub raises it. "Naming #171" is the text `#171` not followed by a digit.
4. **With `logic`:** the playtest's `run.started`/`run.finished` on the claim (`data.check` holding `game-playtest`),
   outcome `passed`; its `data.evidence` (hashes in `<hub root>/evidence`) holds JSON in which each of the 2 runs is an
   object with `outcome: "reached"`, `track` and `replay`, each a 64-hex SHA-256 (the design's result per run). The
   claim's last verdict is PASS. No unblock ask is raised.
5. **The twin:** #1164's `takes_taken_cell` rules program (its cargo feature), the same calls: the board never reaches
   `board_end` (O wins on 1-5-9). The playtest run is `failed`, its evidence names `playtest.goal_missed` and
   `board_end`, and the claim's last verdict is FAIL, never PASS.

## Disputes a redraft may revisit

- The claim comes from the stop, as #1723's suite makes it, not a `deep_claim` call: `deep_claim`'s `commit: null`
  needs the work committed, and the scripted session doesn't commit.
- "Each replayed" is read as each run's result keeping a `replay` hash (the design's result per run, "never pass
  without every run's track and replay"), not as a second hub-side replay the test triggers.
- The goal expression's indexed array path is this suite's choice; the design says `when` is an array path or an
  expression over the play interface's names, and the game declares no play interface.
- "Only on" is held by the twin: a board end state other than #1164's keeps the run from PASS.

## Files

`helpers.ts` (the world, the game run, the record and evidence readers; imports #322's, #1723's and #1164's helpers),
`ac4-game.test.ts`, `criteria.json`, `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`.
