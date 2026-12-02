# Acceptance tests for #1418: a live writer has no quota, and over_quota doesn't say how long to wait

Written first, blind, from issue #1418 (its report, Scope, Fields, four acceptance criteria, Proof and Not in scope), the
design sections it names and base commit `2ff88ef0f` ("Merge pull request #4066 …"), by a job that never saw an
implementation; none existed. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to this
job's blind redraft (design: Dogfooding).

## What was read

- `docs/canvas-primitives.md`: Writer connection ("Every writer on the live path starts with the default quota its role
  sets"; "An `over_quota` refusal on a rate cap carries `retry_after_ms`, the exact wait rounded up and never 0; a cap that
  time doesn't refill, such as documents or items, names no wait"), Admission and latch, and Patch (its result's `issues`,
  the closed refusal codes, "`over_quota` on a rate cap carries `retry_after_ms`").
- The sibling suites whose surfaces this one reuses: `tests/acceptance/1721/` (a hub with no world file, Claude Code
  sessions bound by their hooks, a whole revision then patches through each session's `deep mcp`), `806/` (the hub in a
  temporary home, `deep_show`'s arguments as its schema types them), `26/` (the MCP client), and `96/` (`deep-show run`
  scenarios: sessions, the shared board, `quotas`, the virtual display clock).
- At the base, to learn the surface and never for expected values: `crates/deep-show/src/shared.rs` (`Quota`),
  `shared/calls.rs` (`check_patch`, where a scenario's quota refuses), `main.rs` (a scenario's `quotas`), `canvas_side.rs`
  (the hub's canvas side), and `crates/deep-show/tests/shared.rs`
  (`a_writers_quota_caps_its_message_bytes_items_and_documents`).

## The base

A writer's quota comes only from a scenario's `quotas`; the hub's canvas side has none, so on the live path every patch a
session sends is applied however fast it sends them, and a rate refusal from a scenario's quota carries no
`retry_after_ms`. Both live tests fail there at their first assertion: no `over_quota` among the patches sent
(`BASE-FAILURE.txt`). The scenario tests pass at the base: criteria 3 and 4 hold there, and these tests pin that they
still hold after the change.

## Run

```sh
npm ci && npm run build --workspaces
CARGO_INCREMENTAL=0 cargo build --locked --bin deep-show -p deep-hook
node node_modules/vitest/vitest.mjs run --no-file-parallelism tests/acceptance/1418
node node_modules/typescript/bin/tsc -p tests/acceptance/1418/tsconfig.json
```

The tests build nothing. `live.test.ts` starts a hub per test under `/tmp/dh806-*` with `HOME` there (#806's `startHub`),
so `~/.deepbuild` is never touched, and stops every process it started by PID (#806's `cleanup`). `scenario.test.ts` runs
`target/debug/deep-show run` with an evidence folder under the system temporary folder, removed after each test. The
folder runs alone by its `lane.json`: the live writer has to outrun the default rate and then wait on the wall clock.

## The surface under test

- **`deep hub run`** in a temporary `HOME`, no world file, and one Claude Code session bound by its hooks (#1721's
  `useWorld`), whose own `deep mcp` carries every call.
- **`deep_show` through `deep mcp`**: `{doc, document, include}` for the whole revision (a 2D board of 64 `rect@1` dots,
  #96's envelope) and `{doc, patch}` for each patch, #96's Patch as its JSON text: `{patch, doc, base, reason, ops}`, each
  op a `set` of one dot's `items/<id>/at/pos`.
- **The scripted writer**: rounds of 64 patches sent at once, each moving a different dot on the newest revision the
  writer has seen, until a round holds an `over_quota` refusal (at most 10 rounds or 240 s). No default value is assumed:
  the design gives none, so the writer only has to send faster than any default.
- **A refusal**: the tool result's value, `outcome: refused` with an issue whose `code` is `over_quota`.
  `retry_after_ms` is read from that `over_quota` issue in `issues` (the refusal codes are the issues' codes; Patch,
  Result), or, if the issue has none, from the reply itself; "carries no `retry_after_ms`" means neither has it.
- **The wait**: after a flood round, one probe patch sent alone at once; when it is refused `over_quota`, the test waits its
  `retry_after_ms` on the wall clock from when the refusal arrived and sends the identical patch (same ID, base and ops).
- **`deep-show run`** (#96's `show` and `world`): the shared board, alpha's session, `clock` 60 Hz, `quotas` for alpha,
  and alpha's patches each creating a dot of its own on base 0 at a virtual time `at`.

## Criteria to tests

IDs are the first 8 hex digits of SHA-256 of each criterion's text (`criterionId`, `scripts/proof-change.mjs`).

| ID | Criterion | Test | What it asserts | Fails at the base |
|---|---|---|---|---|
| `#1418.bd81ec99` | A writer on the live path that passes the default patches a second is refused `over_quota`; on main it isn't | `live.test.ts`, the first test | The scripted writer through the hub gets at least one `over_quota` refusal, each one `outcome: refused` | Yes: every patch is applied |
| `#1418.6b8b919c` | That refusal carries a `retry_after_ms` above 0, and the same patch sent after that wait is accepted | `live.test.ts`, the second test | Every flood `over_quota` refusal carries an integer `retry_after_ms` above 0; a probe sent alone right after a round is refused `over_quota` with one, and the identical patch sent after that wait is `applied` as the next revision | Yes: no refusal to read |
| `#1418.534848b9` | An `over_quota` for items or documents carries no `retry_after_ms` | `scenario.test.ts`, first describe | With `items: 1` (and a rate cap of 100), the second item is refused `over_quota` at `items` with no `retry_after_ms`; with `docs: 0` (and the same rate cap), the patch is refused `over_quota` at `doc` with none | No: the base names no wait anywhere |
| `#1418.8caa7458` | A scenario that sets its own quota behaves as before | `scenario.test.ts`, second describe | `patches_per_s: 3`: patches at 0, 0.1, 0.2, 0.3, 0.4 and 1.25 s answer applied ×3, refused `over_quota` at `patch` ×2, applied (revisions 1 to 4); `items: 2`: the third item refused `over_quota` at `items`; `docs: 1` applied and `docs: 0` refused `over_quota` at `doc`; `msg_bytes: 64` refused `too_large`, `msg_bytes: 100000` applied | No: these are the base's outcomes |

Wrong programs these fail on: the base (no live quota); a default quota only on the scenario path, or one never reached by
a hub session; a rate refusal with no `retry_after_ms`, with 0, or with a wait too short for the same patch to apply after
it; a `retry_after_ms` put on every `over_quota`, items and documents too; a default that replaces or adds to a scenario's
own caps, so a scenario's refusals move.
