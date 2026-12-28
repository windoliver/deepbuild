# Acceptance tests for #6460: a planted wrong program is built only while a test that names it is unproven

Drafted blind from issue #6460 as saved for this job, AGENTS.md, `docs/technical-design.md` ("How we know version 0
works", "Failing on an assertion"), `docs/parallel-proof.md` (sections 4, 5, 7 and 10) and the base commit
`d56098cc920452607ff1512a6480510c7e7e34ed`, which has no implementation of the issue. The code read there is
`scripts/proof.mjs`, `proof-runs.mjs`, `proof-change.mjs`, parts of `proof-binaries.mjs` and `bays.mjs`, and the suites
of #1832 and #6309. The job ran none of these tests: what is said below of the base is read from its code.

## Surface

Each test runs this checkout's `node scripts/proof.mjs before` in a scratch repository with one npm workspace,
`packages/price`, and reads the lane's lines, its `REPORT` lines and its exit status. The workspace's build script
appends the source it was built from to a log outside the repository, so the log holds every workspace build and the
program it was run on. The scratch criterion lists `total-ignores-count`, then `total-drops-later-items`: listed order
is not alphabetical order. The scratch tests pass on the scratch merge base.

## Criteria

| ID | Test in `builds.test.mjs` | Wrong program | On the base commit |
|---|---|---|---|
| `#6460.15b25658` | first | the merge base, which builds every listed wrong program | fails at the build count of the second wrong program: 1, expected 0 |
| `#6460.1e15e531` | second | the twin `takes-only-first-listed` | passes; on the twin it fails at the missing `PASS` line of the test that fails only on the second |
| `#6460.124266e8` | third | the merge base, which prints no such line | fails at the list of `not built` lines: empty, expected the one line |

The first and third tests read one run of the lane.

The twin edits one line of `twinsOf` in `scripts/proof-runs.mjs`, so the lane takes only the first wrong program each
criterion lists and never builds the second, though a test it leaves unproven names it.

## Running it

`node --test tests/acceptance/6460/builds.test.mjs`, with the repository's packages installed, on macOS or Linux with
Node 24. It needs no network, GPU, hub or cargo build. It has no `lane.json`: nothing in it is timed or shares a
resource. Each test removes its temporary folder.

## Not proven here

- A lane that takes the second wrong program first would fail the first test, but no twin shows it: the lane runs no
  twin for a test the merge base already fails.
- Nor does a twin show a `PASS` line that names an unbuilt wrong program; the third test asserts there is none.
- The order across several tags or suites, one wrong program listed under two tags, a parent proven by its subtests,
  and a run in a bay are in the issue's scope but in no criterion.
- That a stale wrong program still reads `BLOCKED` is `tests/acceptance/1832`'s third test, as the issue says.
