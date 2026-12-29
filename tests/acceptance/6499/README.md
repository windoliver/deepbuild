# Acceptance tests for #6499: a proof builds only the packages a wrong program changes, and those that depend on them

Drafted blind from issue #6499, AGENTS.md, the two design sections the issue links and the base commit `1149c54c6b`,
which has no implementation of the issue. The job ran none of these tests: what is said below of the base commit and of
the twins is read from the code.

## Surface

The suite runs `node scripts/proof.mjs before` twice on one fixture and reads its state lines, its `REPORT` files and a
log the fixture's builds write outside every copy. One run uses temporary copies: this checkout's script on another
repository. The other uses a bay pair: the fixture repository holds a copy of this checkout's `scripts/`, under a HOME
of its own, so its bays and its throttle table are never the machine's. Every test reads both runs.

The fixture is an npm workspace of three packages. `b` depends on `a`, and its build puts `a`'s built file into its own,
so `b` carries a wrong `a` only when it is built after `a`. `c` depends on neither and bundles a shared file outside the
packages, `tools/a/unit.mjs`. That path's second folder is named as a package is, so a lane that reads only that part of
a path takes it for package `a`. Each build records its package and the lines of every file a wrong program edits, which
tells the wrong program it ran for. The five wrong programs edit, in this order, `a`, `c`, the shared file, `a`'s
`package.json` and the lock.

## Criteria

| ID | What its test in `scope.test.mjs` reads | Wrong program | On the base commit |
|---|---|---|---|
| `#6499.8f8e6727` | the builds logged for the wrong program that edits `a`: `a`, then `b` | the merge base | fails: `c` is built too |
| `#6499.aa8b1739` | the state line of the test that reads `b` | the twin `without-dependents` | passes |
| `#6499.828ac9d2` | the results of the tests that read `a` and `b`, on the first and the second wrong program, in both places | the twin `keeps-first-wrong-build` | passes |
| `#6499.cfe01ad0` | the packages not built for each of the last three wrong programs: none | the twin `scopes-every-wrong-program` | passes |
| `#6499.8cf00661` | all seven state lines, six `PASS` and one `FAIL` | the twin `without-dependents` | passes |

The expected state lines are written out from the base commit's code, which builds every workspace. The `FAIL` line is of
a test that reads `b` and names only the wrong program that edits `c`: it turns to `PASS` if the build of the wrong `a`
is still there.

## The twins

Each edits `scripts/proof-runs.mjs` at one line of the base commit. A twin whose line the change rewrites reads `BLOCKED`
and needs a blind redraft.

- `without-dependents`: `for (let grew = true; grew;) {` in `mutantScope`, which then adds no dependent. The issue keeps
  `mutantScope`, so it is the least likely to go stale. It proves its criteria only if the lane takes its scope there.
- `keeps-first-wrong-build`: `if (refused) {` in the loop of `prepareRuns` over the wrong programs. Before the tests run,
  it puts back the build an earlier wrong program left of each package outside this one's scope. It may need a redraft
  if the change reshapes that loop or renames `directory`, `failed`, `refused` or `overlay`.
- `scopes-every-wrong-program`: `if (!workspaces(directory)) return null;` in `build()`, which then builds only the scope
  of whatever files differ from the change. It may need a redraft if the change rewrites `build()`'s first line, or if
  the build of every workspace for a wrong program no longer goes through `build()`.

## Running it

`node --test tests/acceptance/6499/scope.test.mjs`, with the repository's packages installed, on macOS or Linux with
Node 24. It needs no network, GPU, hub or cargo build. Its `lane.json` runs it alone, since its two lane runs build with
npm on the machine's cores. No file is timed or slow; the time it takes is not measured yet. Each run's temporary folder
is removed.

## Not proven here

- Packages that depend on one another through more than one step, or in a cycle.
- What a second proof in the same bays reads, and a build laid back from the bays' cache.
- An edit of `npm-shrinkwrap.json`, and a wrong program that edits a package and a file outside the packages together.
- That the change's own build and the merge base's build every workspace: no criterion says it.
- Seconds saved, which the issue makes a reading.
