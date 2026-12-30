# Acceptance tests for #6505: a wrong program that changes no file a package build reads gets the change's build

Drafted blind from issue #6505, AGENTS.md, the two design sections the issue links (`docs/parallel-proof.md` section 5
and "Wrong programs" in `docs/technical-design.md`) and the base commit `4077ca4f52`, which has no implementation of the
issue. The code read there is `scripts/proof.mjs`, `scripts/proof-runs.mjs`, parts of `scripts/proof-change.mjs` and
`scripts/lanes.mjs`, and the suites of #6499 and #6460. The job ran none of these tests: what is said below of the base
commit and of the twins is read from the code.

## Surface

`fixture.test.mjs` runs `node scripts/proof.mjs before` twice on one fixture, as #6499's suite does: once in temporary
copies, with this checkout's script on another repository, and once in a bay pair, with a copy of this checkout's
`scripts/` in the fixture repository under a HOME of its own. It reads the lane's state lines, its `REPORT` files and a
log the fixture's test file writes outside every copy.

The fixture is an npm workspace of two packages, `a` and `b`. Each package's `build` runs `tools/build.mjs`, which
imports `tools/banner.mjs` and reads only its package's own files by paths written in it; `b`'s build then runs
`tools/label.mjs`, which reads `tools/unit.txt` by a path it computes from `b`'s `package.json`, so the lane cannot
resolve it. Each package's `tsconfig.json` extends `tsconfig.base.json`, which no script names. `notes/limit.mjs` is read
by the tests only. Each build writes a random stamp into its package's `dist`, so the record that its build ran is that
stamp: the fixture's test file, as it loads on each side, logs the stamp of every package and which wrong program's line
it finds in the tree. A package was built for a wrong program when the stamp read there differs from the change's.

The six wrong programs, in the order the fixture's `twins.json` lists them, edit `packages/a/src/index.mjs`,
`notes/limit.mjs`, `tools/build.mjs`, `tools/banner.mjs`, `tsconfig.base.json` and `tools/unit.txt`. Each fixture test
names one of them and passes on the fixture's merge base, so the lane builds each.

`tree.test.mjs` reads this checkout's own tree. It works out, apart from the lane, the files outside `packages/` that a
package's `build` script names (each word of it as a path from the package's folder), that a script it runs imports
(static relative `import` and `export … from`, followed through), and that a package's `tsconfig.json` extends (followed
through). It takes every folder `tests/acceptance/*/twins/*`, its files and the paths its `lines.json` edits, and asks
`twinScope(root, paths)`, exported from `scripts/proof-runs.mjs`, for each wrong program that edits one of those files:
`null` (every workspace) or a list of packages is a build, an empty list none. At the base commit #2696's wrong programs
and those of its redraft edit `scripts/built-escapes.mjs`.

## Criteria

| ID | Test | What it reads | Wrong program | On the base commit |
|---|---|---|---|---|
| `#6505.923b2b5b` | `fixture.test.mjs`, first | the packages built for `limit-raised`: none | the merge base | fails: `a` and `b` are built, as `twinScope` returns `null` for a path outside `packages/` |
| `#6505.0c5dde12` | `fixture.test.mjs`, second | the packages not built for `footer-says-stop`, `banner-says-stop` and `target-is-es5`: none, by file | the twin `skips-build-outside-packages` | passes |
| `#6505.e782e8e3` | `fixture.test.mjs`, third | the packages not built for `unit-is-euros`: none | the twin `skips-build-outside-packages` | passes |
| `#6505.02dbb039` | `fixture.test.mjs`, fourth | the result of the test of `a` on `total-ignores-count`, then on `limit-raised`: fail, then pass | the twin `keeps-first-wrong-build` | passes |
| `#6505.8cf00661` | `fixture.test.mjs`, fifth | all six state lines, each `PASS … failed on <its wrong program> at its assertion` | the twin `skips-build-outside-packages` | passes |
| `#6505.732231c0` | `tree.test.mjs` | the wrong programs of the tree that edit such a file and are given no build: none | the twin `scope-empty-outside-packages` | fails outside its assertion: `twinScope` is not exported, so the call throws a TypeError |

The expected state lines are written out from the base commit's code, which builds every workspace for each wrong
program. Under `skips-build-outside-packages` the tests that read `footer`, `banner` and `unit` pass on their wrong
programs and their lines turn to `FAIL`.

## The twins

Each edits `scripts/proof-runs.mjs` at one line. A twin whose line the change rewrites reads `BLOCKED` and needs a blind
redraft.

- `skips-build-outside-packages`: `const scope = output && !spoiled && twinScope(root, [...overlay.keys()]);` in the loop
  of `prepareRuns` over the wrong programs, which then gives the empty scope, no package build, to every wrong program
  with no file under `packages/`, whatever its builds read. It relies on an empty scope building nothing and laying the
  change's build, as `buildScope` and `build` do at the base commit. It goes stale if the change passes `twinScope` other
  arguments there or renames `output`, `spoiled` or `overlay`.
- `scope-empty-outside-packages`: `export function twinScope(root, paths) {`, which then returns the empty scope for
  every such wrong program. At the base commit the line reads `function twinScope(root, paths) {`, so the twin applies
  only where the change exports `twinScope` with these parameters; it is stale otherwise. This is the surface the drafter
  chose for the repository's own tree, where running the lane on each wrong program is out of reach; the issue names no
  surface for it.
- `keeps-first-wrong-build`: `if (refused) {` in the same loop, the twin of the same name in #6499's suite. Before the
  tests run, it puts back the build an earlier wrong program left of each package outside this one's scope. It goes stale
  if the change reshapes that loop or renames `directory`, `failed`, `refused` or `overlay`.

## Running it

`node --test tests/acceptance/6505/fixture.test.mjs tests/acceptance/6505/tree.test.mjs`, with the repository's packages
installed, on macOS or Linux with Node 24. It needs no network, GPU, hub or cargo build. Its `lane.json` runs it alone,
since its two lane runs build with npm on the machine's cores; `tree.test.mjs` only reads files. No file is timed or
slow; the time it takes is not measured yet. Each run's temporary folder is removed.

## Not proven here

- Seconds saved, which the issue makes a reading.
- That a lane which tells a twin's packages it cannot follow builds every workspace for any other reason than the
  fixture's `tools/label.mjs`: the fixture takes "a build script the lane cannot follow may read" to cover the files in
  that script's own folder, `tools/`, and not `notes/`. A lane that builds for every file outside the packages once any
  build script is past following fails the first criterion here.
- One twin for each of the three kinds of the second criterion: its one twin skips all three; the test names each file
  left unbuilt, so a lane that skips one fails it as well.
- A wrong program that edits a package file and a file outside the packages together, or a build script so that it reads
  a new file.
- On the repository's own tree, files a build reads by a path written in a script, or that a script past following may
  read: the criterion names only files a build script names, imports or extends.
- That the change's own build and the merge base's build every workspace, Rust builds, and which tests run on each wrong
  program: no criterion here reads them.
