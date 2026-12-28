# Blind acceptance tests for #5544

Written at base `d4164943b067034c9032dc1b7425b5903c848d87` from the issue, the design and the base tree only.

## Criteria

- `#5544.d026b9ab`: Test output, fixture identifiers and local variable names for these cases describe the behavior. The fixture IDs used by the documents, lookups and diagnostics agree.
- `#5544.b29c46e2`: Preserve the expected numbers, tolerances, negative cases, original criteria and test surfaces. The checks for prohibited dependency and driver names in #377 and #412 must still catch every previously prohibited name.
- `#5544.8795c9fb`: Keep pinned upstream paths, license notices, source credits, vendored material and historical failure records intact. List any literal that is itself a required test input separately from display names.

## The cases

`cases.mjs` names each case's base file, as the issue's scope lists them:

| Issue | Case | Base file |
|---|---|---|
| #160 | path length, square traversal, tangent rotation | `160/oracle/arclength.test.ts` |
| #391 | extreme curve handles | `391/bezier.test.ts` |
| #391 | subdivision at an existing value | `391/subdivision.test.ts` |
| #420 | box normals, cylinder geometry, prism counts | `420/watertight.test.ts` |
| #492 | looping | `492/clip-mapping.test.ts` |
| #492 | nested time remapping | `492/nesting.test.ts` |
| #492 | strip boundaries | `492/replace-keeps.test.ts` |
| #492 | shortest-angle interpolation | `492/reference-values.test.ts` |
| #3983 | authentication deadlines, admission | `3983/oracle/scene-multiplayer.test.ts` |
| #3983 | spawn order, spawn limits | `3983/oracle/multiplayer-spawner.test.ts` |
| #412 | the unsupported live editor driver example | `412/tools.test.ts` |

## Which files run for a case

The tests never guess where a redraft lands. They read the lane lists, `scripts/lanes.mjs` `redrafted` and `byHand`,
as `scripts/loads-lint.mjs` does: a base file listed by hand is retired, and the folder or file `redrafted` maps it to
(or a mapped folder holding it) runs in its place. A base file not listed by hand still runs. `filesThatRun` gives the
code files that run for a case; `recordsOf` gives every file of its redraft, the README and other records included.

## How each test reads its criterion

- `behavior-names.test.mjs` (`#5544.d026b9ab`): the product names are the plain words of the base's `DRIVES_LIVE` in
  `412/helpers.ts`, less the generic `editor` and `live`, read from the base with `git show`, so no name is repeated
  here. Each file that runs for a case is parsed with the TypeScript parser. No identifier and no string or template
  text may hold a product name, except path-like text with no spaces (a pinned upstream path, a file name, a commit).
  Comments are not test output and are not read. At the base every case fails it.
- `preserved.test.mjs` (`#5544.b29c46e2`), two tests:
  - Each case still has a file that runs. Every numeric literal of the base file, and every value string such as
    `'1.5s'` or `'2/1'`, appears in the files that run for it. Every criterion tag (`AC<n>`, `#<n>.<hex>`) in its base
    strings appears in their strings. The number of `it`/`test` calls is at least the base file's, so planted and
    negative tests are not dropped.
  - The #377 engine check: each alternative of the base's `ENGINES` in `377/deps.test.ts`, written out as a name
    (`(…)?` dropped, `.+` as `x`), is matched by a regex literal in the files that run for `377/deps.test.ts`. The #412
    driver check: for each plain word of the base's `DRIVES_LIVE`, `toolListFailures` from `412/helpers.ts` fails a
    tool named `deep_<word>`, naming it.
- `attribution.test.mjs` (`#5544.8795c9fb`): every base file in the seven suites that is vendored, a notice or licence,
  a README, a failure record (`BASE-FAILURE*`, `*-RUN.txt`) or a case's base file is neither deleted nor changed since
  the base (`git diff --diff-filter=DMT`). Each pinned upstream reference in a case's base file (a `vendor/<name>-<commit>`
  path, an upstream test file such as `test_primitives.cpp`, a commit given as `at <hex>`) appears in that case's
  records.

## Twins

Twins edit only `scripts/lanes-lists.mjs`, since a twin may not replace files under the test paths.

- `redraft-drops-the-case` (`#5544.b29c46e2`, `#5544.8795c9fb`): retires `391/bezier.test.ts` for a folder that holds
  none of its values or references (`5539/`). The first `preserved.test.mjs` test fails naming its lost expected
  values (`2e-7` among them); the attribution test fails naming `tests/python/bl_animation_fcurves.py` and `0a18557098`.
- `engine-check-redrafted-away` (`#5544.b29c46e2`): retires `377/deps.test.ts` the same way. The second
  `preserved.test.mjs` test fails naming each engine name that passes.

Both were applied by hand at the base and failed at their assertions as described; each `find` matches once.

## Run

    node --test tests/acceptance/5544/*.test.mjs

They read files and git only, with no build, cargo, hub or binary, so the folder needs no lane file.
`BASE-FAILURE.txt` is that run at the base: `#5544.d026b9ab` fails, the other three pass.

## Not covered

- That fixture IDs agree across documents, lookups and diagnostics, and that the same inputs give the same measured
  results on the real components: those need the suites themselves to run (builds and binaries). The redrafts' own
  runs prove them.
- The list of literals that are required test inputs, kept apart from display names: the issue names no surface for
  it, so no test reads it.
- The unchanged-files half of the attribution test has no twin: the files it guards live under the test paths, which a
  twin may not replace.
- The #412 half of the second `preserved.test.mjs` test has no twin of its own for the same reason (`DRIVES_LIVE` lives
  in `412/helpers.ts`).

## What was read

`AGENTS.md`, `GLOSSARY.md`, `docs/adr/0001-code-carries-no-comments.md`; the bodies of #5544, #5539, #160, #391, #420,
#492, #3983, #412 and #377; `docs/technical-design.md` "Wrong programs" and "Dogfooding"; `docs/parallel-proof.md` on
lane files and redraft folders; `scripts/lanes-lists.mjs` (`redrafted`, `byHand`), `scripts/lanes.mjs` (`listed`),
`scripts/loads-lint.mjs` (how a redraft retires its original), `scripts/proof-change.mjs` (`criterionId`),
`scripts/proof-runs.mjs` (`twinOverlay`, which files a twin may replace); the cases' files above, `377/deps.test.ts`,
`412/helpers.ts`, and the redraft precedents `2054-redraft-5560/` and `5539/`.
