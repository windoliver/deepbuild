# Acceptance tests for #6318: a playtest runs a document whose item its logic drives

Written blind from issue #6318 and the base commit `37d8ba1a71` (the canvas half, #6296, is in it), by a job that never
saw an implementation: no other branch, worktree, pull request or session was read. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The issue (`gh issue view 6318`; it links no design section), AGENTS.md, and the brief's base facts.
- At the base, for call shapes and for what can be seen: `crates/deep-replica/src/drive/play.rs`,
  `crates/deep-logic/src/{play,track,piece/checks}.rs`, `crates/deep-play/src/{beside,fires,worlds,form}.rs` and its
  `tests/race_document.rs`, `crates/deep-show/src/{logic,picks,query}.rs`,
  `crates/deep-physics-rapier/src/{lib,scene,follow,runner}.rs`, and suites `182`, `184`, `535`, `1834`, `1918`, `5923`,
  `6199` and `6296`.

## Run it

```sh
npm ci                                                                  # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 RUSTC_WRAPPER= \
  node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/6318 --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/6318/tsconfig.json
```

The files build `deep-drive` (with `env-plants`, #184's helpers), `deep-show` (the full set, #535's) and #535's
assembler with cargo, so `lane.json` runs the folder alone (`binary`). They start no hub and wait on nothing but
replies and process exits.

## The surface

The playtest is one `play` call of `deep-drive`: the document, its program, a bot and the span. The canvas's bake is one
`deep-show run` scenario: `deep_show` of the same document, then `logic` with the entries the playtest recorded as its
`track`, which bakes the document on that track and answers every step's arrays. Both answer the arrays of one logic item, so
nothing but the two programs' own answers is compared.

The document, in `helpers.ts`, is mine:

- `pacer`, a box whose z the driver `paces` sets to 0.2 m × `mover.place`;
- `stage`, a world at 120 Hz: a ball 1 m above a floor; and, in the second test, `runner`, a kinematic body that
  follows `pacer`, on a row of 21 gates, static sensors 0.2 m apart, one for each place;
- `mover`, a logic item at 60 Hz that reads the slider `push` and `stage.occurrences`. From the step it reads that the
  ball landed, it moves `place` by one at each step the push is held. The step after it reads that the runner is at the
  last gate it goes back, and it fires `toss`, which throws the ball up. It writes, for each gate, the world step of the
  last row that says the runner entered it (`entered`) and left it (`left`).

So the item is moved by the bot's push, by the world, and by both at once, and none of it is known before the play. A
kinematic body's pose can't be read by a logic item, so the gates say where the runner stands: it is at another gate at
every step it moves, and each gate's rows carry the world step.

## The criteria and their tests

| Criterion | Test | What it holds | Planted |
|---|---|---|---|
| `#6318.5358ac78`, a playtest runs | `ac1-runs.test.ts` | the play answers ok for its whole span with no trap; the ball lands when a 1 m fall ends; `place` is what the bot's push makes it at every step | the same document whose driver reads `mover.nowhere`, which no item writes: still refused, naming the driver. A playtest that merely drops drivers, or their refusals, runs it and fails |
| `#6318.6c2aa02b`, a follower stands where the bake puts it | `ac2-follower.test.ts` | the gates' rows, the place and the landings are the same at every step of the playtest and of the canvas's bake of the playtest's own entries; and on the canvas the runner is at its item's gate at every step the item moves | the canvas's bake of a runner one step behind its item (driven by `late`, the place of the step before), and of a runner on an item baked before the bot's push (a track that never holds it): the same comparison finds differences in both |

The refusal at the merge base, naming `drivers/paces/vars/a`, is in `BASE-FAILURE.txt`.

## Readings where the issue leaves a choice

- "The same inputs": the entries the playtest answers in `entries`, given to the canvas as its input track.
- "At every step": every logic step of the play, with rows stamped by the world's own step, two of them a logic step.
- "Stands where the canvas's bake puts it": the gate it is in, 0.2 m apart; between moves it stands in its gate.
- The item moves in the step its logic reads the ball's landing, as the canvas has it, and not one step later.
- "Naming the driver": the driver's ID in the refusal, not its code or its wording.
- The train tool, the issue's second caller, is in no criterion, so no test drives it.
