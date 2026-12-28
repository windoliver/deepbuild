# Acceptance tests for #6199, criterion 2: a slowed world saved inside a slow span or a hold

Written blind from issue #6199 ("Opening a save doesn't replay the world inputs logic fires, and a slowed world can't be
saved"), its section "Proposed: reading an opened run's poses", and base commit `19e3a414dd`, by a job that saw no
implementation of this criterion. The issue links no design section. The implementer doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft.

Scope: the issue's second criterion only, `#6199.58133b4a`. No other criterion is tested here.

## What was read

- The issue; AGENTS.md.
- At the base, for surfaces only: `crates/deep-show/src/physics/saves.rs` (`made`, `write_saves`, `open`, `opened`),
  `crates/deep-show/src/picks.rs` (`logic`/`open_save` parsing, `logic_call`), `crates/deep-show/src/physics.rs`
  (`world_runs`, `physics_bake_read`), `crates/deep-play/src/slowed.rs` (`Slowed`: runs, walkers, entries),
  `crates/deep-show/src/frames/slowed.rs`, `crates/deep-play/src/read.rs` (`eval`'s `time_remaps/<id>/child` and
  `items/<id>/at/…`), `crates/deep-physics-rapier/src/channels.rs` (a pose output's rotation in degrees, R = Rz·Ry·Rx),
  `crates/deep-canvas-physics/src/doc/inputs.rs` and `crates/deep-logic/src/piece/fires.rs` (the fire region),
  `crates/deep-logic/src/play.rs` (`world_reads`).
- Suites, for conventions: `6199/` (criterion 1: the hand-assembled program, the layout probe, `logic` with
  `saves_dir`, `open_save`) and `5984/` (the time remap `map: {logic: {rate}}`, `character: {rate: "document"}`, the
  pose read through `eval`). No file of either is imported.

## The surface under test

`deep-show run` (`scripts/lease cargo build --locked -p deep-show --bin deep-show`, the full set), one scenario in, one
answer out:

- `deep_show` presents the yard; `deep_query {what: "logic"}` gives the region map the program is built against.
- `logic {doc, steps: 102, track: [], saves_dir: A}` and `logic {doc, steps: 271, track: [], saves_dir: B}`: the runs
  that save slot 1 at step 101 into A and slot 2 at step 270 into B. Their `saves` are read.
- `logic {doc, steps: 330, track: []}`: the uninterrupted run. Its `checkpoints.yard` is the world's `{step, deep_hash}`
  at each world step (`checkpoint.every: 1`).
- `eval {doc, t: k × step, paths}` at every step k from 101 to 329: `time_remaps/slowmo/child` (child time) and
  `items/hero/at/pos`, `items/hero/at/rot` (the character's pose, as the issue says the uninterrupted run's is read).
- In a second process per slot, `open_save {doc, saves_dir, slot, track: [], steps: 330, bodies: ["yard.hero"]}`:
  `opened.step`, `checkpoints.yard`, and the issue's proposed `bodies.yard.hero` rows.

## The yard (helpers.ts)

A 6 s scene at 60 frames a second. The world `yard` at 60 Hz: a frictionless static floor, the character `hero` with
`character: {rate: "document"}`, and a 1 kg crate sliding at 0.5 m/s; inputs `walk` (a move at 1 m/s on the hero) and
`hop` (a launch of the crate, its `vertical` fired as 3 m/s), both `on: {logic: pilot}`; outputs the hero's pose to
`items/hero/at` with `interpolate: hold` and the hero's `grounded` reading, which the logic item reads, so the saves
keep the world. The remap `slowmo` targets `yard` with `map: {logic: {rate: "pilot.rate"}}`.

The logic item `pilot` at 60 Hz (a hand-assembled program) writes `rate` 1, then 1/4 from step 60 to 169, 1 from 170,
0 (a hold) from 240 to 299 and 1 from 300; fires `walk` at step 0 and `hop` at steps 140 and 310; and asks for slot 1
at the end of step 100 and slot 2 at the end of step 269. So the saves are taken at step 101, inside the slow span
(child time 70¼ world steps), and at step 270, in the hold (157½ world steps), each between two of the world's steps.
The launches at 140 (in the slow span, after the first save) and 310 (after the hold, after both) land at the world step
the child time at their logic step reaches.

## The tests

`slowed-saves.test.ts`, two tests, each titled with `#6199.58133b4a`, one per save:

1. The run that saves writes slot n at its step, not refused (`saves` holds no `code`).
2. Fixture check from `eval`: over the save's step child time advances ¼ step (2,940,000 flicks) at step 101 and 0 at
   step 270.
3. `open_save` of that slot in a fresh process opens at the save's step.
4. World step hash: at every step k from the save's to 329, with w = ⌊child time at k ÷ step length⌋ from the
   uninterrupted `eval`, the opened `checkpoints.yard` at world step w equals the uninterrupted run's. A failure names
   step k, w and the child time.
5. Character pose: at every step k from the save's to 329, row k − save of `bodies.yard.hero` equals the uninterrupted
   `eval` at k: position within 1e-9 m, rotation (the row's quaternion in the canvas's degrees, R = Rz·Ry·Rx) within
   1e-6°. A failure names step k.

## Where they fail on the base

Both at assertion 1. At the base `world_runs` (physics.rs) bakes a slowed world with `checkpoints: false`
(`"checkpoints": slowed.is_none()`), so the world's bake keeps no checkpoint; `made` (saves.rs) then looks for the
world's checkpoint at logic's own step number, finds none, and `write_saves` answers
`{code: "save_failed", what: "world yard keeps no checkpoint at step 101"}` (and `… at step 270`), the refusal the issue
describes. Past that, the base's `open_save` takes no `bodies` and its reply holds none.

## The planted save that takes the checkpoint at logic's step number

At step 101 it takes the world's checkpoint at world step 101 (which the bake reaches) in place of 70: the opened world
stands a whole state ahead, so assertion 4 fails at step 101 (the opened run holds no hash at world step 70, or a
different one), naming step 101. At step 270 the bake never reaches world step 270 (about 217 steps in 6 s), so the
save is refused and assertion 1 fails naming step 270.

## What the criterion names that no named surface reads

- **The opened run's child time.** `open_save`'s reply holds no child time, and the issue's proposal adds only
  `bodies`; `eval` reads the presented document, not an opened run. So child time is read directly only for the
  uninterrupted run (assertion 2 and the w of assertion 4). It is asserted in the opened run through its effect: the
  launches the logic fires at steps 140 and 310 land at the world step child time reaches there, so an opened run whose
  child time differs from that step on takes them at another world step, and its world step hash differs there.
  Child time that differs by less than what moves a launch to another world step is not caught.
- **The world's step hash "at every later step"** is read per world step (`checkpoints.yard` of both runs, keyed by world
  step), mapped to each logic step through the uninterrupted run's child time. This takes the opened run's
  `checkpoints.yard` to be keyed by world step, as the restored world's are at the base.

## Readings

- "Every later step": every logic step (the document's 60 Hz grid, the hero's grid too) from the save's step through
  step 329, the last the calls play; the save's own step included.
- "Equal": the world's hash exactly; the pose within the tolerances above, since one side is a transform read back
  through `eval` and the other a body row.
- `bodies` rows: row i at step `opened.step + i`, as the issue proposes; rows through step 329 are needed.

## Run it

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/6199-redraft-b --no-file-parallelism --reporter=verbose
npx tsc --noEmit -p tests/acceptance/6199-redraft-b/tsconfig.json
```

The file builds deep-show once in `beforeAll` through `scripts/lease` (a build with no grant fails `INCONCLUSIVE:`, never a
pass), honoring `CARGO_TARGET_DIR`, and copies it to a temporary folder. Evidence stores and saves folders are temporary
and deleted. Four `deep-show run` processes in all: the layout probe, the saves with the uninterrupted run and its
frames, and one open per slot. Nothing depends on time or load. `lane.json` runs the folder alone (it builds
deep-show). Not yet run: this job runs no build or test on this machine.
