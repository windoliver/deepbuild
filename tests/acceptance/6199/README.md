# Acceptance tests for #6199: opening a save replays the world inputs logic fires

Written first, blind, from issue #6199 ("Opening a save doesn't replay the world inputs logic fires, and a slowed world
can't be saved"), the design and base commit `3c7d3b1d73` ("Merge pull request #6202 …"), by a job that never saw an
implementation. The implementer doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this
job (design: Dogfooding).

Scope: criterion 1 only, `#6199.0876e71f`. Criterion 2 (`#6199.58133b4a`, slow spans and holds) has no test here.

## What was read

- The issue; `docs/technical-design.md` (Proof, Dogfooding); `docs/canvas-primitives.md` (Logic: saves, Logic:
  checkpoints and bake, Logic: turn clock, Input track entries' `on: {logic}`). AGENTS.md.
- At the base, for surfaces only: `crates/deep-show/src/picks.rs` (`logic` and `open_save` parsing, `logic_call`),
  `crates/deep-show/src/physics/saves.rs`, `crates/deep-show/src/physics.rs` (`world_runs`, `derives_inputs`),
  `crates/deep-show/src/logic.rs` (`bake_until_rows_settle`, `world_reads`), `crates/deep-play/src/fires.rs` and
  `derive.rs`, `crates/deep-logic/src/piece/fires.rs`, `crates/deep-logic/src/play.rs` (`world_reads`), the read region
  in `crates/deep-logic/src/world/world_impl.rs`, `crates/deep-canvas-physics/src/doc/inputs.rs` (a launch's number
  field `vertical`; `checkpoint.every` down to 1); suites `189/lab/` (its hub scenario, lab and hand-written program,
  re-expressed here), `1834/` and `553/` (fire slots, slider reads).

## The surface under test

`deep-show run` (`cargo build --locked -p deep-show --bin deep-show`, no features: the full set), one scenario line in,
one answer out, as #189's lab suite drives it:

- `deep_show` presents the lab; `deep_query {what: "logic"}` gives the item's region map, which the program is built
  against.
- `logic {doc, steps, track}`: the uninterrupted run, from step 0 on the viewer's track. Its `steps[k].hash.coach` is
  logic's step hash at step k and `steps[k].arrays`; its `checkpoints.lab` the world's `{step, deep_hash}`.
- `logic {doc, steps: 121, track, saves_dir}`: the same track, saving slot 1 at step 120 into a fresh folder.
- `open_save {doc, saves_dir, slot: 1, track, steps: 300}` in another process: the viewer opens the save and plays on
  with the track's entries after the save (as #189 hands them). Its `checkpoints.lab` and `steps[k]`
  (`items.coach.hash`) are read the same way.

## The lab (helpers.ts)

A world `lab` at 60 Hz: a static floor and a character `hero`, a launch input `leap` with `on: {logic: coach}`, an
output of the hero's `grounded` reading, and `checkpoint: {every: 1}` so the world's checkpoints are its step hash at
every step. The logic item `coach` at 60 Hz reads the slider `jump` and `lab.hero.grounded`, and fires `leap` (vertical
4 m/s) at each step that reads a `jump` entry; it counts its launches and its flights (a landing after more than 20
steps off the ground), and asks for slot 1 at the end of step 119. The track presses `jump` at steps 30 and 180, so the
save at step 120 falls after the first launch and before the second.

## The test

`ac1-open-replays-fires.test.ts`, one test, `#6199.0876e71f`:

1. The uninterrupted run shows the scenario holds: `coach.launches` goes 0 → 1 at step 30 and 1 → 2 at step 180, and
   `coach.flights` is 1 at step 119 and 2 at step 299, so each launch reached the world and logic read the body back.
2. The lab saved at step 120 writes one save of slot 1 at step 120.
3. The save opened in a fresh process and played on to step 300: at every step from 120 to 300 the world's step hash
   (`checkpoints.lab`), and at every step from 120 to 299 logic's step hash, equal the uninterrupted run's. A mismatch
   fails naming the first step that differs, for the world and for logic.

At the base the open steps the world on with the presented form's `logic_fires`, baked on the hub's own (empty)
track, so the second launch never reaches the restored world: the world's hash differs from the step the launch
shows in, and logic's from the step it first reads the hero off the ground. A planted open that takes the presented
form's fires fails the same way, naming the step (the implementer adds it as a twin).

## Run it

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  npx vitest run --root tests/acceptance/6199 --testTimeout=3600000 --no-file-parallelism --reporter=verbose
npx tsc -p tests/acceptance/6199/tsconfig.json
```

The file builds deep-show once in `beforeAll`, honoring `CARGO_TARGET_DIR`, and copies it to a temporary folder;
evidence stores and saves folders are temporary and deleted. No cargo is a failure reading `BLOCKED:`, never a pass.
No process is started but `cargo` and `deep-show`, each waited for. `lane.json` runs the folder alone (it builds
deep-show). Nothing depends on time or load.
