# Acceptance tests for #1724, criterion 4 (`#1724.c899d04b`): the game run

Written blind from issue #1724 (read live), the design sections it links, the closed issues it depends on and the base
commit `1c55869618`, by a job that saw no implementation, branch or worktree of #1724. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

Criterion 4, verbatim: "The game run reads BLOCKED with one unblock ask naming #171 while the build lacks `logic`. Once
it has `logic`, it reads PASS only on #1164's board end state and the bot's playtest runs, each replayed."

## What was read

The issue; `docs/canvas-primitives.md` Check input: playtest (fields, bots, the policy form, the result per run, codes);
`docs/technical-design.md` on asks (`unblock`) and verdicts; at the base, for surfaces only: `tests/acceptance/322/`
(the world, the hub, the record), `1723/` (the session, `deep mcp` through it, a spec naming a document check by `kind`,
`doc` and `input`, judging), `1164/` (the game, its rules program and its planted `takes_taken_cell`, the presses and the
board end state), `184/` and `packages/checks/playtest/` (the playtest's input, goals as array paths or expressions),
`538/` (`test-leave-out-logic`), `packages/hub/src/canvas.ts` (`canvasCore()`), `packages/hub/src/tools.ts`
(`deep_claim`, `deep_run`, `deep_evidence`).

## The tests (`game.test.ts`)

| Test | Proves | Its twin |
| --- | --- | --- |
| without logic | the claim's last verdict is BLOCKED, none PASS, and exactly one unblock ask is raised after the run started, naming `#171` | the with-logic test: no BLOCKED and no unblock ask naming `#171` |
| with logic | the claim reads PASS after the playtest's run passed; that run keeps the policy bot's 2 runs, each `reached` with a `track` and a `replay` hash | the planted twin below |
| planted twin | #1164's `takes_taken_cell` program (O's press on X's cell is taken), same spec, same bot: the playtest run fails with `playtest.goal_missed` naming `x_wins`, the verdict is FAIL, never PASS | (it is the twin) |

## The game run (the scripted agent's fixed calls)

One Claude Code session of #1723's `Session` (hooks through the real deep-hook, its own `deep mcp`), in #322's world
(a temp HOME, a git repo, a handed definition whose R1 is "the game is saved as `game/tictactoe.json`", the repo trusted
by #348's answer), against `deep hub run` with no world file, no plant and no seam:

1. SessionStart, then the typed ask `make the tic-tac-toe game and save it as game/tictactoe.json`; its definition locks.
2. `game/rules.wasm` (#1164's rules program, built by `../1164/helpers.ts` `program()`) written to the repo, then
   `deep_evidence {path: <repo>/game/rules.wasm, kind: "logic.program", origin: null}`.
3. `deep_show {doc: "01JB1724G00000000000000001", document: <#1164's game(sha) as JSON text>}`; with logic it must be
   `presented`; without logic its answer is not asserted.
4. A Write of `game/tictactoe.json` (the document), the repo committed, then
   `deep_claim {task_ref, attempt: null, commit: null, scope: "session", predictions: null}`.
5. `deep_run {check: "game-playtest", claim: "claim:<id>"}`; then the record is read until the claim is judged.

## Contracts the implementation must provide

- **The canvas core.** Each test builds deep-show (`cargo build --locked --bin deep-show`, default features, into
  `target/acceptance-1724-ac4b-with-logic`; with `--features test-leave-out-logic` into
  `target/acceptance-1724-ac4b-without-logic`), checks its `registry` lists (or lacks) `logic`, and copies it to
  `packages/hub/dist/deep-show`, where `canvasCore()` finds a shipped core first; it removes it after the test. A
  `deep-show` already there makes the test BLOCKED rather than overwrite it.
- **The spec** (`.deepbuild/done.yaml`, as #1723 spells document checks): claim `done` names `game-playtest`, and
  `game-playtest` is `kind: playtest`, `doc: "01JB1724G00000000000000001"`,
  `input: {bots: [{policy: {keys: {c1: [[1,1],[2,1]], c4: [[3,1]], c2: [[4,1]], c5: [[5,1]], c3: [[6,1]], c9: [[7,1]]}}}], runs: 2, seed: 1724, span: 12, goals: [{name: "x_wins", when: "rules.winner == 1"}]}`.
  The hub runs it through the first-party playtest extension on the document the hub holds for `doc`: #1164's presses
  (one a second from 1 s, `PRESSES`) played by the policy bot. Its goal is #1164's board end state, X winning on the top
  row with the board `[1, 1, 1, 2, 2, 0, 0, 0, 0]`, written as `rules.winner == 1`: with no play interface, a dotted
  name in a goal expression reads that logic output of the piece.
- **The program by hash.** `deep_evidence` stores the file by its SHA-256 where the canvas core and the playtest's
  replicas read a document's assets.
- **The record.** `run.started` naming the claim with `check` containing `game-playtest`; its `run.finished` with
  `outcome` `passed` or `failed` and `evidence` hashes; in that evidence, JSON holding the result per run (design:
  Check input: playtest), objects with `outcome` (`reached`), `track` and `replay` (64-hex each), one per run (2).
  A missed goal is named in the finish or its evidence with `playtest.goal_missed` and the goal's name.
- **The verdict.** `verdict.made` on the claim: PASS with logic after the playtest's run passed; FAIL on the twin;
  BLOCKED without logic, and never PASS.
- **The unblock ask.** Without logic, the hub raises exactly one `ask.created` whose `data.kind` is `unblock` and whose
  data names `#171` (the logic module's umbrella), within 120 s after the claim is judged; the scripted agent raises
  none. With logic, no unblock ask names `#171`.

## Run them

```sh
npm ci && npm run build --workspaces
export PATH=/opt/homebrew/opt/rustup/bin:$PATH
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked -p deep-hook
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/1724-redraft-ac4b --no-file-parallelism --testTimeout=5400000
node node_modules/typescript/bin/tsc -p tests/acceptance/1724-redraft-ac4b/tsconfig.json
```

The tests build both canvas cores and both rules programs themselves (`scripts/lease cargo build`, each into its own
target folder). #1164's rules program needs its `Cargo.lock` to build with `--locked`.
