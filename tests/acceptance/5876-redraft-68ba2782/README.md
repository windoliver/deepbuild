# Blind redraft of #5876's criterion 4 (`#5876.68ba2782`)

The first blind redraft of this criterion, written from issue #5876's body, the design sections it links and base
commit `acee732048`, where `deep_query` has no `frame_cost` read. No other draft, branch, PR or run log was read. The
implementing agent doesn't edit these files (AGENTS.md, Proof; design: Dogfooding).

The criterion: "The trace file is valid trace-event JSON, holds one span for each pass and each step in the window, and
its spans' times equal the read's rows within 0.01 ms".

## The dispute it answers

The first draft's sorting game was refused at `deep_show` with `logic.trap`. This draft plays the sorting game of
`tests/acceptance/5876-redraft-3c548282/` (its README says how the game stays within its fuel budget and is presented),
and asserts it is presented before the read.

## Surfaces and where each comes from

- `deep-show run`, `deep_show`, the board and its helpers: `tests/acceptance/5876-redraft-3c548282/helpers.ts`.
- The request: `deep_query {what: "frame_cost", of: {t: "0s"}, at: "step", window: 120, trace: true}`, the issue's
  Fields line (`trace: bool = false`).
- The trace file: the reply's `trace: sha256` (Fields), "a trace file by hash, as evidence: the window's passes, steps
  and frame spans in the trace-event JSON form" (Scope). It is read from the scenario's evidence store, where the base
  keeps every blob at `<first 2 hex>/<other 62 hex>` of its SHA-256, and its bytes must hash to that name.
- Trace-event JSON: a list of events, or an object with `traceEvents`; each event has a `name`, a `ph`, a numeric `ts`
  in microseconds, a `pid` and a `tid`; a span is a complete event (`ph: "X"` with `dur`) or a begin/end pair on one
  thread. Metadata events (`ph: "M"`) are allowed.
- A row's spans are those whose `name`, or `args.id`, is the row's `id`. Each pass row has one span a frame of the
  window, 120; each logic or world row one a step, 120 at the game's 60 Hz over 120 frames at 60 fps. A row's time is
  per frame of the window, so its spans' durations summed over the window and divided by 120 must equal the row's
  `gpu_ms` for a pass (Scope: the GPU time the meter charges it) and `cpu_ms` for a step, within 0.01 ms.
- The reference Mac: as in the criterion 2 redraft; elsewhere the test ends INCONCLUSIVE once the game is presented
  and the read answers.

## The contrast

The criterion names no planted twin. A trace missing a pass's or a step's span, holding one twice, or timed apart from
the read fails, naming the row; the game has two logic items and a pass, so both kinds of row are judged.

## Run it

```sh
npm ci
CARGO_TARGET_DIR=$PWD/target scripts/lease cargo build --locked --release -p deep-show --bin deep-show
CARGO_TARGET_DIR=$PWD/target node scripts/throttle.mjs test --wait 90 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/5876-redraft-68ba2782
npx tsc -p tests/acceptance/5876-redraft-68ba2782/tsconfig.json
```
