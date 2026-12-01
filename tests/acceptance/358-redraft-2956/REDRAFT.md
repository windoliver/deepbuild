# Blind redraft of #358.b02d1647

This folder is a blind redraft of the tests for `#358.b02d1647`: "The decision records the panel host's element-tree cost on gpui-shell's 443-node benchmark, with the JIT off, against the 4 ms per-update budget".

It follows the design's four reference Macs (Mac15,7, Mac15,12, Mac17,10 and Mac18,1, #2956). I wrote it without seeing the first draft's tests in `tests/acceptance/358/`. I also left out their helpers; I had only a list of their export names and imported none of them.

## What I read

- Issue #358's body.
- `node scripts/design-section.mjs --issue 358` at base `a7ef9fb92`.
- In `docs/technical-design.md`:
  - "Every task carries its own budgets"
  - "The reference Macs"
  - Dogfooding
  - "Tests written first"
  - the Panel section
  - the Decided row "Where agent-built panels run"
- In `docs/canvas-primitives.md`: "Panel runtime and panel host".
- In gpui-shell at the commit `Cargo.lock` pins, `e97fe438`: `crates/shell/src/tests/benchmark.rs` and its README.
- `AGENTS.md` and `GLOSSARY.md`.
- In the base:
  - `crates/deep-panel-host`
  - `crates/deep-app/src/panel_check.rs`, `hosted.rs` and `panel_module.rs`, and `panel-catalog.json`
  - `docs/spikes/358/record.json` and its `out/`
  - `crates/deep-show/reference-macs.json`
  - `scripts/benchmark.mjs`: `fingerprint`, `judgeLimit` and `references`
  - other suites' `lane.json` files and `tests/acceptance/1432/budgets.test.mjs`, for the INCONCLUSIVE convention

See README.md for how to run it, what I pinned, and the wrong programs.
