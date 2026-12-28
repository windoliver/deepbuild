# #275's criterion `#275.9aed4c9c`, redrafted blind for #5364

Written blind from issue #275's body, the design (`docs/canvas-primitives.md`: Logic: work across steps, Check input:
logic kinds) and the base commit `efc5a2416d64` (ADR 0107's units; metering record Mac18,1, 0.197 ns per fuel unit in
the app and 0.199 on the web). No earlier test of this criterion was read. The driver is `../546-redraft-5364/deep.ts`.

## The surface

The stamp example is the one `deep_kinds` serves: the test searches `deep_kinds` for "paint stamp", takes the first hit
(an example) and holds `crates/deep-show/gallery/paint-stamp.json` to that hit's hash, and that document's program to
`crates/deep-show/gallery/paint-stamp.wasm` by its SHA-256. The one-step stamp is the same program with its share,
`(global $share i32 (i32.const 900))`, set to 3,458, as the logic guide allows ("Set the share to 3,457 or more and the same
program is the one-step stamp"): at 3,457 the stamp claims every cell in step 1 but sets `done` only at step 2, when its
share runs out before it looks past the last ring; one more lets it finish in step 1. The test changes those bytes of
the global, once, and nothing else. Both run in a showpiece piece through `deep-logic`'s `bake` and `budget`, stamped at the grid's centre at
step 1.

## Criteria to tests

| Criterion | Test | What it asserts |
|---|---|---|
| `#275.9aed4c9c` | `stamp.test.ts` | At 120 Hz in the showpiece class: the one-step stamp claims all 3,457 cells at step 1, using between 1.2 and 3 times the web ceiling 7,537,688 and at most its fuel budget, 10,000,000; logic.budget on `[app, web]` fails it on the web naming the item, step 1, its fuel and 7,537,688. The stamp in rings of 900 finishes after step 1, has claimed 3,457 cells, and its grid's values after its last ring equal the one-step grid's; every step is under both 120 Hz ceilings; logic.budget fails nothing on either host, reading BLOCKED on `[app, web]` (the web player's timed run, #546) and PASS on `[app]`. |

## The case the base's table forces

The criterion names the showpiece class's web ceiling with no rate; the example runs at 60 Hz. On the base's record the
showpiece class's 60 Hz ceilings are both the cap, 10,000,000, so a stamp 1.2 times it would pass the fuel budget and
trap; the guide's own figures (7,672,634 at 60 Hz, 3,836,317 at 120 Hz) are from an older record. At 120 Hz the web
ceiling is 7,537,688, and a one-step stamp between 9,045,226 and 10,000,000 fits the criterion. The test runs the
example at 120 Hz. "Passes" with `on: [app, web]` reads BLOCKED at the base until the web player's timed run (#546's
rule, never PASS from fuel alone), so the test asserts no failure on either host and PASS on the app.

On the base the one-step stamp uses 9,990,853 fuel at step 1, 1.33 times 7,537,688 and 9,147 under its fuel budget; its busiest step in rings is far under both ceilings. A change that makes the stamp dearer by 0.1% traps it at its fuel budget, and this test fails there.

## Planted twins (`twins.json`, line form)

| Twin | Where | What fails |
|---|---|---|
| `budget-holds-steps-to-fuel-budget` | `crates/deep-logic/src/budget.rs`: each step held to `budget.fuel`, not the step ceiling | the one-step stamp's web failure is missing |
| `web-ceiling-by-app-reading` | `budget.rs`, `ceiling`: the web divides by the app's reading | the web failure names 7,614,213, not 7,537,688 |

## Run

```sh
cargo build --locked --bin deep-logic --bin deep-show
npx vitest run tests/acceptance/275-redraft-5364
```

## Runs

On the Spark (linux/arm64), debug builds of `deep-logic` and `deep-show` at the base, each file alone under `scripts/throttle.mjs test`. Run `r5364a` (2026-12-19 20:38 to 21:46 UTC): the cold build, the first pass and a probe of the sense library's fuel by eye range and spread (not kept). Run `r5364b` (21:47 to 23:14 UTC): `tsc --noEmit` and `twins-lint --listed` pass; every file below passes at the base; then each twin's lines laid alone on the base, `deep-logic` rebuilt (and `deep-show` where the table says), the file run and the source restored.

| File | Base | Twin: where it fails |
|---|---|---|
| `stamp.test.ts` | pass | `budget-holds-steps-to-fuel-budget`: no web failure for the one-step stamp. `web-ceiling-by-app-reading`: its web failure names 7,614,213, not 7,537,688 |
