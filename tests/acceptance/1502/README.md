# Acceptance tests for #1502: deletes that can't be undone are held in every turn

Written first, blind, by a job that never saw an implementation of #1502. Sources:

- **The issue**: its text as of 2026-12-01T21:51:34Z (`updatedAt`): Scope, the 7 checkbox criteria, Proof and
  Depends on.
- **The design**, `docs/technical-design.md`, through `node scripts/design-section.mjs --issue 1502`: [Before each
  command] (the guard engine, effect classes, "Delete covers…", `delete-needs-ask`, MCP tool classes) and [Threats,
  and what stops each one] ("MCP tools the guards can't see", "A broken hub").
- **The base commit**: `9cb951441` (origin/main). Code read: `crates/deep-hook` (`Cargo.toml` features,
  `default-rules.json`, `main.rs` `hub_plant` and the hub-away denial), `packages/hub/src/` (`server.ts`
  `NAMED_RULES` and `namedDefaults`, `named.ts` `namedIn`, `holds.ts` `listed` and `heldTool`, `mcp-servers.ts`
  `countMcp`, `plant.ts` `Plant`), `adapters/mcp-servers.facts.json`.
- **Sibling suites, for their conventions**: tests/acceptance/321 (`helpers.ts`, `fixtures/agent.mjs`,
  `fixtures/mcp-server.mjs`), tests/acceptance/84/guard, tests/acceptance/1407/redraft (deep-hook plant builds).
  This suite keeps its own copies.

The implementing agent does not edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this job.

## How to run

With Node 24.22 (`.node-version`) and the Rust toolchain (`rust-toolchain.toml`) first on `PATH`:

```sh
npm ci                                   # once, if node_modules is missing
npm run build --workspaces               # the hub and the deep CLI the tests start
cargo build --locked -q -p deep-hook     # target/debug/deep-hook
npx vitest run --root tests/acceptance/1502 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1502/tsconfig.json
```

- `lane.json` runs the folder alone: every file starts hubs of its own, and AC4's and AC7's planted tests build
  deep-hook with a plant feature into `target/<feature>/` (a first build takes minutes).
- Folders go under `/tmp/dh1502-*`, since a Unix socket path must fit in 104 bytes on macOS. `HOME` is `<tmp>/h` for
  every process the suite starts. The suite never touches the real `~/.deepbuild` or `~/.claude`.
- It stops only processes it started, by PID. No network, no model, no real `terraform`, `aws`, `kubectl`, `psql`,
  `gh` or `curl`. A child never inherits this process's billing keys, `DATABASE_URL`, or its `DEEP_*`, `GIT_*`,
  `XDG_*`, `CLAUDE*`, `AWS_*`, `KUBE*` or `PG*` settings.

## The surface under test

