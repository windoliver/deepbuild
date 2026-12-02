# Redraft of #2054's three planted-twin tests

A blind redraft (design: Dogfooding) of the three tests in #2054's first draft that judge a planted recipe twin. It was
written at base commit `5f5791e2d` by a job that saw no implementation, branch, diff or PR. The first draft's other
four tests stand unchanged: AC1's, AC2's and AC3's first tests, and AC2's `light_window_squared` test. This folder
holds only the three it replaces.

## What was read

- Issue #2054, live (body only): its scope, three acceptance criteria, proof line and "Runs on" line. The criteria's IDs
  were recomputed from it (`scripts/proof-change.mjs: criterionId`): `46de3b6b`, `e44715ba`, `b0129c45`.
- `docs/canvas-primitives.md`: Light and the light policy, Recipe, and Pack (with its `census` field and the paragraph
  stating this issue's rules). `docs/technical-design.md`: Criteria to tests, both ways; Wrong programs; The edit
  guard; Dogfooding. `node scripts/design-section.mjs --issue 2054` prints BLOCKED here, since the issue is closed and
  no longer in the open-issue list, so the sections were read straight from the files.
- Issue #2890, public: it gives this engine's pack a census whose mapped parameter rows are its recipes' inputs.
- The first draft, `tests/acceptance/2054-first-draft/` (its README, helpers, the three tests and BASE-FAILURE.txt),
  left untouched.
- At the base, for call shapes and behaviour only: `crates/deep-canvas/src/document/pack_kinds.rs` (`alias_effect`,
  `field_effect`, `kit_fail`, `others`), `document/packs/census.rs`, `document/packs/refused.rs`,
  `crates/deep-show/src/packs.rs` (`install`, `rows_reply`), `familiar.rs`, `hub.rs` (`install_pack`), `main.rs`
  (scenario `planted`, the `packs` call), `scripts/census.mjs`'s header, `packs/godot-1.0.0`,
  `packs/familiar-1.0.0/census.json`'s shape, `tests/acceptance/433/helpers.ts`, `tests/acceptance/1634/helpers.ts`,
  `tests/acceptance/1493/recipe.test.ts`, `tests/acceptance/306/helpers.ts` (the `packs` reply's rows),
  `scripts/lanes.mjs` and `scripts/proof-guard.mjs` (a lane file's one shape).

## Why the redraft

At the base, the pack check runs `field.effect` at install on every parameter a pack's census marks `mapped`
(`alias_effect`, #1493). Once #2890 gives this pack a census that maps the range and falloff words, each planted twin
the criteria name (a recipe that accepts the word and drops it, or one that accepts 1 and draws the inverse square)
holds an input that changes nothing in the evaluated frame. So the check refuses the whole twin at install, with an
issue naming the kind and the word: `code: out_of_range`, `actual.part: field.effect`, `actual.field: <word>`. The
first draft's twins then never reach a document. Its AC1 and AC3 tests fail before their judge runs ("expands to 0
light items"), and its AC2 test finds no lamp. Their verdict depended on whether the pack had a census, which no
criterion names.

## What changed

The criterion asks that a planted recipe "fails, naming the word" (or "naming the square"). This draft reads that
through two surfaces the design names: the pack check (Pack: `census`; "an input a recipe can't honor is refused by
name, never dropped") and the document's expanded items. A twin can be judged by either, and each test now holds on
a pack of this engine with or without a census:

1. **The pack as shipped** (`packs/godot-1.1.0`, census or not). Scenario `planted` installs the twin. The `packs`
   reply's row for `deepbuild/godot@1.1.0` must read `installed` or `refused`. When it reads `refused`, that counts as
   the twin failing only if, for each word the criterion names, the row holds an error whose `actual.part` is
   `field.effect` and whose `actual.field` is that word. A refusal for any other reason, or one naming another field,
   fails the test. When it reads `installed`, the first draft's document judge runs as before.
2. **The same pack with no census**: a copy of the folder in the test's temporary folder, with `census` taken out of
   its `pack.json` (nothing else changes; the census file stays, unread). No census maps a word here, so `field.effect`
   has nothing to try, and the twin must install. The first draft's judge runs on the documents. That shows the
   criterion's own picture: the automatic 35.68 m range, the 25.0% share and the lit third square, and the inverse
   square drawn for an exponent of 1, each failing by name.

So a twin that does nothing wrong fails the test either way. On (2) its documents pass the judge, so `failsNaming`
finds nothing. On (1) it is either installed with the same result, or refused for a reason other than the word's
`field.effect`.

| Criterion | Test | Files |
|---|---|---|
| AC1 `#2054.46de3b6b` | `the planted range_word_dropped accepts the range word, doesn't pass it on, leaves our automatic range (35.68 m at 800 lm) and fails, naming the word, on the pack with and without its census`. On each pack: refused by `field.effect` naming `omni_range` and `spot_range`, or installed with `point_r8` expanding to one `light.point@1` with no `range` and the judge failing, naming both words. The no-census copy must install. | `range.test.ts` |
| AC2 `#2054.e44715ba` | `the planted range_word_dropped, drawn from the pack without its census, reads 25.0% and a lit third square, and fails, naming the squares`. Only the no-census copy: on a census'd pack the twin can't be drawn, and AC1's test already judges that refusal. The copy must install. The judge then fails naming `sq_4m` and `sq_6m`, the share prints 25.0, and `sq_6m` reads over 1e-5. INCONCLUSIVE off a reference Mac. | `squares.test.ts` |
| AC3 `#2054.b0129c45` | `the planted falloff_one_drawn accepts 1, draws the inverse square, presents a light and fails, naming the word, on the pack with and without its census`. On each pack: refused by `field.effect` naming `omni_attenuation`, or installed with `point_falloff_1`'s revision presented with one `light.point@1`, the same items as the unwritten word's, and the judge failing, naming `omni_attenuation`. The no-census copy must install. | `falloff.test.ts` |

The twins' names (`range_word_dropped`, `falloff_one_drawn`), the pack folder and version, the fixture and every
judge are the first draft's, copied into `helpers.ts` with no change to their logic. The two additions are
`copyWithoutCensus` / `packSources` / `withoutCensus` and reading the pack check (`installedOrRefusedNaming`). Helpers
from #433's and #1634's suites are imported, as the first draft imports them. `fixtures/light-range.json` is the first
draft's, byte for byte.

## Run them

```sh
npm ci   # once, if node_modules is missing
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease node node_modules/vitest/vitest.mjs run --root tests/acceptance/2054-redraft-planted --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/2054-redraft-planted/tsconfig.json
```

Each file builds `deep-show` in the `full` set (#433's `useShow`). `squares.test.ts` also builds `deep-gpu` (#1634's
`useGpu`) and draws on Metal, so the folder runs alone (`lane.json`). Nothing is timed.

## Readings where the criteria leave a choice

- **"Fails, naming the word"** is met by either of two failures: the pack check's refusal of the twin with a
  `field.effect` error whose `actual.field` is the word, or the document judge's failure naming the word. The pack
  check is a check (invariant 1), and the design says a recipe's unhonored input is "refused by name, never dropped".
- **"Leaves our automatic range, 35.68 m"** and **"presents a light"** are pictures of a twin that got installed. On a
  census'd pack the check refuses the twin before any document, so the test also requires the no-census copy, where
  the twin must install and show them.
- **"Naming the square"** (AC2) is read only on the no-census copy, since a refused pack draws no square. Whether the
  census'd pack refuses the twin is AC1's question, which this redraft's AC1 test answers.
- **Taking out the census** is the only edit to the pack. The census is a data file the pack names (Pack: `census`),
  and a pack of this engine with none is the base's own case (#2890: "names no census").
- The twins stay scenario `planted` values applied at install, as the first draft named them. This draft does not
  name a second planted surface.
