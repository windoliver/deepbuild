# Blind redraft of #1801's criterion `#1801.b157ee5c` under #4609's timing rule

> In a city of 5,000 items where 600 name one shared material, `refs_to` under a 400-row cap returns 400 rows and a
> coverage block with the total of 600, in under 50 ms on the reference Mac

Written blind at `main` 8bb1ff2e8 from issue #1801's body, issue #4609's body (the rule a timing judge follows now), the
criterion text, `docs/technical-design.md` ("How we know version 0 works": Dogfooding, Wrong programs, Failing on an
assertion, Criteria to tests), `docs/parallel-proof.md` (12a), `AGENTS.md` and `GLOSSARY.md`. Code read for surfaces
only: `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `idleMark`, `idleSince`), `scripts/loads-lint.mjs`,
`scripts/wait-ratchet.mjs`, `benchmarks/canvas.mjs` and `benchmarks/cities.mjs` (the release build, the city's
`mark.box@1` and `material@1` items), `crates/deep-show/src/main.rs` (`deep_query` with `what: "refs_to"`, `target`,
`cap`; scenario `docs.<id>.document`), `crates/deep-show/src/query.rs` (`refs_reply`: `rows`, `coverage.rows_total`,
`rows_shown`, `complete`, `items_total`), `crates/deep-show/src/shared/calls.rs` (a seeded document opens at revision 0)
and `crates/deep-canvas/src/refs.rs` (an item's `material` field is a reference of kind `material`). Other suites'
helpers were read for conventions; nothing is imported from another suite. `tests/acceptance/1801/` was not read.

## Run

```sh
npx vitest run tests/acceptance/1801-redraft-4688/
node node_modules/typescript/bin/tsc -p tests/acceptance/1801-redraft-4688/tsconfig.json
```

`lane.json` runs the folder alone and marks `city.test.ts` timed. The suite builds `deep-show` itself:
`cargo build --locked --release -p deep-show --bin deep-show` (default features, `full`), as `benchmarks/canvas.mjs`
builds it, with `RUSTC_WRAPPER` empty as `scripts/benchmark.mjs` runs budgets, under `CARGO_TARGET_DIR` when set. A
fresh `target/release/deep-show` makes that build a no-op. The binary is copied to a temporary folder and run from there.

## The fixture

One scene document seeded at revision 0 through `deep-show run`'s scenario (`docs.<id>.document`), in one writer layer:
a camera, a sky, a sun, two `material@1` items (`shared_mat` and `plain_mat`) and 4,995 `mark.box@1` buildings on a
grid, 5,000 items. 600 of the buildings, spread evenly over the grid, name `shared_mat` in their `material` field; the
other 4,395 name `plain_mat`. Nothing else names `shared_mat`. The call is the agent's:
`{ call: "deep_query", session, doc, what: "refs_to", target: "shared_mat", cap: 400 }`.

## Tests

| Test | What it proves | Machine |
|---|---|---|
| `#1801.b157ee5c refs_to the shared material under a 400-row cap returns 400 rows, …` | 400 rows, each a distinct item among the 600, at `items/<id>/material`, kind `material`; coverage `rows_total` 600, `rows_shown` 400, `complete` false, `items_total` 5,000 | any |
| `#1801.b157ee5c refs_to under a 400-row cap in the city answers in under 50 ms on the reference Mac: …` | the time of one `refs_to` call, judged by `judgeLimit` against 50 ms | a fit reference Mac |

## How the time is taken and judged

- **What is timed**: the release `deep-show`. A run is a pair of fresh `deep-show run` processes on the same city: one
  with one `refs_to` call, one with 101. The run's reading is (wall time of the 101 − wall time of the one) ÷ 100, the
  time of one call with the process start, the seal and the document's opening taken out. Every reply of both is
  checked to be 400 rows of the 600 with a total of 600. The pair's order alternates between runs. One warm-up pair,
  then five runs.
- **Over 100 ms a run**: each run is two process starts, two openings of a 5,000-item document and 101 `refs_to`
  calls, each walking the whole document; a run that still came in under 100 ms reads a null `idle`, which the test
  takes as INCONCLUSIVE and skips.
- **idle and loads**: `idleMark()` before each run and `idleSince(mark)` after it, and the one-minute load at its
  start and end. Every `judgeLimit` call gives `loads` and `idle`, the fitness probe included.
- **The load is pinned**: `helpers.ts`, on load, replaces `os.loadavg` in the vitest worker (the process whose
  `judgeLimit` decides) with a reading of four times the core count and calls `syncBuiltinESMExports()`, before
  `scripts/benchmark.mjs` is imported. `os.cpus()` stays real, so `idle` is the machine's. A judge that decides by the
  load reads every run loaded; one that decides by `idle` doesn't.
- **Fitness**: asked of the judge itself, once before the runs and once after with the fingerprint the verdict uses:
  `judgeLimit` on five runs of 0 against a limit of 1, loads of 0 and every core idle, so only its fingerprint checks
  decide. Anything but PASS is not a fit reference Mac.
- **Verdicts**: FAIL fails. Not a fit reference Mac, or a run with `idle` under 1000 or unread: skipped with a message
  starting `INCONCLUSIVE`. On a fit reference Mac with every run's `idle` at least 1000, anything but PASS fails at the
  last `expect` on the verdict.

## Twins (`twins.json`, line form)

- `decides-by-load`: `scripts/benchmark.mjs`'s `judgeLimit` drops its `idle` check and reads a run loaded when its
  one-minute load at start or end is at or above `os.cpus().length`; a missing `loads` reads unread. Under it the
  probe still reads PASS on a fit reference Mac (its loads are 0), and the verdict on the five runs reads INCONCLUSIVE
  under the pinned load, so the timing test fails at its last `expect`.
- `total-is-shown`: `crates/deep-show/src/query.rs`'s `refs_reply` gives `rows_total` as the rows shown, not all the
  rows that name the target. The rows test fails at `rows_total` (400, not 600); the timing test fails at its reply
  check.

Both `find`s match one place in the export; the twin `benchmark.mjs` passes `node --check`. Neither twin was built or
run here.

## Readings where the issue leaves a choice

1. "Returns 400 rows": 400 entries in `rows`, each one of the 600 namers, distinct, at its `material` field with kind
   `material`. Which 400 (their order) is not asserted.
2. "A coverage block with the total of 600": `coverage.rows_total` is 600; `rows_shown` 400 and `complete` false are read
   as part of the same block for a cut answer, and `items_total` 5,000 as the document's own count.
3. "In under 50 ms": the canvas core's answer to one `deep_query refs_to` call in the release `deep-show`, from its
   reading of the request to its reply written, as the difference of two processes; not the hub's or an MCP client's
   round trip, which no surface here times.
4. "The reference Mac": the judge's own list and conditions (`references`, mains power, Low Power Mode off, thermal state
   nominal).
5. The city's layout (box sizes and positions, the 600 spread evenly) is this draft's; the issue gives only the counts.

## Not covered

- Nothing was built or run by this job; the expected wall time on a reference Mac is the release build (several
  minutes cold, seconds when fresh) plus about half a minute of runs.
- Linux: the timing only judges on a reference Mac; the rows test runs anywhere `deep-show` builds.
