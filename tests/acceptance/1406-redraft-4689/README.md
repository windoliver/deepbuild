# Blind redraft for #4689 of #1406's classify suite

A redraft of `tests/acceptance/1406/classify.test.mjs` (AC2 and AC3), written blind for #4689 at `62ccac081` (main
`74cdf84fb` plus #4689's acceptance suite, no implementation). It holds #1406's AC2 and AC3 as #4689 leaves the rule:
`classify` in `scripts/affected.mjs` sets a timing failure apart by the cores the machine left idle over the timed
block (`idle`, thousandths of a core, set apart when under 1000), not by the one-minute load against the cores.
#4689's scope sends the suites that pin the load for this path to their blind redraft. The original is not edited; a
person approves the swap (retiring the original's two classify tests and listing this folder in their place), which
is outside this folder and not done here. #1406's AC1 (`guard.test.mjs`) is untouched by #4689 and not redrafted.

It read only:

- issue #1406's body and issue #4689's body;
- `AGENTS.md`, `GLOSSARY.md` and `node scripts/design-section.mjs --issue 4689`;
- the original `tests/acceptance/1406/classify.test.mjs` and `tests/acceptance/1406/README.md`;
- `tests/acceptance/4689/README.md`, whose SURFACE fixes the shape: `classify(failures, findings, baseline, idle)`,
  `idle` the `idleSince` reading (or `null`); a timing failure (ID on `baseline.timing`) goes to `unsure` as
  `INCONCLUSIVE` when `idle` is a number under 1000, whatever the load, and stays in `fresh` as `FAIL` at 1000 or more
  or `null`; the load decides nothing; and its `plants/counters.mjs`, imported here by path, not copied;
- `scripts/affected.mjs` (`classify`) and `scripts/benchmark.mjs` (`idleMark`, `idleSince`), for surfaces only;
- `tests/acceptance/1555-redraft-4609/README.md`, for form.

## Run

```sh
PATH=$HOME/.nvm/versions/node/v24.22.0/bin:$PATH node --test tests/acceptance/1406-redraft-4689/*.test.mjs
```

macOS or Linux, offline, with the checkout's `node_modules` (`npm ci`; `affected.mjs` imports typescript). About 2 s.
No `lane.json`: the cores, their idle share and the load are planted in the child, so the machine's own load moves
nothing.

Each test runs one child (`node --input-type=module -e`) with `HOME` and `TMPDIR` in a temporary folder of its own,
`DEEP_*`, `GH_*`, `GITHUB_*`, `PLANT_*` and `NODE_OPTIONS` unset, and `NODE_OPTIONS=--import` of
`../4689/plants/counters.mjs`, which plants `os.cpus()`, `availableParallelism()` and `os.loadavg()` in that child only.
The child takes `idleMark()`, spins 300 ms, reads `idleSince(mark)` and passes that reading to the real `classify`. The
test checks the reading is within 20 thousandths of the planted idle cores.

## Tests

The planted machine has 1024 cores. That count is chosen so the base, which compares the fourth argument with
`availableParallelism()`, decides each case the opposite way: 1500 is above 1024, 640 below.

| Test | #1406 criterion | What it shows | On the base |
|---|---|---|---|
| `#1406.28b2532a AC2 a baseline timing failure with one core or more idle reads FAIL from classify, even beside a load above the core count` | AC2 (`#1406.28b2532a`): "a load below the core count" read as one core or more idle | 1.5 cores idle, load 2048 (twice the cores, which the old rule would excuse): the failure is in `fresh` as `FAIL` and not in `unsure`. | Fails at its assertion: 1501 read as a load above 1024, set apart as INCONCLUSIVE. |
| `#1406.9024eb9f AC3 the same failure with under one core idle reads INCONCLUSIVE, naming the idle reading, even beside a load below the core count` | AC3 (`#1406.9024eb9f`): "a load above the core count", "naming the load" read as under one core idle, naming that reading | 0.64 cores idle, load 0.5 (which the old rule would let stand): the failure is in `unsure` as `INCONCLUSIVE`, not in `fresh`, and its message names the reading as thousandths (`640`) or cores (`0.64`, `0.640`). | Fails at its assertion: 640 read as a load below 1024, the failure stays FAIL. |

The test IDs are the original's criterion IDs; issue 9406 and its test ID are made up. No fixture holds a secret or
personal data.

## The base run

`BASE-FAILURE.txt`, at `62ccac081` on macOS (12 cores, 1024 planted in the child): 2 tests, 2 fail at their
assertions, as the table says. In a scratch copy whose `classify` sets a timing failure apart when `idle` is a number
under 1000, both pass; that copy is not kept.

## Not covered here

- A `null` reading (unread counters, a block under 100 ms) standing as a failure: in #4689's SURFACE, not in #1406's
  criteria.
- No planted twin: at the base the load-reading `classify` is the wrong program, and both tests fail on it.
- Linux: run on macOS only.
