# Acceptance tests for #3934: a timed request stands aside for outside load

Drafted blind, before any implementation, from these inputs only:

- issue #3934 (its one acceptance criterion and the fix direction);
- `docs/parallel-proof.md` section 6 (Scheduling), with its bullet "A timed request stands aside for outside load
  (#3934)";
- `AGENTS.md`;
- the base commit `eeb6c1eef`, for call shapes and conventions only: `scripts/throttle.mjs` (its CLI, the log's
  entries, a test's own table, `DEEP_THROTTLE_READINGS`, `throttle.mjs load`), how `scripts/proof-change.mjs` derives
  a criterion's ID, and for shape the suites `3694` and `3551` (README, helpers, tests).

No test imports the code under test: `scripts/throttle.mjs` runs as a process, found from the test files' own place in
the tree. Per AGENTS.md the implementing agent doesn't edit these files; a dispute goes to a blind redraft.

Every test's name starts with the criterion's ID, `#3934.5b34efd5`.

## Run

```sh
node --test --test-reporter=spec tests/acceptance/3934/*.test.mjs
```

The files must run under `node --test`: only inside a test run does a table of a test's own exist (section 6). The
suite needs no `node_modules`, no cargo and no build. The five files run side by side; the suite took 67 s on the
base, where every test fails (`BASE-FAILURE.txt`), and its longest test waits out a 45 s `--wait`.

**The machine's table at `~/.deepbuild/throttle/` is never read or written.** Every process a test starts gets
`DEEP_THROTTLE_TABLE` pointed at a fresh folder in the test's sandbox under the system's temporary folder, a `HOME`
and `TMPDIR` there, and no `DEEP_` variable of the test run's (its own `DEEP_THROTTLE` among them), nor its
`NODE_TEST_CONTEXT`, `NODE_OPTIONS`, `CARGO_MAKEFLAGS`, `MAKEFLAGS` or `MFLAGS`. Each request starts in a process
group of its own. At a test's end every stub is told to stop by a file, and 5 s later what still runs is stopped by
its own process group's ID; a load sampler is stopped the same way once its sample is in. Nothing is stopped by name
or port, and nothing is paused. Failure messages write the checkout `<checkout>`, the sandbox `<sandbox>`, the
temporary folder `<tmp>`, every home folder `~` and the machine's name `<host>`.

## The surface

- **The load and the cores** are pinned, never the machine's. Every process of a sandbox loads a preload
  (`NODE_OPTIONS=--import=<sandbox>/preload.mjs`) that replaces `os.loadavg` and `os.cpus` with the `load` and the
  `cores` of `<sandbox>/readings.json`, read again at each call, and `DEEP_THROTTLE_READINGS` names the same file
  (`{"memory": 200e9, "load", "cores": 8}`). So a request reads one load whether it asks `os` or the readings, and a
  test moves the load mid-test by rewriting the file (a rename, so no read is torn). The cores are 8 in every test,
  the pool 7 tokens. "At or above the cores" is 8, 12, 16 and 24 across the tests; "below" is 7.
- **`DEEP_THROTTLE_ASIDE_MIN`** is set for every process: 0.1 (6 s) in four tests and 0.5 (30 s) in `line.test.mjs`.
- **A request** is `node scripts/throttle.mjs <build|test|timed> --wait <min> -- node stub.mjs <name> exit|hold`, asked
  under no grant. Its command "starts" when its stub notes its start, and ends when the stub notes its end; "A starts
  after B ends" is read on the two stubs' own notes. **A run** is the same with `DEEP_THROTTLE_RUN=0` and a stub that
  starts its jobs, each `throttle.mjs test --wait 10 -- node stub.mjs <job> hold` under the run's `DEEP_THROTTLE`.
- **Stood aside** is the log's `aside` entry with the timed request's `pid` (the throttle process's), its `id` (the
  one its `granted` entry reads when it is granted later), the pinned `load` and the `cores`. **Drains again** is the
  log's `drain` entry with the same `pid` and `id`. The time of either is the entry's own `at`.
- **Not before the bound**: the `aside` entry's `at` is at least `DEEP_THROTTLE_ASIDE_MIN` after the test asked the
  timed request (or after the holder's command ended, for the second stand aside), and a command behind the request
  starts no earlier than that entry.
- **In line** is read from the throttle's own count (section 6, #3240): `throttle.mjs load` appends a sample to
  `load.log` in the table's folder, whose `waiting` counts the requests in line by class. The table's file is not read.
- **No grant** is the throttle's own reading: `INCONCLUSIVE no grant: no timed grant came within <min> min`, exit 3,
  its command never started.

## The tests

| File | What it shows |
| --- | --- |
| `grants.test.mjs` | A build and a plain test behind a timed request waiting on a load at the cores start once it has stood aside, not before; the `aside` entry; the grant once the load is below the cores; while the grant is held a build and a test asked beside it start only once it is given back. |
| `turns.test.mjs` | A run behind such a request is admitted once it stands aside and its job is dealt a turn; when the load falls with the run in the way the log reads `drain` and a job asked then gets no turn. |
| `drain.test.mjs` | The load falls with a build held: `drain`, a new build doesn't start; the load back above the cores with the holder in the way: no second `aside`; the holder ends: the bound starts again, a second `aside`, and the build starts. |
| `line.test.mjs` | A second timed request joins the line behind one standing aside: a build asked behind both starts within half the bound; below the cores the first in line is granted first, then the second, then the build, each only when the one before is given back. |
| `wait.test.mjs` | Under a load that stays above the cores the request stands aside for the rest of its wait and ends with `INCONCLUSIVE no grant`, not early; the build that started beside it is not marked as its blocker, so the next timed request's drain still stops a new build. |

On the base every test fails at its first assertion on the new behaviour: the build, test or run asked behind the
timed request never starts, since the base never stands aside. What each test says about a held timed grant comes
after that assertion, in the same test.

## Gaps

- **The table's entry reading `aside`** is not read: the bullet doesn't say what the entry holds (a key, a state),
  and the suite reads the table only through the log, the sampler and what starts.
- **A window** standing aside is not driven: a window needs the fixture checkout and stand-ins of 3551's suite.
- **A nested timed request** never standing aside is not driven: it doesn't wait for the load on the base either, so
  a test of it would pass there.
- **The machine's table never reading `DEEP_THROTTLE_ASIDE_MIN`** is not driven: no test touches that table.
- **Whether the `INCONCLUSIVE no grant` line or the `timeout` entry names blockers** for a request that stood aside is
  not asserted. "Marks no blocker" is read by its effect: the next drain still stops new grants.
- **Whether a timed request behind the first logs `aside` itself** is not asserted either way.
- **A held timed grant against turns**: a turn is asked only inside an admitted run, whose grant a timed request waits
  out, so no turn can be asked outside a held timed grant's chain; exclusivity is shown against builds, plain tests
  and a second timed request.
- The `--wait` of the request in `wait.test.mjs` is 0.75 min, the smallest that leaves the stand aside and the build's
  start well inside it.
