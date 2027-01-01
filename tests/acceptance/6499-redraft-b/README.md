# Blind redraft b of #6499's fifth criterion: every state line is the whole build's

Drafted blind from issue #6499, AGENTS.md, the two design sections the issue links (`docs/parallel-proof.md` section 5,
"A twin builds only the packages it changes", and "Wrong programs" in `docs/technical-design.md`) and the base commit
`9be67cf7e9ed707b2fd67b2a96d25c187f212410`, which holds the issue's implementation. The code read there is parts of
`scripts/proof-runs.mjs` (`mutantScope`, `twinScope`, `build`, `buildScope` and the twin loop of `prepareRuns`) and the
suite of #6505, whose fixture layout this one follows. The first draft and other redrafts were not read.

## Criterion

| ID | Test | Surface | Expected value | Wrong program |
|---|---|---|---|---|
| `#6499.8cf00661` | `state-lines.test.mjs` | the state lines `node scripts/proof.mjs before` prints on a fixture repository, in temporary copies and in a bay pair | each of the six fixture tests reads `PASS before: <file> › <test>: failed on <its wrong program> at its assertion`, and no other state line is printed | the twin `builds-a-without-b` |

The expected lines are those of a lane that builds every workspace for each wrong program: there every package's build
reads the wrong program, so each fixture test, which passes on the fixture's merge base and fails on its one wrong
program at its assertion, is proven by it. They are written from the issue and the fixture, not read from a run.

## The fixture

An npm workspace of three packages under `packages/*`, with a lock. `b` depends on `a`, `c` on neither. Each build
runs `tools/build.mjs`, which writes the package's `dist/index.mjs` from its source, with the footer the script holds
and the `shade` its `package.json` names; `b`'s build then runs `tools/carry.mjs`, which copies the price `a`'s build
wrote into `b`'s. The fixture's tests read the built packages, so a test that fails on a wrong program does so only when
the package it reads was built for it:

| Wrong program | Edits | Test that names it |
|---|---|---|
| `price-of-a-raised` | a file of `a` | `a`'s built price; `b`'s built copy of it |
| `colour-of-c-red` | only a file of `c` | `c`'s built colour |
| `footer-says-stop` | `tools/build.mjs`, outside the packages | `c`'s built footer |
| `shade-of-c-dark` | `packages/c/package.json` | `c`'s built shade |
| `lock-requires-nothing` | `package-lock.json` | the lock's `requires` |

A failure names each differing test with its wrong program and place, then the whole output of the lane.

## The twin

`builds-a-without-b` edits `scripts/proof-runs.mjs` at `  const scope = mutantScope(root, read);` in `twinScope`,
keeping only the packages that hold a file of the wrong program. For `price-of-a-raised` it builds `a` and lays the
change's build of `b`, so the test of `b`'s copy of the price passes on it and its state line is not the whole build's
`PASS` line: the test fails naming `b's built copy of a's price is 100, on price-of-a-raised`. It goes stale if the
change rewrites that line.

## Running it

`node --test tests/acceptance/6499-redraft-b/state-lines.test.mjs`, with the repository's packages installed, on Linux
or macOS with Node 24, no network, GPU, hub or cargo build. Its `lane.json` runs it alone, since its two lane runs
install and build with npm on the machine's cores, and marks it slow. Each run's temporary folder is removed.

Not run by this job, on the base commit or with the twin laid over: what this README says of either is read from the
code. On the base commit it should pass; with `builds-a-without-b` it should fail as above.

## Not proven here

- Which packages are built for each wrong program, and that one wrong program's build does not reach the next: the
  other criteria of #6499 read those.
- A lane under which a state line differs only for a wrong program other than `price-of-a-raised`: the one twin plants
  the dependent left unbuilt.
