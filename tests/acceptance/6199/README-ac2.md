# Acceptance tests for #6199, criterion 2: a slowed or held world can be saved

Written blind from issue #6199, the design and base commit `19e3a414dd`, by a job that never saw an implementation.
Scope: `#6199.58133b4a` only. Files: `ac2-slow-save.test.ts`, `slow-helpers.ts`; the folder's other files are
criterion 1's suite and are unchanged (`helpers.ts` is imported as it is).

## Surface

`deep-show run`, one scenario line in, one answer out, as the folder's first suite drives it:

- `logic {doc, steps: 300, track}`: the uninterrupted run. `steps[k].hash.coach` and `steps[k].arrays`,
  `checkpoints.lab` (`{step, deep_hash}`).
- `eval {doc, t, paths, track}` at step 100: `time_remaps/slowmo/child` and `items/hero/at/pos`.
- `logic {doc, steps: 101, track, saves_dir}`: the save of slot 1 at step 100, into a fresh folder.
- `open_save {doc, saves_dir, slot: 1, track, steps: 300}` in another process: `opened.step`, `worlds.lab.hero.pos`,
  `checkpoints.lab`, `steps[k]`.

## The slowed lab (slow-helpers.ts)

World `lab` at 60 Hz with `checkpoint: {every: 1}`: a floor that ends at x = 10 m above a lower floor, and a character
`hero` with `rate: "document"`. Inputs `walk` (move, 2 m/s) and `hop` (jump, 1 m), both `on: {logic: coach}`. The time
remap `slowmo` targets `lab` with `map: {logic: {rate: coach.rate}}`. The logic item `coach` at 60 Hz reads the slider
`jump` and `lab.hero.grounded`; it fires `walk` at step 0 and `hop` at each step that reads a `jump` entry, counts its
hops, its steps off the ground and its flights, stores rate 1, or the span's rate from step 60 to step 139, and asks
for slot 1 at the end of step 99. The track presses `jump` at steps 20 and 150.

## The tests

Two tests, one per span, each tagged `#6199.58133b4a`: the span's rate is 1/4, then 0 (a hold).

1. The uninterrupted run shows the scenario: `coach.rate` is the span's rate from step 60 to 139, child time at step
   100 is 70 steps of the world (1/4) or 60 (hold), behind logic's step 100; one hop before the save and one after;
   logic read the hero leave the ground and land.
2. The save at step 100 is made: one entry in `saves`, with no `code`, and one `.save` file.
3. Opened and played on to step 300: the hero's pose at the step the save opens equals the uninterrupted run's drawn
   pose there within 1e-4 m; `checkpoints.lab` holds the same steps with the same hashes as the uninterrupted run's
   from the opened run's first one on; `coach.rate`, which child time advances by, and `coach`'s step hash are equal at
   every step from 100 to 299. Each mismatch names the first step that differs.

At the base the save is refused with `save_failed` ("world lab keeps no checkpoint at step 100"), so step 2 fails.
A planted save that takes the world's checkpoint at logic's step number restores a world ahead of the run, and step 3
fails naming the step (the implementer adds it as a twin).

## What the base gives no surface for

`open_save` answers the world's poses only at the step it opens, and no child time. So after the open, at each later
step, child time is read as the rate `coach` stores and the world's steps in `checkpoints.lab`, and the hero's pose
as what `coach` reads of it (`grounded`: its hops, its walk off the floor's end at about step 255, its landing).

## Run it

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  npx vitest run --root tests/acceptance/6199 --testTimeout=3600000 --no-file-parallelism --reporter=verbose
npx tsc --noEmit -p tests/acceptance/6199
```

Needs `cargo` and builds `deep-show` (`cargo build --locked -p deep-show --bin deep-show`) once per file. Seven
`deep-show run` processes, each a 6 s document; nothing depends on time or load. Not run here: the suite run goes to
another machine.
