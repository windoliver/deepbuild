# Blind redraft of #5876's criterion 2 (`#5876.3c548282`)

The first blind redraft of this criterion, written from issue #5876's body, the design sections it links
(`node scripts/design-section.mjs --issue 5876 --all`) and base commit `acee732048`, where `deep_query` has no
`frame_cost` read. No other draft, branch, PR or run log was read. The implementing agent doesn't edit these files
(AGENTS.md, Proof; design: Dogfooding).

The criterion: "On a fixture game whose step is over its ceiling because one logic item sorts 10,000 rows every step,
the first CPU row is that item with its fuel, and the rows' CPU times sum to the frame's CPU time within 5%".

This folder also holds the helpers and the fixture the redrafts of `#5876.68ba2782` and `#5876.13e84bf5` import.

## The dispute it answers

The first draft's sorting game was refused at `deep_show` with `logic.trap` ("logic.step can't evaluate this"): its
sorter ran past the default fuel budget a step. Here the sorter declares `budget.fuel` 10,000,000, the most a logic item
may take (`crates/deep-logic/src/piece.rs`, `FUEL`), and the document names `budget.class: data_view`, whose step
ceiling at 60 Hz is ⌊2 ms × 3/4 ÷ 0.25 ns a fuel unit⌋ = 6,000,000 (`crates/deep-logic/src/budget.rs`, `ceiling`, and
`metering.json`; design: Check input: logic kinds). The same split is the base's own test of logic.budget against a
document's class (`crates/deep-logic/src/module.rs`, `logic_budget_holds_a_documents_steps_to_its_own_budget_classs_ceiling`).
A step of the sorter takes 7,610,524 instructions at one unit each, so it is over its class's ceiling, within its
budget, and presented: logic.budget and the playtest's `over_budget` judge the ceiling, the presentation doesn't.

## Surfaces and where each comes from

- `deep-show run` with one scenario line and `deep_show` (#393's convention, as `crates/deep-show/tests/logic_canvas.rs`
  drives it at the base), on a `board` document with a `rect@1` and two `logic@1` items, as that test's boards are.
- The request: `deep_query {what: "frame_cost", of: {t: "0s"}, at: "step", window: 120}`, the issue's Fields line
  (`of` a time in the time grammar, e.g. "0s"; `window: frames = 120`), with `session` and `doc` as every agent
  `deep_query` at the base carries them (`crates/deep-show/src/main.rs`, `query_call`).
- The reply's `rows: [{kind, id, cpu_ms, gpu_ms, share, saves_ms}]`, `frame: {cpu_ms, gpu_ms} (p50 and p95)`, `machine`
  and `profile`: the issue's Fields line. The logic row's `fuel`: the issue's Scope ("each logic item's step time and
  fuel"). "CPU rows" are the rows of kind `module`, `logic` and `world` (Scope: each canvas module's CPU time, each
  logic item's step time, each world's step time). The rows summed are every row but `item`, which sits under its
  pass (Scope: "under a pass the items the cost model charges most"); the frame's CPU time is its p50, read as
  `frame.cpu_ms.p50` or `frame.p50.cpu_ms`. A row's time is per frame of the window.
- The fixture's fuel and ceiling, judged on any machine before the read: `deep_query {what: "logic", items, steps}`
  (#548's read at the base, `fuel` per step) and `deep_kinds {op: "step_ceilings"}` (`{rate → {class → {app, web}}}`,
  `crates/deep-show/src/kinds/replies.rs`).
- The reference Mac: `scripts/benchmark.mjs`'s `fingerprint` and `judgeMachine`. The issue's Runs on line makes the read
  INCONCLUSIVE on any other machine, so there the test ends INCONCLUSIVE after the document is presented and the read
  answers, and never passes. A read that says INCONCLUSIVE on a reference Mac ends the same way.
- The programs: WebAssembly modules `programs.ts` writes byte by byte with the role's exports (`memory`, `reads_at`,
  `writes_at`, `init`, `step`), one memory whose maximum is its minimum (Logic `logic@1`, `deep_kinds`' listing).
  The sorter fills 10,000 rows of a key and a row number from a seed of the step, then merge-sorts them bottom up,
  branch-free, so every step costs the same fuel.

## The contrast

The criterion names no planted twin. The fixture holds `pacer`, a logic item that only writes its step number, listed
before the sorter in the document and in ID order, so a read that lists rows in document or ID order fails naming the
row it put first; one that leaves a CPU row out, or counts one twice, misses the frame's CPU time by more than 5%.

## Run it

```sh
npm ci
CARGO_TARGET_DIR=$PWD/target scripts/lease cargo build --locked --release -p deep-show --bin deep-show
CARGO_TARGET_DIR=$PWD/target node scripts/throttle.mjs test --wait 90 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/5876-redraft-3c548282
npx tsc -p tests/acceptance/5876-redraft-3c548282/tsconfig.json
```
