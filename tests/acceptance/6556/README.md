# Acceptance tests for #6556: a proof after a correction carries the earlier proof's PASS lines for the tests the correction does not reach

Drafted blind from issue #6556 as saved for this job, AGENTS.md, `docs/parallel-proof.md` ("Lines carried from an
earlier proof (#6556)" and the rest of section 5) and `docs/technical-design.md` ("How runs become one of five
verdicts"), at the base commit `f614a9e4e8f1a7db569ed3f3ba5a43e5b24c41f9`, which holds the design text and no
implementation. The code read there is `scripts/proof.mjs` (`trace`), `scripts/proof-runs.mjs` (`twinsOf`,
`keepReports`, the before lane's lines), `scripts/proof-change.mjs` (`criterionId`, `readIssue`, the merge base),
`exactTree` and `writeRecord` in `scripts/lanes.mjs`, and the suites of #6460 and #6524.

## Surface

`carry.test.mjs` runs this checkout's `node scripts/proof.mjs before` (or `trace`) in a scratch repository of issue
#9556, with `DEEP_PROOF_ISSUES`, a new `DEEP_PROOF_REPORTS` folder and a new `DEEP_PROOF_RECORD` folder apart from it
for each proof and, for a later proof, `DEEP_PROOF_EARLIER` naming the earlier proof's `DEEP_PROOF_RECORD` folder, in an environment with no inherited `DEEP_` or `npm_`
variable. It reads the lane's lines, its exit status, the `proof-record.json` the earlier proof wrote, and two logs
outside the repository.

The scratch merge base holds an npm workspace `packages/price` whose build script appends the source it builds to a
build log, so the log names each wrong program built. The change edits `price.mjs` without changing what it computes and
adds two suites of #9556, `tests/acceptance/9556-first/` and `tests/acceptance/9556-second/`, each one test tagged with
one of the issue's two criteria, its `twins.json` and one wrong program (`total-ignores-count`,
`total-drops-later-items`). The first suite's test takes its items from `tests/helpers/items.mjs`; the second's holds
its own. Each test appends the source of `total` it ran on to a run log, so the log tells a merge-base run, a run on the
change and a run on a wrong program apart. Each passes on the scratch merge base and fails at its assertion on its wrong
program, so a proof with no record reads, for each, `PASS before: <key>: failed on <wrong program> at its assertion`,
and the trace lane reads `PASS trace: Closes #9556: …`, as on the base commit today.

Each test also reads two gate files outside the repository: while `hang` exists it waits, and when `break-<suite>`
exists it fails. Neither path lies under the test paths, so neither is in a file's `reads`.

The earlier proof is one run of the before lane on that change. Its record must be finished and list both tests'
whole `PASS` lines; every test asserts this first. A correction is a commit on the change after it; between cases the
branch is reset to the recorded change and `origin/main` to the merge base.

## Criteria

| ID | Test | Surface and expected value | Wrong program | On the base commit |
|---|---|---|---|---|
| `#6556.ad738893` | first | after a newline added to the second suite's test file: the line `before: the record <sha256 of the record> of the tree <earlier tree>: carries the lines of 1 test files`; the first test's line `PASS before: <key>: carried from the proof of the tree <earlier tree>: failed on total-ignores-count at its assertion`, a run of it on the change, none on the merge base or its wrong program, and no build of `total-ignores-count`; the second test's whole line, a merge-base run and a build of its wrong program | twin `builds-the-carried-wrong-program` | fails: no `proof-record.json` |
| `#6556.b30ad822` | second, four subtests | after a change to `NOTES.md` (outside the test paths), to the first test's own file, to `tests/helpers/items.mjs` or to `twins/total-ignores-count/lines.json`: the first test's line is its whole line, not carried, with a merge-base run and a build of its wrong program; in the last three, the second test's line is carried | twins `carries-past-a-moved-import`, `carries-past-a-file-outside-the-test-paths`, `carries-past-its-own-suite` | fails: no `proof-record.json` |
| `#6556.6e89102e` | third, four subtests | no line holds `carried from`, and the first test runs whole, when the earlier line is not a PASS (a fixture whose first wrong program computes the same total, so the record's line is `FAIL … fails on neither the merge base nor its planted wrong program`), when the record is one a stopped proof left (`"finished": false`, the proof killed by its process group once the record says so), when `origin/main` moved to an empty commit and the change was rebased onto it (the same tree, another merge base), or when the earlier proof ran with a `cargo` first on the PATH that prints another version; each but the first also prints one `before: the record …: nothing is carried, <why>` line | twins `carries-across-merge-bases`, `carries-a-line-that-is-not-a-pass`, `carries-from-an-unfinished-proof`, `carries-across-toolchains` | fails: no `proof-record.json` |
| `#6556.e088435a` | fourth | after the first criterion's change, with `break-first` present: the first test's one state is `FAIL`, its line `FAIL before: <key>: fails on the change …`, and it ran on the change | twin `carries-without-running-on-the-change` | fails: no `proof-record.json` |
| `#6556.910fdcab` | fifth | for the first criterion's change, run by the trace lane given the record and given none: the first test's line is carried in the first; each test's state, the trace lines and the exit status are the same in both; the proof given none prints no record line | twin `trace-leaves-carried-lines-out` | fails: no `proof-record.json` |

The first and fifth tests read one run of the trace lane given the record, and every test but the third's first
subtest reads one earlier proof.

## The wrong programs of the lane

`twins.json` names one or more wrong programs for each criterion, so that each subtest fails on one of its criterion's. Each edits one line of `scripts/proof-runs.mjs` or
`scripts/proof-reports.mjs` that the base commit does not hold, so its `lines.json` was written against the
implementation in a later blind step, from these descriptions. The five after `carries-across-merge-bases` were added
when the before lane, judging each subtest by itself, found six subtests that failed on neither the merge base nor a
wrong program.

- `builds-the-carried-wrong-program`: carries a file's lines but still builds and runs on its tests' wrong programs,
  so the first test fails at the build count of `total-ignores-count`.
- `carries-past-a-moved-import`: leaves a file's `reads` out of the paths that keep its lines from carrying, so the
  second test's `tests/helpers/items.mjs` subtest fails at the carried line of the first test.
- `carries-across-merge-bases`: does not compare the record's `base` with the change's merge base, so the third test's
  merge-base subtest fails at the `carried from` line.
- `carries-past-a-file-outside-the-test-paths`: does not refuse a record whose tree differs outside the test paths, so
  the second test's `NOTES.md` subtest fails at the carried line of the first test.
- `carries-past-its-own-suite`: lets only a file's `reads` keep its lines from carrying, not the file itself or its own
  suite's folder, so the second test's subtests for the first test's own file and its wrong program's `lines.json` fail
  at the carried line of the first test.
- `carries-a-line-that-is-not-a-pass`: carries a file's lines whatever their state, so the third test's not-a-PASS
  subtest fails at the `carried from` line.
- `carries-from-an-unfinished-proof`: does not refuse a record whose proof did not finish, so the third test's stopped
  subtest fails at its `nothing is carried` line.
- `carries-across-toolchains`: does not compare the record's toolchain with the change's, so the third test's toolchain
  subtest fails at the `carried from` line.
- `carries-without-running-on-the-change`: gives a carried file's tests the carried `PASS` without running them on the
  change, so the fourth test fails at the first test's state, `PASS` where `FAIL` was expected.
- `trace-leaves-carried-lines-out`: the trace lane does not count a carried `PASS` among the tests that failed on a
  wrong program, so the fifth test fails at the trace line, `FAIL trace: Closes #9556 refused …` given the record.

## Running it

`node --test tests/acceptance/6556/carry.test.mjs`, with the repository's packages installed (`scripts/proof-change.mjs`
imports `typescript`), on macOS or Linux with Node 24 and git. It needs no network, GPU, hub or cargo build; the
toolchain subtest puts a `cargo` script first on the PATH, which answers `--version` itself and passes every other call
to the machine's `cargo`. `lane.json` runs the file alone, as slow: it runs the before lane about fifteen times. On the
base commit the whole file took 3 s, every test failing at its first assertion; one proof of the fixture there takes
about 2 s. Each test file's temporary folder is removed when the file ends.

## Not proven here

- That the record lists `reads` and `wrongPrograms` as the design spells them, and its `RECORD` line: the criteria
  read the record only through what a later proof carries.
- A `reads` entry for a folder, a Rust file's folder or an acceptance folder named in a file's text; a test of a
  carried file the record holds no line for (`BLOCKED`); a carried test skipped on the change (`INCONCLUSIVE`); a line
  carried twice keeping the first tree; a record that cannot be read or written; a record of another issue or a tree
  git does not hold. The design names each; no criterion does.
- The seconds saved, which the issue makes a reading of the PR on #28, not a criterion.

## What the job found unclear

- The first criterion asks for no merge-base run "for" the carried test; the design adds that the merge base is not
  checked out when every file carries. Here one file does not carry, so the merge base runs; the test reads the
  merge-base run per test through the run log, not per checkout.
- The design gives the line for a record that holds as `carries the lines of <n> test files`; the first test expects
  `1 test files` literally.
- For a record whose earlier line is not a PASS the design prints the record's `carries` line, not a `nothing is
  carried` line, since the record holds; the third test's first subtest asserts only that nothing reads `carried from`.
- The design names the toolchain's `cargo` as "the program gives its version"; the toolchain subtest expects the
  record's `toolchain.cargo` to be the shim's whole `--version` line, `cargo 0.0.1-fixture (another toolchain)`.
