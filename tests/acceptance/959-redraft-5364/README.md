# #959's criterion `#959.5f8a3deb`, redrafted blind for #5364

Written blind from issue #959's body, the design (`docs/canvas-primitives.md`: Logic: library interfaces: sense.lib@1,
Logic: linked libraries, Logic: work across steps, Check input: logic kinds) and the base commit `efc5a2416d64` (ADR
0107's units; metering record Mac18,1, 0.197 ns per fuel unit in the app and 0.199 on the web). No earlier test of this
criterion was read. The driver is `../546-redraft-5364/deep.ts`; `sense.ts` builds the piece.

## The surface

`deep-logic`'s `first_party` call gives the `sense` pack, its reference library `sense.sight@1.0.0` and that library's
own fixture, whose program is the pack's script driver and whose item links the library by its own name. The driver
declares 64 pages (4 MiB) of memory, too few for a 1,025 by 1,025 plate's heights (4.2 MB as binary32), so the test
changes the driver's memory import to 127 pages, those two bytes alone, and gives the item `budget.memory` 8. Its own
assets, in the driver's format (`scripts/sense-pack.mjs`): a script setting 300 eye rows (range 27 m, eye 2 m, as the
design's As built figure) and 300 unit rows at seeded places, sides alternating, on a plate at 1 m spacing with a 40 m
ridge across its middle; sight cells of 8 samples, radar cells of 4, sides 0 and 1 as players 1 and 2.

## Criteria to tests

| Criterion | Test | What it asserts |
|---|---|---|
| `#959.5f8a3deb` | `sight.test.ts` | In the data view class at 60 Hz (ceilings 7,614,213 app, 7,537,688 web, from `deep_kinds`): the rebuild over 3 steps bakes 9 steps with no trap, every step under both ceilings (2.75M to 3.14M on the base); two separate `deep-logic` processes give equal `fog` and `seen` arrays at every step; logic.budget on `[app, web]` fails nothing (BLOCKED, the web player's timed run, #546). The same piece rebuilt over 1 step (`spread` 1 in its header, about 8.4M a step) fails logic.budget on the web at its steps, each failure naming the step and 7,537,688. |

## The case the base's table forces

The criterion's rate is 30 Hz. An item at 30 Hz with only hold writes runs pipelined and is held to twice the 60 Hz
ceiling, never above the cap, so on the base's record every class holds it to 10,000,000, which `budget.fuel` caps
anyway: no 30 Hz step can fail the step ceiling, and the planted rebuild over 1 step could only trap. The test runs the
item at 60 Hz in a 2 ms class, the slowest live rate whose ceiling is under the cap: the 3-step rebuild fits it and the
1-step rebuild does not. "Each hash interval" is read as every step, which holds every interval. The 1-step rebuild is
the criterion's planted program, run inside the test as the piece's own `spread`; the library itself is not rebuilt.

## Planted twin (`twins.json`, line form)

| Twin | Where | What fails |
|---|---|---|
| `web-held-to-its-fuel-budget` | `crates/deep-logic/src/budget.rs`: the web's steps held to `budget.fuel`, not the step ceiling | the 1-step rebuild's web failure is missing |

## Run

```sh
cargo build --locked --bin deep-logic --bin deep-show
npx vitest run tests/acceptance/959-redraft-5364
```

## Runs

On the Spark (linux/arm64), debug builds of `deep-logic` and `deep-show` at the base, each file alone under `scripts/throttle.mjs test`. Run `r5364a` (2026-12-19 20:38 to 21:46 UTC): the cold build, the first pass and a probe of the sense library's fuel by eye range and spread (not kept). Run `r5364b` (21:47 to 23:14 UTC): `tsc --noEmit` and `twins-lint --listed` pass; every file below passes at the base; then each twin's lines laid alone on the base, `deep-logic` rebuilt (and `deep-show` where the table says), the file run and the source restored.

| File | Base | Twin: where it fails |
|---|---|---|
| `sight.test.ts` | pass (3-step rebuild 2,753,465 to 3,139,543 fuel a step; 1-step 8,438,898 to 8,485,105) | `web-held-to-its-fuel-budget`: the 1-step rebuild has app failures only, no web failure |
