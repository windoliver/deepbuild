# #959's criterion 4, blind redraft 5364b

A blind redraft (#5364, job 5364b) of **#959.5f8a3deb**, written from the issue, the design (Logic: library interfaces:
sense.lib@1, Logic: work across steps) and the code at efc5a2416d, which carries ADR 0107's fuel units and the metering
record `crates/deep-logic/metering.json`.

`sight.ts` writes a logic item that links the first-party `sense.sight@1.0.0` (`packs/sense-1.0.0/objects/sense_sight.wasm`,
by the hash its pack names) and calls `sight` once a step: a relocatable program assembled by #190's assembler with
`--program`, an 8 MiB memory holding the 2 MiB state at 1 MiB, the header the design's As built lays out, a flat 1,025 ×
1,025 plate of 1 m samples, sight cells of 8 samples and radar cells of 4 (the strong defaults), and 300 units on two
sides on a 20 × 15 lattice, each with an eye 2 m high of range 27 m. `spread` is 3, or 1 in the planted rebuild.

## Why the case differs from the criterion's figures

At 30 Hz an item whose writes are all linear or hold runs pipelined, and the base holds it to twice the 60 Hz ceiling,
never above the cap: 10,000,000 in every class. The fuel budget is at most 10,000,000 too, so no step of any item at 30
Hz can fail the ceiling; a step past it traps `fuel` instead. The test steps at **60 Hz in the data view class**, whose
ceilings are 7,614,213 in the app and 7,537,688 on the web. Read off the base on the Spark (run s5364a), the rebuild over
3 steps costs 3,194,623, 3,300,406 and 3,269,182 fuel in turn, and the rebuild over 1 step 9,236,983 every step. The
test reads them from the bake each run; they are not fixtures.

With `on: [app, web]` logic.budget never reads PASS before the web player's timed run (#546), so "pass" is read as no
failure and a verdict of BLOCKED with the web's one ask. "Two copies" are two `deep-logic` processes baking the same
piece; every step is compared, which covers each hash interval.

## Test

`ac4-sight-budget.test.ts`: **300 eye units on a 1,025 square plate rebuilt over 3 steps pass logic.budget on the app and
the web at every step and two copies agree on every grid and seen bit, while a rebuild over 1 step fails on the web,
naming the step and the ceiling.** Twin **web-steps-never-fail** (`crates/deep-logic/src/budget.rs`: the ceiling is
checked on the app only) leaves the planted rebuild without a web failure, and the test fails at its last assertion.
