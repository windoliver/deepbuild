# Acceptance tests for #5284: a lean start list in deep mcp, and a short core SKILL.md

Written first, blind, by a job that saw only issue #5284 (as GitHub returned it on January 1, 2027, no comments), the
design and the base commit `642d36bceae45e1d8c1ace8d8545d521c354df29` (main `e3f262d5db` plus the design's new bullet).
No implementation existed or was looked for. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding).

Revised blind on January 1, 2027, from the issue with its comment of the owner's decisions of 2027-01-01 and the design
section "A lean start list" at base `f397cd29a825` (main plus the design text as decided), still with no implementation
seen. What changed: a client that loads tools by search (its facts' `toolLoading` way is `search`) keeps every tool, so
the lean list goes only to a client whose facts say it re-reads and that doesn't load by search.

## What was read

For the revision: the issue and its comments, the design section "A lean start list", AGENTS.md's Proof section and
`adapters/*.facts.json` (their `toolLoading` blocks) at `f397cd29a825`. The first draft read:

- Issue #5284: its token readings at `1c55869618`, scope and five acceptance criteria.
- The design: `node scripts/design-section.mjs --issue 5284` (For an outside agent, and the Decided table's Agent tools
  for scenes row), and under "Hooks are evidence, not a state machine" the bullets **How a client loads tools** and **A
  lean start list**. AGENTS.md, GLOSSARY.md, and `~/session-brief-2026-12-29.md`.
- At the base, for surfaces only: `packages/hub/src/mcp.ts` (`runMcp`: `initialize`, `tools/list`, `resources/read`,
  `tools/call`, `write`), `packages/hub/src/tools.ts` (`SCHEMAS`, `toolList`), `packages/hub/tools.json`,
  `packages/hub/guides.json`, `skills/deepbuild/SKILL.md`, `adapters/{claude-code,codex,cursor,pi,opencode}.facts.json`,
  `adapters/corpus/*/*/mcp-initialize.json`, `formal/tla/AgentToolDiscoverability.{tla,cfg}` and its planted configs,
  `formal/tla/README.md`, `scripts/proof-change.mjs` (`criterionId`), and the suites `4445`, `2897` and `1832` for form.

## Criteria: surface, expected value, wrong program

IDs are `criterionId` of each checkbox's text (`scripts/proof-change.mjs`).

| ID | Surface | Expected value | Wrong program |
|---|---|---|---|
| `#5284.d3c2a069` facts | `adapters/<agent>.facts.json` for Claude Code, Codex, Cursor, pi and OpenCode; `adapters/corpus/<agent>/<version>/mcp-initialize.json` | each holds `toolListChanged` with the client's `initialize` name and, for every version its `versions` lists, exactly one entry whose `rereads` is `true`, `false` or `null` and whose `source` says where it was read; the name equals the recorded `clientInfo.name` wherever the corpus holds one (`claude-code`, `codex-mcp-client`) | the base: no agent's facts say it |
| `#5284.d63df273` lean list | `deep mcp` (`node packages/cli/dist/main.js mcp`) over stdio in a fresh home with no hub: `initialize`, `tools/list`, `tools/call`, `resources/read`, `notifications/tools/list_changed`; `skills/deepbuild/SKILL.md`; gpt-tokenizer 4.0.0 `o200k_base` | initialized as a client and version whose facts entry says `rereads: true` and whose `toolLoading` way there isn't `search`: `capabilities.tools.listChanged` true and exactly the ten core tools (`deep_status`, `deep_search`, `deep_ask`, `deep_wait`, `deep_open_item`, `deep_claim`, `deep_evidence`, `deep_run`, `deep_propose`, `deep_env`), each tool's JSON plus SKILL.md at most 2,000 tokens; after a `deep_kinds` call, or a read of `deep://guides/canvas`, a `notifications/tools/list_changed` and a list of the core plus `deep_show`, `deep_kinds`, `deep_query`, `deep_job`, each exactly as the full list holds it, with `deep_drive` and `deep_root_plan` still not listed; an unlisted client, each client at a version whose entry is false or null, and each client at a version it loads by search (Claude Code), gets all sixteen | twins `every-tool-to-lean-client` (every list answered in full), `core-only-to-every-client` (every list cut to the core), `no-list-changed-notice` (the notification dropped); the base lists all sixteen to everyone |
| `#5284.7fbedae4` model | `formal/tla/AgentToolDiscoverability.tla`, its `.cfg` and its planted `AgentToolDiscoverability.*.cfg`, run by TLC (`JAVA`, `TLA2TOOLS`) | the model defines `LeanCoreTokenBudget` and `ListedOnRequest`, the `.cfg` names both, TLC prints `Model checking completed. No error has been found.` and exits 0; among the planted configs that name `LeanCoreTokenBudget`, at least one makes TLC print `Invariant LeanCoreTokenBudget is violated` | the planted config the criterion names (start lists every group), which the second test runs; the base defines neither invariant |
| `#5284.3dc816f6` planted tools.ts | the lean-list budget test of `#5284.d63df273` | that test fails on a `tools.ts` whose core list passes 2,000 tokens | twin `core-over-budget`: `deep_status` given 400 bare fields, several thousand tokens of schema that no description stripping takes out |
| `#5284.b56f1755` redrafts | not stated here | | |

`#5284.b56f1755` is not covered: which suites the change breaks is known only once the change exists, each redraft is a
separate blind job, and "owner-accepted" is a person's act, so no test this job can write reads it. The owner's decision
5 of 2027-01-01 settles where the mapping goes: the first draft's file runs by hand and its redraft folder runs in its
place, mapped in `scripts/lanes-lists.mjs`.

## The tests

| File | Tests |
|---|---|
| `facts.test.ts` | each shipped agent's facts say it per version with a source; the facts' client name is the one its recorded `initialize` gives |
| `lean.test.ts` | the lean start (tagged `#5284.d63df273` and `#5284.3dc816f6`); the canvas group listed after a call and after a guide read; every tool to a client that doesn't re-read or that loads by search |
| `model.test.ts` | TLC on the model with its `.cfg`; a planted config violating `LeanCoreTokenBudget` |

## What the tests assume (the issue and design leave these open)

- **The facts' shape.** The design names the block `toolListChanged`, "the name the client gives at `initialize`", and
  per version `rereads` with where it was read. Assumed: the client name is a string under `client`, `clientName`,
  `clientInfo.name` or `name` of that block; the versions are in `entries`, each `{ versions: [...], rereads, source }`,
  as the facts' other blocks (`toolLoading`, `mcpHandshake`) hold theirs.
- **A client that gets the lean list.** The lean-list tests pick the first agent, in the order Claude Code, Codex,
  Cursor, pi, OpenCode, with an entry saying `rereads: true` at a version whose `toolLoading` entry's `way` isn't
  `search` (an agent with no `toolLoading` entry for that version doesn't load by search), and initialize as its client
  name at that version. If no shipped agent has one, they stop `BLOCKED` and never pass: no client would get the lean
  list. The every-tool test initializes as each client at the first of its versions that doesn't get the lean list.
- **A fresh backend coding session** is `deep mcp` started in an empty home of its own, no hub reachable, as #2897's suite
  starts it. The count is each `tools/list` tool's JSON, counted one by one and summed, plus `skills/deepbuild/SKILL.md`'s
  whole text, front matter included ("the core list, each tool as its JSON, and the core skill together").
- **"Calling a canvas tool"** is a `tools/call` of `deep_kinds` with `{ "op": "gallery" }`, answered however it is with no
  hub; the design lists a group "from the first call to one of its tools", and "a call to a tool not listed yet is served
  like any other". The notification is waited for up to 20 s after the reply.
- **"In full"** is deep-equal to the same tool in the list an unlisted client (`acceptance-5284-unlisted-client` 1.0.0)
  gets from the same build.
- **The planted config** is one of `formal/tla/AgentToolDiscoverability.*.cfg` that names `LeanCoreTokenBudget`, as the
  model's other planted configs sit beside it (`formal/tla/README.md`); its file name is the implementer's.

## Twins

`twins.json` maps criteria to line twins under `twins/<name>/lines.json` (`tests/acceptance/1832/README.md`). No
implementation existed, so each twin finds a line that exists at the base and is likely to survive: the
`write` line of `runMcp` in `packages/hub/src/mcp.ts` (which #4445's twins also find) and `deep_status`'s schema line
in `packages/hub/src/tools.ts`. If the change rewrites either line, the twin doesn't apply and its lane says `BLOCKED`.

| Twin | File | Wrong program | Fails |
|---|---|---|---|
| `every-tool-to-lean-client` | `packages/hub/src/mcp.ts` | every `tools/list` answered with `toolList()` | the lean start test |
| `core-only-to-every-client` | `packages/hub/src/mcp.ts` | every `tools/list` cut to the ten core tools, a search-loading client's too | the canvas round trip and the every-tool test |
| `no-list-changed-notice` | `packages/hub/src/mcp.ts` | `notifications/tools/list_changed` never written | the canvas round trip |
| `core-over-budget` | `packages/hub/src/tools.ts` | `deep_status`'s schema swelled past 2,000 tokens | the lean start test |

The `no-list-changed-notice` twin drops the notification only if `deep mcp` sends it through `write`.

## Run them

```sh
npm ci
scripts/lease npm run build --workspaces
JAVA=<a java 11+> TLA2TOOLS=<path to tla2tools.jar> NO_COLOR=1 \
  node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run tests/acceptance/5284 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/5284/tsconfig.json
```

From the checkout's root with Node 24 and git. No cargo build is needed: no test starts a hub. With no Java or no
`tla2tools.jar` the TLC tests fail `BLOCKED:`, never pass. Each `deep mcp` runs with `HOME` set to a folder of its own
under the temp folder, and the tests stop only the processes they started, by PID. Nothing here is timed. These tests
have not been run: the job that wrote them runs nothing.
