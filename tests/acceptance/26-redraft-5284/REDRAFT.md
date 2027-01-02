# #26 `#26.2d751e6d` blind redraft, after #5284: the core skill holds what no tool teaches

The criterion, unchanged:

> The skill and every tool description are generated from the Building blocks table, a test fails when either drifts from it, and the skill names no tool parameter, which agents read from the tool's schema

Its standing test is `tests/acceptance/26/tools.test.ts` › `#26.2d751e6d the skill and every tool description follow the Building blocks table, the skill names no parameter, and drift fails`. This redraft replaces it with the two tests in `tools.test.ts` here.

Written from issue #26 and issue #5284 (their bodies as `gh issue view` gave them on 2027-01-01), `docs/technical-design.md` at base `a12aecf322` (Building blocks, with its table and the sentence after it; A lean start list; the Skill and schema hygiene line), `AGENTS.md`, `GLOSSARY.md`, the frozen `tests/acceptance/26/` (`README.md`, `helpers.ts`, `tools.test.ts`), and, for layout, `tests/acceptance/409-redraft-2697/` and `tests/acceptance/412-redraft-5544/`, and `scripts/wait-ratchet.mjs`. I read no implementation of #5284, no pull request, branch, other worktree or transcript, and not `skills/deepbuild/SKILL.md` itself.

## Sentences it rests on

- Building blocks: "The skill and the MCP tool descriptions are generated from this table, and a test fails when they drift apart."
- A lean start list: "The core skill, `skills/deepbuild/SKILL.md`, holds what no tool teaches and names the guides, which hold the canvas working order and the craft line."
- A lean start list: "Every other client, and a version whose entry says false or null, gets every tool in full, as before."
- A lean start list: the core tools start "each with its line of use and its schema without the properties' descriptions".
- #5284 Scope: "Shrink `skills/deepbuild/SKILL.md` to a core skill"; its criterion: "<= 2,000 tokens across `tools/list` and the core `SKILL.md`".

## Surface, expected value, wrong program

| Part | Surface | Expected value | Wrong program it fails on |
|---|---|---|---|
| Tool descriptions | `tools/list` of a `deep mcp` started by hand against a real hub, after `initialize` as the client `acceptance-26` (the frozen helpers' `initialize`), which no agent's facts name, so it gets every tool in full; the Building blocks table of `docs/technical-design.md` as it stands (`buildingBlocks()`) | every listed tool is named in the "Agents, through MCP" cell of at least one row, and its description holds each such row's Never cell (no backticks or bold, whitespace collapsed, case ignored, `normalize()`) | a description not written from the table (in-test plant: the first tool's description replaced by one without its Never cell, reported naming that tool); a table edit the descriptions don't follow (every Never cell changed, reported against every tool) |
| The skill's tools | `skills/deepbuild/SKILL.md` as the checkout holds it, the same full list, the same table | every `deep_*` name in the skill is named in some row's "Agents, through MCP" cell and is in the full list, and the skill names at least one such tool | a skill naming a tool the list lacks (plant: `deep_frobnicate` appended); a table that no longer gives agents a tool the skill names (plant: every tool name in the table's agents column replaced, reported for each tool the skill names); a skill naming no tool from the table (plant: every `deep_*` name taken out) |
| No parameter | the skill, and every property name at any depth of every listed tool's `inputSchema` | no property name in a code span, before `:` or `=`, or in double quotes; none with `_`, a digit or a capital at all; the keys of the skill's YAML frontmatter are not read as naming a parameter, their values and the body are | a body naming a live lower-case parameter in a code span, and as `param: x` (plants, each reported); a frontmatter key alone is not reported |

## Readings

- **What changed from the standing test.** It required the skill to hold, for every row naming a listed tool, the row's Block and its Never cell, and to name every listed tool. The design now says the core skill "holds what no tool teaches"; the Never cells are what each tool's description carries (the first part of this criterion keeps that), so a skill repeating them holds what a tool teaches. This redraft therefore ties the skill to the table through the tools it names: each must be one the table's "Agents, through MCP" column gives agents, and the skill must name at least one, so a skill written without the table, or a table edit it doesn't follow, fails. It no longer requires every listed tool to be named. See BLOCKED.
- **Which tool list.** "Every other client ... gets every tool in full, as before." The full list is read, from a client no agent's facts name, so every tool and every description is held to the table. The lean list's core tools carry "its line of use", which the design doesn't tie to a table cell, so the lean list's descriptions are not read here.
- **"Live tool list" for the skill's names** is the full list: a tool the lean list defers is still served ("a call to a tool not listed yet is served like any other"), so a skill may name it.
- **The 2,000-token budget** is #5284's criterion and its own test, not this one.
- **Drift is shown in-test**, on scratch copies of the table, the skill and the tool list, as the standing test does, because a planted twin in `twins.json` line form would name implementation files this job must not read.
- **Timers.** The file holds no `sleep`, `setTimeout`, `setInterval` or clock assertion, so the wait ratchet has nothing to mark; vitest's per-test and `afterAll` time limits are not findings of `scripts/wait-ratchet.mjs`.

## BLOCKED

Which cells of the Building blocks table must the core skill carry now that it "holds what no tool teaches" (the standing test required every tool-naming row's Block and Never cell), and must it still name every tool the live list holds, or only some? This redraft reads it as the tools it names, at least one, each given to agents by the table and held by the full list.

## Run

```sh
npm run build --workspaces
npx vitest run tests/acceptance/26-redraft-5284
npx tsc -p tests/acceptance/26-redraft-5284
```

Not run by this job: no build or test may run on its machine.
