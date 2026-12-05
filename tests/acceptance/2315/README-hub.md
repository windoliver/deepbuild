# #2315: disable and revoke trust through the hub (AC2, AC4, AC5)

A blind draft of three of #2315's criteria, written from the issue, `docs/technical-design.md`, `AGENTS.md` and the
base commit `473da8cbd` only. No PR, branch, issue comment or other worktree was read. The implementing agent doesn't
edit these files (AGENTS.md, Proof). A dispute goes to this job's blind redraft.

| Criterion | Test (file › title starts) |
| --- | --- |
| `#2315.7023c897` | `hub-disable.test.ts` › disabling the loaded environment@1 provider through the hub stops its active stack once… |
| `#2315.7023c897` | `hub-trust.test.ts` › revoking trust through the hub in the project the loaded environment@1 provider came with… |
| `#2315.1e785b41` | `hub-disable.test.ts` › a person disables an installed extension through the hub… |
| `#2315.ffc03276` | `hub-trust.test.ts` › a person revokes trust in a project through the hub… |

## What was read

- Issue #2315: its Scope, its five criteria (only the three above are tested here) and its Proof.
- `docs/technical-design.md`: Extension API (TypeScript, in-process), Declared edges ("Removing or disabling a piece
  stops new calls first…"), First-party extensions that ship on by default, Threats (Untrusted repos).
- At the base, for the surfaces: `packages/hub/src/{server,hub-control,trusted-actions,environment-select,env,
  workspace-actions,core,paths}.ts`, `packages/extension-host/src/{host,host-api,packs-named,trust}.ts`,
  `packages/record/src/trust.ts`, and this folder's existing `helpers.ts`, `swap.test.ts`, fixtures and README.

## Surfaces under test

- **`deep env up --root <hub> --json`** in a worktree, as a person runs it, through this folder's `helpers.ts`
  (`envUp`). Its stack is `fixtures/server.mjs`, which writes `.pids/server.<pid>` where it starts.
- **The replacement environment@1 provider** `tests/env-recorder` (`fixtures/recorder`), which logs each `up` and
  `down` the host asks of it. Nothing else writes that log.
- **The hub's socket, as a person from their own terminal** (the `cli` role, the OS confirmation stood in for by
  `DEEP_HUB_TEST_CONFIRM`), with two methods the base lacks.

### Choices where the issue and design leave a name open

At the base the hub has no way for a person to disable an extension or revoke trust in a project. The host's
`disable(id)` and project trust's `answer(…, false)` exist, but nothing in the hub reaches them. These tests name:

1. **`extension.disable`**, `cli` role, params `{ id }`, beside `extension.install` and `extension.restart` (#2402),
   which take the same role and an `id`. It must answer with a `result`, not an `error`.
2. **`project.trust`**, `cli` role, params `{ folder, trusted: false }`. The `cli` role is chosen over `app` because
   the hub's trusted path counts a `cli` answer once the OS confirms you, while an `app` answer counts only with a
   paired device's signature, which a dev hub test can't give. The hub records it through project trust's `answer` on
   its `app` connection, as `workspace.new` does when it trusts a folder. It must answer with a `result`. The folder
   README.md's earlier draft named the same method for the `app` role; this draft names `cli` for the reason above.
3. **The refusal names the provider by its package ID**, `tests/env-recorder`, on `deep env up`'s stdout or stderr,
   with a non-zero exit and no `ready`. `local`, the environment's name, is env-local's too, so it wouldn't name the
   missing provider.

### Readings

- **"Stops its active handle … once"**: after the hub's reply, the provider's `down` runs for the handle its `up`
  returned, waited for as a write to its log (up to 120 s), that stack's process no longer runs, and the count of
  `down`s for that handle is 1, still 1 after later refused `deep env up` calls and after the hub stops.
- **"Never silently falling back to env-local"**: the refused `deep env up` starts no stack in its folder (no new
  server PID file, none running) and asks no `up` of the unloaded fill.
- **"Its loaded fills unload"** is read from behavior: a later `deep env up` reaches no `up` of the fill.
- **"Extensions loaded for that project"**: the provider is installed for a project, the worktree `deep env up` runs
  in, so the fill and the stack are in the same folder whatever the hub reads as a folder's project. The hub has no
  person's surface at the base to install a package for a project, and a project's packs otherwise load only when an
  agent session starts there. So `hub-person.ts` starts the dev hub once, stops it, then, on its stopped record
  (`<root>/ledger.db`) and home (`<root>`), trusts the project through `openTrust`'s `answer` on the `app` connection
  and installs the package with `project` through the host's public entry (`openExtensionHost`, `install`), as #67's
  and #331's suites use those entries. The hub then runs the package's kit and loads it at its next start. AC5's test
  also trusts a second project and revokes it first: the provider must stay loaded and its stack keep running.
- AC2's trust test runs its refused `deep env up` calls only in the project's own folder, since a project's
  package fills slots only in its own project (design: Declared edges; `host.ts`'s note on a project's kinds).

## How to run

On macOS, Node 24.22 first on `PATH`, from the repo root:

```sh
npm ci && npm run build --workspaces
cargo build -p deep-hook
node node_modules/vitest/vitest.mjs run --root tests/acceptance/2315 hub-disable hub-trust --no-file-parallelism --reporter=verbose
node node_modules/typescript/bin/tsc -p tests/acceptance/2315/tsconfig.json
```

Each test starts its own dev hub (two for the trust tests). Run the folder alone, as `README.md` says.

**Safety**: `helpers.ts` makes every folder under `/tmp/dh2315-*`, points `HOME` at a temp folder, drops the caller's
`CLAUDE_*` and `DEEP_*` variables, runs only dev hubs (`deep hub run --root`) and stops only the processes it started,
by PID. Every wait here is for an event (a reply on the socket, a write to the provider's log, a command's exit),
bounded and marked `// deadline:`.

## On the base

Expected: all four tests fail at the hub's reply to `extension.disable` or `project.trust`, an `error` for a method the
hub doesn't serve, after the stack came up through `tests/env-recorder`. Not run by this job: the suite needs
`npm ci`, the workspace builds and `deep-hook`, which run on the scheduled machine.
