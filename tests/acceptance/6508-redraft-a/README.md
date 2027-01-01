# Acceptance test for #6508: on #6499's fixture the before lane keeps its state lines and builds packages at the same time

Drafted blind, for one criterion of issue #6508, from the issue, AGENTS.md, the design sections the issue links
(`docs/parallel-proof.md` section 5 and "Wrong programs" in `docs/technical-design.md`) and the base commit
`e3f262d5db`, which holds the issue's implementation: `scripts/build-packages.mjs`, run by `build()` in
`scripts/proof-runs.mjs`. The job ran nothing: what is said below of the base commit and of the twin is read from the
code.

## Surface

`node scripts/proof.mjs before`, run by #6499's own helpers (`tests/acceptance/6499/helpers.mjs`, `beforeLaneIn`) on
#6499's fixture, once in temporary copies and once in a bay pair under a HOME of its own. The test reads the lane's state
lines and the log the fixture's builds write outside every copy, one line each time a package's build begins, holding
the lines of every file a wrong program edits, which tells the wrong program it ran for.

The fixture has three packages: `b` depends on `a`, and `c` depends on neither. A build that runs packages at the same
time in dependency order begins `a` and `c` together and begins `b` only once `a` has ended, so `c`'s build begins
before `b`'s. The serial build, `npm run build --workspaces --if-present`, runs them in the workspaces' order, `a`, `b`,
`c`, so `c` begins only after `b` has ended.

## Criterion

| ID | Surface | Expected value | Wrong program |
|---|---|---|---|
| `#6508.d8f727b8` | the before lane's state lines, and the builds logged for each of the three wrong programs that build every workspace (`tools/a/unit.mjs`, `a`'s `package.json`, the lock) | the seven state lines #6499's `FIXTURE_TESTS` writes out, in that order, six `PASS` and one `FAIL`; and for each of the three, the packages whose build began before `b`'s are `a` and `c` | the twin `builds-one-after-another` |

The state lines are the ones #6499's suite expects of the lane before this change, taken from its exported helper, not
written again here.

## The twin

`builds-one-after-another` edits `scripts/proof-runs.mjs` at one line of `build()`, the call of
`scripts/build-packages.mjs`, which it replaces by npm's serial build: `npm run build --if-present --workspaces` for a
whole build and one `--workspace=<folder>` for each folder of a scope. Its state lines are the same, as the packages it
builds are, so the test fails on it at its second assertion: for each whole build only `a` began before `b`. It needs a
redraft if that line of `build()` changes.

## Running it

`node --test tests/acceptance/6508-redraft-a/before-lane.test.mjs`, with the repository's packages installed, on macOS or
Linux with Node 24, on a machine whose process may use at least two CPUs: at one, the new script also builds one package
at a time, and the test fails. It needs no network, GPU, hub or cargo build. Its `lane.json` runs it alone, since its two
lane runs build with npm on the machine's cores and it reads the order builds begin in. No file is timed or slow; the
time it takes is not measured yet. Each run's temporary folder is removed.

## Not proven here

- That no more builds run at once than the CPUs, that a dependent starts only after its dependency ended, and a failing
  build: the issue's other criteria, on their own fixture.
- A builder that builds one package at a time in another order than the workspaces', such as `a`, `c`, `b`: it passes.
- That the scoped builds of the wrong programs that edit `a` or `c` go through the new script: with `b` after `a` and
  `c` alone, their order is the same one after another.
- Seconds saved, which the issue makes a reading.
