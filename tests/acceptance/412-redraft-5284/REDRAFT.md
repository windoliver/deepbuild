# #412 tool list, schemas and skill: redraft for #5284

A blind redraft of `tests/acceptance/412-redraft-5544/tools.test.ts`, written at base `f397cd29a8` (main plus the
design text for #5284) from issues #412, #5544, #4445 and #5284 (with its decisions comment of 2027-01-01), the design
sections "Building blocks", "A lean start list" and "Agent tools for scenes", and the base's `scripts/skill.mjs` and
`packages/hub/guides.json`. It covers every criterion the redrafted file covers, under the same tags.

## What changed in the reading

- #5284, Scope: "Shrink `skills/deepbuild/SKILL.md` to a core skill, with the canvas working order and the craft
  line read from the guides #4445 serves." Decision 4: "the canvas working order is read from the guides." Design, A
  lean start list: "The core skill, `skills/deepbuild/SKILL.md`, holds what no tool teaches, names the guides, which
  hold the canvas working order". So AC6's working order and its deep_open_item sentence are read from
  `deep://guides/canvas` as `deep mcp` serves it, and the skill is checked for naming that guide, being what
  `scripts/skill.mjs` generates, and naming no tool parameter or unlisted kind. The skill is not required to hold or to
  lack the working order itself.
- Design: "Every other client, and a version whose entry says false or null, gets every tool in full, as before." The
  tool list is read as `toolList()` in `tests/acceptance/412/helpers.ts` reads it, with client name `acceptance-412`,
  which no agent's facts name, so it is the full list. The lean start list's own behaviour is #5284's and #26's, not
  #412's; every tool a lean client is ever listed is a tool of this list.
- #412, Scope: "Not added: deep_validate, deep_cost, deep_render, deep_bake, a second search tool, or any tool that runs
  code". The one tool #412 adds is deep_kinds, so AC2's "every new tool" is read as deep_kinds by name, in place of the
  first draft's merge-base diff (which its own README says fails once the merge base holds deep_kinds).

## Criteria

### `#412.75a98e00` AC2

"Every new tool's description says what its result does not prove, every error matches the shared error shape, and the
published schemas pass the strict validators of the model APIs agents use"

- Surface: `deep mcp` `tools/list` (full list); `deep-show run` (core build) deep_kinds calls.
- Expected: deep_kinds listed, description matching `SAYS_NOT_PROVEN`; every listed input schema gives no
  `strictProblems`, and six planted schemas (anyOf, open object, optional field, map, length, range) each give one;
  `frobnicate`, `list {bogus}`, `word {}`, `read {example: 64 zeros}` each refused with a valid `error@2` at paths
  ending `op`, `bogus`, `word`, and `actual` holding the hash.
- Wrong programs: `kinds-description-claims-proof` (description says a listing proves the document right),
  `kinds-limit-capped-by-maximum` (`maximum` keyword in deep_kinds' schema), `kinds-unknown-op-refused-at-root` (path
  `/` in place of `/op`).

### `#412.252096c0` AC3

"No tool runs an agent's code outside the sandbox (`sandbox@1`), drives a live editor or your app, or can answer,
decide or overrule, checked against the tool list"

- Surface: `deep mcp` `tools/list` (full list), checked by `toolListFailures`.
- Expected: deep_kinds listed; no failure. Planted lists adding `deep_render`, deep_kinds with `code`,
  `deep_live_editor`, `deep_answer {ask, option}` each fail naming the tool.
- Wrong programs: `kinds-takes-an-answer` (deep_kinds gains `answer`), `kinds-left-out-of-tool-list` (deep_kinds
  missing from the list).

### `#412.1ae06fb4` AC6

"The generated skill states the canvas working order and names deep_open_item for a missing kind or field, and a test
fails when the skill names a tool parameter or a kind deep_kinds doesn't list"

- Surface: `deep mcp` `resources/read` of `deep://guides/canvas`; `skills/deepbuild/SKILL.md`; `generate()` of
  `scripts/skill.mjs`; `deep-show` (full build) listing for the kinds deep_kinds lists.
- Expected: the served canvas guide states, in order, a piece recipe, a check before any render, a small render and its
  issues, fixes by patch, a full render last (`WORKING_ORDER`), names deep_kinds, and has a sentence naming
  deep_open_item for a missing kind or field; with that sentence cut, the check names deep_open_item. The served guide
  equals `generate().guides.canvas.text`; `SKILL.md` equals `generate().skill` and names the canvas guide
  (`deep://guides/canvas`, the guide `canvas` or the `canvas` guide); `generate().descriptions.deep_kinds` equals the
  listed description. The skill gives no parameter or unlisted-kind failure; the skill plus a code span naming
  deep_kinds' first parameter fails naming it, and plus `circel@1` fails naming `circel@1`.
- Wrong programs: `canvas-guide-without-open-item-for-missing-kind` (the deep_open_item sentence cut from the
  canvas working order in `scripts/skill.mjs` and `packages/hub/guides.json`), `kinds-left-out-of-tool-list`, and the
  planted skills and planted guide inside the tests.

## Twins

Carried over unchanged from `tests/acceptance/412-redraft-5544/twins/`: `kinds-description-claims-proof`,
`kinds-limit-capped-by-maximum`, `kinds-unknown-op-refused-at-root`, `kinds-takes-an-answer`,
`kinds-left-out-of-tool-list`. Dropped: `skill-without-open-item-for-missing-kind`, which edits the working order in
`SKILL.md`, where #5284 no longer reads it. New: `canvas-guide-without-open-item-for-missing-kind`; its `find` lines
match once each at the base. Twins on `packages/hub/src/tools.ts` need the hub and CLI rebuilt; the one on `replies.rs`
reaches the test through its cargo build; the guide twin needs no build (`packages/hub/guides.json` is read at run
time). Every twin's `find` line was read at the base, not at the head; one that no longer matches there is a question
for the parent, not a pass.

## Run

```
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/412-redraft-5284 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/412-redraft-5284/tsconfig.json
```

Nothing was run by this job: no vitest, tsc, cargo or twin run.

## BLOCKED

None.
