# Acceptance tests for #2057: number marks by locale from the pinned CLDR release

Written first, from issue #2057 (its Scope, seven acceptance criteria and its Proof line), the three design sections it
links (`node scripts/design-section.mjs --issue 2057`: technical-design Bound value and status binding; canvas-primitives
Bound value; Text `text@1`: keyed copy) and the base commit `010bab90b4` (origin/main), by a job that never saw an
implementation; none existed, and no other worktree, branch or pull request was read. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The issue (`gh issue view 2057`) and the three sections above. The oracle page says no upstream test checks these
  criteria; it was not fetched.
- At the base, for surfaces only: `crates/deep-canvas-marks/src/scene/format.rs` (`Format`, `Marks::of`, `show`,
  `digits`, `compact`, `duration`), `src/scene.rs` (`text_at`: a counter whose `source` is `data/<name>`),
  `crates/deep-canvas-marks/cldr-1129998233/README.md` (the pinned plural rules), `crates/deep-show/src/main.rs` (the
  `eval` call's `view` and `texts`), `src/frames.rs` (`texts`, `session_view`), `src/film_audit.rs` (`drawn_texts`), and
  the suites `538/`, `167/`, `915/` and `405/`, whose form and helpers these follow.
- The pinned release, as the job's brief gives it: CLDR 48.2 (`https://unicode.org/Public/cldr/48.2/cldr-common-48.2.zip`),
  the one whose plural rules the base reads. The criteria's values are the same in 48.2 and 49 for the locales named.

## Run

```sh
npm ci                      # once, if node_modules is missing
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 npx vitest run --root tests/acceptance/2057 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/2057/tsconfig.json
```

Each file builds `deep-show` once (`cargo build --locked --bin deep-show`, the default set, honoring `CARGO_TARGET_DIR`)
and copies it out, so files run one at a time (`lane.json`). Every test passes a 1,800,000 ms timeout. Node built-ins and
vitest only.

**Not yet run.** The base-failure run (`BASE-FAILURE.txt`) is not yet run, and the type-check was not run: this tree has
no `node_modules`, and the machine's run queue gave no GO for a build in this job's time. Expected at the base: every
test that runs a binary fails at an assertion here (AC1 to AC6 on the strings or the missing `readings`, AC7's rebuild on
the missing script), except AC7's English test, which passes at the base by construction (its strings are the base's).
The tests that judge the merge base's strings without a binary pass at the base and after.

## The surface under test

The issue names fields but no call. These tests use `deep-show run` (one JSON scenario on stdin, one answer line, as
#538 drives it) and add one script. **Every name below that the issue or the design doesn't give is this job's stated
choice**; the implementer builds exactly these, or a dispute goes to a blind redraft.

### Documents

A #391 film envelope (a 2D camera, 60 fps, `locale: en`) whose items are `text@1` counters, one per number:
`params.text = {counter: {source: "data/<id>", format}}`, with `data.<id> = {value, source: "story"}`, `size: 14`,
`box: {w: 400, h: 22}`, `widest: "+888,888,888,888.888 %"`. `format` uses only the design's fields: `precision`,
`notation` (`fixed`, `percent`, `compact`, `duration`), `group` (`locale`, `none`), `sign`, `unit`.

### Calls

| Call | Used for | What a test reads |
|---|---|---|
| `deep_show {session, doc, document, include: ["issues"]}` | every document | `outcome: "presented"` |
| `eval {doc, t: 0, pixels: false, texts: true, view: {locale}}` | the strings | `outcome: "evaluated"`, `texts: {<item id>: string}` (as at the base), each number written in the **view's** locale, compared by code point |
| `frames {doc, count: 600, step: "1f", pixels: false, readings: true, view: {locale}}` | AC6 | **new**: `readings: [{reading, ...fields}]`, every reading the view raised over that play, in the order raised; `format.locale_fallback` carries `asked` and `shown`, `format.digits_latin` carries `locale` |

Each `frames` call with a `view` is one view; AC6 plays qaa then ar-EG, each before its `eval`.

### The rebuild check (AC7)

`node scripts/cldr-number-marks.mjs --check [--planted cldr_table_de_row_edited]`, run from the checkout root, rebuilds
the number-marks table from the pinned release's files (fetched or read from a cache, as the implementer chooses, and
checked against the sha256 in the table's header) and compares it with the checked-in table. Its last stdout line is one
JSON object:

| Field | Meaning |
|---|---|
| `table` | the checked-in table's path, relative to the checkout root (tracked by git) |
| `same` | the rebuilt bytes equal the checked-in bytes |
| `sha256` | the hex sha256 of the rebuilt bytes |
| `differs` | the locales whose rows differ, in table order (`[]` when `same`) |

Exit 0 when `same`, 1 when not, 2 when the release's files can't be had (the test then fails `BLOCKED`, never passes).
The table's first 20 lines hold the release number `48.2` and the sha256 of its source files.

### Plants

Each is one criterion's wrong program and changes nothing else. `twins.json` maps each criterion's ID to its plant.

| Name | Where | Criterion | The wrong program |
|---|---|---|---|
| `marks_ignore_minimum_grouping` | the scenario's `planted` | 2 | the formatter groups from four integer digits whatever the locale's minimum grouping digits, so es shows 1234.5 as `1.234,5` |
| `marks_group_by_threes` | the scenario's `planted` | 3 | the formatter groups every locale by threes, so hi shows 1234567.8 as `1,234,567.8` |
| `cldr_table_de_row_edited` | `--planted` of the rebuild check | 7 | the check compares against the checked-in table with the `de` row hand-edited (any one value changed), so it fails naming `de` |

Criteria 1, 4, 5 and 6 name the merge base as their twin: their judges are also run here on the merge base's strings
(the issue's own), and the base-failure run shows the binary fails them.

### The forty English numbers (AC7)

Ten numbers each in `fixed`, `percent`, `compact` and `duration`, in a view in en. The expected strings are the merge
base's, worked out by hand from `format.rs` at `010bab90b4` (values chosen with no rounding ties); the base-failure run
confirms them by passing at the base.
