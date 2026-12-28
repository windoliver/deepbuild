# Acceptance tests for #4851: re-measure #1477's kit table arm on gpui-base's Table

Written blind from issue #4851 (as it read at 2026-12-17T00:11:35Z) and base commit `9df3de1ee4` ("Merge pull request
#5825 …"), by a job that never saw an implementation. The issue links no design section. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

Run, from the repo's root (no build, no window, nothing timed):

```
node scripts/throttle.mjs test --wait 30 -- node --test tests/acceptance/4851/
```

It reads one JSON file and takes well under a second once granted. No `lane.json`: nothing here needs to run alone.

## What was read

`AGENTS.md`, `GLOSSARY.md`; `docs/technical-design.md`: How we know version 0 works, Wrong programs, Dogfooding, and
`scripts/benchmark.mjs`'s reference-Mac rule (`references`, `fingerprint`, `judgeMachine`, `judgeLimit`, and the
"load below its cores" rule of `unmeasured`); `crates/deep-app/lists_1477.rs` (its `kit_table`, `arm`, `measure` and
the 4 ms rule there) and its `[[test]]` entry in `crates/deep-app/Cargo.toml`; `docs/spikes/1477/record.json`; suites
`tests/acceptance/4457` and `tests/acceptance/1433` for the house shape. Not `tests/acceptance/1477*`.

## The surface: the implementer builds exactly this

The issue names `docs/spikes/1477/` and the `kit_table` arm, and no file or field. Every name below is this job's
choice.

The file is `docs/spikes/1477/record.json`, the record `lists_1477 measure` writes. In its `arms`:

- **`arms.kit`**: the gpui-base reading. It is a line `lists_1477 arm kit` prints (the arm `kit_table` draws) from a real
  1,200 × 700 window: `arm` `"kit"`, `status` `"measured"`, `window` `[1200, 700]`, `seconds` `8`, a whole number
  of `frames` above 0, and a time in `raw.p99_ms`. It adds three fields:
  - `table`: names the table it timed. Its text holds `gpui-base` and the word `Table`, and doesn't hold
    `gpui-component`.
  - `misses_4ms`: `true` when its `raw.p99_ms` less `arms.blank.raw.p99_ms` is over 4, `false` otherwise. That is
    #1477's rule in `measure`: p99 net of the blank arm, against 4 ms.
  - `instead`: needed when `misses_4ms` is `true`. A non-empty string naming the list the app uses instead. It
    doesn't hold `gpui-base`.
- **`arms.blank`**: the blank arm, read in a real window like `arms.kit` (`arm` `"blank"`) on the same Mac model.
- **`arms["kit-gpui-component"]`**: #1477's gpui-component reading, the `arms.kit` the base holds. Its `raw` is
  unchanged (p99 2.450583 ms, as the test spells out), and it adds `table`, whose text holds `gpui-component` and
  `DataTable`, and doesn't hold `gpui-base`.

"On a reference Mac at nominal thermal state": the `fingerprint` of `arms.kit` and of `arms.blank` passes
`judgeMachine` from `scripts/benchmark.mjs`. That means a reference model, mains power, Low Power Mode off, thermal state
`nominal` and a macOS build. The issue says the earlier numbers were read "under load, so they are no budget result".
So each reading's `load.start` and `load.end` must also be below the cores `references` gives that model, as
benchmark.mjs's `unmeasured` requires of a measured run. A reading that fails either check reads `INCONCLUSIVE`, and its
test fails.

A full `lists_1477 measure --out docs/spikes/1477/record.json` on a reference Mac writes `arms.kit` and `arms.blank` in
this shape. #1477's gpui-component reading then goes back in by hand from the base as `arms["kit-gpui-component"]`,
along with the three added fields.

## Criteria → tests

IDs are `#<issue>.<h8>` over each criterion's text, as `scripts/proof-change.mjs`'s `criterionId` reads it.

| AC | ID | Test (`record.test.mjs`) | Planted twin (`twins.test.mjs`) |
|---|---|---|---|
| AC1 | `#4851.e70900da` | `#4851.e70900da AC1: docs/spikes/1477/record.json holds lists_1477's kit arm read in a real window …` | `AC1 twin: a gpui-base reading taken at thermal state fair, or #1477's gpui-component reading relabelled as gpui-base's, fails AC1` |
| AC2 | `#4851.b4de82f3` | `#4851.b4de82f3 AC2: when the gpui-base table's p99 net of the blank arm misses #1477's 4 ms, …` | `AC2 twin: a gpui-base reading 4.48 ms net of the blank arm whose record calls it within 4 ms and names no list instead fails AC2` |

The record tests read the checkout's `docs/spikes/1477/record.json`. They pass only when the problem list that
`kit-table.mjs` works out is empty. Each problem starts with its verdict word: `FAIL`, `INCONCLUSIVE`, or `BLOCKED` (AC2
can't be judged without a valid gpui-base reading and blank arm).

`twins.test.mjs` feeds the same functions planted records built in `planted.mjs`:

- Two right records pass both criteria, so the checks are not a constant fail. In one the gpui-base table is within
  4 ms (p99 3.1 against a 0.12 blank). In the other it misses (4.6, so 4.48 net), and the record says so and names
  deep-app's `table::view::TableView`.
- The AC1 twin has two wrong records. One was read at thermal state `fair`. The other is #1477's gpui-component reading
  relabelled as gpui-base's (on battery, loaded, same `raw`).
- The AC2 twin is the 4.48 ms record with `misses_4ms: false` and no `instead`.

`BASE-FAILURE.txt` also runs `record.test.mjs` itself on each planted record, placed as `docs/spikes/1477/record.json`
in a scratch tree.

## Where the base differs from the issue's wording

- **No gpui-base `Table` in the build.** `gpui_kit::base::{Table, TableRow, TableCell}` exists nowhere at the base, and
  neither `gpui-kit` nor `gpui-component` is a crate dependency. `kit_table` (`lists_1477.rs`) builds "the toolkit's
  semantic table". That is a `deep_shell::ui` `div` with `Role::Table`, its rows a `uniform_list` of
  `Role::Row`/`Role::Cell` divs. `gpui-base` names only the panels' JavaScript module at the base. The tests take the
  issue's names for the two tables, and don't check what `kit_table` draws.
- **The arm is named `kit`, not `kit_table`.** `kit_table` is the function behind `lists_1477 arm kit`, and the record's
  key is `arms.kit`.
- **The cell count.** The issue says "the same 100,000 cells". The arm draws 100,000 rows of 8 columns
  (`TABLE_ROWS`, `COLUMNS`), as the gpui-component reading did.
- **The record's own wording.** The base record's `what` calls the kit arm "gpui-kit's DataTable with a Rust delegate",
  not gpui-component's. The base code's `what` already describes the rewritten arm. So the record predates #4375's
  rewrite, as the issue says.
- **The gpui-component reading isn't a budget result either.** It was read on battery, at a load of about 30 on a
  12-core Mac15,7. Only the new reading is held to the reference rule. The old one is kept as #1477 recorded it.

## Untested

- Whether `kit_table` really draws gpui-base's Table, and whether the app really uses the list `instead` names.
- A gpui-base table that draws no rows (`status` `"missed"`). It fails AC1 and leaves AC2 `BLOCKED` here, though
  #1477's rule would call it a miss.
- `judgeLimit`'s five-run rule. The issue and #1477's record judge one reading an arm.
- The reading's other numbers (allocations, CPU, working set).
- The rest of the record.
