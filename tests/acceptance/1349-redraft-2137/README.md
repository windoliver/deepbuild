# Blind redraft of #1349's wrong-program tests, for #2137

Redrafted blind at `91f756592` from issue #1349's body, the design (How it installs: the app's runtime folder and
`scripts/app-runtime.mjs`), the base's files, `tests/acceptance/1349/` (its README and helpers) and the surface the
owner approved on 2026-12-01. No branch, pull request or worktree working on #2137 or #1349 was read.

## Why a redraft

`tests/acceptance/1349/plants.test.ts` selects the planted hubs `closes-on-return` and `installs-other-agent` by
setting `DEEP_HUB_PLANT` in a world whose runtime folder is built from the release's archives. The approved surface
takes that away: in a runtime built from the release, `DEEP_HUB_PLANT` selects nothing. A planted hub is reached only
through a planted build:

```sh
node scripts/app-runtime.mjs --out <dir> --plant hub:<name>
```

which lays out the folder `node scripts/app-runtime.mjs --out <dir>` lays out from this checkout as it is built (no
`--archives`), with the hub plant `<name>` (a `DEEP_HUB_PLANT` value in `packages/hub/src/plant.ts`) built into its hub.
`--plant system-git` is unchanged; it is redrafted here too because this file replaces the whole of the original.

## Criterion to tests

Each title starts `AC<n> #1349.<8 hex>`, the original suite's IDs (`../1349/helpers.ts`, `ID`). Each test runs a planted
wrong program and expects the criterion's own judge, imported unchanged from `../1349/helpers.ts`, to fail on it, naming
what the criterion says.

| AC | ID | Test (`plants.test.ts`) | Wrong program, and how it is selected | Its failure names |
| --- | --- | --- | --- | --- |
| AC2 | `#1349.30081c64` | a runtime folder with no shipped git, `node scripts/app-runtime.mjs --out <dir> --plant system-git`, fails at its first git call, naming the call | the runtime built with `--plant system-git` | `git <subcommand>` of the first call the refusing `git` logged, in what DeepBuild showed |
| AC6 | `#1349.aa369523` | a hub built with `node scripts/app-runtime.mjs --out <dir> --plant hub:closes-on-return`, which closes the sign-in row when the agent's page comes back, fails, naming the check | the runtime built with `--plant hub:closes-on-return` | `ask:<id>`, `claude auth status`, `not signed in` |
| AC8 | `#1349.8524225c` | a setup built with `node scripts/app-runtime.mjs --out <dir> --plant hub:installs-other-agent`, which installs another agent, fails, naming both | the runtime built with `--plant hub:installs-other-agent` | `Claude Code` and `Codex` |

No world here sets `DEEP_HUB_PLANT`: each opens `../1349`'s `openWorld` with no plant, whose environment strips every
`DEEP_*` variable of the test process, and starts the replica's plain `deep-drive` (not its `env-plants` build). The
plant reaches the hub only because Set up installs the planted runtime folder.

## Helpers

- From `../1349/helpers.ts`, unchanged: the IDs and criteria, `PLANT`'s names, the fixture machine (`openWorld`,
  `closeWorlds`), the replica (`firstLaunch`, `pressSetUp`), the hub's socket (`hubAnswers`, `events`, `send`,
  `pressSignIn`, `approve`), the stand-ins (`signIn`, `refusedCalls`, `agentCalls`, `TRIP`, `tripAnswer`) and the judges
  (`closedEarly`, `installOnScreen`, `installEventFailures`, `mustName`).
- `helpers.ts` here: `plantedRuntime(plant)`, which runs `node scripts/app-runtime.mjs --out <dir> --plant <plant>`
  without `--archives`, once per commit into `target/da1349-redraft-2137/<commit>/runtime-<plant>`; and
  `gitSubcommand`, the original's subcommand reader. `../1349`'s `runtime()` isn't used: it builds from the release's
  archives.

## BLOCKED, never a pass

- Not on macOS: the runtime folder and the replica are macOS's only.
- No `scripts/app-runtime.mjs`, or the planted build exits non-zero or leaves no `bin/deep`: BLOCKED, naming the command
  and its output. An unknown hub plant name fails the build, so it reads BLOCKED, never a pass.
- AC6: the planted world never reaches the box after Set up, or raises no sign-in task. AC8: no hub answers after Set
  up. `deep-drive`'s build or launch failing is BLOCKED by `../1349`'s helpers.

## How to run

macOS, Node 24.22 or newer, cargo on `PATH`, outside the Bash tool's sandbox, the checkout committed and built:

```sh
npm ci && npm run build --workspaces
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -p deep-replica --bin deep-drive
node node_modules/vitest/vitest.mjs run --root tests/acceptance/1349-redraft-2137 --no-file-parallelism --testTimeout=600000 --hookTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1349-redraft-2137/tsconfig.json
```

The first run builds three runtime folders (git compiled once into `target/app-git/`, Node fetched), so it is slow;
later runs on the same commit reuse them. Worlds live under `/tmp/da1349-*` as in `../1349`. `lane.json` runs the folder
alone and lists `plants.test.ts` as slow.
