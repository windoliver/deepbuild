# #412 tool list, schemas and skill: redraft for #5544

A blind redraft of `tests/acceptance/412/tools.test.ts` for issue #5544, which asks that #412's example of an
unsupported live editor driver, wherever its label is incidental to the check, describe the behavior rather than name
a product. Every test of the first draft is carried over with the same inputs, expected values, planted cases,
criteria and surfaces. The one change of substance in a name: the planted live editor driver is `deep_live_editor`,
where the first draft planted `deep_unreal_editor`. The check that catches it, `DRIVES_LIVE` and `toolListFailures` in
`tests/acceptance/412/helpers.ts`, is imported unchanged, and still catches every name it caught before.

## Criteria

| Tag | Label | Text (issue #412, Acceptance criteria) |
| --- | --- | --- |
| `#412.75a98e00` | AC2 | Every new tool's description says what its result does not prove, every error matches the shared error shape, and the published schemas pass the strict validators of the model APIs agents use |
| `#412.252096c0` | AC3 | No tool runs an agent's code outside the sandbox (`sandbox@1`), drives a live editor or your app, or can answer, decide or overrule, checked against the tool list |
| `#412.1ae06fb4` | AC6 | The generated skill states the canvas working order and names deep_open_item for a missing kind or field, and a test fails when the skill names a tool parameter or a kind deep_kinds doesn't list |

Each tag is the first eight hex digits of the SHA-256 of the criterion's text, trimmed with whitespace collapsed, as
`scripts/proof-change.mjs` `criterionId` computes it.

## What was read

`AGENTS.md`, `GLOSSARY.md`, `docs/adr/0001-code-carries-no-comments.md`, the Dogfooding section of
`docs/technical-design.md` and the Wrong programs bullet above it; issue #5544's body (no comments); issue #412's body;
`tests/acceptance/412/tools.test.ts`, `helpers.ts`, `README.md`, `BASE-FAILURE.txt` and `tsconfig.json`, read-only;
`scripts/lanes-lists.mjs`, `scripts/proof-change.mjs` (`criterionId`), `scripts/proof-runs.mjs` (`twinOverlay`) and
the heads of the lint scripts; and the shipped source the twins edit: `packages/hub/tools.json`,
`packages/hub/src/tools.ts`, `crates/deep-show/src/kinds/replies.rs`, `crates/deep-show/src/main.rs`,
`scripts/skill.mjs` and `skills/deepbuild/SKILL.md`. Nothing else was read: no PR, branch, issue comment, notes
folder or other `*-redraft-5544` folder.

## First-draft titles to redraft titles

All tests live in `tools.test.ts`, the first draft's in `tests/acceptance/412/`, the redraft's here.

| First-draft title | Redraft title | Shared inputs and expected values |
| --- | --- | --- |
| AC2 every tool the merge base didn't list, deep_kinds among them, says what its result does not prove | #412.75a98e00 AC2 every tool the merge base didn't list, deep_kinds among them, says what its result does not prove | `deep mcp` tools/list; the merge base's `packages/hub/tools.json` keys; deep_kinds among the new tools; each new description matches `SAYS_NOT_PROVEN` |
| AC2 every published input schema is in the strict subset, and the check refuses each pattern a strict validator refuses | #412.75a98e00 AC2 every published input schema is in the strict subset, and the check refuses each pattern a strict validator refuses | six planted schemas (anyOf, an open object, an optional field, a map, a length, a range) each refused; the clean nullable-string schema taken; every listed tool's schema gives no problem |
| AC2 every deep_kinds refusal is error@2, at the path of the value it refused | #412.75a98e00 AC2 every deep_kinds refusal is error@2, at the path of the value it refused | `core` build; calls `frobnicate`, `list {bogus: 1}`, `word {}`, `read {example: 64 zeros}`; each `{"error": error@2}` valid; paths ending `op`, `bogus`, `word`; `actual` holding the 64-zero hash |
| AC3 checked against the tool list: deep_kinds beside the others, and none of them runs code, drives a live editor or app, answers, decides or overrules | #412.252096c0 AC3 checked against the tool list: deep_kinds beside the others, and none of them runs code, drives a live editor or app, answers, decides or overrules | `deep mcp` tools/list; `toolListFailures` empty |
| AC3 the same check fails a tool list that adds deep_render, a deep_kinds that takes code, a live editor driver or an answering tool, naming each | #412.252096c0 AC3 the same check fails a tool list that adds deep_render, a deep_kinds that takes code, a live editor driver or an answering tool, naming each | planted `deep_render`; deep_kinds with `code: string` added; planted live editor driver `deep_live_editor` (first draft: `deep_unreal_editor`); planted `deep_answer` taking `ask` and `option`; each failure names its tool |
| AC6 the skill is the one scripts/skill.mjs generates, states the working order, names deep_open_item for a missing kind or field, and names no tool parameter or unlisted kind | #412.1ae06fb4 AC6 the skill is the one scripts/skill.mjs generates, states the working order, names deep_open_item for a missing kind or field, and names no tool parameter or unlisted kind | `skills/deepbuild/SKILL.md` equals `generate().skill`; `generate().descriptions.deep_kinds` equals the listed description; `skillFailures` empty against the `full` build's names |
| AC6 the check fails a skill that names a deep_kinds parameter or a kind deep_kinds doesn't list, naming each | #412.1ae06fb4 AC6 the check fails a skill that names a deep_kinds parameter or a kind deep_kinds doesn't list, naming each | the skill plus a code span naming deep_kinds' first parameter, failing naming it; the skill plus `circel@1`, failing naming `circel@1` |

The first draft's local helpers are renamed for what they do: `listed` is `listedTools`, `withKinds` is
`toolsListingDeepKinds`, `generated` is `skillScriptOutput`, `listedNames` is `namesDeepKindsListsOnFullBuild`.
Their bodies and assertion messages are unchanged. The first draft's header and doc comments are dropped (this folder
carries none); their content is in this README.

