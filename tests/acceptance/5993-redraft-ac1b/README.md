# #5993's first criterion, its first test redrafted blind

The redraft of the first test in `tests/acceptance/5993/ac1-one-hit.test.ts` (`#5993.02cafc78`), written blind at the base commit `d1986341d0` plus the first draft. No implementation of #5993 and no other redraft was read. `DISPUTE.md` says what was wrong. Nothing in `tests/acceptance/5993/` changes, and its other tests stand, the planted `dent_world_down` among them.

## What was read

- Issue #5993 and `AGENTS.md`.
- `tests/acceptance/5993/`, whose fixtures, helpers and assumed surfaces this test uses, and `tests/acceptance/251/helpers.ts`.
- At the base, how a body's mass is read: `crates/deep-canvas-physics/src/reading.rs`, `measured` in `crates/deep-physics-rapier/src/joints.rs`, and Rapier 0.36.1's `mass()`.

## The test

| What it expects | What fails it |
|---|---|
| The first draft's dents: none before the hit, then 0.070 m, 0.0175 m and 0 by the rule, and two hits in the run | a dent off the rule, naming the vertex |
| The car with `dents` has the states, contacts and hits, wheel poses, wheel contacts and mass of the car without, at every step through a second crash | a shape, a mass or a wheel ray that changes with a dent |
| The mass at every state is the first state's | a mass that changes at a hit, naming the step |
| The mass is 1,000 kg within 1 g | a car of another mass |

No reading gives a body's shapes, so a changed shape shows in how the car moves and in its second hit's row.

## Run it

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=$PWD/target \
  node scripts/throttle.mjs test --wait 20 -- npx vitest run --root tests/acceptance/5993-redraft-ac1b --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
npx tsc -p tests/acceptance/5993-redraft-ac1b/tsconfig.json
```

It builds the debug `deep-physics` with cargo and runs it from `target/`, so the folder runs alone (`lane.json`).

## What was tried

The test has not been run under Vitest, at the base or anywhere else. The type check is clean. The base refuses the `dents` field, so the test should fail there.

Its body was run by a small script on real replies of the base's program: `dents` was taken out of each call and offsets worked out by the rule were put in the reply. It passes on those, and fails with each of these changes planted:

| Planted change | What the test said |
|---|---|
| the mass 7 kg less from the hit | the output mass reads otherwise with dents |
| the mass 0.06 g more from the hit | the output mass reads otherwise with dents |
| the mass 7 kg less from the hit, in the car without `dents` too | kart reads 992.9999389648438 kg at step 25, and 999.9999389648438 kg before the hit |
| 993 kg at every state of both cars | the car weighs 1,000 kg to the gram: 993 kg |
| a nose 7 cm shorter after the first crash, from a real bake of that car | kart moves otherwise with dents, first at step 241 |
| a nose 1 mm shorter, the same way | kart moves otherwise with dents, first at step 247 |
| the front left wheel 1 mm higher from the hit | the output wheel_fl reads otherwise with dents |
| the front left ray's contact flipped at one step | the output contact_fl reads otherwise with dents |
| each dent turned to the world's −Y | vertex 974 of bonnet moves 0.0000 m inward and 0.0700 m aside at step 25 |
