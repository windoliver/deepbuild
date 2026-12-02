# Acceptance tests for #4280: a job's log is read only up to its bound

A blind job wrote these tests before any work on #4280 existed, from these inputs only:

- issue #4280: its Why, its Scope, its seven acceptance criteria and its probe (the longest string is 536,870,888
  bytes; reading a 536,870,912-byte log throws `ERR_STRING_TOO_LONG`);
- the design sections `node scripts/design-section.mjs --issue 4280` prints, and `AGENTS.md`;
- the base commit `63c085dc6`. There I read `scripts/affected.mjs`, `scripts/lanes.mjs` (`reportResults`),
  `scripts/proof-reporter.mjs`, `scripts/proof-vitest-reporter.mjs`, `scripts/throttle.mjs` (`descendants`,
  `killTree`, the stop of a command), `scripts/lanes-lists.mjs` (`lane.json`), `scripts/wait-ratchet.mjs` and
  `scripts/twins-lint.mjs`, and the suites `2627`, `3433`, `3567` and `3969` for conventions.

No test imports the code under test, and the helpers are written here. Per AGENTS.md the implementing agent doesn't
edit these files; a dispute goes to a blind redraft by this job.

## Run

```sh
node --test 'tests/acceptance/4280/*.test.mjs'
```

They must run under `node --test`: only inside a test run does a request keep a throttle table of its own. They are
offline, on real processes: this checkout's real `scripts/affected.mjs`, `scripts/throttle.mjs` and `scripts/lease`,
real `node --test` and vitest jobs, in a scratch git repository with `origin/main` at its one commit. Stubbed, at
boundaries #4280 doesn't own: `cargo` (first on `PATH`), the lint lane's own scripts (empty files) and
`scripts/known-failures.json` (empty lists).

Every process a test starts gets a temporary `HOME`, a `DEEP_THROTTLE_TABLE` folder and a `TMPDIR` in the test's
sandbox, with `DEEP_JOB_LOG_MIB`, `DEEP_AFFECTED_MIN`, `DEEP_JOB_IDLE_MIN`, `DEEP_THROTTLE`, `NODE_TEST_CONTEXT`,
`NODE_OPTIONS`, the jobserver variables and others unset unless the test sets one. Each run starts in a process group
of its own, has its own limit of 240 s, and is stopped at it and after its test by that group's PID; a process a
fixture noted is stopped by its PID only while its start (`ps -o lstart=`) still matches. Nothing is stopped by name
or port, and the sandbox is removed.

`lane.json` runs the folder alone, for the disk: `burst.test.mjs` writes a 600 MiB log, `base-run.test.mjs` one past
512 MiB, and `flood.test.mjs`'s run grows one until something stops it. `clean.test.mjs` also runs #2627's and #3567's
whole suites, under a limit of 20 minutes. `base-run.test.mjs`, `burst.test.mjs` and `clean.test.mjs` are listed
`slow`.

## The surfaces assumed where the issue is silent

- **The run**: `node scripts/affected.mjs --results=<file> <paths>` in the scratch tree. The bound is set by
  `DEEP_JOB_LOG_MIB=8`; the default 256 MiB is used with it unset. `DEEP_AFFECTED_MIN` gives the flood run 2 minutes,
  the burst run 3 and the vitest run 1.5, so a base that never stops a job ends inside the test's limit.
- **The last line**: the last non-empty stdout line matches `^(?:PASS|FAIL|BLOCKED|INCONCLUSIVE|INVALID|NO NEW
  FAILURES) affected: `. The exit is non-zero and of the run's own (not a signal).
- **A file's state**: a stdout line that starts with a state word and names the file, and the `--results` entry
  `files[].state` for it. A stopped file reads `INCONCLUSIVE`, and no line of it starts with `PASS`, `FAIL`,
  `NEW FAIL`, `KNOWN` or `NO NEW FAILURES`.
- **Naming the bound**: the line holds `8 MiB` or `8MiB` (`256 MiB` at the default), not inside a longer number.
- **Naming the size reached**: the line holds a size, written `<n> bytes`, `<n> B`, `<n> KiB`/`kB`, `<n> MiB`/`MB` or
  `<n> GiB`/`GB` (commas allowed), above the bound and at most 1 MiB past the log's size on disk at the end.
- **The quote** (criterion 4): a message is a state line and the lines after it up to the next state line. One message
  holds a marker the flood writes in its first 64 KiB, the last `TAIL-4280-line-<n>` in the log's last 64 KiB, not a
  marker written just past the first 64 KiB, and a whole number (commas allowed) from `8 MiB − 128 KiB` to
  `size − 128 KiB`, other than 8,388,608 itself: the count of bytes between. No message and no `--results` entry holds
  more than 128 KiB of the log's fill character `=`.
