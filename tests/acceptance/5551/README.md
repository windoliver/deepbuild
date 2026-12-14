# Acceptance tests for #5551: #3529's AC1 redraft looks up an interface's fixture in the pack that declares it

Written blind at base commit `2f4303fcdd` from issue #5551 alone (it links no design section). The issue's two
criteria, tagged as `criterionId` in `scripts/proof-vitest-each-file.test.mjs` computes them:

| Criterion | Test | File |
|---|---|---|
| `#5551.0ebbecd1` A blind redraft of #3529's AC1 tests looks up an interface fixture in the declaring pack, counts compiles for every shipped pack with libraries or interfaces, `references-1.0.0` included, and reads PASS or FAIL rather than BLOCKED | the redraft's logic module, `tests/acceptance/3529-redraft-interfaces/logic.mjs` (imported by its path, so the proof's `selectBinaries` sees it needs `deep-logic`), runs its readings on a real `deep-logic`: opening it and reading must not stop (BLOCKED or otherwise), its checks must be exactly the shipped packs whose `pack.json` has `libs` or `interfaces`, each with a count of compiles, and the check of `references-1.0.0` must count more pieces than its libraries' own fixtures, so the fixtures it runs of interfaces other packs declare were looked up | `ac1-redraft-lookup.test.mjs` |
| `#5551.88bfae14` The first draft's AC1 files are retired to the redraft in `scripts/lanes-lists.mjs`, as #2054's are | through `scripts/lanes.mjs`'s `redrafted` and `byHand`: `tests/acceptance/3529/ac1-core.test.mjs` and `ac1-logic.test.mjs` each map to a `tests/acceptance/3529-redraft-*/` folder that holds a test file and isn't kept by hand, and are kept by hand only themselves; the first draft's ac2, ac3 and ac4 files stay unretired | `ac2-lanes.test.mjs` |

## Run them

Node 24:

```sh
node --test tests/acceptance/5551/ac2-lanes.test.mjs
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
node --test tests/acceptance/5551/ac1-redraft-lookup.test.mjs
```

`ac1-redraft-lookup.test.mjs` needs `deep-logic`: the redraft's logic module builds it with
`cargo build --locked --bin deep-logic` into this checkout's `target/debug`, unless the proof run supplies
`DEEP_BIN_DIR`. It runs every shipped pack's check and bakes each library fixture's piece twice, so the folder runs
alone (`lane.json`). This job ran only `ac2-lanes.test.mjs`; it had no grant to build.

## On the base commit, and the planted twin

`ac2-lanes.test.mjs` fails on the base at its assertion: `scripts/lanes-lists.mjs` maps neither AC1 file.

`ac1-redraft-lookup.test.mjs` may pass on the base, which already holds `tests/acceptance/3529-redraft-interfaces/`,
so `twins.json` names a planted wrong program for `#5551.0ebbecd1`, `fixture_reads_only_the_checked_packs_assets`.
A twin can't replace files under `tests/acceptance/`, so it plants the same wrong lookup in the logic module: in
`crates/deep-logic/src/interfaces.rs` `fixture_call`, an interface's fixture is looked up only among the assets of
the piece being checked, not the first-party packs' too. The check of `references-1.0.0`, whose libraries
implement interfaces `interfaces-1.0.0` and `physics2d-2.0.0` declare, is then refused, the redraft's readings stop
BLOCKED at it, and the test fails at its assertion. Its `find` line occurs once in that file at the base.
