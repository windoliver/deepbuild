# Acceptance test for #6508: the before lane builds #6499's fixture through `scripts/build-packages.mjs`, with the same state lines

Drafted blind, as redraft b of one criterion, from issue #6508, AGENTS.md, the design sections the issue links
(`docs/parallel-proof.md` section 5 and "Wrong programs" in `docs/technical-design.md`) and the base commit
`e3f262d5db`, which holds the issue's implementation. The code read there is `scripts/build-packages.mjs`, `build()`
and its callers in `scripts/proof-runs.mjs`, `Pair.run` in `scripts/bays.mjs`, `scripts/twins-lint.mjs` and #6499's
suite, whose fixture this test runs through its exported `beforeLaneIn`. The job ran none of it: what is said below of
the base commit and of the twin is read from the code.

## Surface

`builds.test.mjs` runs `node scripts/proof.mjs before` on #6499's fixture, in temporary copies and in a bay pair, as
#6499's helpers do, and reads two things: the state lines the lane prints, and a log of every package build of the
fixture. The log is written by `records-builds.mjs`, which the test hands to every node process under the lane through
`NODE_OPTIONS=--import=<it>`. In a process that runs `scripts/build-packages.mjs` it marks the environment that
process's children inherit; in a process that runs the fixture's `tools/build.mjs`, which every package's `build`
script runs, it logs the package's folder and whether that mark reached it. The fixture, its tests and its wrong
programs are #6499's, unchanged.

## Criterion

| ID | Surface | Expected value | Wrong program | On the base commit |
|---|---|---|---|---|
| `#6508.d8f727b8` | the lane's state lines, and what each logged package build ran under, in both places | the seven state lines #6499's `FIXTURE_TESTS` write out, six `PASS` and one `FAIL`, in that order; and every package build under `build-packages.mjs`, at least one build logged | the twin `builds-one-after-another` | passes |

"As it did before this change" is read as #6499's expected lines: they are written from a lane that built every
workspace with npm one package after another, and a build whose output is the same gives the same lines.

## The twin

`builds-one-after-another` edits `scripts/proof-runs.mjs` at the one line of `build()` that spawns
`scripts/build-packages.mjs`, and spawns instead `npm run build --if-present` with `--workspaces`, or with one
`--workspace=<folder>` for each folder of a scope, in the scope's order: npm builds them one after another. Each build's
output is the same, so the state lines still match, and the test fails at its second assertion, since no build of the
fixture runs under `build-packages.mjs`. It needs a redraft if that line changes.

## Running it

`node --test tests/acceptance/6508-redraft-b/builds.test.mjs`, with the repository's packages installed, on macOS or
Linux with Node 24. It needs no network, GPU, hub or cargo build. Its `lane.json` runs it alone, since its two lane
runs build with npm on the machine's cores, and lists it as slow: it runs the before lane twice, as #6499's suite does.
Each run's temporary folder is removed.

## Not proven here

- That packages build at the same time, how many at once, and in what order: the issue's other criteria test that on a
  fixture of their own. A lane that runs `build-packages.mjs` once for each package, one after another, passes this test.
- That each package's `dist` holds the same bytes as a serial build gives.
- Seconds saved, which the issue makes a reading.
