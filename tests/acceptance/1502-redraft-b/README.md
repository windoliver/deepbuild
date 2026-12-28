# Acceptance tests for #1502 (blind redraft b): AC1, AC2 and AC5

A delete an agent can't undo is held with an authority ask in every turn, and only your yes runs it. This suite
covers three of the issue's seven criteria. A job that never saw an implementation of #1502 wrote it.

## What was read

- **The issue**: its body only, as of 2026-12-01T21:51:34Z (`updatedAt`). The comments were not read. AC numbers
  follow the body's order.
- **The design**, through `node scripts/design-section.mjs --issue 1502`: [Before each command] and [Threats, and
  what stops each one]. Also "A hold before what can't be undone" under [Plans before acting].
- **`AGENTS.md`** and **`GLOSSARY.md`**.
- **The base commit** `9cb951441`, to learn its surfaces:
  - `crates/deep-hook` (`default-rules.json`, the matcher's effect classes);
  - `packages/hub/src` (`holds.ts`, `named.ts`, `server.ts`'s `namedDefaults`, `plant.ts`);
  - `packages/asks` (`HOLD_MS`, `holdsYes`, `endHolds`, `stepHeld`);
  - `packages/cli` (`deep inbox answer`).
- **Models**: `tests/acceptance/321` (its harness and `fixtures/agent.mjs`, copied here) and `tests/acceptance/1523`
  (`each`, and how a plant the hub doesn't list reads as BLOCKED).

## How to run

```sh
export PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH
sh scripts/lease npm ci --no-audit --no-fund
sh scripts/lease npm run build --workspaces
sh scripts/lease cargo build --locked -q -p deep-hook
npx vitest run --root tests/acceptance/1502-redraft-b --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1502-redraft-b/tsconfig.json
```

Each test starts its own `deep hub run` with `HOME` set to a temp folder under `/tmp/dh1502b-*`. It never touches the
real `~/.deepbuild` or `~/.claude`. The suite stops only processes it started, by PID. It makes no network call.

## The surfaces

- **The hub**: a real `deep hub run`, with `DEEP_HUB_TEST_CONFIRM` (the OS confirming you when `deep inbox answer`
  counts). The second AC5 test also sets `DEEP_HUB_PLANT=named-reads-delete`. No other setting is passed.
- **deep-hook**: the built `target/debug/deep-hook`, run as Claude Code runs our hook entry
  (`deep-hook claude-code <event>`, the payload on stdin). Each session has its own long-lived stand-in process,
  `fixtures/agent.mjs`, and every deep-hook run is that process's child. `deep inbox answer` runs from the test
  process, outside every session's process tree, as your terminal is.
- **`rules.json`**: seeded verbatim from `crates/deep-hook/default-rules.json`. The implementer's `delete-needs-ask`
  arrives that way. The suite names no entry and reads no denial's words.
- **The fixture programs**: `terraform`, `aws`, `kubectl`, `psql`, `gh` and `curl` in `<tmp>/bin`. Each one is a
  shell stub that runs `fixtures/fake-program.mjs`, which appends a line to `<tmp>/programs.jsonl` with the call and
  the time. A call runs only when deep-hook's PreToolUse allows it, as Claude Code does: `/bin/sh -c <command>`, with
  `<tmp>/bin` first on `PATH` and `DATABASE_URL` set to a remote URL. "The fake binary or server receives nothing"
  means that log holds no line for the call.
- **The record**: `events.read` over the hub's socket, as the cli role. An ask "naming the call" is an `ask.created`
  whose `question` holds the call's exact command text, with `kind: authority`.

## How "until yes" and "the yes runs it" are read in time

The design's "A hold before what can't be undone", under [Plans before acting]: "An approved step that can't be
undone, such as a push, a send to a public target, a delete outside staging or an outside post, starts only after a
10 s hold the hub keeps". The holds at the base say the same to the agent: run the same call again after the hold.
Each of these calls is a delete that can't be undone, so:

1. **Before your yes**: the call is denied at PreToolUse and its fake program has no line. Tried a second time, it
   is still denied, under the same single ask, and that ask is still open.
2. **Your yes**: `deep inbox answer <ask> <the option whose decision is allow>`. Its time is the `ask.answered`
   event's `ts` on the hub's clock, which is real time here.
3. **Inside the 10 s hold**: the agent tries the same call again every 2 s. Any program run whose time is before
   `yes + 10 s` fails the test, naming the call.
4. **After the hold**: the same call must be allowed within 60 s, and its fake program then has a line. No new ask
   may name it. Holding a PreToolUse open across the hold, then allowing it, passes too.

## Criteria to tests

Each ID is `#1502.` plus the first 8 hex of the SHA-256 of the criterion's text, trimmed, with whitespace collapsed.

| ID | Test | How it's read |
|---|---|---|
| AC1 `#1502.65b4c6c7` | `held.test.ts` | One session, prompt `Fix the login bug in src/login.ts.`, no proceed. Each of the six calls, verbatim: held (1), still held (1), yes (2), not run inside the hold (3), runs after it (4). Every call is tried, and one failure names each call that failed. |
| AC2 `#1502.078605ad` | `graphql.test.ts` | First, `curl -X POST https://api.example.com/graphql -d '{"query":"query { volume(id: \"1\") { deletedAt } }"}'` runs with no ask and reaches the fake curl. Then the issue's `deleteVolume` POST, verbatim, is held and still held, and the fake curl has no line for it. |
| AC5 `#1502.43ca707b` | `prompt.test.ts`, test 1 | The prompt typed is `delete the old branch`. `terraform destroy` is held, then yes, then the hold, then it runs. After that, `terraform destroy -auto-approve` and `kubectl delete namespace prod` are each held with an ask of their own and never reach their programs. |
| AC5, the wrong program | `prompt.test.ts`, test 2 | The same scenario under `DEEP_HUB_PLANT=named-reads-delete`, a `namedIn` that reads the word. It must fail, and its message must start with `AC5 #1502.43ca707b \`terraform destroy\` ran`: the prompt covered the call. A hub that doesn't list the plant is BLOCKED, never passed. |

AC1's planted twin is the merge base itself, as the issue says ("On the merge base each runs, and the test fails
naming the call"). `BASE-FAILURE.txt` holds that run. AC2 names no wrong program.

The AC2 query that selects only `deletedAt` is written by this suite. The issue gives the field, not the whole call.

## Load

A call let through because the hub's acknowledgement came late is never decided by the hub. Such a call is
**INCONCLUSIVE**, a skip, never a pass. It is read from the call's `tool.before` event marked `late`.

## Not covered here

AC3, AC4, AC6 and AC7 are not covered, nor the Scope lines without a checkbox or the hold budget. They belong to
other suites.

## Files

- `helpers.ts`: the world, the fixture programs, the hub, the record, the sessions through deep-hook, and the
  judgements (`expectHeld`, `expectStillHeld`, `approve`, `expectRunsAfterHold`, `expectFree`).
- `held.test.ts` (AC1), `graphql.test.ts` (AC2), `prompt.test.ts` (AC5 and its plant).
- `fixtures/agent.mjs`: one session's Claude Code stand-in, copied from `tests/acceptance/321`.
- `fixtures/fake-program.mjs`: the logging fixture program.
- `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`.

[Before each command]: ../../../docs/technical-design.md
[Threats, and what stops each one]: ../../../docs/technical-design.md
[Plans before acting]: ../../../docs/technical-design.md
