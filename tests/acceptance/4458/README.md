Blind acceptance tests for #4458, written at base commit 0590d3c01 from the issue, AGENTS.md, scripts/typeset-wasm.mjs and docs/canvas-primitives.md, with house style from tests/acceptance/4370. No implementation was read.

The `--check` surface is the writer's assumption: `node scripts/typeset-wasm.mjs --check` builds without touching the committed module, exits 0 when equal, and otherwise exits 1 printing both sha256. The second check test assumes a freshly committed module equals the build, so its built sha256 is the committed one.
