# Acceptance tests for #6405: one checked-in runner for Spark runs

A blind job wrote these tests before it saw any implementation, from issue #6405 (its text on 2026-12-26, with `endsRun`),
`docs/parallel-proof.md` sections 6 and 8, the Wrong programs part of `docs/technical-design.md`, AGENTS.md and the base
commit `83c7e9cf4b`. At the base it read `scripts/throttle.mjs`, `scripts/lease`, `scripts/proof.mjs`,
`scripts/proof-change.mjs` and the ratchets, and the suites `1122/`, `2902/`, `3549/` and `6057/` for their shape.

```sh
node --test 'tests/acceptance/6405/*.test.mjs'
```

`check.test.mjs` runs anywhere. The other files run `wait`, so off Linux they throw `BLOCKED`. They need git, npm and
Node, and no network, `npm ci` or build of this checkout. They must run under `node --test`, since the throttle takes
`DEEP_THROTTLE_TABLE` only inside a test run.

The job ran none of these tests, only `node --check` on each file and the wait, comment and size ratchets. So there is no
`BASE-FAILURE.txt` yet. The base has no `scripts/spark-run.mjs`, so every test should fail there: no `REFUSED` line, no
line of a taken plan and no `START`.

## How a `wait` test works

Each makes a small repository in a temporary folder: a bare `origin`, and a checkout that holds this tree's whole
`scripts/` folder, a build (`npm run build`) and tiny `node --test` files. It runs `node scripts/spark-run.mjs wait
<run folder> <queue file>` from that checkout, with a queue file, a `HOME` and a throttle table of the test's own. The
steps note that they ran in a file outside their tree. At the end each process that still works under the temporary
folder is stopped by its PID.

## Criteria and the wrong program each test must fail on

| ID | File and test | The wrong program |
|---|---|---|
| `#6405.6b90a2b0` | `check.test.mjs`, takes a plan with every key | `endsrun-unknown`: `check` doesn't know the step key `endsRun` and refuses a plan that has it |
| `#6405.6b90a2b0` | `check.test.mjs`, one key more, fewer or twice | `last-key-wins`: `check` reads the plan with `JSON.parse` alone, so a key given twice is taken with its last value |
| `#6405.dedf8d7b` | `check.test.mjs`, commands a step may not run | `reads-first-words`: `check` looks for `-e` only as the word right after `node`, so `node --no-warnings -e 0` is taken |
| `#6405.46574b00` | `check.test.mjs`, needs and `--no-run` builds | `any-earlier-tree`: `check` looks for the `--no-run` build among all earlier steps and doesn't compare their tree, so a build at `main` serves a test at `head` |
| `#6405.46574b00` | `check.test.mjs`, the proof lanes | `lanes-any-time`: `check` doesn't read `landing`, so `proof.mjs before` and `trace` are taken when it is false |
| `#6405.58b1153c` | `go.test.mjs` | `any-go`: `wait` starts at any line that begins `GO <run>`, wherever the newest ASK is, whoever wrote it, whatever follows the name and whatever comes after |
| `#6405.64baeba1` | `blocked.test.mjs`, the moved branch | `head-not-read-again`: `wait` never compares the branch at `origin` with the plan's head, and runs the steps |
| `#6405.64baeba1` | `blocked.test.mjs`, the conflict | `conflict-blocks-its-steps`: a trial merge that conflicts blocks only the steps at `trial`, and those at `head` run |
| `#6405.8ed7078b` | `states.test.mjs`, the states | `exit-status-only`: a test step reads `PASS` whenever its command exits 0, so a skipped test and a file with no test pass |
| `#6405.f12c2c5c` | `states.test.mjs`, `fails` | `words-anywhere`: a step with `fails` reads `RED` when it exits non-zero and its output holds the words anywhere, in a title or a printed line too |
| `#6405.347eefa9` | `stop.test.mjs` | `group-only`: at a TERM `wait` stops the step's process group alone, so a process in a group of its own lives on |
| `#6405.3a2507f6` | `writes.test.mjs` | `left-as-written`: `wait` reads the step `INVALID` but keeps no commit and leaves the tree as the step wrote it |
| `#6405.88e55eaa` | `ends.test.mjs` | `ends-on-fail-only`: `endsRun` ends the run only when its step reads `FAIL`, so the later steps run after an `INCONCLUSIVE` one |
| `#6405.285eedca` | `result.test.mjs`, seconds | `one-clock`: the seconds run are timed from the ask for the grant, so they hold the wait too |
| `#6405.285eedca` | `result.test.mjs`, the home folder | `path-as-is`: `wait` writes a failing step's own message to the queue without writing the home folder as `~` |

There is no `twins.json` yet, since it may name only twins that exist. Whoever plants a twin adds it there. `path-as-is`
is wrong only if the runner writes some path or message to the queue. If it writes none, plant a RESULT that names the
run's folder in full.

## Where the issue leaves a form open

- **RESULT.** Each step is looked for by name, in the plan's order; its state is the first state word after its name,
  and its seconds are among the numbers between that and the next step's name.
- **Not run.** A later step counts as named as not run when the RESULT names it and either gives it `INCONCLUSIVE` or
  `BLOCKED`, or gives it no state and says "not run" or the like after the last step that ran.
- **A moved branch.** The sha looked for is the one the branch moved to, by its first seven characters.
- **Keys.** "Every key above" is read to include a step's keys, so a step with an unknown key, with no `bound` or with
  `bound` twice is refused as well.
- **`noHelpers`.** It says why a step needs neither the helper binaries nor the packages, and doesn't free a test step
  from naming a build in `needs`.
- **Todo and failing tests.** The issue gives no state for a step with a todo test, or for a failing one without `fails`
  in the criterion on `PASS`, so there they are only held not to read `PASS` or `RED`. `ends.test.mjs` does read a
  failing test as `FAIL`.
- **The home folder.** It is the `HOME` the runner is given, and the user's own too.

Not covered here: `arm`, the CPU sets, sccache, the hour that tests and lanes share, and how a cargo or vitest step's
results are read. No criterion names the first four, and the last is left to the real Spark run in the issue's Proof.
