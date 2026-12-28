# #4446's structured refusals, redrafted blind: the `next` hint rides beside the refusal

Redrafted blind at base `e78fd92d8` ("Merge pull request #4605 …") for the dispute the implementing session raised on
criterion `#4446.1c9e4a2b`. The first draft in `../4446` is left as it is; this folder replaces its `refusals.test.ts`
whole once the owner swaps it in. That file's other test (`#4446.e15f9cb7`, unknown tools) is not disputed and is
carried over here unchanged, with the first draft's twin `routes-unknown-to-runcheck`, since a redraft retires a file,
not a test.

## What was read

- Issues #4446 (with its evidence note and comment) and #2896, and the design section #4446 links
  (`node scripts/design-section.mjs --issue 4446 --all`: An agent says it's done). AGENTS.md.
- The first draft at `2621affff`: `README.md`, `helpers.ts`, `refusals.test.ts`, `lane.json`, `tsconfig.json`,
  `twins.json`, and the start of `claim-run.test.ts`. Nothing else of the implementation's commits or branch.
- At the base: `packages/contracts/schemas/error@2.json` to `error@5.json` and `digests.json`,
  `packages/hub/src/wire.ts` (`Refusal`, error@5), `packages/hub/src/tools.ts` (`checkArguments`),
  `packages/hub/src/mcp.ts` (`tools/call`, `resources/read`, the socket client `call`),
  `crates/deep-hook/src/actions.rs` (deep-hook mcp's tool result), `packages/hub/src/gateway.ts` (its tool result),
  `packages/hub/src/server.ts` (the socket's reply line), `tests/acceptance/26/helpers.ts` (`outcomeOf`, `errorOf`,
  `Conn`), `tests/acceptance/2896/helpers.ts` (`received`), `scripts/proof-runs.mjs` (twins).

## The dispute and the judgment

The session's objection holds. Every refusal value is a closed shape (error@2 to error@5 each set
`additionalProperties: false`, with frozen digests), and #26's `errorOf`, with like checks in #412's and #1632's
suites, validates each tool refusal it meets against `error@2` exactly, read from the result's first text block. A `next`
member in the value fails those suites; a new major would not help them, since they name `error@2`. A second text block
is no way out either: #2896's stand-ins join a result's text blocks into one text, which then no longer parses as the
refusal.

The proposal meets the criterion for the MCP tool result. The criterion asks that every refusal "includes" a
non-empty remediation and a structured `next` hint, `{ tool, example_args }` or `{ code_page: "deep://codes/<code>" }`.
An embedded resource content block, `{ type: "resource", resource: { uri: "deep://next", mimeType: "application/json",
text: "{\"next\": …}" } }`, in the same tool result as the refusal's one text block is part of the reply the agent
receives, is machine-readable, and is a content type MCP clients take in a tool result. The refusal's remediation stays
where it was, in the value.

On the hub's socket the proposal puts `next` inside the refusal object. That part does not hold: error@2's own
description is "the one shape every refusal shares, the hub socket's refusals included", so the socket's refusal is
the same closed shape. The socket's reply line is not: it is `{ v, id, error }`, so this test reads the hint as a
member of the reply line beside `error`. A hint found inside `error` fails, and the failure says where it sat.

## Old test, new test, criterion

| | |
|---|---|
| Old file | `../4446/refusals.test.ts`: its `#4446.1c9e4a2b` test reads `next` as a member of each refusal value; its `#4446.e15f9cb7` test is carried over below |
| New test | `refusals.test.ts`: the same six refusals (an unknown tool `deep_shell` on the hub's socket from a session bound to the test process; `deep_run` of an unknown check; `deep_run` of an unknown claim; `deep_claim` with `commit: "HEAD"`; `deep_open_item({})`; `deep_evidence` of a missing file) each carry a non-empty `remediation`, and a `next` read from the tool result's one `deep://next` resource block (beside exactly one text block, the refusal) or, on the socket, from the reply line beside `error`. `next` is `{ tool, example_args }` naming a tool deep mcp lists with an object of arguments, or `{ code_page: "deep://codes/<the refusal's code>" }` whose page reads through `resources/read` |
| Carried test | `refusals.test.ts`, `#4446.e15f9cb7`: `deep_shell`, `deep_rnu` and `run_check` with a `deep_run`'s arguments are refused by deep mcp and refused `not_found` on the hub's socket from a bound session, and no run starts. Unchanged from the first draft |
| Criteria | `#4446.1c9e4a2b`: "Every `error@2` refusal across `mcp-operations.ts` includes a non-empty actionable `remediation` + structured `next` hint, and an unknown tool name never falls through to `runCheck`"; `#4446.e15f9cb7`: "A planted `mcp-operations.ts` routing unknown tool names into `default: runCheck` or requiring manual `HEAD` SHA on zero-arg `deep_claim({})` fails the acceptance test" |
| Wrong programs | The base, for the hint: no refusal carries one anywhere, so each of the six fails "holds 0 resource blocks at deep://next" or "carries no next beside its error". A hint naming an unlisted tool, with no `example_args`, or a code page for another code, fails at `nextProblem`. `twins/routes-unknown-to-runcheck/lines.json`, the first draft's twin copied unchanged, mapped to both criteria in `twins.json` as the first draft maps it: `checkArguments` in `tools.ts` holds an unknown tool to `deep_run`'s schema and `mcpCall` in `mcp-operations.ts` sends it to `runCheck`, so the socket's `deep_shell` is no `not_found` refusal and starts a run. Each `find` line matches its file once at the base. No line twin is written for the hint itself: its lines don't exist at the base, so a blind job can't name them |
| Run | as below |

The world, the socket session and `refusalOf` are the first draft's (`../4446/helpers.ts`), and the hub and the agent
stand-in #26's. The test reads one deep mcp, the agent stand-in's; deep-hook mcp and the gateway are the same
criterion's other surfaces and are not read here.

## Run it

```sh
npm ci
npm run build --workspaces
cargo build --locked -p deep-hook
NO_COLOR=1 node node_modules/vitest/vitest.mjs run tests/acceptance/4446-redraft-next --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4446-redraft-next/tsconfig.json
```

From the checkout's root with Node 24.22 and git, beside the first draft's folder `tests/acceptance/4446/`, whose
`helpers.ts` this test imports (at the base, lay that folder from `2621affff` first). It runs alone (`lane.json`).

## Readings a reviewer may revisit

- **One text block.** The test fails a refusal whose result holds other than one text block, since #26 reads the first
  and #2896 joins them all: a hint in a second text block would break #2896's reading of the refusal.
- **`mimeType`.** Not checked: the block is found by its URI and read as JSON.
- **The socket.** Read beside `error` on the reply line, not inside it (above). If the owner prefers the session's
  form, the change is the one line of `nextBesideSocketRefusal`.
