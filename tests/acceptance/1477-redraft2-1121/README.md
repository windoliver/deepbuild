# Acceptance tests for #1477, second blind redraft (1121): the built table's frame and sort

## Inputs read

- Issue #1477's body (not its comments).
- Its design sections: `node scripts/design-section.mjs --issue 1477` printed `BLOCKED` (the issue isn't among the open
  issues it reads), so no design text was read beyond the issue's own words.
- The base commit `e5c3ed4da93a11bbcecadf14ac25f7d174258322`, where I read `crates/deep-app/lists_1477.rs` (its `arm` and
  `sort` calls), `crates/deep-app/lists_1477/table/{mod,sort,view}.rs`, `crates/deep-app/Cargo.toml`,
  `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `idleMark`, `idleSince`), `scripts/lease`, AGENTS.md, and, for
  conventions only, `tests/acceptance/1832/README.md`, `tests/acceptance/4631-redraft-ac5/` and
  `tests/acceptance/995-sweep-2047/panel.test.ts`. Nothing under a folder starting `1477` was read.

## Run

```sh
npx vitest run tests/acceptance/1477-redraft2-1121
```

Each file builds `cargo test --release -p deep-app --test lists_1477 --no-run` through `scripts/lease` and runs the
built bench. `table.test.ts` needs a session with a screen: each `arm` opens a real window.

## Criteria, tests and twins

| Criterion | Test | Surfaces | Twin | What the twin plants |
|---|---|---|---|---|
| `#1477.97f5d7c9` | `table.test.ts` | `lists_1477 arm blank` and `lists_1477 arm ours`, five runs each; `raw.allocations_per_frame` and `raw.p99_ms` net of the blank arm; `judgeLimit` on p99 against 4 ms | `builds-an-element-per-cell` | in `table/view.rs` a plain cell builds and paints a `div` element with its text instead of a cached shaped line; the test fails naming each run's allocations per frame over 200 |
| `#1477.fd384f01` | `sort.test.ts` | `lists_1477 sort --data <file>`: `{"sort":{"by","filter"}}` lines, read back as `{"sorted":n}` then `{"order":[…]}`; the plain comparator is the test's own stable JavaScript sort; `judgeLimit` on the time from sending the first sort to the `sorted` line, five cold sessions, against 40 ms | `stops-at-the-text-prefix` | in `table/sort.rs` a run of equal 8-byte text prefixes is left in row order, never finished by the whole string; the test fails naming the position, the table's row and the comparator's row |

Count criteria are judged on any machine; the two times read `PASS` only through `judgeLimit` on a reference Mac with a
core idle, and otherwise fail with its `INCONCLUSIVE` reason.
