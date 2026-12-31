# Blind redraft a of #6499's fifth criterion: every state line is the one the whole-workspace build gives

Drafted blind from issue #6499, `AGENTS.md`, the two design sections the issue links (`docs/parallel-proof.md` section 5
and "Wrong programs" in `docs/technical-design.md`) and the base commit `9be67cf7e9`, which holds #6499's
implementation. The code read there is `scripts/proof-runs.mjs` (`mutantScope`, `build`, `twinScope`, `buildScope`, the
loop over the wrong programs and the before lane's state lines) and the suite of #6505 for its layout. The first draft,
`tests/acceptance/6499/`, was not read.

## Criterion

`#6499.8cf00661`: "On that fixture, with every wrong program, each test's state line is the one the lane that builds
every workspace gives; a lane under which one differs fails this, naming the test and the wrong program".

- **Surface:** the state lines `node scripts/proof.mjs before` prints, run from this checkout on a fixture repository
  built in a temporary folder, with the fixture's wrong programs laid in temporary copies.
- **Expected value:** for each of the fixture's five tests exactly one state line,
  `PASS before: tests/acceptance/9499/garden.test.mjs › <test>: failed on <its wrong program> at its assertion`, which is
  what a lane that builds every workspace for each wrong program gives: every test reads the build of the tree its wrong
  program makes, so each fails there at its assertion and passes on the change.
- **Wrong program:** the twin `scope-drops-dependents`, a lane that builds for a wrong program only the packages holding
  its files and none that depend on them. Under it the test of `b` keeps the change's build of `b` on `a-says-pear`,
  passes there, and its line turns to `FAIL`: the test fails naming `#9499.cb44f177 b's build says big apple, on
  a-says-pear`.

## The fixture

An npm workspace `garden` of three packages: `b` depends on `a`, `c` on neither. Each package's `build` runs its own
`build.mjs`, which writes `dist/index.mjs` and a random stamp in `dist/built.json`, the record that it ran. `a` builds
its source and the `colour` of its `package.json`; `b` builds the phrase `big <fruit>` from `a`'s build; `c` copies its
source. `notes/season.mjs` lies outside the packages and is read by the tests only.

The change adds one test file with five tests, each naming one wrong program in the fixture's `twins.json`, and none of
which exists on the merge base:

| Test | Reads | Wrong program | Edits |
|---|---|---|---|
| `b's build says big apple` | `b`'s build | `a-says-pear` | a file of `a` |
| `c's build counts 3` | `c`'s build | `c-counts-four` | only a file of `c` |
| `the season is summer` | `notes/season.mjs` | `season-is-winter` | a file outside the workspace packages |
| `a's build says red` | `a`'s build | `a-colour-is-green` | `a`'s `package.json` |
| `the lock names no licence for c` | `package-lock.json` | `lock-licenses-c` | the lock |

## The twin

`scope-drops-dependents` edits `scripts/proof-runs.mjs` at one line of `twinScope`,
`const scope = mutantScope(root, read);`, keeping of the scope only the packages that hold a file of the wrong program.
It goes stale if that line changes.

## Running it

`node --test tests/acceptance/6499-redraft-a/lines.test.mjs`, with the repository's packages installed, on macOS or
Linux with Node 24. It needs no network, GPU, hub or cargo build. Its `lane.json` runs it alone, since the lane run
installs and builds with npm on the machine's cores. No file is timed or slow. The temporary folder is removed.

Run once on the Spark on 2026-12-31 (hand unit `r6499a-u1`, coord-test-runs' GO, load about 4), in a clone at this
suite's first commit `7c219d069c` over the base: on the base it passed in 2.9 s, with the five `PASS … failed on <its
wrong program> at its assertion` lines; with `scope-drops-dependents` laid over `scripts/proof-runs.mjs` it failed at its
assertion in 2.9 s, naming `#9499.cb44f177 b's build says big apple, on a-says-pear`, whose line read `FAIL before: …:
fails on neither the merge base nor its planted wrong program`. The other four lines were unchanged.

## Not proven here

- The same in a bay: the criterion names no place, and a temporary copy is the smallest surface.
- Seconds saved, which the issue makes a reading.
- The other criteria of #6499.
