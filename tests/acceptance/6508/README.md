# Acceptance tests for #6508: the package build runs packages at the same time, in dependency order

Drafted blind from issue #6508, AGENTS.md, the design section the issue links (`docs/parallel-proof.md` section 5) and
the base commit `4077ca4f52`, which has no `scripts/build-packages.mjs`. The job ran none of these tests: what is said
below of the base commit and of the twins is read from the code.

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

| ID | Test, and what it reads | Wrong programs | On the base commit |
|---|---|---|---|
| `#6508.cdcb9798` | `builds.test.mjs`: every built package began and ended, and two of `alpha`, `beta`, `gamma` were under way at once; second test: `delta` began at or after `alpha` ended | the merge base; twins `one-at-a-time`, `ignores-dependencies` | both fail at their assertion: no build ran, the script does not exist |
| `#6508.8c126f50` | `builds.test.mjs`, held to two CPUs: every built package began and ended, and no more than two were under way at any moment | the merge base; twin `every-ready-at-once` | fails at its first assertion: no build ran |
| `#6508.2008b63c` | `builds.test.mjs`: the serial build succeeds, and the files under every package's `dist`, `notes` included, match the serial build's, each differing, missing or extra file named | the merge base; twins `cleans-every-dist`, `ignores-dependencies` | fails at the second assertion: every built file is missing |
| `#6508.27b11f37` | `builds.test.mjs`, with `alpha` failing: the exit is non-zero, standard error names `packages/alpha`, `delta` never began and has no `dist` | the merge base; twins `reports-success`, `builds-dependents-of-failure` | fails at its assertion: node's missing-module error names no package |
| `#6508.d8f727b8` | `lane.test.mjs`, in a temporary copy and a bay: the seven state lines #6499's suite expects, every fixture build ran under `scripts/build-packages.mjs`, and one run of it built more than one package | the merge base | fails at its second assertion: the lane builds with npm, so no build has a builder |
| `#6508.8ff4fc7a` | `repository.test.mjs`: the serial build succeeds, and the script's files under every `packages/*/dist` match it, each differing, missing or extra file named | the merge base; twin `alters-one-file` | fails at the second assertion: every built file is missing |

## The twins

Each is a whole `scripts/build-packages.mjs` that builds as the issue says but for one thing: each package's
`npm run build --if-present` in its folder, started once every workspace package it names is built, at most
`availableParallelism()` at once, its failures named on standard error by folder with their first line.

- `one-at-a-time`: at most one build at once.
- `ignores-dependencies`: reads no dependency, so `delta` starts beside `alpha` and bundles no `alpha`.
- `every-ready-at-once`: no bound on builds at once.
- `cleans-every-dist`: removes every package's `dist` first, `notes`' included.
- `reports-success`: exits 0 whatever failed.
- `builds-dependents-of-failure`: takes a failed package for built, so `delta` starts.
- `alters-one-file`: appends a newline to the first file, by path, of the first built package's `dist`.

The before lane builds a twin only while a test that names it is not proven by the merge base (#6460). Every test here
fails on the merge base at its assertion, so the lane is expected to build none of them. If the lane builds a twin's
copy with the copy's own `scripts/build-packages.mjs`, `ignores-dependencies` may fail that build on this repository,
where `record` and `pi` read other packages' built output, and so prove nothing.

## Running it

`node --test tests/acceptance/6508/`, with the repository's packages installed, on Linux with `taskset` and Node 24.
On macOS the run held to two CPUs fails: there is no `taskset`. `builds.test.mjs` needs at least two CPUs and no
network. `lane.test.mjs` needs what #6499's suite needs. `repository.test.mjs` needs what the repository's own package
build needs, cargo included for the supervisor helper, and rewrites the checkout's `packages/*/dist`. Its `lane.json`
runs the suite alone; no file is timed, and `lane.test.mjs` and `repository.test.mjs` are slow. Each temporary folder is
removed.

## Not proven here

- That with no arguments only the folders the root's `workspaces` names are built, and that given folders only those
  are built: no criterion reads it, though #6499's fixture builds a scope through the lane.
- A package's `prebuild` and `postbuild` scripts, and the environment npm gives a build.
- That the root `build` script uses the new script, and that the first error line of a failed build is quoted.
- That the lane, as against a person, runs the script as `node <checkout>/scripts/build-packages.mjs`: a lane that
  imports it into its own process reads as building without it.
- Seconds saved, which the issue makes a reading.