- **Where the flood writes**: a `node --test` file's own stdout and stderr don't reach the job's log (the runner turns
  them into events; stderr lands in the report). So the fixture writes to the file its runner's stdout is, found with
  `lsof -p <ppid> -d 1`, and notes that path. That is the job's log, as `run()` opens it at the base.
- **The stop's time**: the fixture writes its progress after every line (`bytes`, `passedAt`: when the log first
  passed the bound). The test reads how long it printed after `passedAt`.
- **The tree**: the flood test starts a child in a process group of its own that ignores SIGTERM, and notes it with
  its start. A bystander outside the run, whose command line names the flood file, records any signal it gets.

## Criteria to tests

Each criterion's wrong program is the merge base, except where a twin is named.

| Criterion | Test (file) | Wrong program |
| --- | --- | --- |
| `#4280.ebc73751` 1 MiB lines at an 8 MiB bound: stopped within 15 s, last line, non-zero exit, INCONCLUSIVE naming bound and size, the other job's file PASS | `flood.test.mjs`, first test; `base-run.test.mjs` shows the merge base's run dying on `ERR_STRING_TOO_LONG` with no last line | merge base |
| `#4280.9d378cf1` a 600 MiB burst between two looks at the default 256 MiB ends as criterion 1 | `burst.test.mjs` | merge base; twin `reads-whole-log-after-stop` |
| `#4280.5171b504` vitest rows of 1 MiB at 8 MiB: rows inside stand, the cut row is no result, the file with no row INCONCLUSIVE naming the bound | `cut.test.mjs` (six failures of 1 MiB each; rows 1–3 must stand as failures, rows 4–6 must read no result; `still.test.ts` never reports) | merge base |
| `#4280.5a03674d` first and last 64 KiB and the count between; nothing holds more | `flood.test.mjs`, second test | merge base |
| `#4280.20eba207` a runner that reads the size only at the end fails by the size reached | `flood.test.mjs`, third test: the log ends at most 8 MiB plus 15 s of printing plus 128 KiB | twin `size-only-at-end` |
| `#4280.5a1ba6dc` the flood's child is gone, nothing outside the tree signalled | `flood.test.mjs`, fourth test: the child (deaf to SIGTERM, own group) is gone within 25 s of the bound being passed and 5 s after the run; the bystander lives and saw no signal | merge base |
| `#4280.4be45c94` under the bound, `--results` and the last line read as on the merge base; #2627's and #3567's suites pass | `clean.test.mjs`: one run here and one with the merge base's `scripts/` on the same tree (two node files, one passing and one failing, and a vitest file), compared with times and the logs folder blanked; then `node --test tests/acceptance/2627/ tests/acceptance/3567/` | merge base (the second test can't fail there; it guards the change) |

## Twins

`twins.json` maps two twins, both edits of `scripts/affected.mjs`. The first draft guessed their `find` lines before
the change existed; they matched nothing in it and were redrafted against `run()` as the change holds it, the only
file of the change read for them. They match no line at the base.

- `reads-whole-log-after-stop` (`#4280.9d378cf1`): the job's end reads `readFileSync(log, 'utf8')` in place of
  `readUpTo(log)`. The job is still stopped at the bound, then its whole log is read; on the 600 MiB burst that throws
  `ERR_STRING_TOO_LONG` and the run has no last line, so `burst.test.mjs` fails.
- `size-only-at-end` (`#4280.20eba207`): the 10 s look's `const over = overBound();` and
  `if (over) return stop({ ...over, killed: true });` are removed, so the size is judged only at the job's close. The
  flood never ends by itself, so it prints until the run's 2-minute bound and its log far outgrows the third test's
  ceiling.

## On the base

See `BASE-FAILURE.txt`.

## What the tests can't see

- Build, lint and cargo jobs past the bound: the issue says the same look covers them, but a fixture can only flood
  them by stubbing what they run; no test does.
- A report (`<label>.jsonl`) past the bound by itself: `cut.test.mjs` floods the vitest report to about 12 MiB, but
  the flood and burst tests flood only the log.
- The read "up to the last whole line": seen only through the cut row reading no result.
- The stop by PID and start (#3433) is seen only from outside: the child is gone and the bystander unsignalled.
- 15 s is read from the fixture's own clock after it passed the bound; a busy machine adds to it.
