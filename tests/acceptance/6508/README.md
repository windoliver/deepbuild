# Acceptance tests for #6508: the package build runs packages at the same time, in dependency order

Drafted blind from issue #6508, AGENTS.md, the design section the issue links (`docs/parallel-proof.md` section 5) and
the base commit `4077ca4f52`, which has no `scripts/build-packages.mjs`. The job ran none of these tests: what is said
below of the base commit is read from the code.

## Surface

`node <checkout>/scripts/build-packages.mjs`, run in a workspace's root, as the issue's Scope names it, and the before
lane, `node scripts/proof.mjs before`, through #6499's suite helpers.

The fixture of `builds.test.mjs` is an npm workspace made in a temporary folder: `alpha` (900 ms), `beta` and `gamma`
(600 ms each) depend on nothing; `delta` (300 ms) depends on `alpha` and puts `alpha`'s built file into its own, or a
line saying it was missing; `notes` has no `build` script and a `dist/notes.txt` of its own. Every build appends when
it began and ended to a log outside the workspace. One run has `alpha`'s build fail with `alpha: the source does not
compile`. The run held to two CPUs uses `taskset -c` on the first two CPUs of the test's own `Cpus_allowed_list`.

`lane.test.mjs` runs #6499's fixture in both its places with `NODE_OPTIONS` given an `--import` of a recorder: a process
whose script is `scripts/build-packages.mjs` puts its pid in its environment, and each build of a fixture package
(`tools/build.mjs`) logs its package and that pid, or none.

`repository.test.mjs` builds every package of the checkout it runs in twice, in place: `npm run build --workspaces
--if-present`, then `scripts/build-packages.mjs`, each after removing every `packages/*/dist`, and compares the SHA-256 of
every file under those folders. It puts back the `dist` folders it found when it ends.

## Criteria

| ID | Test, and what it reads | Wrong program | On the base commit `7195dd22ce` |
|---|---|---|---|
| `#6508.cdcb9798` | `builds.test.mjs`: every built package began and ended, and two of `alpha`, `beta`, `gamma` were under way at once; second test: `delta` began at or after `alpha` ended | `one-at-a-time`, `dependent-starts-early` | both pass, by reading: the script starts up to the CPU count of packages whose dependencies are built |
| `#6508.8c126f50` | `builds.test.mjs`, held to two CPUs: every built package began and ended, and no more than two were under way at any moment | `no-cpu-limit` | passes, by reading: no more start than `availableParallelism()` |
| `#6508.2008b63c` | `builds.test.mjs`: the serial build succeeds, and the files under every package's `dist`, `notes` included, match the serial build's, each differing, missing or extra file named | `cleans-unbuilt-dist`, `reads-no-dependencies` | passes, by reading: each package runs its own `build` with `--if-present`, `delta` after `alpha` |
| `#6508.27b11f37` | `builds.test.mjs`, with `alpha` failing: the exit is non-zero, standard error names `packages/alpha`, `delta` never began and has no `dist` | `failure-exits-zero`, `builds-dependent-of-failed` | passes, by reading: nothing starts after a failure, which exits 1 naming the folder |
| `#6508.d8f727b8` | `lane.test.mjs`, in a temporary copy and a bay: the seven state lines #6499's suite expects, every fixture build ran under `scripts/build-packages.mjs`, and one run of it built more than one package | `lane-builds-serially` | passes, by reading: `build()` in `scripts/proof-runs.mjs` runs the script |
| `#6508.8ff4fc7a` | `repository.test.mjs`: the serial build succeeds, and the script's files under every `packages/*/dist` match it, each differing, missing or extra file named | `one-file-differs` | passes, by reading, if each package's build gives the same bytes in dependency order as alphabetically |

## Twins

Drafted blind at the base commit `7195dd22ce`, which has `scripts/build-packages.mjs`. Each twin is kept as lines in its
`lines.json` (`tests/acceptance/1832/README.md`, The line form) and named under its criterion in `twins.json`:

- `one-at-a-time` (`#6508.cdcb9798`): the limit is one build, so no two of `alpha`, `beta`, `gamma` overlap.
- `dependent-starts-early` (`#6508.cdcb9798`): a package starts once each dependency has begun, so `delta` begins
  before `alpha` ended.
- `no-cpu-limit` (`#6508.8c126f50`): every ready package starts at once, so three build at once on two CPUs.
- `cleans-unbuilt-dist` (`#6508.2008b63c`): each package's `dist` is removed before its build, so
  `packages/notes/dist/notes.txt` is missing.
- `reads-no-dependencies` (`#6508.2008b63c`): a package's `dependencies` are not read, so `delta` builds beside
  `alpha` and `packages/delta/dist/index.txt` differs.
- `failure-exits-zero` (`#6508.27b11f37`): a failed build exits 0.
- `builds-dependent-of-failed` (`#6508.27b11f37`): packages still start after a failure, and a dependency that failed
  counts as ended, so `delta` builds.
- `lane-builds-serially` (`#6508.d8f727b8`): `build()` in `scripts/proof-runs.mjs` runs `npm run build --if-present`
  with `--workspaces` or a `--workspace` per folder, so no fixture build runs under the script.
- `one-file-differs` (`#6508.8ff4fc7a`): a line end is appended to `packages/contracts/dist/index.js` after its build.

The job ran none of them: that each test fails on its twins at its assertion is read from the code.

## Running it

`node --test tests/acceptance/6508/`, with the repository's packages installed, on Linux with `taskset` and Node 24.
On macOS the run held to two CPUs fails: there is no `taskset`. `builds.test.mjs` needs at least two CPUs and no
network. `lane.test.mjs` needs what #6499's suite needs. `repository.test.mjs` needs what the repository's own package
build needs, cargo included for the supervisor helper, and rewrites the checkout's `packages/*/dist` and puts back what it found there when it ends. Its `lane.json`
runs the suite alone; no file is timed, and `lane.test.mjs` and `repository.test.mjs` are slow. Each temporary folder is
removed.

## Not proven here

- That with no arguments only the folders the root's `workspaces` names are built, and that given folders only those
  are built: no criterion reads it, though #6499's fixture builds a scope through the lane.
- A package's `prebuild` and `postbuild` scripts, and the environment npm gives a build.
- That the root `build` script uses the new script, and that the first error line of a failed build is quoted.
- That the lane, as against a person, runs the script as `node <checkout>/scripts/build-packages.mjs`: a lane that
  imports it into its own process reads as building without it.
- That each test fails on its twins at its assertion: the drafting job ran none (Twins, above).
- Seconds saved, which the issue makes a reading.
