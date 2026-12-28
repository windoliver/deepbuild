# Blind acceptance tests: #4851 AC1, `#4851.e70900da`

Written blind at base `9df3de1ee4` ("Merge pull request #5825 …") from the issue, the design and the base code only,
never an implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind
redraft of this job (design: Dogfooding). AC2 (`#4851.b4de82f3`) is not this job's.

## The criterion, word for word

> `lists_1477`'s `kit_table` arm is measured in a real window on a reference Mac at nominal thermal state, and the
> reading sits beside the gpui-component reading in `docs/spikes/1477/`, saying which table each one timed.

Its id is the first 8 hex digits of SHA-256 of the checkbox text, trimmed, white space collapsed, computed from the live
issue body (updatedAt 2026-12-17T00:11:35Z).

## What was read

- AGENTS.md, GLOSSARY.md.
- `docs/technical-design.md`: How we know version 0 works, Wrong programs, Dogfooding.
- `scripts/benchmark.mjs`: `references`, `fingerprint`, `judgeMachine`, `judgeLimit`.
- `crates/deep-app/lists_1477.rs` (header, `fingerprint`, `kit_table`, the arm runner, `measure`) and its `[[test]]`
  entry in `crates/deep-app/Cargo.toml`; `git log` of that file up to the base, to see which table the arm draws.
- `docs/spikes/1477/record.json`.
- `tests/acceptance/1477/redraft/helpers.ts` and `record.test.ts` only; nothing else of the `1477*` suites.
- For style: `tests/acceptance/5196-redraft-c6bbcf65/`, `2889-redraft-ac2b/`, `1015-redraft-4609/`, `1461/redraft/`.

## The surface: the implementer builds exactly this

The issue names `docs/spikes/1477/` and the `kit_table` arm but no file or field. These names are this job's choice,
the smallest that fit:

- File: `docs/spikes/1477/record.json`, the record #1477's live suite already reads.
- One new top-level key, `kit_tables`, placed before `decision` so `decision` stays the last key. `arms` is left as
  it is, so #1477's `judgeRecord` judges the record exactly as before (checked once, `BASE-FAILURE.txt`).
- `kit_tables` is a list of exactly two readings. Each is a line `lists_1477 arm kit` prints (`arm`, `status`,
  `window`, `seconds`, `elapsed_s`, `frames`, `scroll_px_per_frame`, `raw`, `rows`, `columns`, `fingerprint`, `load`)
  with one added field, `table`: which table that reading timed.
  - One reading's `table` names `gpui-component` and `DataTable`, and its `raw` is #1477's reading of gpui-component's
    DataTable, the base record's `arms.kit.raw`, unchanged (p99 2.450583 ms).
  - The other's `table` names a table that is neither gpui-component's nor a `DataTable`. It is the re-measured kit
    arm, and its `fingerprint` passes `scripts/benchmark.mjs`'s `judgeMachine`: a reference Mac, on mains power, Low
    Power Mode off, thermal state nominal, macOS build present.
- Both readings: `arm` is `kit`, `status` is `measured`, `window` is `[1200, 700]` (the bench's real window), `frames`
  above 0, `rows` 100000, `columns` 8, and `raw` has positive `p50_ms`, `p95_ms` and `p99_ms`.

The check reads no other key. It doesn't judge the reading against 4 ms (AC2), nor `net`, nor load.

## Criterion → tests

`kit-tables.test.ts`:

| Test | What it proves |
|---|---|
| `#4851.e70900da docs/spikes/1477/record.json's kit_tables holds #1477's reading of gpui-component's DataTable and one of lists_1477's kit arm, each naming the table it timed, the second in a real 1,200 × 700 window over 100000 rows of 8 columns on a reference Mac on mains power, Low Power Mode off, at nominal thermal state` | AC1 on the committed record |
| `#4851.e70900da (wrong program): a planted record whose re-measured kit reading ran at a fair thermal state fails the kit_tables check that the same record at nominal passes` | the planted twin: the check fails a wrong record and passes a right one |

The planted twin lives in test code (`plantedRecord`), as the design's Wrong programs section allows, not in
`twins/<twin>/lines.json`: a lines.json twin must match the implementer's record lines at exactly one place, which a
blind job can't know.

## How to run

```sh
node scripts/throttle.mjs test --wait 30 -- npx vitest run tests/acceptance/4851-redraft-1477-b
```

It opens no window, builds nothing and times nothing: it reads the committed record and imports
`scripts/benchmark.mjs`'s `judgeMachine`. No `lane.json`. Expected run time: under a second (about 0.3 s here).

## Where the base differs from the issue's wording

- The issue says the `kit_table` arm "now times gpui-base's `Table` (`gpui_kit::base::{Table, TableRow, TableCell}`)".
  At the base it doesn't: #4382 (`92459f3be8`) removed gpui-kit, so `kit_table` draws `deep_shell::ui`'s semantic
  table, a `div` with `Role::Table` over a `uniform_list` of `Role::Row` rows and `Role::Cell` cells ("the toolkit's
  semantic table, its rows a uniform list drawn from Rust"). gpui-base's `Table` was what #4375 (`846ea7946c`) put
  there. So the test doesn't require the re-measured reading's `table` to say "gpui-base": it must name a table that
  isn't gpui-component's DataTable.
- The issue says "the same 100,000 cells". The base arm draws 100,000 rows of 8 columns, 800,000 cells, and #1477's
  gpui-component reading has `rows` 100000 and `columns` 8. The test expects 100,000 rows × 8 columns.
- The committed record's `what` calls the kit arm "gpui-kit's DataTable with a Rust delegate (kit)", while the bench's
  `measure` at the base writes "the toolkit's semantic table over a uniform list drawn from Rust (kit)". The record
  was written before #4375.
- The committed gpui-component reading was taken on battery power (`"power": "battery"` in every arm's fingerprint),
  so by `judgeMachine` it counts on no reference Mac. AC1 asks that only of the re-measured kit arm, so the test asks
  nothing of the gpui-component reading's machine.
