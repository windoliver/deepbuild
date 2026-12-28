# Lint at the trial merge e830e6ee6

Run on 2026-12-01 at e830e6ee6: head cfbb0d377 merged with origin/main 587836859, the same tree as the unit test u3488m. It ran the lint lane's commands from `scripts/lanes.mjs` one by one after `npm ci`, without a workspace build. An earlier run at 03537fac6 is void: I switched its tree's checkout while it ran.

Left out, because they build: `cargo clippy --workspace`, `vendor-rebase.mjs check` and `kit-ledger.mjs`.
BLOCKED, because they need `npm run build --workspaces`: `conformance-lint.mjs`, `slots-check.mjs` and `built-escapes.mjs`. They read `packages/*/dist`, and this PR changes nothing under `packages/`.

`steps.txt` has each command's exit: 29 pass, 8 fail, 3 BLOCKED. No failing line names `crates/deep-replica/src/live.rs` or `docs/evidence/3488`. Every failure names a file this PR doesn't change:
- **cargo fmt:** `crates/deep-canvas-marks/src/look.rs`. `rustfmt --check crates/deep-replica/src/live.rs` passes.
- **repo-rules:** home paths in `packages/record/test/fixtures/older*/projection.json` (#1591), and the opuscule MPL-2.0 licence.
- **canvas-lint:** `crates/deep-canvas-effects`.
- **canvas-closures drift:** `crates/deep-canvas/src/registry/fields.json`.
- **blocking-call-guard, color-literal-guard, app-copy-lint:** `crates/deep-app/src/hosted.rs`.
- **taste lane:** `tests/acceptance/*/TASTE.json` makers.
