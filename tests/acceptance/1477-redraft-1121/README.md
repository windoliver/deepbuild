# Blind redraft of #1477's timed tests

## Inputs read

- Issue #1477's body as it read on 2026-12-10, no comments.
- Its design sections: `node scripts/design-section.mjs --issue 1477` printed `BLOCKED` (the issue is closed, so it is not among the open issues the script reads); no section text was read.
- AGENTS.md, and at the base commit `e5c3ed4da93a11bbcecadf14ac25f7d174258322`: `crates/deep-app/lists_1477.rs`, `crates/deep-app/lists_1477/table/sort.rs` and `view.rs`, `crates/deep-app/Cargo.toml`, `scripts/benchmark.mjs`, `scripts/lease`, `docs/spikes/1477/record.json`, and for conventions `tests/acceptance/1832/README.md`, `tests/acceptance/1434-redraft-4688/` and `tests/acceptance/2569/helpers.ts`.
- Nothing under `tests/acceptance/1477*`.

## Criterion IDs

Each ID is SHA-256 of the criterion's text as the body holds it now, first 8 hex digits. The job named `#1477.e66d9bdb` for the record criterion; that ID matches no line of the body today, which hashes the record criterion to `#1477.b2b9d158`, so these tests carry `b2b9d158`.

## How it runs

Mac only; elsewhere every test skips as INCONCLUSIVE. Each file builds the bench with `scripts/lease cargo test --release --locked -p deep-app --test lists_1477 --no-run` and runs the executable cargo names.

```sh
node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/1477-redraft-1121/
```

A timed reading is judged by `judgeLimit` (five runs, the cores left idle over each); anything but PASS or FAIL skips as INCONCLUSIVE, and an arm that reads INCONCLUSIVE skips the test the same way.

## Criteria, tests, twins

| Criterion | Test | Surface | Twin | What the twin plants |
|---|---|---|---|---|
| `#1477.b2b9d158` the record gives all arms with their fingerprint, unrun reads INCONCLUSIVE, missed counts as a miss, one line: stop or build | `record.test.ts`: a full run ends in `build` with the panel arm `missed` and every run arm fingerprinted; a run with `--arms blank,kit` reads the other arms INCONCLUSIVE and never says `stop` | `lists_1477 measure --out <file> [--arms …]` | `missed-counts-as-met` | `measure` judges a missed table arm as no miss, so the record says `stop` |
| `#1477.97f5d7c9` at 100,000 × 8 for 8 s, update p99 at most 4 ms, allocations per frame net of blank at most 200 | `table.test.ts`: five pairs of `arm blank` and `arm ours`; net allocations by `judgeCount`, net p99 by `judgeLimit` | `lists_1477 arm blank`, `lists_1477 arm ours` | `element-per-cell` | the table paints each cell through its own element, so the allocations a frame fail, naming the counts |
| `#1477.fd384f01` 1,000,000 shuffled rows by a number in at most 40 ms from cold; typed path equals a plain comparator | `sort.test.ts`: five fresh sessions timed from the sort command to its `sorted` line; one session of four sorts over 300,000 random rows with NaN, infinities, ties, shared text prefixes and filters, checked against a stable plain comparator | `lists_1477 sort --data <file>` | `unstable-text-ties` | equal text inside a shared 8-byte prefix sorts in reverse row order, so the order check fails, naming the position and the row |

## Not proven here

- The 40 ms reading includes the pipe from the bench's `sorted` line; the bench prints no time of its own.
- The full record run follows the window's state: if the blank or kit arm reads INCONCLUSIVE, that test skips as INCONCLUSIVE.
