# Acceptance tests for #2315: revoking trust in a project through the hub (AC2's revoke path, AC5), blind redraft b

Drafted blind from these sources only, by a job that saw no implementation of #2315, no other branch and no open PR:

- issue #2315, as saved verbatim for this job: its Scope, its criteria, its Proof
- `node scripts/design-section.mjs --issue 2315 --all`: First-party extensions that ship on by default; Extension API
  (TypeScript, in-process)
- `docs/technical-design.md`, "How we know version 0 works" (Dogfooding, Wrong programs, "Failing on an assertion",
  Criteria to tests), and `AGENTS.md`
- the base commit `718f15db6`, which has no implementation of these criteria

At the base I read, to learn the surfaces: `packages/record/src/trust.ts`, `packages/extension-host/src/{host,lifecycle,
host-api,trust}.ts`, `packages/hub/src/{core,trusted-actions,server,hub-control,workspaces,paths,wire}.ts`, and the
suites `tests/acceptance/2315/` (its earlier AC1 draft, and in history its AC2 drafts that were left out because they
named surfaces no hub had), `1832/` (the line form of a twin) and `25/` (`twins.json`). Nothing here is imported from
another suite; the fixtures and helpers are this folder's own.

## How to run

On macOS with Node 24 first on `PATH`, from the repo root:

```sh
npm ci && npm run build --workspaces
cargo build -p deep-hook
node node_modules/vitest/vitest.mjs run --root tests/acceptance/2315-redraft-trust-b --no-file-parallelism --reporter=verbose
```

The folder runs alone (`lane.json`): each file starts its own dev hub, whose leases pick the ports of the stacks it
starts. Each test has 900 s (`vi.setConfig`). With `--root`, Vitest writes `node_modules/.vite/` here; delete it
before committing.

## Surfaces

- **The project's environment@1 provider.** `fixtures/recorder` is `tests/env-recorder@1.0.0`: it registers the
  environment `local` through `deep.registerEnvironment`, declares `replaces: ["deepbuild/env-local"]`, and its fill is
  env-local's own `envLocal({ host })` on a supervisor of its own, so it passes environment@1's kit. Each call the host
  makes of it is written as a JSON line to a log nothing else writes: `up` with its checkout and handle, `down` with
  the handle.
- **Installed for a project.** The hub's own `extension.install` takes no project at the base, so the package is
  installed with `project` through the extension host's public entry (`openExtensionHost`, `install`, `check`) on the
  dev hub's folder and ledger before the hub starts, with the project trusted on that ledger by project trust's own
  `answer` as the app writer. The hub is handed DeepBuild's release listing the package (`DEEP_HUB_TEST_RELEASE`), so
  the package is hub-bound and its install kit runs; the hub loads it at its start.
- **An active handle.** `deep env up --root <hub> --json` in the project's folder, whose `.deepbuild/done.yaml` starts
  `fixtures/server.mjs` on the leased port `web`. The server writes `.pids/server.<pid>` where it started, so a test
  counts stacks without asking the hub.
- **Revoking trust through the hub (a choice these tests make).** Neither the issue nor the design names the surface,
  and the base has none: project trust's `answer(…, false)` exists, but nothing in the hub reaches it. The tests call
  **`project.trust`** on the hub's socket **as the cli role** with `{ folder, trusted: false }`, and expect a result,
  not an error. The cli role is how a person acts through the hub from their own terminal on the trusted path, once the
  OS confirms them (`trusted-actions.ts`'s `trusted`, as `extension.install` and `extension.restart` do); the app role
  counts only with a paired device's signature, which a test can't give. The OS confirmation is stood in for by
  `DEEP_HUB_TEST_CONFIRM`.
- **Unloaded.** `extension.restart` on the hub's socket (#2402, cli role) answers `not_found` for an extension that is
  not loaded. The tests read unloading through it.

## Criteria to tests

| Criterion | Test (file › title) | Wrong program (twin) |
| --- | --- | --- |
| `#2315.7023c897`, the revoking-trust path | `revoke.test.ts` › #2315.7023c897 revoking trust in the project through the hub stops the active stack of its environment@1 provider once, and the next deep env up refuses naming the provider instead of falling back to env-local | `down-never-asks-provider`: in `packages/extension-host/src/host.ts`, a running environment's `down` resolves without asking the provider's `env.down`, so the handle is never stopped |
| `#2315.ffc03276` | `unload.test.ts` › #2315.ffc03276 a person revokes trust in a project through the hub, and the extension loaded for that project unloads with its active handle stopped once, and stays unloaded when the hub starts again | `revoke-recorded-as-trusted`: in `packages/record/src/trust.ts`, an answer of not trusted is recorded and held as trusted |

`revoke.test.ts` asserts: `deep env up` comes up through the project's provider (one `up` for the project, one stack);
`project.trust` with `trusted: false` answers a result; within 120 s the provider's `down` ran once for that handle and
the stack's process is gone; the next `deep env up` exits non-zero, isn't `ready`, names `tests/env-recorder`, starts no
stack (no new server PID file, so env-local didn't start one) and asks the provider for no `up`; still one `down` in all.

`unload.test.ts` asserts: the same stack and revoke, the handle's `down` once and its process gone; then
`extension.restart` answers `not_found`; and after the hub stops and starts again on the same folder, it still answers
`not_found`, so the revoke held; still one `down` in all.

"Stops its active handle" is read as the provider's own `down` running for the handle its `up` returned, and that
stack's process no longer running. "Never silently falling back to env-local" is read as the refused `deep env up`
starting no stack in the folder.

## Wrong programs

- **The merge base** fails both tests at their first assertion: its `deep env up` runs env-local directly, so the
  installed provider is never asked for a stack.
- **`down-never-asks-provider`** fails `revoke.test.ts` at the assertion that the provider's `down` ran once: every way
  a running environment is stopped goes through the `down` the host hands with it, and this one never reaches the
  provider.
- **`revoke-recorded-as-trusted`** fails `unload.test.ts`: a revoke that doesn't take leaves the project trusted, so the
  extension stays loaded (or loads again when the hub starts again), and `extension.restart` answers a result instead
  of `not_found`.

Both twins are line twins (`tests/acceptance/1832/README.md`), registered in `twins.json`. Their `find` lines are base
lines the implementation has no reason to change; if it does, the before lane says BLOCKED for the twin, naming the file.
Each twin's wrong code compiles under its package's `tsconfig.json`.

## Not run here

This job ran no test: test runs go through the Mac run coordinator. It ran `tsc` on this folder, the comment and wait
ratchets, `twins-lint.mjs --listed` and `repo-rules.mjs`.
