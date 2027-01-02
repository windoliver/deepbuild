# #2697 source test: second blind redraft for #5284

A blind redraft of the whole of `tests/acceptance/2697/source.test.ts`, criterion `#2697.09d255e9` (AC3): "The guide
and the skill's line are generated from one source, `crates/deep-canvas/src/craft.json`: a check added there shows in
the guide with no edit to the skill, and `tests/acceptance/26/` finds no drift".

## Why

Issue #5284 shortens the core skill. By the design's "A lean start list", as the owner decided on 2027-01-01
(decision 3 on #5284), the skill holds what no tool teaches, names the guides, keeps its one craft line, carries no
cell of the Building blocks table and need not name every tool; each tool it names is one the table gives agents and
the full list holds. The first draft's second case ran #26's drift test `#26.2d751e6d`, whose `drift()` also requires
the skill to carry every row's Block and Never cell and to name every live tool. Those three demands no longer hold,
so this redraft no longer runs that file. It reads drift as the design now reads it.

## Inputs read

`AGENTS.md` (Proof), issue #2697, issue #5284 with its comment, `docs/technical-design.md` ("Building blocks", "A lean
start list", "Five ways in, all onto the same core", "Numbers version 0 has to hold") at the base 5dcd681a9d,
`tests/acceptance/2697/` (the first draft, its helpers, twins and README), `tests/acceptance/26/tools.test.ts`,
`helpers.ts` and `README.md`, `tests/acceptance/412-redraft-5544/` for the folder's form, and at the base
`scripts/skill.mjs`, `skills/deepbuild/SKILL.md` and `packages/hub/src/tools.ts` for the twins' lines.

## Tests

- `#2697.09d255e9 AC3 a check added to craft.json shows in the guide, with its description, threshold and fix, and the
  skill is unchanged`: the first draft's first case, unchanged. In a copy of the checkout a seventeenth check
  `reveal_hold` is added to craft.json and `node scripts/skill.mjs` runs. The copy's `skills/deepbuild/SKILL.md` must
  be the checkout's byte for byte, and the guide the skill's craft line names, read through `deep_kinds op: read`,
  must state reveal_hold and the sixteen base checks, each with its description, threshold and fix after its name.
- `#2697.09d255e9 AC3 the skill is what its generator gives, its craft line names the guide, and it and every tool
  description agree with the Building blocks table and the full tool list`: the skill equals `generate()`'s skill byte
  for byte; its craft line names a guide `deep_kinds` serves; and, against the table read from the design and the tool
  list `deep mcp` gives #26's agent stand-in (a client named `acceptance-26`, which no agent's facts name, so it gets
  every tool), there is no drift:
  - every listed tool is named by a row's "Agents, through MCP" cell and its description holds each such row's Never
    cell (#26's `drift()`, unchanged);
  - every `deep_*` tool the skill names is in the full list (#26's `drift()`) and in a row's "Agents, through MCP"
    cell (added here, from "each tool it names is one the table gives agents");
  - the skill names no tool parameter (#26's `drift()`, unchanged).
  `drift()` lines saying the skill lacks a row's Block or Never cell or doesn't name a live tool are dropped, by the
  design's "carries no cell of the Building blocks table and need not name every tool". The same check is fed a table
  whose Never cells changed (each tool's description reported), a skill naming `deep_frobnicate` (reported as missing
  from the list and from the table) and a skill naming a live tool's lower-case parameter in a code span (reported).

## Twins

`twins.json` maps `#2697.09d255e9` to three twins, each `twins/<name>/lines.json`, one match each at the base.

| Twin | Change | Fails |
| --- | --- | --- |
| `skill-lists-each-check` | `scripts/skill.mjs`: `CRAFT_LINE` lists every craft check's name | the first test (the copy's skill gains `reveal_hold`); the second (the skill is no longer the generator's) |
| `craft-line-names-a-parameter` | `scripts/skill.mjs` and `skills/deepbuild/SKILL.md`: the craft line ends "with deep_kinds, its `guide` set to that name." | the second test: the skill names deep_kinds' parameter `guide` |
| `skill-names-a-tool-the-list-lacks` | the same two files: the craft line ends "with deep_kinds or deep_guides." | the second test: the skill names `deep_guides`, which neither the list nor the table holds |

The twins' lines are the base's craft line; the design keeps that one line through #5284, but an implementation that
rewords it needs the twins' `find` lines updated to its text.

## Running

As `tests/acceptance/2697/README.md` runs its suite: Node 24, `npm ci`, `npm run build --workspaces` (the second test
starts #26's agent stand-in, whose `deep mcp` is the built CLI), `cargo` on the `PATH`, then
`CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node node_modules/vitest/vitest.mjs run --root tests/acceptance/2697-redraft-5284b --no-file-parallelism --reporter=verbose`.
`lane.json` runs it alone.
