# #412 tool list, schemas, skill and canvas guide: second blind redraft for #5284

## What is redrafted, and why

The whole of `tests/acceptance/412-redraft-5544/tools.test.ts` (the running redraft of `tests/acceptance/412/tools.test.ts`),
for criteria `#412.75a98e00` (AC2), `#412.252096c0` (AC3) and `#412.1ae06fb4` (AC6). Issue #5284 shortens the core skill:
by the design's "A lean start list" the skill holds what no tool teaches, names the guides, which hold the canvas
working order, keeps its one craft line, carries no cell of the Building blocks table and need not name every tool. The
running AC6 case expects `skills/deepbuild/SKILL.md` itself to state the working order and name deep_open_item; here
the skill must name `deep://guides/canvas`, and that guide, read from `deep mcp` with `resources/read`, must state the
working order and name deep_open_item for a missing kind or field. The skill is still held to what
`scripts/skill.mjs` generates and to naming no tool parameter and no kind deep_kinds doesn't list.

AC2 and AC3 keep their cases, inputs and expected values. Their tool list is `deep mcp`'s `tools/list` for a client
that names no re-reading client at `initialize` (`acceptance-412`), which by the design gets every tool in full.

## Inputs read

The base checkout at 5dcd681a9d: `AGENTS.md`; `docs/technical-design.md` sections "A lean start list" and "Building
blocks"; issue #412's body; issue #5284 with its comment (the owner's decisions of 2027-01-01);
`tests/acceptance/412-redraft-5544/` (test, README, twins, lane); `tests/acceptance/412/helpers.ts` and `tsconfig.json`;
and the source the twins edit: `scripts/skill.mjs`, `packages/hub/guides.json`, `packages/hub/src/llms.ts`,
`packages/hub/src/mcp.ts` (`resources/read`). No other worktree, branch, PR or redraft folder was read.

## What each test reads

| Test | Reads |
| --- | --- |
| AC2 new tools say what they don't prove | `deep mcp` tools/list; the merge base's `packages/hub/tools.json` keys |
| AC2 strict subset | six planted schemas and one clean one; every listed tool's input schema |
| AC2 deep_kinds refusals | the `core` build of `deep-show`: `frobnicate`, `list {bogus}`, `word {}`, `read {example: 64 zeros}` |
| AC3 the full tool list | `deep mcp` tools/list through `toolListFailures` |
| AC3 planted lists | the list plus `deep_render`, deep_kinds with `code`, `deep_live_editor`, `deep_answer` |
| AC6 generated skill, no parameter or unlisted kind | `SKILL.md` against `generate().skill`; deep_kinds' description; the `full` build's listed names; the skill plus a deep_kinds parameter, and plus `circel@1` |
| AC6 canvas guide | `SKILL.md` names `deep://guides/canvas`; `deep mcp` `resources/read` of it, checked against `WORKING_ORDER` and the deep_open_item sentence |

The AC6 checks are `skillFailures` from `tests/acceptance/412/helpers.ts`, unchanged, split by what they find: its
working-order and deep_open_item lines run on the guide, its parameter and unlisted-kind lines on the skill.

## Twins

`twins.json` maps each tag to its twins; each is `twins/<name>/lines.json`, with `find` lines taken from the base
(5dcd681a9d). The five AC2 and AC3 twins are the running redraft's, copied unchanged.

| Twin | Change | Fails |
| --- | --- | --- |
| `kinds-description-claims-proof` | `packages/hub/tools.json`: deep_kinds' "does not prove" becomes "proves" | AC2 new tools |
| `kinds-limit-capped-by-maximum` | `packages/hub/src/tools.ts`: deep_kinds' `limit` gains `maximum: 50` | AC2 strict subset |
| `kinds-unknown-op-refused-at-root` | `crates/deep-show/src/kinds/replies.rs`: an unknown op refused at `/` | AC2 refusals |
| `kinds-takes-an-answer` | `packages/hub/src/tools.ts`: deep_kinds gains `answer` | AC3 the full tool list |
| `kinds-left-out-of-tool-list` | `packages/hub/tools.json`: the deep_kinds line removed | AC3 planted lists, AC6 generated skill |
| `canvas-guide-without-open-item` | `scripts/skill.mjs` `CANVAS_ORDER` and `packages/hub/guides.json`'s canvas text: the deep_open_item sentence removed | AC6 canvas guide |
| `canvas-guide-not-served` | `packages/hub/guides.json`: the `canvas` key becomes `canvas-unserved`, so `deep://guides/canvas` is not served | AC6 canvas guide |

The twins editing `packages/hub/src/tools.ts` need the hub and CLI built after they are laid; `replies.rs` reaches the
test through its cargo build of `deep-show`; `guides.json` is read by `deep mcp` at run time.

## Run

As `tests/acceptance/412-redraft-5544/` runs: alone (`lane.json`), after `npm run build --workspaces`, with
`node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/412-redraft-5284b --no-file-parallelism`.
Nothing was run by the blind job: no vitest, tsc, lint, cargo or twin run.
