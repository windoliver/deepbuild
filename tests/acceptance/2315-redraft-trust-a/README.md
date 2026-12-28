# Acceptance tests for #2315: revoking trust in a project unloads its environment@1 provider (blind redraft a)

A blind draft of two of #2315's criteria, written from the issue, the design and the base commit `718f15db6` (main)
only. It saw no implementation of #2315 and no other branch or PR. The implementing agent doesn't edit these files
(AGENTS.md, Proof). A dispute goes to this job's blind redraft (design: Dogfooding).

## Sources

- Issue #2315: Scope, criteria, Proof.
- `node scripts/design-section.mjs --issue 2315 --all`: First-party extensions that ship on by default; Extension API
  (TypeScript, in-process). `docs/technical-design.md`, How we know version 0 works. `AGENTS.md`.
- At the base, for the surfaces: `packages/hub/src/{core,trusted-actions,hub-control,server,workspace-actions,workspaces,confirm,paths}.ts`,
  `packages/extension-host/src/{host,host-api,lifecycle,routes,trust}.ts`, `packages/record/src/trust.ts`, the CLI's
  usage lines, and the suites `2315`, `2648`, `67`, `25` and `1832` for their conventions. Nothing is imported from them.

## How to run

From the repo root, with Node 24:

```sh
npm ci && npm run build --workspaces
cargo build -p deep-hook --locked
node node_modules/vitest/vitest.mjs run tests/acceptance/2315-redraft-trust-a/ --no-file-parallelism --reporter=verbose
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/2315-redraft-trust-a/tsconfig.json
```

`lane.json` runs the folder alone: each file starts a dev hub whose leases pick its stacks' ports. Every folder is
under `/tmp/dh2315a-*`, `HOME` is a temp folder, the caller's `CLAUDE_*` and `DEEP_*` variables are removed, and every
process stopped is one the suite started or one its server fixture wrote a PID file for, by PID.

## The surfaces

- **The project and its provider.** A git repo (the project) whose `.deepbuild/done.yaml` starts `fixtures/server.mjs`
  on the leased port `web`, and a worktree of it. The provider is `fixtures/recorder` (`tests/env-recorder@1.0.0`): it
  registers the environment `local` with `deep.registerEnvironment`, declares `replaces: ["deepbuild/env-local"]`,
  runs env-local's own fill underneath so it passes environment@1's kit, and writes each `up` and `down` the host asks
  of it to a log nothing else writes. It is installed as that project's extension through the extension host's public
  entry (`openExtensionHost`, `install` with `project`, `check`) on the dev hub's own folder and record before the hub
  starts, with the project trusted through project trust's `answer` on the app's connection. The hub runs with
  `DEEP_HUB_TEST_RELEASE` listing its digest, so it loads in the hub, which `host.environment(name)` needs, and loads
  it at its start. At the base nothing else installs a project's extension but a session's start in a project naming
  packs, which needs a whole agent session.
- **`deep env up`** (`--root <hub> --json`) in the project or its worktree, as a person runs it.
- **Revoking trust through the hub.** At the base the hub records a project's trust only as a yes (a new workspace);
  no surface takes it back. These tests name one, as the hub's other person-only acts are: **`project.trust`** on the
  hub's socket, as the cli role, with `{ folder, trusted: false }`. It counts once the OS confirms you, through the
  hub's confirmation, which `DEEP_HUB_TEST_CONFIRM` stands in for: here an executable stub that writes each prompt's
  words to a file and confirms. The reply is a result, not an error.
- **The refusal names the provider by its package ID**, `tests/env-recorder`, on `deep env up`'s stdout or stderr,
  with a non-zero exit and no `ready`. The environment's name `local` is env-local's too, so it names no provider.
- **Whether the provider is still loaded**: `extension.restart` on the socket (#2402), which at the base refuses with
  `not_found` an extension that isn't loaded.

Readings: "stops its active handle" means the provider's own `down` ran for the handle its `up` returned and that
stack's process no longer runs, waited for up to 120 s after the revoke. "Once" means one `down` per handle, counted
again after the later calls. "Never silently falling back to env-local" means the refused `deep env up` starts no
stack in the folder and asks the provider no `up`.

## Criteria to tests

| Criterion | Test (file › title) | Twin |
| --- | --- | --- |
| `#2315.7023c897`, revoking trust only | `revoke.test.ts` › #2315.7023c897 revoking trust in the project the loaded environment@1 provider came with stops its active handle once, and the next deep env up refuses naming the provider, starting no env-local stack | `project-handles-kept` |
| `#2315.ffc03276` | `project.test.ts` › #2315.ffc03276 a person revokes trust in a project through the hub, confirmed by the OS, and the extension loaded for that project unloads, each of its two active handles stopped once | `revoke-held-as-trusted` |

## Wrong programs

`twins.json` names one line twin per criterion, in the form `tests/acceptance/1832/README.md` defines.

- `project-handles-kept` (`packages/extension-host/src/lifecycle.ts`): an unload stops the active environment handles
  only of a package that came with no project. A revoke then unloads the provider and leaves its stack running, so
  `revoke.test.ts` fails at "the revoke stopped the provider's active handle".
- `revoke-held-as-trusted` (`packages/record/src/trust.ts`): your revoke is recorded, but the answer held in memory
  stays yes, so every reader of trust still reads the project as trusted and nothing it loaded unloads.
  `project.test.ts` fails at "the unload stopped active handle".

Both edit lines the base holds outside the wiring #2315 changes. If the change rewrites one of them the twin reads
BLOCKED, and goes to this job's redraft.

## What this suite does not prove

- Disabling the provider (the other half of `#2315.7023c897`) and `#2315.1e785b41`: another job's.
- A project's extension loaded by a session's start in a project naming packs.
- The app's route to the same revoke, which counts only with a paired device's signature.

## The base

Not run by this job. At the base `deep env up` runs env-local directly, so each test fails at its first assertion on
the provider's `up`; and `project.trust` is no method of the hub's socket.
