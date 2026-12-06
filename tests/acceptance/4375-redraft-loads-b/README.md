# #4375, criterion 2: a blind redraft whose judge reads the loads and the idle cores

A fresh draft under the design's Dogfooding rule. Every `judgeLimit` call here gives `loads` (the one-minute load at
each run's start and end) and `idle` (one `idleMark` / `idleSince` reading per run, in thousandths of a core), as
`scripts/loads-lint.mjs` requires.

## What I read

- Issue #4375, its body, amendments and comments.
- The design: `node scripts/design-section.mjs --issue 4375` refused, the issue being closed, so I read the rows it
  names in `docs/technical-design.md` ("Where agent-built panels run" in Decisions made, and the gpui-kit row that
  points to it) and the record it cites, `docs/spikes/4375/README.md` and `record.json`.
- The code at the base: `crates/deep-panel-runtime` (`README.md`, `src/lib.rs`, `src/main.rs`'s `bench`,
  `tests/runtime.rs`'s 443-node grid), `tests/acceptance/358/run.mjs` and `validate.mjs` for how #358's panel is
  built (gpui-shell's TEMPLATE, 40 rows of 5 cells, imports moved to `@deepbuild/panel`).
- For the judge and readings: `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`,
  `parsePeakRss`), `scripts/throttle.mjs`, `scripts/loads-lint.mjs`, `scripts/wait-ratchet.mjs`,
  `tests/acceptance/1832/README.md` for line twins.

## The criterion, verbatim

- **AC2** `#4375.520d20a5`: On `#358`'s 443-node panel benchmark on the reference Mac, panel invalidation-to-typed-tree
  update runs at or under today's panel host's p95 on the same machine and load (1.93 ms on `Mac17,10` at
  `5aee25592`) with <= 4 MB peak RSS per panel (vs ~40 MB headless GPUI subprocess) and zero native JIT code pages
  mapped

## The tests

- `ac2-update.test.mjs`, timed: builds `deep-panel-runtime` in release, writes the 443-node grid panel, checks the
  bench's typed tree holds 443 nodes, then takes five runs. Each run benches one panel (64 warm-up and 200 timed
  updates; its p95 of `updateNs`, render to decoded `panel.tree@1`) and nine panels in one process, under
  `/usr/bin/time -l`; the peak RSS a panel adds is the nine-panel peak less the one-panel peak, over eight. `judgeLimit`
  judges the p95 against 1.93 ms and the per-panel RSS against 4 MB (4,000,000 bytes). FAIL or BLOCKED fails the test;
  INCONCLUSIVE, as off the reference Mac, skips naming why.
- `ac2-no-jit.test.mjs`: starts a bench that renders the grid for a long time, waits until it has used half a CPU
  second, reads `vmmap -wide` of it, and asserts every region whose current protection is executable is a `__TEXT`
  region (the binary's own, which must be present, and the system libraries').

## How to run

```
node --test --test-concurrency=1 tests/acceptance/4375-redraft-loads-b/
```

The lane runs the folder alone (`lane.json`), `ac2-update.test.mjs` under a timed grant.

## Twins

| twin | edit | must fail |
|---|---|---|
| `render-spins` | `Panel::render` spins 4 ms after decoding the tree | `ac2-update.test.mjs` (p95 judged FAIL) |
| `panel-holds-eight-mb` | `Panel::load_files` leaks 8 MiB of touched memory a panel | `ac2-update.test.mjs` (RSS judged FAIL) |
| `load-maps-jit-page` | `Panel::load_files` maps a 16 KiB `MAP_JIT` read-write-execute page | `ac2-no-jit.test.mjs` |

## Unclear

- "at or under today's panel host's p95 on the same machine and load": `deep-panel-host` is gone at the base, so its
  p95 can't be taken beside the runtime's. The tests use the one figure the issue states, 1.93 ms, on every reference
  Mac.
- "<= 4 MB peak RSS per panel": the tests read it as the peak RSS each further panel adds to one process, as the design
  records it ("A panel adds 0.56 MB of peak RSS"); a whole process holding one panel reads 5.70 MB in the record.
- The issue's 443-node panel is gpui-shell's TEMPLATE, whose source left with gpui-shell; the grid here is written from
  its description (40 × 5 cells of `div` with text, in `h_flex` rows under a `v_flex`, plus a `Button`), which comes to
  443 nodes, and the test checks that count.
