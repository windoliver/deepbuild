# Blind redraft r1 of #1491's AC3, `#1491.d18686e0`

Written blind from the issue (`ISSUE-1491.md`), the design (`node scripts/design-section.mjs --issue 1491`: Panel
runtime and panel host), `AGENTS.md`, `GLOSSARY.md`, the base code at `ebd6c3ed`, and the rest of
`tests/acceptance/1491/` (`README.md`, `harness.mjs`, `host-writes.mjs` and the other test files). The suite's own
`applied-ops.test.mjs` was not read. No implementation of #1491 was read. At the base I read
`crates/deep-app/src/panel_check.rs` (the `--serve` commands `shown` and `invalidate`, the plants it accepts) and
`crates/deep-app/src/panel_tree.rs` (`to_json`: `kind`, `text`, `children`, `bounds`), and fast-check 4.10.2's
`lib/fast-check.js` for how a failed property reports its error.

## What it covers

AC3: "For random sequences of writes and rebuilds, the tree after applied ops is byte-equal to a full render's. A
planted dropped op fails, naming the key."

- `applied-ops.test.mjs`, first test: the 443-node `grid443` with 6 bound texts, served by `deep-app panel-check
  --serve`. 200 fast-check cases, each up to 10 steps, each step a `write` (one of 6 signals, one of 6 short values, so
  repeats and same-value writes come up) or a rebuild. A case starts with `invalidate`. At each rebuild and at the end,
  `shown` after the ops, with bounds removed and serialized as JSON, must equal `shown` after an `invalidate`. A
  difference fails naming the first differing node key (`firstDifferingKey`).
- Second test, the planted twin: the same property with `--planted drops_op` must fail, and the failure must name a
  key that is one of the bound texts' keys from the first draw.
- The seed is printed on every run and in both titles. `DEEP_1491_SEED=<n>` replays it.

fast-check runs with `includeErrorInReport: true`, so the thrown error's own message holds the assertion's text
("Got error: …"). Without it, the text sits only in `error.cause` and the twin's match could not see it. This was
checked with a small property against the installed fast-check.

## How to run

```sh
export PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH
node --test --test-concurrency=1 tests/acceptance/1491-redraft-r1/applied-ops.test.mjs
DEEP_1491_SEED=433447425 node --test --test-concurrency=1 tests/acceptance/1491-redraft-r1/applied-ops.test.mjs
```

The harness builds the release binaries first; a failed build is `BLOCKED`. At the base both tests fail: the host
refuses a panel that imports `signal` (`BASE-FAILURE.txt`).
