# Lint at the landing head b8d94e44f

Run on 2026-11-29 in #2880's worktree at b8d94e44f (the merge of origin/main 84146ee88). It ran the lint lane's commands from `scripts/lanes.mjs` one by one, plus `scripts/twins-lint.mjs`.

Three commands that build were left out:
- `cargo clippy --workspace`;
- `vendor-rebase.mjs check`;
- `kit-ledger.mjs`.

`rows.rs` is unchanged since 521e87775, where clippy for deep-app found only main's `find.rs:397`.

`steps.txt` has each command's exit. 32 pass and 7 fail. Every failing line names a file outside this PR's diff:
- **cargo fmt:** deep-canvas-effects, deep-canvas-test-modules, deep-gpu-layer, deep-scene3d-render and deep-show. `rustfmt --check crates/deep-app/src/rows.rs` passes.
- **canvas-lint:** the canvas crates' test roots, and embedded-io.
- **size-ratchet:** packages/hub server.ts and stop-judging.ts.
- **wait-ratchet:** packages/hub/test/reach-card-words.test.ts.
- **comment-ratchet:** packages/hub/src/vfs.ts and packages/record/src/index.ts.
- **pass-fixtures:** crates/deep-effects-render/src/drawn.wgsl.
- **twins-lint:** whole-file twins of the suites 3282, 992 and 995-sweep-2047, among others. tests/acceptance/2690's twins are lines.json and pass.

`grep FAIL *.txt | grep -E 'tests/acceptance/2690|deep-app/src/rows|spikes/338|evidence/2690'` prints nothing.
