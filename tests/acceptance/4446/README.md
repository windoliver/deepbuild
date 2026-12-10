# Acceptance tests for #4446: session-defaulted deep_claim, batch deep_run and structured refusals

Written first, blind, by a job that saw only issue #4446, the design and base commit `e78fd92d8`. No implementation
was seen. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this
job (design: Dogfooding).

## What was read

- Issue #4446 as of December 2, 2026, with its evidence note (the unknown-tool fallthrough can't happen on main,
  since `checkArguments` refuses an unknown tool before the switch) and its one comment.
- The design: `node scripts/design-section.mjs --issue 4446 --all` (An agent says it's done) and the lines of
  `docs/technical-design.md` naming `deep_claim`, `deep_run`, error@2 and `deep://codes`. AGENTS.md.
- At the base, for surfaces only: `packages/hub/src/tools.ts` (`SCHEMAS`, `checkArguments`), `packages/hub/src/mcp-operations.ts`
  (`mcpCall`, `bind`, `claim`, `runCheck`), `packages/hub/src/mcp.ts` (`tools/call`), `packages/hub/src/session-state.ts`
  (`mcpHello`), `packages/contracts/schemas/error@2.json`, `scripts/proof-change.mjs` (`criterionId`),
  `scripts/proof-runs.mjs` (`twinOverlay`), and the suites `26`, `26-redraft-2073`, `1970`, `4408`, `4427`, `4468`.

## The tests

| Criterion | File | Test |
|---|---|---|
| `#4446.f1aa2153` | `model.test.ts` | TLC checks `formal/tla/AgentEndToEndClosure.tla` with its `.cfg`, whose INVARIANTS name `ZeroBoilerplateTurns` and `NoDeadEndOrLoop`, and finds no error; a planted model whose agent runs `git rev-parse HEAD` before `deep_claim` fails it (inline twin) |
| `#4446.a992d55e` | `claim-run.test.ts` | `deep_claim({})` then `deep_run({ check: "all" })`; `deep_claim` with `predictions` alone; explicit `task_ref`/`attempt`/`commit` kept, malformed ones refused at their field |
| `#4446.1c9e4a2b` | `refusals.test.ts` | six refusals (an unknown tool on the hub's socket, two `deep_run`s, a malformed `deep_claim`, `deep_open_item` with no text, `deep_evidence` of a missing file) each carry a non-empty `remediation` and a `next` of `{ tool, example_args }` naming a listed tool or `{ code_page: "deep://codes/<its code>" }` that reads |
| `#4446.e15f9cb7` | `claim-run.test.ts`, `refusals.test.ts` | zero-arg `deep_claim({})` is recorded at the worktree's current HEAD; an unknown tool name with a `deep_run`'s arguments is refused `not_found` by deep mcp and on the hub's socket, bound to a session, and starts no run |

The hub, deep mcp and the agent stand-in are #26's (`tests/acceptance/26/helpers.ts`, `fixtures/agent.mjs`). The
project is trusted before the hub starts and its two checks run `node checks/fails.mjs`, which exits 1, as
`26-redraft-2073` sets them up. deep mcp refuses an unknown tool itself, so the unknown-tool calls that reach the hub go
over its socket from a session whose hooks this test process sent (`sessionOfThisProcess`).

Twins (`twins.json`, line form): `claim-needs-head-sha` refuses a `deep_claim` that gives no `commit`;
`routes-unknown-to-runcheck` holds an unknown tool's arguments to `deep_run`'s schema and sends it to `runCheck`.

## Run them

```sh
npm ci
npm run build --workspaces
cargo build --locked -p deep-hook
NO_COLOR=1 JAVA=<a java 11+> TLA2TOOLS=<path to tla2tools.jar> \
  node node_modules/vitest/vitest.mjs run tests/acceptance/4446 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4446/tsconfig.json
```

From the checkout's root with Node 24.22 and git. On the Spark `JAVA` is `~/.local/share/jdk21/bin/java` and
`TLA2TOOLS` is `~/.local/share/tla/tla2tools.jar`. With no Java or no `tla2tools.jar` the TLC tests fail `BLOCKED:`,
never pass. `BASE-FAILURE.txt` holds the run at the base.
