# Acceptance tests for #4431: the app's list patched per hub event, with no `view.events` scans and 2 rows a hover

Written first, blind, from issue #4431, the issues it names and the design section it links, at base commit
`2787cb642` (origin/main), by a job that never saw an implementation. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #4431 (its two findings, Scope, four acceptance criteria, Proof); epic #4424; #4433 (plans `formal/tla-perf/`,
  each model with a planted pre-fix model that fails with its trace, "pass TLC cleanly when Java/`tla2tools.jar` is
  present"); #1482 (the replica's hover journey and frames report); #1461, #1463, #2018, #2019, #2021 by their suites.
- `docs/technical-design.md#perf`: the Chrome frames row ("a pointer moving over a 1,000-row list repaints only the
  views it changed … frames that changed no pixel counted"), Every task carries its own budgets, The reference Macs.
- At the base: `crates/deep-app/src/{list,record,states,plain,views}.rs` (`list::read`, `read_now`, `build`,
  `doing_of`, `with_receipts`; `record::View`, `install_local`, `feed`; `states::Table`; `plain::planted`; the
  sidebar's cached `RowView`s and `take_rows_built`), `crates/deep-app/Cargo.toml`, `crates/deep-replica/src/drive/
  counts.rs`, and the suites `tests/acceptance/4428/`, `4425/`, `1482/`, `1461/`, `2021/` for conventions.

## Criteria and tests

| Criterion (quoted from #4431) | Tests |
| --- | --- |
| 1. "`AppListAndEventFoldCost.tla` passes with **0 violations** (`NoReverseEventScanPerRow == 0`, `IncrementalRowPatch <= 2`, `HoverRepaintsOnlyChanged <= 2`)" | `model.test.ts`: the model and config name the three invariants; TLC finds no error over more than one state; the planted pre-fix model fails `NoReverseEventScanPerRow` or `IncrementalRowPatch` with a trace state holding `rowsRebuiltPerEvent = 1000` and `eventsScannedPerRow = 256` (the issue's trace) |
| 2. "On a 1,000-row session + inbox list receiving 200 hub events/sec, UI-thread fold + list-patch time stays under **0.2 ms p95** per event (patching `<= 2` rows per event) with zero `view.events` scans; a planted builder reconstructing all 1,000 rows per event fails the rebuilt-row counter" | `events.test.ts` (debug, `env-plants`): 900 sessions in 10 projects and 100 asks, then 1,000 hub events at 200 a second (hook events, agent activity, a session's row rewritten, asks listed and unlisted): each event rebuilds ≤ 2 items, patches ≤ 2, names its own row, shows its change, and scans `view.events` 0 times; the list patched through them equals the list built whole from the same record; the planted `list-rebuilds-every-row` fails the rebuilt-row counter, naming ≥ 1,000 rows; the planted `rows-scan-events` fails the scan counter. `budget.test.ts`: the same run in a release build, p95 of each event's `record::feed` + `list::patch` under 200 µs; the budget check doesn't pass the planted builder's reading |
| 3. "Moving the pointer across 1,000 rows repaints `<= 2` row views per frame with **0 unchanged-pixel frames**" | `hover.test.ts`: #1482's hover journey (200 moves over the 1,000-row list, 1936 × 1584, every frame read back in 64 × 32 tiles), judged from the replica's `close` report: no drawn frame renders more than 2 row views (a view rendered inside `deepbuild/sidebar`, the list's own view left out) and none changes no tile; the planted `hover-redraws-every-row` fails naming a frame and its count; #1482's planted `animates-unchanged` fails naming its unchanged frames |
| 4. "All `#1461`, `#1463`, `#2018`, `#2019`, `#2021` list & status tests pass unchanged" | No new file: proven by running those five suites, unchanged, on the implementation (below) |

The timing is a budget criterion: one reading, its load and machine recorded beside it. Under 200 µs on a reference
Mac (Mac15,7, Mac15,12, Mac17,10, Mac18,1) it passes; over it on a reference Mac with the one-minute load below half
the cores it FAILs; over it under load, or on any other machine, the test fails with a message starting
`INCONCLUSIVE:`, never a pass. A missing TLC (no `tla2tools.jar`, or no Java runtime that runs) fails with
`INCONCLUSIVE:`, never a pass. Off macOS `hover.test.ts` is INCONCLUSIVE (#1482's gate).

## How it runs

```
npx vitest run --root tests/acceptance/4431 --no-file-parallelism
```

`app/events.rs` is registered as `[[test]] acceptance_4431` (no libtest harness: it prints one JSON report) in
`crates/deep-app/Cargo.toml`. `events.test.ts` runs it with `cargo test --locked --features env-plants -p deep-app
--test acceptance_4431`, `DEEP_HUB_PLANT` naming the plant; `budget.test.ts` runs it with `--release` and no plant.
`hover.test.ts` uses #1482's helpers and #124's debug `deep-drive` with `env-plants`. `CARGO_TARGET_DIR` is honoured.
TLC is found from `TLA2TOOLS_JAR` or `/private/tmp/tla/tla2tools.jar` or `formal/tla2tools.jar`, and Java from
`TLA_JAVA`, `JAVA_HOME`, `java` on PATH or a JRE under `/private/tmp/tla/`. `lane.json` runs the folder alone.

Criterion 4, on the implementation, each suite unchanged and as its own README says:

```
npx vitest run --root tests/acceptance/1461 --no-file-parallelism
npx vitest run --root tests/acceptance/1463 --no-file-parallelism
npx vitest run --root tests/acceptance/2018 --no-file-parallelism
npx vitest run --root tests/acceptance/2019 --no-file-parallelism
npx vitest run --root tests/acceptance/2021 --no-file-parallelism
```

A file there that fails at the merge base too is main's, listed and not proven (AGENTS.md).

## Surfaces these tests read that the base lacks

The implementation supplies exactly these names.

- `formal/tla-perf/AppListAndEventFoldCost.tla` and `.cfg`: the config's `INVARIANT`/`INVARIANTS` lists
  `NoReverseEventScanPerRow`, `IncrementalRowPatch` and `HoverRepaintsOnlyChanged`, each defined in the model as
  `Name ==`. TLC runs as `java -cp tla2tools.jar tlc2.TLC -deadlock -workers 1 -config <cfg> <tla>` from the model's
  folder and must print `No error has been found` over at least 2 distinct states.
- `formal/tla-perf/planted/AppListAndEventFoldCostRebuild.tla` and `.cfg`: the pre-fix model; TLC prints
  `Invariant NoReverseEventScanPerRow is violated` or `Invariant IncrementalRowPatch is violated`, and a trace state
  with `rowsRebuiltPerEvent = 1000` and `eventsScannedPerRow = 256`.
- `deep_app::list::RowDelta`, an enum of exactly `Upsert(String)`, `Remove(String)` and `Reorder(String)`, each the
  item's id (`session:<id>`, `ask:<ULID>`, `heading:needs-you`, `heading:<project>`).
- `deep_app::list::patch(now: u64) -> Vec<RowDelta>`: the list read from the one record reader, patched for what the
  events applied since the last call changed; the first call after `record::install_local` builds it whole from that
  record.
- `deep_app::list::patched(id: &str) -> Option<deep_app::list::Item>`: the item with this id in the list as patched,
  as `list::build` gives it (a row's `title`, `hooks`, `doing`; Needs you's `count`); `None` once it left the list.
- `deep_app::list::take_rows_rebuilt() -> u64`: the list's items (rows and headings) built or rebuilt from the record
  since the last call, by every path that builds one (`read`, `read_now`, `build`, `patch`).
- `deep_app::record::take_events_scanned() -> u64`: the walks of `View::events` since the last call.
- Both counters in a test build (the `fixtures` feature the crate's dev-dependency turns on, as
  `views::take_rows_built` is).
- `DEEP_HUB_PLANT` plants, read only with `env-plants` through `plain::planted`:
  - `list-rebuilds-every-row`: `patch` builds the whole list from the record on every call, as `read` and `build`
    did at the base, each item it builds counted.
  - `rows-scan-events`: patching a session's row also walks `View::events` newest first for that session's newest
    `session.activity`, as the base's `doing_of` could, each walk counted.
  - `hover-redraws-every-row`: each row the pointer enters also redraws every row view the list holds.

Unchanged and read as at the base: `record::install_local`, `record::feed`, `list::HEADING`, `list::Item`,
`list::Row`'s `title`, `hooks` and `doing`, `list::Doing`'s `words`; #1482's replica report (`close` frames:
`rendered`, `tiles`, `entities[e].parent` and `.name`) and its plant `animates-unchanged`.
