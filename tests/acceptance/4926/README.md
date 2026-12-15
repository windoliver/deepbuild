# Acceptance tests for #4926: an eval after a reading's change gives the run fields a fresh hub gives

Written first, blind, from issue #4926 as it reads on December 6, 2026 (its table, scope and two acceptance criteria),
the issues it names beside it (#4214, #3262, #4212), the design (`docs/technical-design.md` Dogfooding,
`docs/canvas-primitives.md`; #4926 links no section, and `node scripts/design-section.mjs --issue 4214` prints none
for #4214 now that it is closed), AGENTS.md, and base commit `7eea0e46c` (`origin/main`, "Merge pull request #4963"),
by a job that never saw an implementation of #4926. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## Files

| File | Criterion | What it runs |
|---|---|---|
| `ac1-evals-equal-fresh.test.mjs` | AC1 `#4926.9fe5e297` | two tests, one per change: one canvas core, three shows of each of four documents, then the change, then an eval of each document; each of those four evals against a fresh hub |
| `ac2-plays-no-unbound-call.test.mjs` | AC2 `#4926.2bf76e38` | one canvas core, the same shows, then both changes in turn, each followed by an eval of each document; the `played` of each change's world line and of the call after it |
| `evals.mjs` | | the run, the fresh hubs, the comparison with `epoch` and `frame_ms` left out, the count of kept calls played |
| `lane.json` | | the folder runs alone; both files are slow |
| `BASE-FAILURE.txt` | | each file at the base, and the planted side |

The documents, the world, the shows and the core are #4214's, imported unchanged from `../4214/core.mjs`
(`openCore`, `worldOf`, `showCall`, `sixItemDocument`): six-item 2D documents on one panel; document 2 binds
`reading:01JB3000000000000000000001` to its caption; `reading:01JB3000000000000000000002` is in the record and no
document names it. A fresh hub's scenarios come from `../3262-redraft-4212/judge.mjs` `recordPlan` and the replies are
compared by its `firstDifference`, both imported unchanged.

## How to run

```sh
npm ci --ignore-scripts
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
cargo build --locked --bin deep-show
node --test tests/acceptance/4926/ac1-evals-equal-fresh.test.mjs
node --test tests/acceptance/4926/ac2-plays-no-unbound-call.test.mjs
```

Each file builds `deep-show` itself (`../3262/side.mjs` `showBinary`) unless `DEEP_BIN_DIR` names the folder of a built
one. Temporary folders are `/tmp/dh4214-*` and `/tmp/dh4926-*`, removed after; every process is stopped by its PID.
Nothing uses the network.

## Criteria to tests

IDs are `criterionId` in `scripts/proof-change.mjs`. Each test's name starts with `AC<n> #4926.<id>`.

| Criterion | Test | What it asserts | What fails it |
|---|---|---|---|
| AC1 `#4926.9fe5e297` | `ac1-evals-equal-fresh`, after a new value of a reading no document names | the eval of each document right after the world line equals, whole, but every `epoch`, `frame_ms`, `gpu_ms` and `cpu_ms` key, that of a fresh `deep-show run` hub that played the same kept calls (shows and evals, each at its time) in the new world | the merge base |
| AC1 `#4926.9fe5e297` | `ac1-evals-equal-fresh`, after a new value of the reading document 2 binds | the same | the merge base |
| AC2 `#4926.2bf76e38` | `ac2-plays-no-unbound-call` | after each change, the world line's `played` and the next call's `played` but its own last entry hold no document other than the one that binds the reading (none for the reading no document names) | the merge base |

A failed criterion is node:assert's `AssertionError`, thrown from the test file. What can't be judged is a plain
`Error` starting `BLOCKED` (a world or call the core refuses, a show not presented, an eval not evaluated, a fresh hub
that gives no reply per call, a line with no `played`, a comparison that doesn't see a reply this suite changed) or
`INCONCLUSIVE` (a fresh hub that answers nothing in 10 minutes). Neither is a pass.

## Readings where the issue leaves a choice

- **"A reading no document names"** is `reading:…0002`, in the record from the start, taking a new value and
  `as_of`. **"A new value of a reading one document binds"** is `reading:…0001`, document 2's caption, from 12 to 13.
- **"An eval of each document"** is `{"call": "eval", "doc": <id>, "t": 0}` of each of the four documents, in order,
  sent right after the world line, so no read comes between (the issue's second row). An eval is a kept call on the
  side (`canvas_side.rs` `READS` holds no `eval`), so the fresh hub plays the earlier evals too. No eval comes before
  the first change, as in the issue's reproduction (three kept shows, then the eval); in AC2's run the four evals after
  the first change are kept calls before the second.
- **"The same kept calls"** are the side's: three shows of each document, each at the time the side first played it,
  then the evals after the change; the fresh hub's world is the side's world after the change.
- **"`epoch` and `frame_ms` aside"**: every key of those names is left out of both replies, at any depth; `gpu_ms` and
  `cpu_ms` are left out as #3262's redraft leaves them out. Everything else, `nodes[].run` and `nodes[].key` included,
  is compared whole.
- **"The next call"** is the eval of document 1 sent right after the world line. The world line is judged with it, as
  #4214's AC2 judges it: a side that played every kept call when the world line came and nothing on the call would
  otherwise pass. The call's own entry, the last of its `played` (#4214's README), is not a kept call. For the bound
  reading, document 2's calls may be played (it binds the reading); for the reading no document names, none may.
- **Both changes in one run** for AC2, the unnamed reading's first: "either change" is judged after each.

## No planted side

Both criteria name the merge base as their wrong program: each test fails there at its assertion (below), so no twin
is kept.

## What isn't asserted, because no criterion says so

- Any reply but the evals after the change (#4214's AC4 and #3262's suites hold the rest), and times.
- `held`, and the calls after the next one.
- The hub's side (`packages/hub`).

## What the implementer adds outside this folder

Nothing.

## What the base does

`BASE-FAILURE.txt` has each file's run at the base (`7eea0e46c`, the debug build), one at a time through the
machine's throttle:

- `ac1-evals-equal-fresh` fails both tests at their assertion, each at the eval of document 1 right after the world
  line: `reply.nodes[33].run` is `ran` from the side and `kept` from a fresh hub (the issue's first row: the side's
  sessions all took the new readings). For the bound reading, a scratch run comparing each eval alone (not kept) also
  found document 2's `reply.nodes[1].run` `kept` from the side and `ran` from a fresh hub, the issue's second row.
- `ac2-plays-no-unbound-call` fails at its assertion after the bound reading's new value: the next call's `played`
  holds all 16 kept calls (12 of documents 1, 3 and 4). After the unnamed reading it plays only its own call. In a
  scratch run with the bound reading's change alone (no evals kept before it) the base played only document 2's
  re-check and the call: the evals kept after the first change make the base let its hub go (a kept call of document 2
  after its last show leaves the side no show time to check it again at).

## What was read

Issues #4926, #4214, #3262, #4212; `node scripts/design-section.mjs --issue 4214`; `docs/technical-design.md`
Dogfooding; AGENTS.md; `tests/acceptance/4214/` and `tests/acceptance/4215/` (README, lane, twins, core, judges),
`tests/acceptance/3262-redraft-4212/` (README, `side.mjs`, `judge.mjs`) and `tests/acceptance/3262/` (`side.mjs`,
`judge.mjs`). At the base, for surfaces only: `crates/deep-show/src/canvas_side.rs` (`serve`, `line`, `rebind`,
`reevaluated`, `play`, `answer`), `frames.rs` (the eval reply's fields), `main.rs` and `time.rs` (the eval call);
`scripts/proof-runs.mjs` (`twinOverlay`), `scripts/twins-lint.mjs`, `scripts/proof-change.mjs` (`criterionId`),
`scripts/lanes-lists.mjs`.
