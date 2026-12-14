# Second redraft of #3529's criterion-1 canvas-core test: every compile accounted by pack and kind

A blind redraft (design: Dogfooding) of `tests/acceptance/3529-redraft-interfaces/ac1-core.test.mjs`, written at base
commit `d880e61fa92b0a8c2928d262bbe7ce3c56a5578e` after the dispute in `DISPUTE.md`. It judges #3529's criterion 1
(`#3529.1f362433`). The first redraft's `ac1-logic.test.mjs` and the first draft's other files stand unchanged.

## What was read

- Issues #3529 (criterion 1) and #5551, live.
- The first draft `tests/acceptance/3529/` (README.md, common.mjs, core.mjs, logic.mjs, ac1-core.test.mjs) and the
  first redraft `tests/acceptance/3529-redraft-interfaces/` (README.md, logic.mjs, ac1-core.test.mjs), and the disputed
  run's output.
- For call shapes and behaviour only: `crates/deep-show/src/sandbox.rs` (`vet`, `vet_fresh`, `vet_providers`,
  `vet_libs`), `sandbox/graph_layouts.rs` (`vet_layouts`), `crates/deep-show/src/packs.rs` (`lib_check`),
  `crates/deep-sandbox-wasmtime/src/lib.rs` and `cache.rs` (the compile counter), `service.rs` (`rewrite`), and every
  shipped `packs/*/pack.json`.

## The dispute and the finding

The first redraft took the core's 193 compiles, subtracted what deep-logic's `pack_check` counts for the packs the
issue didn't read (132) and charged the 61 left to the 21 packs the issue read. That leaves out the compiles a core
makes at a pack's check that are no `pack_check` piece. `vet_fresh` runs each layout's validator on its twins, and
`vet_providers` and `vet_layouts` run each provider; each run takes a runner through `Program::kept_on`, which counts
one compile a thread for each different program (`cache::kept`). An entry's program is only rewritten
(`Service::rewrite`), which compiles nothing. Of the shipped packs, only packs the issue didn't read carry such
programs: `physics2d-2.0.0` one layout validator, `flow-1.0.0` one provider, `mech-1.0.0` three, `network-1.0.0`
eight, 13 different programs. 193 = 180 (every `pack_check`, 48 of them on the issue's packs) + 13. So the FAIL charged
the issue's packs with 13 compiles of newer packs' validator and providers: a misattribution, not a program compiled
twice. This is read from code and counts, not run here.

## What changed

- The core is read twice: a fresh core with the 21 packs the issue read, and one with every shipped pack. The first
  count is the issue's packs' share; the difference is the others'.
- Each share is accounted by pack and kind: the compiles deep-logic's `pack_check` counts for the pack, checked in one
  process with the issue's packs first (as the first redraft's `compileReadings` reads them), plus the pack's
  different provider programs and layout validators not already counted for an earlier pack, read from `pack.json`.
  A shipped pack with `programs` is BLOCKED: the core sends those to `pack_check` and the suite doesn't.
- The verdict (`verdictOfCoreCounts`): a share above its account with a program named compiled twice (deep-logic's
  second bakes and two items of one program, `compiledAgainProblems`) is FAIL; any other share that differs from its
  account is BLOCKED, naming each pack's kinds and the unexplained difference; an accounted issue share other than
  48 is FAIL; else PASS.
- The planted twin: deep-logic `--planted item_compiles_own_program` stands in for the core's runner. A core with that
  runner counts what this core counted, less the plain `pack_check` share, plus the planted one; the same account must
  FAIL it, naming a program compiled twice.

## Run them

Node 24, the first redraft's folder `tests/acceptance/3529-redraft-interfaces/` present, and `deep-logic` and
`deep-show` built in this checkout's `target/debug` (built with `cargo build --locked --bin <name>` unless
`DEEP_BIN_DIR` is given):

```sh
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
node --test tests/acceptance/3529-redraft-core/ac1-core.test.mjs
```

The folder runs alone (`lane.json`). Nothing is timed. This job ran neither test: builds and runs wait for a
coordinator's grant.
