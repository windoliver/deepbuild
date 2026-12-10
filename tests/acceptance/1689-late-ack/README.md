# Blind acceptance suite for #1689.a9974a50: a late-acknowledged stamp still binds its call

Written blind from issue #1689, the design (the hook request and acknowledgement, the spool, and "One role per
credential" in `docs/technical-design.md`) and base commit `8afde86fe`. Never edit these files; a dispute goes to
this job's blind redraft (design: Dogfooding).

## Criterion

| ID | Criterion | Tests |
|---|---|---|
| `#1689.a9974a50` | Each moved family keeps its tests green, and a fake adapter that declares the same caps and facts gets the same behavior through the real hub | `late-ack.test.ts` (two) |

Family: binding a `deep_*` MCP call to its session by the PreToolUse deep-hook stamped for it, where one deep mcp
process serves more than one session, including a PreToolUse deep-hook let through because the hub's acknowledgement
came late, which it spools marked late.

## What each test does

Each test starts a real `deep hub run` with `DEEP_HUB_TEST_FACTS` naming a folder of the shipped facts plus `heron`, a
fake whose facts are Claude Code's with `agent` set to `heron` and whose `heron.parts.mjs` declares Claude Code's caps.
It then, for one agent (Claude Code itself, then `heron`):

1. starts two sessions, A and B, whose hooks name this test process as their agent's process;
2. starts one deep mcp as this process's child, so it serves both sessions and binds each call by its stamp;
3. sends A's PreToolUse for `deep_claim` live, then makes that call: it must bind to A;
4. writes B's PreToolUse for another `deep_claim` to `<root>/spool/spool.jsonl` as deep-hook writes a request it let
   through on a late acknowledgement (the request line with `"late":true`), waits until the hub records it as a
   `tool.before` marked late, then makes that call: it must bind to B, and the record's `claim.made` events must be
   A's then B's.

The late acknowledgement is deterministic: the spooled line is the late case itself, and the call follows only once
the record holds it. No sleep stands in for load.

## Twins

`twins.json` names two planted wrong programs, each in `twins/<name>/lines.json`:

- `stamps-named-agent-only`: `packages/hub/src/hookmap.ts` stamps a PreToolUse only when the request names
  `claude-code`, so `heron`'s live call binds to no session.
- `shared-process-binds-first-session`: `packages/hub/src/session-state.ts` binds a deep mcp that serves several
  sessions to the first, so B's call claims for A.

## Run

```
npm ci
scripts/lease npm run build --workspaces
scripts/lease cargo build -p deep-hook
node scripts/throttle.mjs test --wait 30 -- npx vitest run tests/acceptance/1689-late-ack
```

It runs alone (`lane.json`). `BASE-FAILURE.txt` holds the run at the base.
