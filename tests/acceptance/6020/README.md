# Acceptance tests for #6020: sweeping old game packages out of `~/.deepbuild/builds`

Written first and blind, from issue #6020, the issue it depends on (#5965), the design's Blueprints section and its
Task, Check, Attempt and landing sections, `AGENTS.md`, and base commit `31e57ce685` (the head of PR #5995). No
implementation of #6020 existed, and none was read. The implementing agent doesn't edit these files (AGENTS.md, Proof).
If someone disputes a test, it goes to a blind redraft of this job (design: Dogfooding).

## Criteria to tests

| Criterion | Test | What it sets up and checks |
|---|---|---|
| `#6020.ad2a7fd4` twenty builds, then a sweep | `ac1-twenty-builds.test.ts` | 20 real builds of 20 states in two project folders. Receipts are recorded in a replaced attempt, current unlanded attempts and four landings, two per project. Every package is aged past any age, then a 21st build starts the sweep. Afterwards only the 7 named packages and the new fresh one are left, and each kept receipt's `<sha256>.pck` hashes to the receipt. |
| `#6020.8ed5d4e2` a running build's package and a live attempt's package | `ac2-running-and-live.test.ts` | Build A is held while its package is in `builds/`. Build B finishes beside it, so a sweep runs past every package's age. That sweep removes an unnamed old package but keeps A's package and the one a live attempt's receipt names. Once released, A finishes and its receipt resolves. |
| `#6020.9f15d360` two builds of one state | `ac3-same-state.test.ts` | One state is built twice, with its package aged past any age between the two builds. Both receipts name the same package. The sweep after the second build removes an unnamed old package, leaves exactly one file, and the second receipt resolves. |

## Surfaces

- The builds are real, with the pinned engine. They run through `judgeCheck('game.build', …)` on the extension host,
  which uses the real supervisor and the release package `deepbuild/game-project`, installed from
  `packages/checks/game-project/`. This is the same as the 5965 suite, and its `engine.ts` and `projects.ts` are reused.
  The receipt is the readout's one line, and the package is `~/.deepbuild/builds/<sha256>.pck`.
- Each file makes its own temp home and sets `HOME`. The engine's zip is cloned from the real `~/.deepbuild/fetched` and
  never downloaded. Without the zip, or off macOS, a test stops with an error starting `BLOCKED:`.
- The record the host was opened with is the real record (`openRecord`). The suite appends to it, as the core, the
  events that #6020's rules read. The evidence store the host was opened with holds each receipt.

## Readings where the issue is open

- **How the record names a receipt.** The suite records a receipt the way the hub's runs do today:
  - The receipt's line is put in the evidence store as a `check.readout`.
  - The run is a `run.started@1` (`check: game.build`, with its `claim` and `commit`) followed by a `run.finished@1`
    (`outcome: passed`), whose `evidence` names the readout's SHA-256.
  - The claim is a `claim.made@3` that names the task's `task_ref` and the attempt's number.
  - The task is a `task.created@1`.
- **A task's current attempt** is the claimed attempt with the highest number for its `task_ref`. An attempt is
  **landed** once a `landing.made@1` with `step: landed` names one of its claims.
- **A build on main** is a receipt whose claim landed like that. **Each project's last passing build on main** is, for
  each receipt `project`, the one whose landing comes last in the log. All landings here pass and are in one repo
  (`acme/crates`).
- **Age.** A package's age is how long ago its file was last modified. The suite puts a package past any age by
  setting its modification time ten years back. The suite also assumes the set age is longer than its own run, so no
  sweep during the builds removes anything.
  - Packages that must stay get older times than packages that must go. A sweep that removes oldest first would
    therefore have wrongly removed them before the last expected removal, which is what the suite waits for.
  - The suite doesn't check the order of removals.
- **When a sweep has run.** A sweep runs when a build finishes. The suite doesn't assume it ends before `judgeCheck`
  returns. It waits on the builds folder until the packages that must go are gone, with a bound of 180 s, then reads
  what is left. Every test includes a package that must go, so a sweep that never comes fails the test.
- **What starts the sweep in AC1.** The 21st build, of a new state, starts it. Its fresh package is kept because it is
  under the age.
- **A package that a running build is writing.** This follows the issue's words, "a run is still writing". The package
  stands in `~/.deepbuild/builds` while one of that build's supervised runs hasn't yet been seen ending.
  - The suite watches the supervisor the host was given. It holds build A at the first point where one of A's runs has
    exited and a new file stands in `builds/`.
  - A build that writes its package only after all its runs have been seen ending can't be held this way. The test
    fails and names this reading.
  - The held file is aged past any age like the rest.
  - B must finish within 400 s while A is held.
- **"A sweep after the first" in AC3** is read as the sweep that runs after the second build. When it runs, the
  first's package is past its age and no record names it, and the second's receipt must still resolve. The suite
  doesn't say whether the second build rewrites the file or the sweep keeps a just-finished build's package.
- **"Keep one file"** means `~/.deepbuild/builds` holds exactly that one package once the sweep has removed the other
  one, with no leftover file of any name.

## At the base

At `31e57ce685` nothing removes a package:
- Each test fails at its sweep wait, naming the packages still there after 180 s.
- AC2 fails sooner: the base writes its package only after its last run has been seen ending, so build A finishes
  without being held, and the test names the reading above.

## How it runs

Build the workspaces once, then:

```sh
node scripts/throttle.mjs test --wait 120 -- npx vitest run tests/acceptance/6020 --testTimeout=1100000
```

The suite does 28 real builds: 21 in AC1, three at a time, 4 in AC2 and 3 in AC3. It runs alone (`lane.json`), and AC1
is listed as slow.