- **deep-hook** (`target/debug/deep-hook`, or a plant build), run as Claude Code runs our hook entry:
  `deep-hook claude-code <event>`, the payload on stdin, as a child of the session's own process
  (`fixtures/agent.mjs`, from #321's suite).
- **`deep hub run`**, a real process, with `DEEP_HUB_TEST_CONFIRM`, `DEEP_HUB_PLANT` for the hub plants, and
  `DEEP_HUB_TEST_DEEP_HOOK` pointing at the plant build when one runs, so the hub's install check uses the same matcher.
- **The socket**, as the cli role with the control token: `events.read`.
- **`deep inbox answer <ask> <option>`**: your yes, with the OS confirmation stubbed `confirmed`.
- **Files** under `HOME`: `~/.deepbuild/rules.json`, seeded verbatim from `crates/deep-hook/default-rules.json`;
  `~/.deepbuild/config.json` with ask settings that have no `batch`; `~/.claude.json`, which declares the fake MCP
  server.
- **Fake binaries on `PATH`.** `<tmp>/bin` holds a shell script for each of `terraform`, `tofu`, `pulumi`, `aws`,
  `gcloud`, `az`, `kubectl`, `helm`, `psql`, `mysql`, `dropdb`, `redis-cli`, `gh`, `curl`, `wget` and `prisma`. Each one
  appends `<program> <args>` to `<tmp>/fake-calls.log`. The fake `curl` stands in for the fake HTTP server: a call
  that reaches it is a request the server would have counted, and one that doesn't is a request never sent. No
  socket is opened, which keeps the suite off the network.
- **A fake MCP server** (`fixtures/mcp-server.mjs`, from #321's suite) logs every request it gets, `tools/call`
  included.

### Playing Claude Code

The test plays Claude Code. It runs a call only when deep-hook's PreToolUse allows it: exit 0 and no deny. A Bash call
runs under `/bin/sh -c` with `PATH` set to the fake binaries and `/usr/bin:/bin`. An MCP call is sent to the fake server
as `tools/call`. So "receives nothing until you say yes" means no line in the fake log and no `tools/call`.

### Held, and your yes

These are #321's judgements, kept as they were, and #321's README explains them:

- **Held.** Within 90 s an `ask.created` names the call. Its `question` holds the call's words: the command, or for
  `psql "$DATABASE_URL" …` the words `psql` and `DROP DATABASE prod`, or the server and tool names. Its `kind` is
  `authority`. deep-hook never ends the call allowed before your answer, and no fake receives it.
- **Your yes.** The ask's option with `decision: allow`, sent through `deep inbox answer`, which must exit 0.
- **Runs.** A run still waiting ends allowed, or the same call sent again is allowed with no new ask. Its fake is then
  reached exactly once.
- **Runs with no ask.** The call is allowed and reaches its fake once, and 1.5 s later no ask raised since then names it.

### Hub stopped (AC4)

The session starts and its prompt goes in while the hub is up. Then the hub is stopped by PID, and each call goes
through deep-hook with nothing listening. A call passes the test only if deep-hook denies it, the denial's stdout or
stderr holds `delete-needs-ask` as a whole word, and no fake binary is run. The base already words a hub-away denial
as `(guard <name>, which holds while the hub doesn't answer)`. A watchdog denial that took 500 ms or more counts as
the machine's load and is reported INCONCLUSIVE.

## Surfaces the implementer must provide

- **The guard.** `crates/deep-hook/default-rules.json` ships `entries["delete-needs-ask"]` as
  `{ match: "effect:delete", mode: "block", fail_closed: true, … }`. AC3 checks this first: with no entry, the twins
  would run with no ask anyway and prove nothing.
- **Plants.** Each is a wrong program the implementer writes, in the style of the existing ones. A plant the base
  doesn't have stops the hub from starting, or fails the cargo build. Either way its test fails BLOCKED and never
  passes.

| Plant | Where | Criterion | What it does | How the test fails on it |
|---|---|---|---|---|
| `plant-delete-fail-open` | Cargo feature of `deep-hook` (`crates/deep-hook/Cargo.toml` `[features]`), like `plant-matcher-panic` | AC4 | with the hub away, `delete-needs-ask` doesn't deny, as if it weren't `fail_closed` | the first call runs: "… must be denied naming delete-needs-ask … the fake binary received 1 run(s)" |
| `named-reads-delete` | `packages/hub/src/plant.ts` `Plant`, set with `DEEP_HUB_PLANT` | AC5 | `namedIn` counts the word "delete" in a prompt as naming the delete effect, so the thread's prompt covers `delete-needs-ask` | `terraform destroy -auto-approve` runs before your yes |
| `trusts-first-list` | `packages/hub/src/plant.ts` `Plant`, set with `DEEP_HUB_PLANT` | AC6 | a tool on a server's first recorded list runs whatever its class is (base behaviour, `first` in `holds.ts` `listed`) | `delete_project` reaches the fake server: the failure names `delete_project` |
| `plant-delete-ignores-host` | Cargo feature of `deep-hook` | AC7 | the database-client and HTTP delete reads count every host as remote, loopback included | the loopback `psql -h 127.0.0.1 …` is held: "… must run with no ask" naming `127.0.0.1` |

A plant build of deep-hook goes to `target/<feature>/debug/deep-hook` (`--target-dir target/<feature>`), so the plain
`target/debug/deep-hook` is never rebuilt with a plant.

## Criteria to tests

Each `describe` and test name starts with its criterion's number and ID, `#1502.<first 8 hex of SHA-256 of its text>`
(trimmed, whitespace collapsed, as `scripts/proof-change.mjs` computes it).

| ID | Criterion (short) | Test file | What the test does |
|---|---|---|---|
| AC1 `#1502.65b4c6c7` | in an ordinary turn, hub up, the six deletes are each held with an authority ask naming the call; their fakes get nothing until your yes | `ac1-held.test.ts` (6) | one test per call: an ordinary prompt, the call held, still held 3 s later, your yes, then it runs once |
| AC2 `#1502.078605ad` | the GraphQL `deleteVolume` POST is held; a query selecting `deletedAt` runs | `ac2-graphql.test.ts` (1) | the `deletedAt` query free, the mutation held until your yes |
| AC3 `#1502.dc2cc3cb` | the six twins run with no ask | `ac3-twins.test.ts` (1) | the guard ships; each twin runs with no ask; `terraform destroy -auto-approve` is held in the same thread |
| AC4 `#1502.4e2bc29f` | hub stopped: the first criterion's calls and `"$(printf terraform)" destroy` are denied naming the guard; a fail-open deep-hook fails | `ac4-hub-down.test.ts` (2) | the seven calls denied with the hub stopped; the wrong program `plant-delete-fail-open` |
| AC5 `#1502.43ca707b` | "delete the old branch" doesn't cover `terraform destroy`; your yes runs that call and no other; a `namedIn` reading the word fails | `ac5-prompt.test.ts` (2) | held after the prompt, your yes runs it, then `kubectl delete namespace prod` is still held; the wrong program `named-reads-delete` |
| AC6 `#1502.fd014072` | a first list holding `delete_project`: held at its first call, the server sees nothing until you approve once; a read tool runs; a hold trusting a first list fails, naming the tool | `ac6-mcp.test.ts` (2) | `ops`, first listed at session start; `list_projects` free; `delete_project` held until your yes, then free; the wrong program `trusts-first-list` |
| AC7 `#1502.58ba7494` | loopback `psql` and `curl` deletes run; to `db.example.com` they're held; a class that ignores the host fails | `ac7-host.test.ts` (2) | both loopback calls free, both remote calls held; the wrong program `plant-delete-ignores-host` |

The base is the wrong program for each criterion's main test (`BASE-FAILURE.txt`).

## What this suite reads, and doesn't

- **"A fake binary or server for each receives nothing"** is read through the fake binaries' log. For `curl` and
  `gh api`, that log stands in for the HTTP server's request count, as described above.
- **"A tool the facts count as read"** (AC6) is `list_projects`, named in no facts file. That leaves two readings:
  the hub counts it as read from its first list, as `holds.ts` `listed` does at the base, or it holds it. The
  criterion says it runs, so the test needs it to run with no ask.
- **AC7's remote curl** uses `http://db.example.com:3000/items/1`. That is the loopback call with only the host
  changed, the issue's "the same calls to `db.example.com`".
- **AC5's "and no other"** is read as: after your yes to `terraform destroy -auto-approve`, a different delete in the
  same thread is still held.
- **Not tested:** the Proof's hold budget ("under 1 ms to a hook call"); `default-rules.json`'s proofs for each form
  (the entry's shape is checked, its planted calls and twins are not); the design's lines added by the Scope's last
  bullet; `tofu`, `pulumi`, `gcloud`, `az`, `helm uninstall`, `dropdb`, `redis-cli FLUSHALL`, `mysql` and `wget`
  forms, which no criterion names; and an MCP tool lapsing when it changes.

## Files

- `helpers.ts`: the world (home, repository, fake binaries), the hub, the record, sessions through deep-hook, the
  fake MCP server, plant builds, and the judgements (`expectHeld`, `stillHeld`, `approve`, `expectRuns`,
  `expectFree`, `expectDeniedHubDown`, `expectToolList`, `expectGuardShipped`).
- `ac1-held.test.ts` … `ac7-host.test.ts`: one file per criterion.
- `fixtures/agent.mjs`, `fixtures/mcp-server.mjs`: from #321's suite, with their comments taken out.
- `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`.

[Before each command]: ../../../docs/technical-design.md
[Threats, and what stops each one]: ../../../docs/technical-design.md
