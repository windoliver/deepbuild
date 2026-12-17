# Blind redraft of #4851's AC1: the gpui-component reading kept where #1477's own record test still reads the record

This redraft was written blind from issue #4851 (as it read at 2026-12-17T00:11:35Z), base commit `9df3de1ee4`, and the
dispute's base fact. It covers AC1 `#4851.e70900da` only. The implementing agent doesn't edit these files.

Run, from the repo's root (no build, no window, nothing timed):

```
node scripts/throttle.mjs test --wait 30 -- node --test tests/acceptance/4851-redraft-1477/
```

It reads one JSON file and takes well under a second once granted. There is no `lane.json`.

## What this replaces

| First draft | Replaced by | Why |
|---|---|---|
| `#4851.e70900da AC1: …` in `tests/acceptance/4851/record.test.mjs` (its check `problemsWithKitTableReadings` in `tests/acceptance/4851/kit-table.mjs`) | `#4851.e70900da AC1 redraft: …` in `record.test.mjs` here | It kept #1477's gpui-component reading as `arms["kit-gpui-component"]`. #1477's live record test refuses that key. |

#1477's live test is `tests/acceptance/1477/redraft/record.test.ts`, which judges the record with `judgeRecord` in
`tests/acceptance/1477/redraft/helpers.ts`. Both files were read for this redraft. Three of its rules matter here:

- It refuses any `arms` key besides `blank`, `kit`, `panel`, `list-10k`, `list-100k` and `ours`.
- A measured arm's `net` must be its `raw` less `arms.blank.raw`.
- `decision` must be the record's last key.

So no program could pass both suites. The dispute brief adds that `judgeRecord` doesn't check extra fields inside an arm,
or other top-level keys before `decision`. That part couldn't be confirmed: it rests on `tests/acceptance/1477/helpers.ts`,
which this redraft may not read. Only its import lines and top-level names were seen, to learn whether `judgeRecord` could
run here. It can't: it imports vitest, and this checkout has no `node_modules`.

Everything else in the first draft stands: its AC2 test, its twins, and their surface (`arms.kit.misses_4ms`,
`arms.kit.instead`, `arms.blank`).

## The surface: the implementer builds exactly this

The file is `docs/spikes/1477/record.json`.

- **`arms.kit`** is the gpui-base reading, exactly as in the first draft:
  - It is a line `lists_1477 arm kit` prints from a real window: `arm` `"kit"`, `status` `"measured"`, `window`
    `[1200, 700]`, `seconds` `8`, a whole number of `frames` above 0, and a time in `raw.p99_ms`.
  - Its `fingerprint` passes `judgeMachine` from `scripts/benchmark.mjs`: a reference model, mains power, Low Power Mode
    off, thermal state `nominal` and a macOS build.
  - `load.start` and `load.end` are below that model's cores in `references`.
  - It adds `table`, whose text holds `gpui-base` and the word `Table`, and not `gpui-component`.
- **`kit_gpui_component`** is a new top-level key, beside `arms` and before `decision`, like `gpui_fast`. It holds
  #1477's gpui-component reading: the `arms.kit` the base holds. Its `raw` is unchanged (p99 2.450583, as the first
  draft's `GPUI_COMPONENT_KIT_RAW` spells out). It adds `table`, whose text holds `gpui-component` and `DataTable`, and
  not `gpui-base`. `arms.kit.raw` must not equal it, which would be the old reading relabelled.
- **`arms`** holds only #1477's arm names, and **`decision`** stays the record's last key.

The steps: a `lists_1477 measure --out docs/spikes/1477/record.json` run on a reference Mac writes `arms` and `decision`.
Then #1477's gpui-component reading goes back in by hand from the base as `kit_gpui_component`, before `decision`. Last
come the `table` fields, and the first draft's `misses_4ms` and `instead`.

## Criteria → tests

| AC | ID | Test | Planted twin |
|---|---|---|---|
| AC1 | `#4851.e70900da` | `record.test.mjs`: `#4851.e70900da AC1 redraft: docs/spikes/1477/record.json holds lists_1477's kit arm read in a real window on a reference Mac at nominal thermal state as arms.kit, beside #1477's gpui-component reading as kit_gpui_component, each table naming the one it timed, in a record #1477's own test still reads` | `twin.test.mjs`: `AC1 redraft twin: a record that lost #1477's gpui-component reading, or keeps it as an arm #1477's own test refuses, fails the redrafted AC1` |

`planted.mjs` builds its records from the first draft's planted within-4 ms record:

- **The right record** moves the gpui-component reading to `kit_gpui_component` and ends in `decision`. It meets the
  redrafted AC1 and the first draft's AC2 (`twin.test.mjs`'s first test).
- **The twin, first record:** the gpui-component reading is gone, as a `measure` rerun leaves it.
- **The twin, second record:** the first draft's shape, with the reading kept as `arms["kit-gpui-component"]`.

`BASE-FAILURE.txt` holds two runs. One is this suite at the base. The other is `record.test.mjs` itself on each planted
record, placed as `docs/spikes/1477/record.json` in a scratch tree.

## Where the base differs from the issue's wording

As the first draft's README lists. There is no `gpui_kit::base::{Table, TableRow, TableCell}` in the build, and the arm
is named `kit`, the arm `kit_table` draws. It draws 100,000 rows of 8 columns. The base record's `what` calls the old arm
gpui-kit's DataTable. The old reading was taken on battery, under load.

## Untested

- What `kit_table` draws.
- `judgeRecord` itself on a record of this shape: vitest isn't installed here, and its arm-shape rules weren't read.
- The rest of the record.
