# Blind redraft of #2324 AC5: the metering table, sandbox@1's pins and repo-rules on the new engine

Written blind at base `8b475f2e82` for one criterion of issue #2324 ("move wasmtime past the 17 advisories 49.0.2 is
inside"), from the issue body, the design sections it links (Sandbox and budgets; Threats, and what stops each one;
Logic: sandbox) and the base checkout. The implementing agent doesn't edit these files (AGENTS.md, Proof).

The criterion, `#2324.d9f104bf`:

> The metering table and sandbox@1's pins name the new version, the fuel each reading of the metering table records
> per step for a fixture program is what the program is charged at the current fuel schedule, the same in every
> reading, and `scripts/repo-rules.mjs` passes with the three rows moved

## Criterion → file → test

| ID | Clause | File | Test |
|---|---|---|---|
| `#2324.d9f104bf` | the metering table and sandbox@1's pins name the new version | `pins.test.ts` | the metering table and sandbox@1's pins name the locked engine version, at or past 49.0.5 |
| `#2324.d9f104bf` | each reading's fuel per step is what the fixture program is charged now, the same in every reading | `fuel.test.ts` | every reading of the metering table records the fuel per step its fixture programs are charged at the current fuel schedule |
| `#2324.d9f104bf` | `scripts/repo-rules.mjs` passes with the three rows moved | `repo-rules.test.ts` | scripts/repo-rules.mjs passes its deps check with the three wasmtime rows moved to the locked engine version |

## Surfaces and expected values

- **The new version** is the one wasmtime entry in `Cargo.lock`, which must be at or past 49.0.5 (the issue's first
  version past all 17 advisories) and not 49.0.2.
- **sandbox@1's pins**: `WASMTIME` in `crates/deep-canvas-sandbox/src/module.rs` and
  `interfaces["sandbox@1"].implementation.pins.wasmtime.version` in `crates/deep-show/schedule/full.json`, each `=<new>`.
- **The metering table** `crates/deep-logic/metering.json` (one reading, or each of `readings`): `engines.app` is
  `wasmtime <new>`, and `fuel` (`bench`, `twin`) equals the `fuel` that this checkout's release `deep-logic` answers to
  `{"call":"metering"}`, the call `benchmarks/logic.mjs` writes the table from. Every reading equals that one answer,
  so the readings are the same as each other too.
- **The three rows**: the `wasmtime` row of `crates/deep-sandbox-wasmtime/Cargo.toml`, `crates/deep-logic/Cargo.toml`
  and `spikes/245/Cargo.toml` in `scripts/repo-rules.json`, each `=<new>`; and `node scripts/repo-rules.mjs` prints
  `PASS deps:` with no other `deps` finding and no FAIL, INVALID or BLOCKED line naming wasmtime.

## Planted twins (`twins.json`, line form)

| Twin | Wrong program | Fails |
|---|---|---|
| `sandbox-pin-left-behind` | `module.rs` keeps `WASMTIME = "=49.0.2"` | `pins.test.ts` |
| `schedule-moves-table-stays` | the rewrite charges 2 units, not 1, for each instruction outside the integer, float and SIMD classes, so the fixture programs cost more than the table records | `fuel.test.ts` |
| `deep-logic-row-left-behind` | the deep-logic wasmtime row of `scripts/repo-rules.json` stays `=49.0.2` while its manifest says `=49.0.5`, so repo-rules' deps check fails | `repo-rules.test.ts` |

## Deviation

`repo-rules.test.ts` judges repo-rules' `deps` check, the one the three rows feed, not the whole run's exit status.
The run's other checks (physics-build, player-sets, player-shaders, licenses) read binaries, refs and installs a lane
copy may lack, and none of them reads these rows.

## Running

```sh
npx vitest run tests/acceptance/2324-redraft-ac5/
```

`lane.json` runs the suite alone: `fuel.test.ts` builds `cargo build --locked --release -p deep-logic --bin
deep-logic` into this checkout's `target/` (a build failure reads BLOCKED). Nothing is timed. `repo-rules.test.ts`
runs `scripts/repo-rules.mjs`, which calls `cargo metadata --no-deps --offline` on each manifest. `pins.test.ts` reads
files only.
