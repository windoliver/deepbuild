# Blind redraft for #1895: the canvas kit passes

Criterion `#1895.17c1d596`, "The canvas kit passes", drafted blind from issue #1895, `docs/technical-design.md` (The
canvas core, Dogfooding, proof and twins), AGENTS.md, `tests/acceptance/1832/README.md` and the tree. Nothing under
`tests/acceptance/1895/` was read.

## Surface

The kit is the `canvas kit` lane, `node scripts/canvas-kit.mjs`: one `{"call": "kit"}` through `deep-show run` in the
default build (every part, Vello CPU and the noop backend), passing only when the kit's verdict is PASS. These tests make
that call through the `deep-show` the proof lane builds into `DEEP_BIN_DIR`, never building it themselves.

The whole kit runs for over an hour, past the before lane's 20 minutes a file, so it is split one file a module:
`kit-<module>.test.mjs` asks the kit for that module alone (`modules: [<module>]`; the kit proves each module alone)
and asserts its verdict and the module's are PASS. So that the split misses nothing, each file first asks the kit with
no parts, which runs nothing and lists every module it would prove, and asserts that list is exactly the 24 the files
cover (`kit.mjs`: `SHIPPED`, `core` and deep-show's full set). A module added, dropped or renamed fails there.

A missing `DEEP_BIN_DIR`, a `deep-show` that can't start, exits non-zero or by a signal, refuses the scenario or answers
without a verdict is a plain `Error`, never an assertion: a kit that did not run passes nothing and fails nothing.

## Twin

`full-run-counted-short`, in `crates/deep-show/src/kit/mod.rs` (`judge_part`): `ran < run.declared` becomes
`ran >= run.declared`, so every part that ran its cases fails `short_run`. It compiles (both sides are `u64`). The kit
runs in full and reports every module FAIL, so each file fails at its second `assert.deepEqual`, with the kit's
`short_run` failures in the message; the listing call runs no part and still passes.

## Not covered

- The ledger. `scripts/canvas-kit.mjs` also writes `crates/deep-show/kit-ledger.json`; these calls write none, and
  whether the committed ledger records the kit is the lint lane's `scripts/kit-ledger.mjs` and the digest criterion.
- The kit as one call. Split by module, a state one module's run leaves in the process for the next is not exercised.
- Time. No module's run was timed here; one that passes 20 minutes alone must be split again by `parts`.
- A host other than deep-show: the GPU layer and the player seal their own sets, and the kit runs only deep-show's.
