# #26 `tools.test.ts` blind redraft after #5284 (lean start list, short core skill)

Replaces `tests/acceptance/26/tools.test.ts` whole, by file: that file then runs by hand and `tools.test.ts` here runs in
its place. It covers the same four criteria the first draft's file covers: `#26.281a87e3`, `#26.e335d28b`,
`#26.2d751e6d` and `#26.done-when` (strict schemas).

Written from issue #26 (body), issue #5284 (body and its decisions of 2027-01-01), `docs/technical-design.md`
("Building blocks", its table and the MCP tools row; "#### A lean start list"), AGENTS.md, GLOSSARY.md, the frozen
`tests/acceptance/26/` (README.md, helpers.ts, tools.test.ts) and, for layout, `409-redraft-2697`, `412-redraft-5544`
and `1430-redraft-ac2`, all at base `f397cd29a825`. No pull request, branch, other worktree or implementation was read.

## What #5284 changes for this file

- Which client gets which list. The design: "To any other client that names itself so at a version whose entry says
  true, `deep mcp` ... starts with the core tools alone", and "Every other client, and a version whose entry says false
  or null, gets every tool in full, as before." The suite's client names itself `acceptance-26` at `initialize`, a name
  no agent's facts give, so it gets every tool in full. The redraft asserts that list holds the ten core tools and the
  six group tools the design names (`deep_show`, `deep_kinds`, `deep_query`, `deep_job`, `deep_drive`,
  `deep_root_plan`), and judges every criterion on it. The lean list is a subset of those tools.
- What the skill holds. Decision 3 and the design: "The core skill carries no cell of the Building blocks table and
  need not name every tool; each tool it names is one the table gives agents and the full list holds." The first
  draft's `drift()` required the skill to hold every row's block name and Never cell and to name every live tool; a
  correct core skill fails it. The redraft's `skillDrift` holds what the design says now.
- Tool descriptions are unchanged for the full list ("gets every tool in full, as before"). The Building blocks
  section still says "The skill and the MCP tool descriptions are generated from this table, and a test fails when they
  drift apart." So each full-list tool is still held to carry each naming row's Never cell.

## Criteria

### `#26.281a87e3` "The tool list contains nothing that can answer, decide or overrule"

- Surface: `tools/list` of the agent stand-in's own `deep mcp`; `tools/call` of every listed tool; the hub's events by
  `events.read`.
- Expected: no tool named for answering, deciding or overruling, none taking a field that carries an answer, decision
  or overrule; every tool called with an open ask's handle and then an answered ask's handle in every string field
  files no `ask.answered`, `ask.defaulted`, `ask.escalated`, `ask.cancelled` or `decision.*` event.
- Wrong program: a tool such as `deep_overrule`, or one taking `answer`; planted in the test as two extra tools, each
  reported. A server whose tool answers the open ask fails the event check.
- Design: "Agents get no tool to answer, decide or overrule."

### `#26.e335d28b` "Every tool is allowlisted, and none takes free-form shell input"

- Surface: as above, plus `mcp.call` straight on the hub's socket with the `mcp` hello.
- Expected: every listed tool is named in the design's MCP tools row and listed once; unlisted `deep_shell`,
  `deep_answer` and `ask.answer` are refused through `deep mcp` and on the socket, and file no claim, answer,
  decision, run, evidence or open item; no tool has a field named `command`, `cmd`, `shell`, `script`, `argv`,
  `exec`, `bash` or `sh`; a shell payload in every field of every tool creates no marker file.
- Wrong program: an unlisted `deep_shell` and a `deep_status` taking `command`, planted in the test, each reported; a
  server that serves an unlisted tool, or passes a field to a shell, fails the live checks.
- Reading: the first draft also counted `args`, `run` and `program` as shell fields. Those names also fit arguments
  that are JSON, so this redraft leaves them to the payload check, which proves the same thing by behavior.
- Design: the MCP tools row names the tools; "The tool set stays small and flat".

### `#26.2d751e6d` "The skill and every tool description are generated from the Building blocks table, a test fails when either drifts from it, and the skill names no tool parameter, which agents read from the tool's schema"

Two tests, one for the descriptions and one for the skill.

- Surface: the full `tools/list` (descriptions and schemas), `skills/deepbuild/SKILL.md`, and the Building blocks
  table read from `docs/technical-design.md` as it stands (`buildingBlocks()` of `../26/helpers.ts`).
- Expected, descriptions: each listed tool is named in some row's "Agents, through MCP" cell, and its description
  holds each such row's Never cell (normalized: no backticks or bold, one space, lower case).
- Expected, skill: each `deep_*` name in the skill is in some row's "Agents, through MCP" cell and in the full list;
  the skill holds no cell of the table (Built on, Agents through MCP, Extensions through the API or Never) of four
  words or more; it names no parameter of any listed tool (in backticks, quoted, or followed by `:` or `=`, or bare
  when the name holds `_`, a capital or a digit), the skill format's own frontmatter keys aside.
- Wrong programs, planted in the test: a table whose Never cells changed is reported against every tool's
  description; a tool no row names is reported; a skill naming `deep_frobnicate` is reported twice (not in the table,
  not in the list); a skill carrying the Claim row's Never cell is reported; a skill naming a parameter in backticks is
  reported, and that name as a frontmatter key alone is not. The planted twin for the skill's relaxed rule: the same
  skill with every tool name taken out is not reported, since it "need not name every tool". On the real surface, the
  pre-#5284 skill, which holds the table's Never cells, fails.
- Reading: "carries no cell" is held for cells of four words or more, so a one-word cell such as `None` or a short
  block name used as a word is not read as a carried cell. Where the Building blocks section says the skill carries
  "what it never does", the lean start list section and decision 3 are later and say it carries no cell; the redraft
  follows them.

### `#26.done-when` "the schemas pass strict validation"

- Surface: each full-list tool's `inputSchema`, checked by `strictProblems()` of `../26/helpers.ts`.
- Expected: no problem for any tool.
- Wrong program: nine planted schemas (anyOf, an open object, an optional field, a map, `$ref`, a length, an
  unlisted format, a range, a root union), each refused by the check, and one clean schema it takes.
- Issue #26: "test the published schemas against the strict validators of the model APIs agents use".

## Not reached here

The lean list a re-reading client gets (core tools with their line of use and schemas without property descriptions)
is not driven: at the base no agent's facts hold the `toolListChanged` entry the design names, so the name such a
client gives at `initialize` can't be read from a surface without guessing the entry's shape. Its tools are a subset
of the full list judged here; its token budget and round trip are #5284's own criteria, not this file's.

## BLOCKED

None.
