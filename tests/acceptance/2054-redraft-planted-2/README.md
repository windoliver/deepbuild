# Blind redraft of #2054's three planted-twin tests

This redrafts three tests from the first draft (`tests/acceptance/2054-first-draft/`, which the issue's suite lands
as `tests/acceptance/2054/`). The redrafted tests are the planted-twin tests of AC1, AC2 and AC3. The first draft's
other four tests stand unchanged. They are its tests for the expanded ranges, the three squares, the
`light_window_squared` window, and the falloff refusals. This job never saw an implementation, branch, diff or PR.

## What was read

- Issue #2054's body (its Scope, its three criteria, Proof and Runs on lines).
- `node scripts/design-section.mjs --issue 2054`. From `docs/canvas-primitives.md`: Light and the light policy,
  Recipe, Pack (with `census: file`, the census rows, and "`field.effect` … fails the kit, naming any field that
  leaves the evaluated frame unchanged"), and Units and axes. From `docs/technical-design.md`: Criteria to tests, both
  ways; Wrong programs; The edit guard; Dogfooding.
- The first draft's README, helpers, tests and fixture. The fixture is copied unchanged to `fixtures/light-range.json`.
- Issue #2890's body. It gives this pack a census whose mapped parameter rows are its recipes' inputs.
- At the base, for call shapes only: `crates/deep-canvas/src/document/pack_kinds.rs` (`alias_effect`, `field_effect`,
  `kit_fail`), `document/packs.rs` (where `admit` runs `alias_effect`, and how the census is read),
  `document/packs/census.rs`, `crates/deep-show/src/packs.rs` (`install`, `rows_reply`), `hub.rs` (`install_pack`),
  `familiar.rs`, `main.rs` (how `planted` is parsed), `scripts/census.mjs`'s header, and `tests/acceptance/306/` (the
  `packs` call).

## Why the redraft

The first draft's twins are applied to the pack's manifest at install. At the base, the pack check already runs
`field.effect` at install on every parameter that a pack's census marks `mapped` (#1493). Under #2890, this pack's
census maps its recipes' inputs, including the range and falloff words. Each first-draft twin makes its word do
nothing in the evaluated frame:

- `range_word_dropped`: the range word is accepted, and the lamp has no range whatever it is set to.
- `falloff_one_drawn`: every value of the exponent expands to what 2 expands to.

So with a census, the pack check refuses each twin at install, as an `out_of_range` issue with `actual.part:
field.effect` and `actual.field: <word>`. The first draft's planted tests then fail in the wrong place. AC1 and AC3
find no light. AC2 finds no lamp and names no square. None of them gets the failure its criterion names.

## What changed

The planted names, the pack version and folder, and the expected values are the first draft's, unchanged. Each test
now holds on this engine's pack with or without a census.

| Criterion | Test | With no census (twin installed) | With a census (twin refused at install) |
|---|---|---|---|
| AC1 `#2054.46de3b6b` | `range.test.ts` | As the first draft: `point_r8` expands to one `light.point@1` with no range (our automatic 35.68 m), and AC1's range judge fails naming `omni_range` and `spot_range` | The `packs` row for `deepbuild/godot` 1.1.0 is `refused`, and it holds a `field.effect` issue whose `actual.field` is `omni_range` and one whose is `spot_range`. The shipped pack, with no plant, must install in the same file, so the refusal is the plant's |
| AC2 `#2054.e44715ba` | `squares.test.ts` | The twin's expanded lamp, which must name no range, is drawn before the three squares | The refusal must name `omni_range`. Then the shipped pack's expanded lamp is drawn with its `params.range` removed. That is the light the planted recipe would have passed on |
| AC3 `#2054.b0129c45` | `falloff.test.ts` | As the first draft: the revision of `omni_attenuation` 1 is presented with one `light.point@1`, the same as the unwritten word's, and AC3's refusal judge fails naming `omni_attenuation` | The `packs` row is `refused` with a `field.effect` issue whose `actual.field` is `omni_attenuation`, and the shipped pack installs |

In both AC2 branches the reading is the same as before: the share prints 25.0, `sq_6m` reads over 1e-5, and the
squares' judge fails naming `sq_4m` and `sq_6m`. AC2's criterion is about what a dropped range reads, so its test
always draws, whichever place the plant is caught.

Other changes from the first draft:

- `showDocs` adds one `packs` call after the documents, and returns the pack's row (state and issues) beside the replies.
- AC1's and AC3's planted tests build only the revisions they read. The first draft's helpers were trimmed to what
  these three tests call. `drawSquares` lost its `deep-gpu --planted` option, because that plant isn't redrafted here.
- There are no comments, by AGENTS.md.

## Run them

```sh
npm ci   # once, if node_modules is missing
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease node node_modules/vitest/vitest.mjs run --root tests/acceptance/2054-redraft-planted-2 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/2054-redraft-planted-2/tsconfig.json
```

Each file builds `deep-show` (full) through #433's `useShow`, and `squares.test.ts` also builds `deep-gpu` through
#1634's `useGpu`. So the folder runs alone (`lane.json`). Nothing is timed. AC2 counts on a reference Mac and fails
`INCONCLUSIVE:` anywhere else. As the first draft does, it imports only #433's and #1634's helpers and #1634's
reference.

## Readings where the criteria leave a choice

- **"Fails, naming the word"** is satisfied in either of two places. It can be the issue's own judge, failing on the
  expanded light or on the revision. Or it can be the pack check refusing the twin at install with an issue whose
  `actual.field` is the word. Both are checks that the issue and design name. The design's Pack section says the
  kit's `field.effect` "fails … naming any field that leaves the evaluated frame unchanged", and the census maps the
  word. A twin that is installed with no error and still passes the judges fails the test.
- **"Refused" is read from the `packs` call's row.** The test checks that the row's `state` is `refused` and reads
  its `issues`. Setup always installs the pack, so the row is there whether or not the scenario installs it again.
- **The shipped pack must install** when the twin is refused. Otherwise a refusal for some other reason, such as a
  broken census or no pack folder, would count as the plant's. This costs one more `deep-show run` with no documents.
- **AC2 with a census.** The twin can't expand, so the light it would draw is built: the shipped expansion of the
  same lamp word with `range` taken out. This is exactly what the first draft's twin passes on ("the light names no
  `range`; everything else as shipped"). The reading then tests the criterion's figures, 25.0% and a lit third
  square, with the squares named.
- **AC2's twin refusal must name `omni_range`.** The lamp is a point light, so `spot_range` isn't needed there. AC1
  needs both words.
- **AC3 names `omni_attenuation` only**, as the first draft does. The planted point light is the one that writes 1.

## Not covered

The first draft's other four tests, which are not redrafted. Also the `deep-gpu --planted light_window_squared`
test, which plants in the renderer, not in the pack, so a census doesn't reach it.
