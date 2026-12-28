# Acceptance tests for #5604: a driven assembly's value through native `eval` and the web player's `probe()`

Written first, blind, from issue #5604, `docs/technical-design.md` (Dogfooding, Proof), `docs/canvas-primitives.md`
(The path grammar, Assembly, Driver, Export: web player) and `AGENTS.md`, at base commit
`54e32f101d4886fb2b4023bed53e4b0f271d2519`, by a job that never saw an implementation. Nothing was built or run here.
The implementing agent doesn't edit these files; a dispute goes to a blind redraft.

## The document

`helpers.ts` `flapDoc()`: the issue's repro as a 3D `figure` (scene3d, motion, input), 4 s at 60 frames a second. Turn
assembly `flap`, range [0, 180], value 0, with one part; toggle `t_flap`, default false; slider `s_tour`, default 0,
which nothing moves (the issue's "tour value at zero"); driver `flap_drive` on `assemblies/flap/value` =
`178*max(s, v)`, s `controls/s_tour/value`, v `controls/t_flap/value`. A second turn assembly `stop`, range [0, 90],
gets the same driver (`stop_drive`), so "held to its range" is read where the range bites. The toggle's input is one
input track entry, `t_flap` = true at 2.4 s (step 144). Reads are at 2.55 s (step 153) and 2.30 s (step 138).

## Criteria, files, tests

| Criterion | File | Test | Surface |
|---|---|---|---|
| `#5604.d90483ea` | `ac1-native-eval.test.ts` | `assemblies/flap/value` reads 0 at 2.55 s with no input; in a fresh load with the toggle at 2.4 s, 0 at 2.30 s and 178 at 2.55 s | `deep-show run`: `deep show`, then `eval` with `t`, `track` and `paths` |
| `#5604.d90483ea` | `ac1-native-eval.test.ts` | `assemblies/stop/value` (range [0, 90]) reads 0 with no input and 90 after the toggle | same |
| `#5604.3e5f4063` | `ac2-web-probe.test.ts` | no input: after a seek to 2.55 s, `probe().values` for both assemblies equals native `eval` at 2.55 s, and flap is 0 | `export` with `video.codec: web`, the bundle served and opened in headless Chrome, `<deep-player>` `currentTime` and `probe()`; native `eval` as above |
| `#5604.3e5f4063` | `ac2-web-probe.test.ts` | toggle at 2.4 s on the bundle's track (its `probe().entries` holds that one entry): after seeks to 2.55 s, 2.30 s and 2.55 s, `probe().values` equals native `eval` at each time, flap 178, 0, 178 | same |
| `#5604.d4ff8aaa` | `ac3-missing-assembly.test.ts` | `eval` with `paths` `[assemblies/flap/value, assemblies/ghost/value]`: ghost is present and null, flap the number 0 (and 178 after the toggle) | native `eval` |

The missing assembly is read only through native `eval`: the player's `probe().values` holds the paths a driver
writes, and a driver writing an assembly that doesn't exist is refused at check, so the web player has no such path.

## Expected on the base

Every test fails at an assertion: the base's shared reader (`deep_play::read::values`) reads only `items/…` paths, so
`assemblies/flap/value` reads null in native `eval` and in `probe()`; each test asserts the number 0, 178 or 90. No
planted twin is needed, so there is no `twins.json`.

## What runs where

- Native legs (`ac1`, `ac3`): `deep-show` only, no GPU, no browser; any machine that builds `deep-show`.
- Web leg (`ac2`): real Google Chrome, headless with WebGPU (`CHROME_BIN` or the macOS default path), through #172's
  DevTools driver and server, imported read-only from `../172/helpers.ts`. No suite reads the player's `probe()`
  without Chrome, so this one doesn't either. A host without a WebGPU adapter reports BLOCKED, never a pass. The figure
  uses scene3d, so the export takes the `full` set.

## Run them

The player's bytes are rebuilt after the fix changes the shared reader (`node scripts/player-wasm.mjs`), since the
export embeds them. Each file builds `deep-show` once in `beforeAll`
(`cargo build --locked --bin deep-show --no-default-features --features full`, #169's helper).

```sh
npm ci
node scripts/player-wasm.mjs
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/5604 --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/5604/tsconfig.json
rm -rf tests/acceptance/5604/node_modules
```

No timed or GPU budget reading; no `lane.json`.
