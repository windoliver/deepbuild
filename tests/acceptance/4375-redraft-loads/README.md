# #4375 AC2, blind redraft: the 443-node panel's update, memory and JIT pages, judged with loads and idle cores

A fresh blind draft of #4375's criterion 2 under the design's Dogfooding rule. The earlier timing test called
`judgeLimit` with no `loads`, so `scripts/loads-lint.mjs` fails on main; every `judgeLimit` call here gives `loads`
(`os.loadavg()[0]` at each run's start and end) and `idle` (one `idleSince(idleMark())` reading per run, in
thousandths of a core). The implementing agent doesn't edit these files (AGENTS.md, Proof).

## What I read

- Issue #4375, body, amendments and comments (`gh issue view 4375 --comments`).
- The design: `node scripts/design-section.mjs --issue 4375` refused (the issue is closed), so I read the sections the
  issue names in `docs/technical-design.md`: the Decided row "Where agent-built panels run" and the toolkit row.
- At the base `3e4f8684f`, for surfaces only: `crates/deep-panel-runtime/` (`README.md`, `Cargo.toml`, `src/main.rs`'s
  `bench`, `src/lib.rs`'s `Panel::load_files` and `render`), `docs/spikes/4375/README.md` and `record.json`,
  `tests/acceptance/358/run.mjs` and `panels.mjs`, `tests/acceptance/358-redraft-4375/panels.mjs` (the ported grid
  panel), `runtime.mjs` and `lane.json`, and `tests/acceptance/4372/` (`helpers.mjs`, `measure.mjs`,
  `ac3-peaks.test.mjs`, `lane.json`) for the grant and reading conventions.
- For the judge and readings: `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`,
  `parsePeakRss`), `scripts/throttle.mjs` (timed grants), `scripts/loads-lint.mjs`, `scripts/wait-ratchet.mjs`, and
  `tests/acceptance/1832/README.md` for the twin line form.
- No test under `tests/acceptance/4375*`, no git history and no pull request.

## The criterion, verbatim

- **AC2** `#4375.520d20a5`: On `#358`'s 443-node panel benchmark on the reference Mac, panel invalidation-to-typed-tree update runs at or under today's panel host's p95 on the same machine and load (1.93 ms on `Mac17,10` at `5aee25592`) with <= 4 MB peak RSS per panel (vs ~40 MB headless GPUI subprocess) and zero native JIT code pages mapped

## The tests

- `ac2-update.test.mjs`, `AC2 #4375.520d20a5: on #358's 443-node panel the update from invalidation to the typed tree
  runs at or under 1.93 ms p95 with at most 4 MB peak RSS per panel, judged on the reference Mac`. It builds the release
  `deep-panel-runtime` under a build grant and, under a timed grant, `measure.mjs` runs one warm-up and then five runs.
  A run is `deep-panel-runtime bench` on #358's 40 × 5 grid panel (443 nodes) with 64 warm-up and 200 timed updates
  and one panel, then the same with nine panels, each under `/usr/bin/time -l`. A run's update reading is the p95 of
  the one-panel bench's `updateNs`; its memory reading is (peak RSS with nine panels − peak RSS with one) / 8, in MB
  (10^6 bytes). Each limit is judged by `judgeLimit` with the run's `loads` and `idle`. Either FAIL fails the test;
  both PASS passes it; anything else, and every machine that isn't macOS, is skipped naming why (INCONCLUSIVE).
- `ac2-no-jit.test.mjs`, `AC2 #4375.520d20a5: a process updating #358's 443-node panel maps zero native JIT code pages,
  no executable region outside __TEXT`. It runs the bench for 20,000 updates and reads `vmmap -wide` of it over and over
  while it runs; every snapshot taken after the bench had used 1 s of CPU must list no region whose current protection
  is executable outside a `__TEXT` region. Off macOS it is skipped naming why.

## Run them

```sh
node scripts/throttle.mjs test --wait 60 -- node --test --test-concurrency=1 tests/acceptance/4375-redraft-loads/ac2-no-jit.test.mjs
node scripts/throttle.mjs test --wait 60 -- node --test --test-concurrency=1 tests/acceptance/4375-redraft-loads/ac2-update.test.mjs
```

Builds ask the throttle for a `build` grant and the readings for a `timed` grant, each with `--wait 60`; no grant fails
the test with `INCONCLUSIVE: no … grant`, never a pass. `lane.json` runs the folder alone.

## Twins

`twins.json` names three line twins under `#4375.520d20a5`:

| twin | wrong program | test it must fail |
|---|---|---|
| `slow-render` | `Panel::render` spins 4 ms before calling the guest, so p95 is past 1.93 ms by more than the margin | `ac2-update.test.mjs` (FAIL on the reference Mac) |
| `heavy-panel` | `Panel::load_files` leaks 8 MiB of written memory per panel, so each panel adds about 8.9 MB | `ac2-update.test.mjs` (FAIL on the reference Mac) |
| `jit-page` | `bench` maps a 16 KiB `MAP_JIT` read-write-execute page after loading its panels | `ac2-no-jit.test.mjs` |

## Unclear in the issue or design

- "today's panel host's p95 on the same machine and load": the panel host is retired at the base, so it can't be run
  beside the runtime; the tests judge the stated figure, 1.93 ms, as the limit.
- "<= 4 MB peak RSS per panel": read as what one more panel adds to a process's peak RSS, as the spike's record does
  (0.56 MB a panel from one to nine panels); a whole process with one panel peaks above 4 MB there (5.70 MB).
- The grid panel's source keeps its Apache-2.0 notice inside the generated `main.js`, since the files here carry no
  comments.
