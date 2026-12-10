# Acceptance tests for #4586: a promotion that doesn't end by its own verdict still ends on a judged build

Written blind from issue #4586 and its first comment (the model of the two cases), the design sections
`node scripts/design-section.mjs --issue 4586` prints (How it installs: Installs and updates, Backups; Socket roles and
contract versions), ADR 0032 (a restore keeps the record it replaces), issue #1334, AGENTS.md, and the base
`bb228c4b5` tree: `packages/hub/src/promote.ts`, `plant.ts`, `paths.ts` (`rootOf`, `kept`), `backup.ts`,
`hub-readings.ts` (`healthClaim`, `rolledBack`, `backup`), `hub-shared.ts` (`misjudged`), `session-state.ts`
(`agentAbove`), `packages/record/src/index.ts` (`SCHEMA_VERSION`, "migrations only move forward"),
`crates/deep-hook/src/main.rs` (`agent_pid`), and #1334's suites `tests/acceptance/1334/`,
`1334-redraft-2565/` and `1334-redraft-2570/`.

## Criteria and tests

| Criterion | Test |
|---|---|
| `#4586.acb604c8` SIGKILL of `deep hub promote` after `current` names the new build, before the health check answers | `killed.test.mjs` › #4586.acb604c8 deep hub promote killed with SIGKILL once current names the new build … |
| `#4586.71891587` a planted build moves the record's schema at its first write, then judges the fixture claim wrongly | `schema.test.mjs` › #4586.71891587 a planted build that moves the record to a newer schema … (the hub up, the record as it stood, the notice) and › #4586.71891587 the record the planted build wrote at the newer schema is kept beside the restored one … |
| `#4586.f29e198e` #1334's crash and misjudge rollbacks still within 60 s | not repeated here: `tests/acceptance/1334-redraft-2570/crash.test.mjs` (#1334.775c65d4) and `misjudge.test.mjs` (#1334.14e4b3e9) are its proof, run as they stand |

## The scenes

Both use #1334's fixture as its suites have it, imported from `../1334-redraft-2570/helpers.mjs` (which re-exports
the 2565 redraft's and the frozen suite's): the sandboxed HOME, the launchd stand-in behind `DEEP_HUB_LAUNCHER`, the
watched repository main watch ticks on, `makeBuild`, the socket readers and the played Claude Code session. Main watch
passes c1, a good build of c1 is promoted; five landings later it passes c2, and a planted build of c2 is promoted.

**Killed (`killed.test.mjs`).** The planted build is #1334's misjudging one (`DEEP_HUB_PLANT=judges-claims-wrongly`):
it starts and answers, and its health check can never read PASS, so the only judged build is the last good one. The
test polls every 20 ms and sends SIGKILL to the `deep hub promote` process the moment `versions/current` names c2, or
the planted build's `bin/deep hub run` has started, whichever comes first (a promotion that moves `current` last has
the new build in, and its health check not yet answered, at the second). Five seconds later the hub that answers, if
any, is killed with SIGKILL by its PID (`hub.health`), as a power cut would, and `deep hub start` starts it again
through the login service. The test then waits up to 120 s for the last good build to be in with a notice, and
judges: `current` names c1, the last `hub run` since the restart is the good build's, and the record holds one
`build.rolled_back` naming c2. A promote that leaves `current` on c2 fails, naming c2.

**Schema (`schema.test.mjs`).** The planted build is the misjudging one with the record moved: its `bin/deep` runs
this checkout's CLI with `--import fixtures/schema-two.mjs`, a module hook that loads `packages/record/dist/index.js`
with `const SCHEMA_VERSION = 1;` read as `2`. The source of the built record is altered at load, for that build alone;
no product file changes. Its hub's first write moves the record's `meta` schema to 2, which the last good build refuses
("migrations only move forward"). Before the promotion a session works one turn, so the record holds events of its
own. The planted promotion is run from a shell detached from the test's process tree, as a person runs it from a
terminal: the test process is that session's agent, and the hub refuses some calls (`record.backup` among them) to a
process under an agent. After the promotion ends, the test waits up to 60 s for a working hub, one that answers and whose record reads
through `events.read` (on the base the last good build answers its hello for a moment before its record refuses, then
exits; that is no working hub), then reads `versions/current`, the record
through `events.read`, and every `ledger.db` under `~/.deepbuild` (the `versions` folder aside) from a copy, with
`node:sqlite`: its `meta` schema and its event IDs.

- The first test: the hub is up, on the last good build (`current` and the last `hub run`), its record isn't at
  schema 2, it holds every event the record held before the promotion and none the planted build wrote, and one
  notice names c2 (Scope: the notice is recorded in both cases). With no working hub it fails, naming the schema.
- The second: a record at schema 2, holding every event from before the promotion, is kept under `~/.deepbuild`
  beside the restored one (at the base implementation's restore, `replaced-record/`; any folder there counts).

The module hook notes each load of the record it moves in `<sandbox>/schema-two-loads.jsonl`; with none, the plant didn't take and the tests read `BLOCKED`, never PASS.

## How to run

With the official Node 24.22 first on `PATH`, from the checkout's root, after `npm ci`,
`npm run build --workspaces --if-present` and `cargo build --locked -p deep-hook`:

```sh
node scripts/throttle.mjs test -- node --test --test-concurrency=1 tests/acceptance/4586/killed.test.mjs tests/acceptance/4586/schema.test.mjs
```

Each file is one scene of several minutes (`lane.json`: alone, both slow). #1334's load rule doesn't apply: no
judgement here needs a hook deep-hook spooled.

## Twins

`twins.json`; each is a whole copy of the base `packages/hub/src/promote.ts` with its fault marked `/* TWIN <name>: … */`.

| Twin | The fault | Tags | Fails at |
|---|---|---|---|
| `as-coded` | the base's order: `current` switched before the health check judges, no copy of the record | both | killed: "current still names c2, a build no health check judged"; schema: "no working hub after the rollback: ~/.deepbuild/ledger.db is at schema 2" and "nothing put the record back" |
| `restore-keeps-nothing` | the base plus a copy through `record.backup` before the switch, put back over the record the planted build wrote on rollback, which is kept nowhere | `#4586.71891587` | schema, second test: "isn't kept under ~/.deepbuild beside the restored record" (the first test passes on it) |

At this base `as-coded` is the base program itself, so the base run is its run. A twin: in a scratch copy of the built
checkout, `cp -R tests/acceptance/4586/twins/<name>/packages/. packages/`, `npm run build --workspace @deepbuild/hub`,
then the test file its tag names. Runs: `BASE-FAILURE.txt`.