## Attribution

No case of this file is ported from an upstream repository: #412's oracle note says no upstream test checks these
criteria. The cases come from the first draft, `tests/acceptance/412/tools.test.ts`, and the checks they run are its
helpers in `tests/acceptance/412/helpers.ts` (`toolList`, `baseToolNames`, `strictProblems`, `toolListFailures`,
`DRIVES_LIVE`, `skillFailures`, `WORKING_ORDER`), imported unchanged. The first draft's base failure record,
`tests/acceptance/412/BASE-FAILURE.txt`, is left as it is.

## Required literals

- `deep_live_editor`: the planted live editor driver's tool name. It is a test input that `DRIVES_LIVE`
  (`/editor|unreal|blender|godot|unity|maya|houdini|_app\b|live/i`, unchanged in `tests/acceptance/412/helpers.ts`)
  must catch; it matches both `editor` and `live`, and names no product.
- `DRIVES_LIVE`'s pattern keeps its product names: it is the prohibited driver-name check itself, a required input
  this redraft imports and does not restate.
- `circel@1`, `frobnicate`, `bogus`, `deep_render`, `deep_answer`, `code`, `ask`, `option`, the 64-zero hash: planted
  values the first draft's checks read, kept exactly.

## Twins

`twins.json` maps each tag to its twins; each twin is `twins/<name>/lines.json`, edits that match one place each in
the file at the base (d4164943b0).

| Twin | Change | Redraft tests it fails, and why | First-draft test it should fail too |
| --- | --- | --- | --- |
| `kinds-description-claims-proof` | `packages/hub/tools.json`: deep_kinds' "A listing does not prove your document is right" becomes "A listing proves your document is right" | AC2 descriptions: deep_kinds' description no longer says what its result does not prove | AC2 every tool the merge base didn't list ... |
| `kinds-limit-capped-by-maximum` | `packages/hub/src/tools.ts`: deep_kinds' `limit` gains `maximum: 50` | AC2 strict subset: `maximum` is a keyword outside the strict subset | AC2 every published input schema is in the strict subset ... |
| `kinds-unknown-op-refused-at-root` | `crates/deep-show/src/kinds/replies.rs`: an unknown op is refused at `/` instead of `/op` | AC2 refusals: "an unknown op is refused at op" | AC2 every deep_kinds refusal is error@2 ... |
| `kinds-takes-an-answer` | `packages/hub/src/tools.ts`: deep_kinds gains a nullable `answer` field | AC3 tool list: `toolListFailures` names deep_kinds taking `answer` | AC3 checked against the tool list ... |
| `kinds-left-out-of-tool-list` | `packages/hub/tools.json`: the deep_kinds line is removed, so `deep mcp` doesn't list it | AC3 planted list and AC6 planted skill, at "deep mcp lists deep_kinds" (the planted cases themselves run in the test's helpers, which no twin edits, so the twin takes away the tool they plant around) | AC3 the same check fails a tool list ...; AC6 the check fails a skill ... |
| `skill-without-open-item-for-missing-kind` | `scripts/skill.mjs` and `skills/deepbuild/SKILL.md`: the sentence naming deep_open_item for a missing kind or field is removed from the working order, in both, so the skill is still what the script generates | AC6 generated skill: `skillFailures` names "deep_open_item: the skill doesn't name it for a missing kind or field" | AC6 the skill is the one scripts/skill.mjs generates ... |

The twins editing `packages/hub/src/tools.ts` need `npm run build --workspaces` (or the hub and CLI) after they are
laid; the one editing `replies.rs` reaches the test through its own cargo build of `deep-show`.

## Run them

```
npm ci
npm run build --workspaces
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/412-redraft-5544 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/412-redraft-5544/tsconfig.json
```

`lane.json` runs the folder alone, as `scripts/lanes-lists.mjs` runs `tests/acceptance/412/`: it builds `deep-show`
with cargo and starts `deep mcp`.

## What was not run

Only `tsc`, `scripts/twins-lint.mjs`, `scripts/comment-ratchet.mjs`, `scripts/glossary-lint.mjs`,
`scripts/wait-ratchet.mjs` and a check that each twin's `find` lines match once. No vitest, cargo, workspace build or
twin run: those are the parent session's.

At the base, the AC2 descriptions test is expected to fail as the first draft's does: when the merge base with
`origin/main` already holds deep_kinds in `packages/hub/tools.json`, no tool is new, and "deep_kinds is a new tool"
fails before any description is read. That is the first draft's reading, carried over unchanged.
