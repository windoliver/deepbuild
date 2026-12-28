# Acceptance tests for #6318, redrafted blind: a playtest runs a document whose item its logic drives

Written blind from issue #6318, the design and the base commit `19fc36286d` (the canvas half, #6296, is in it; no fix
for #6318 is), by a job that never saw an implementation: no other branch, worktree, pull request or session was read.
It takes the place of `tests/acceptance/6318`. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to another blind redraft (design: Dogfooding).

## The dispute, and what changed from the first draft

The canvas refused the first draft's own document, so no program could pass either test: its driver read
`mover.place`, a scalar i32, and "motion's drivers read only a logic item's scalar f64 output or one element of an i32
or f64 one" (`Read::of`, `crates/deep-canvas-motion/src/array.rs`). The issue doesn't ask for that rule to change, and
its own example, `rivals.along`, is a scalar f64.

- `place` and `late`, the two outputs a driver reads, are declared `f64`, and the program stores them as f64. Nothing
  else in the document, the program, the two tests or the comparison changed: they were sound once the canvas took the
  document (Seen at the base).
- `BASE-FAILURE.txt` holds a run in place of the first draft's INCONCLUSIVE.

## What was read

- The issue, AGENTS.md, and the first draft.
- At the base, for call shapes and for what can be seen: `crates/deep-canvas-motion/src/array.rs`,
  `crates/deep-replica/src/drive/play.rs`, `crates/deep-logic/src/play.rs`, `crates/deep-play/src/{beside,fires}.rs`
  and its `tests/race_document.rs`, `crates/deep-show/src/{logic,picks}.rs`, the driver functions in
  `docs/canvas-primitives.md`, and suites `535` and `6296`.

## Run it

```sh
npm ci                                                                  # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 RUSTC_WRAPPER= \
  node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/6318-redraft-a --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/6318-redraft-a/tsconfig.json
```

The files build `deep-drive` (with `env-plants`, #184's helpers), `deep-show` (the full set, #535's) and #535's
assembler with cargo, so `lane.json` runs the folder alone (`binary`). They start no hub and wait on nothing but
replies and process exits.

## The surface

The playtest is one `play` call of `deep-drive`: the document, its program, a bot and the span. The canvas's bake is one
`deep-show run` scenario: `deep_show` of the same document, then `logic` with the entries the playtest recorded as its
`track`, which bakes the document on that track and answers every step's arrays. Both answer the arrays of one logic item, so
nothing but the two programs' own answers is compared.

The document, in `helpers.ts`, is this suite's:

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

## Seen at the base

With the quick runner `BASE-FAILURE.txt` describes. Both tests fail there at "the playtest runs", with the issue's own
refusal. What comes after that line was seen by throwaway scripts:

- The canvas presents the document and plays it as the table says. The ball lands at logic step 28 (a 1 m fall is 27.1
  steps); `place` goes 1 to 14 over steps 28 to 41, stands to 47, goes 15 to 21 over 48 to 54, and back to 6 by 69. The
  runner enters gate 1 at world step 57 and gate 20 at 107 and again at 111, and the ball lands again at step 79.
- The two planted bakes differ from it in `entered` at 61 steps each. The runner a step behind enters gate 1 at world
  step 59; the runner whose push never came stays in gate 0.
- With the driver's expression replaced by one that gives the same places from the time alone, which the base's playtest
  takes, both test files pass whole: the playtest and the canvas's bake of this suite's own document have no difference
  at any of the 90 steps. The same item one step late gives 159 differences, and with no driver at all 169.
- Without the runner `place` goes 1 to 14 and 15 to 36, on the canvas and by the first test's own count. The canvas
  refuses `mover.nowhere` as the playtest does.

Not seen on any build: a playtest that carries the logic's own output to the driver.

## Readings where the issue leaves a choice

- "The same inputs": the entries the playtest answers in `entries`, given to the canvas as its input track.
- "At every step": every logic step of the play, with rows stamped by the world's own step, two of them a logic step.
- "Stands where the canvas's bake puts it": the gate it is in, 0.2 m apart; between moves it stands in its gate.
- The item moves in the step its logic reads the ball's landing, as the canvas has it, and not one step later.
- On the canvas the runner leaves its gate in the world step that ends at the logic step that moved the item, and that
  logic step reads the row. The playtest is held to the same, since a logic item that read it a step later could move its
  item a step later too.
- "Naming the driver": the driver's ID in the refusal, not its code or its wording.
- The train tool, the issue's second caller, is in no criterion, so no test drives it.
