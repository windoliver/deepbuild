# #5993, criterion 1, one test redrafted blind: the mass reads the same before and after

This replaces the first test of `tests/acceptance/5993/ac1-one-hit.test.ts` for `#5993.02cafc78`; `DISPUTE.md` says why. It was written from the issue's sentence and the base `d1986341d0`, with no implementation of #5993 read. The surfaces and readings are those of `tests/acceptance/5993/README.md`, whose helpers and fixtures it imports unchanged.

Run it:

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=$PWD/target \
  node scripts/throttle.mjs test --wait 20 -- npx vitest run --root tests/acceptance/5993-redraft-ac1 --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
npx tsc -p tests/acceptance/5993-redraft-ac1/tsconfig.json
```

| Criterion | Test | What fails it |
|---|---|---|
| AC1 #5993.02cafc78 | `ac1-one-hit.test.ts` | a vertex off the rule, named; a mass that changes at any state, naming the time; a mass that isn't the fixture's 1,000 kg; a pose, a wheel or a hit row that differs from the same car's with no `dents` |

The planted `dent_world_down` stays with the first draft.

## What was tried

The test has not been run: nothing was built for it, and at the base it stops at the missing `dents` field, as the first draft does. Its two judges of the body, in `body.ts`, were tried on a copy of the debug `deep-physics` that main's watch had built at `8cc4bb8877`:

- the car with no `dents`, baked as a world and as a scene through both crashes: the mass is 999.9999389648438 kg at all 481 states, and neither judge finds a fault;
- the same reply with 0.5 kg taken off from the hit on: both fail, the mass judge with `kart reads 999.4999389648438 kg at 0.208 s (step 25), and 999.9999389648438 kg before`;
- the same with one 32-bit step added from the hit on, and with 1 kg added throughout: both fail.
