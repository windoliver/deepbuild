# Acceptance test for #5626, criterion 1's timing (blind redraft ac1a)

Written blind from issue #5626, the design section `node scripts/design-section.mjs --issue 5626` prints (Check input:
extension reads), AGENTS.md and the base commit `236ecd4c24497208b3da6aeb5a2cd5e7361e5813`, modelled on
`tests/acceptance/3607/` at that base and reusing its helpers (and theirs: 3604, 411, 405, 535, 511) by import. It
covers only the timing half of criterion 1; that the read's values and keys stay the same is left to its own test.

## How to run

```sh
scripts/lease npm ci
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5626-redraft-ac1a --testTimeout=600000 --no-file-parallelism
```

Before the test, the file builds two debug `deep-show`s with `cargo build --locked`, under the caller's HOME, with the
same profile settings: the build under test (../535's `binOf`) and main's, from the base commit's tree
`git archive`d into `target/acceptance-5626-redraft-ac1a-main/tree` with its own target folder beside it. Main's canvas
core installs main's own `packs/circuit-2.1.0`.

## The reading

**The board.** #3607's budget circuit: #3604's `GRID` (64 nodes, 128 parts) at 1,000 steps a second, `x1` flipped at
steps 2, 4 … 200, drawn by `circuit.diagram@1` at `size: [1840, 1000]` (#3607's `documentOf`).

**The read.** One `deep_query` from writer alpha's session to a canvas core (`deep-show canvas`, ../411's
`openCanvasCore`) holding the presented board: `paths` is `items/<id>/adjust/opacity` of every derived state item
(`diagram.open|closed|at_a|at_b|lit.<i>`) and arrow (`diagram.arrow.<w>`) of the expansion, `at` its 101 times
(steps 0, 2 … 200, as `0.000s` … `0.200s`), and `track` the board's track. Both builds must read the same field list
and return a number for every field at every time.

**What a figure holds.** Each core first presents the board and reads the same fields at the last time once,
unmeasured, so the document's load, its expansion and the logic's run over the track are paid before the clock starts;
a figure is the wall time of the one read of all 101 times, with the 1-minute load at its start and end.

**The verdict.** One reading on main, then one on the build under test. The test passes when the build's figure is
under a third of main's, and fails otherwise; it prints both figures, their loads and the ratio.

## On the merge base

Not run here (no GO on the shared machine at writing). At the base, the build under test is main, so its figure is
about main's own and the test fails: the base is the slow program it must fail on, and no planted twin is needed.
