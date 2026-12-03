# Blind redraft of #1491's AC3 (`#1491.d18686e0`)

Written blind from issue #1491, the design and the base commit `ebd6c3ed` plus the rest of `tests/acceptance/1491/`.
The suite's own `applied-ops.test.mjs` was not read. No implementation of #1491 existed and none was read.

## What was read

- `ISSUE-1491.md`: criterion 3, "for random sequences of writes and rebuilds, the tree after applied ops is byte-equal
  to a full render's. A planted dropped op fails, naming the key", and Proof: "the property test's seed".
- `node scripts/design-section.mjs --issue 1491`: Panel runtime and panel host (a `signal` write sends one
  `{key, prop, value}` line that the app checks against that node's schema).
- `AGENTS.md`, `GLOSSARY.md`.
- `tests/acceptance/1491/README.md` (the surfaces: `write`, `shown`, `invalidate` as the rebuild, node `key`, the
  `drops_op` plant, reading 3), `harness.mjs`, `fixtures/grid443/main.js` and the other test files for style.
- At the base: `crates/deep-app/src/panel_check.rs` (`--serve` commands and replies) and `panel_tree.rs` (`to_json`).
- `node_modules/fast-check` 4.10.2: with `includeErrorInReport: true` the thrown error's message carries
  `Got <the failing assertion's stack>`; without it the assertion text is only on `error.cause`. The twin asserts on
  the message, so the property sets it.

## What it covers

- `#1491.d18686e0 for random sequences of writes and rebuilds the tree after applied ops is byte-equal, bounds aside, to
  a full render's`: the 443-node `grid443` panel with 6 bound texts. One `panel-check --serve` runs 200 fast-check
  cases, each up to 10 steps of `write` (signal 0–5, values of 1–2 characters from `abc12`, so repeats and same-value
  writes come up) and `invalidate`. After each case, `shown` with bounds removed and serialized as JSON must equal
  `shown` after an `invalidate`, and that full render must show the 6 values last written (so a write that changes
  nothing can't pass).
- `#1491.d18686e0 a planted app that drops an op fails the property, naming the first differing node key`: the same
  property with `panel-check --planted drops_op` must fail with `Property failed after N tests` and
  `differs from a full render's at key K`, `K` a real key from `firstDifferingKey`.

## How to run

```sh
node --test --test-concurrency=1 tests/acceptance/1491-redraft-r2/applied-ops.test.mjs
```

It builds the release binaries first (`harness.mjs`'s `binaries()`); a failed build is `BLOCKED`. Every run prints its
seed in both titles and as `DEEP_1491_SEED=<n>`; `DEEP_1491_SEED=<n>` replays it, the initial values included.

At the base both tests fail: the panel imports `signal`, which isn't on the panel catalog, so `panel-check --serve`
never says ready. See `BASE-FAILURE.txt`.
