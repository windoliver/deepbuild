# Acceptance tests for #4288: scripts started through a linked path skip their body and exit 0

Written first and blind, at base commit `63c085dc6` ("Merge pull request #4244 …"), from issue #4288's body, the
design sections `node scripts/design-section.mjs --issue 4288` names (Parallel proof: Scheduling; How runs become one
of five verdicts) and the base, before any implementation. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- **The issue**, #4288, its body only.
- **The design**, as `design-section.mjs --issue 4288` printed it, and `AGENTS.md`.
- **The base**, for surfaces only: `scripts/lease`; `scripts/throttle.mjs` (`folder()`, `testRunner`, the
  `DEEP_THROTTLE_TABLE` rule, the `granted` log line, its two guards); the guard line and the usage or first output of
  each of the eighteen scripts; `scripts/proof-binaries.mjs` (`watchBinaries` and its forked watcher);
  `scripts/lanes.mjs` (the `lint` lane's commands, `lane.json` reading); `scripts/lanes-lists.mjs` (`LANE_FILE`);
  the `--root <dir>` reading of the lint-lane scripts (`exit-lint.mjs` and its siblings); the guards of the seven
  scripts that compare the real path today; the four job tools under `packages/jobs` with the guard;
  `scripts/proof-change.mjs` (`criterionId`); `tests/acceptance/4156` (helpers, README, `lane.json`, `tsconfig.json`,
  BASE-FAILURE.txt); `tests/lease-admitted-run.test.mjs` (how a test gives the throttle its own table);
  `tests/vitest-setup.ts`.

No branch, worktree, pull request or session working on #4288 was read.

## Criteria to tests

IDs as `scripts/proof-change.mjs` computes them (SHA-256 of the criterion's text, trimmed, white space collapsed, first
8 hex). Each test's title starts with its criterion and ID.

| Criterion | ID | File | Tests |
|---|---|---|---|
| AC1: `scripts/lease sh -c 'echo RAN; exit 7'` from a copy of `scripts/` reached through a link prints `RAN` and exits 7 | `#4288.4addc9ba` | `lease.test.ts` | 1 + 1 wrong program |
| AC2: each of the eighteen does the same through the link as by its real path; `bays.mjs` prints its usage and exits 2 | `#4288.98d2737e` | `bodies.test.ts` | 2 + 1 wrong program |
| AC3: the lint fails three planted guards, naming file and line, and passes the seven real-path scripts | `#4288.cd239147` | `lint.test.ts` | 1 + 1 wrong program |
| AC4: `import('./throttle.mjs')` neither waits for a grant nor exits | `#4288.39612417` | `import.test.ts` | 2 + 1 wrong program |

## How to run

On macOS or Linux, in a checkout with Node 24.22 or newer, `git` and `sh`:

```sh
npm ci --no-audit --no-fund && npm run build --workspaces --if-present
node node_modules/vitest/vitest.mjs run tests/acceptance/4288
node node_modules/typescript/bin/tsc -p tests/acceptance/4288/tsconfig.json
```

The workspace build is only there because `vitest.config.ts` needs it to load. No test needs cargo, a built CLI, a hub
or the network. A missing prerequisite (no `node_modules`, no base commit for `git show`, git that can't commit, a
Windows machine) fails with a message that starts with `BLOCKED`. Nothing skips.

- Each test makes its own folder under the OS temp folder as `dh4288-*`, and removes it afterwards. That folder holds
  `dh4288-copy/` and `dh4288-link`, a symlink to it. `dh4288-copy/` holds a copy of the checkout's `scripts/`, its
  `node_modules` as a link to the checkout's, and the few files the named invocations read (`packages/hub/package.json`,
  `crates/deep-canvas/src/craft.json`, an empty `packages/contracts/schemas/`).
- Every child gets its own `HOME` and `TMPDIR`, `DEEP_THROTTLE_TABLE` set to a folder of the test's own, and
  `PATH` set to a folder holding a link to this Node plus `/usr/bin:/bin:/usr/sbin:/sbin`, so no `deep` and no cargo
  are found. No child inherits `DEEP_*`, `XDG_*`, `CLAUDE*`, `CODEX*`, `ANTHROPIC_*`, `OPENAI_*`, `AWS_BEARER*`, `GH_*`,
  `GITHUB_*`, `GIT_*`, `NODE_OPTIONS`, `NODE_TEST_CONTEXT`, `MAKEFLAGS`, `CARGO_MAKEFLAGS` or `MFLAGS`.
  `GIT_CEILING_DIRECTORIES` is the test's folder, so no script finds the real checkout's git above it.
- The throttle keeps its table in `DEEP_THROTTLE_TABLE` only inside a test run, which it recognises from vitest in the
  process's ancestry. These tests run under vitest, so the machine's table at `~/.deepbuild/throttle` is never touched.
- Every process is a direct child started with a timeout and `SIGKILL`. Nothing is stopped by name or port.
- `lane.json` puts the folder in a lane of its own and marks `bodies.test.ts` and `lint.test.ts` slow. The lint test
  runs every command of the lint lane, and the body test runs 38 Node processes.

## What each test drives

- **AC1** (`lease.test.ts`). `<dir>/dh4288-link/scripts/lease sh -c 'echo RAN; exit 7'` with `DEEP_LEASE_WAIT=1`. Its
  stdout must hold a `RAN` line, it must exit 7, and the test's own table must log a `granted` line of class `build`.
  The third check is the "runs the command under its grant" of Scope. The wrong program puts the base's
  `throttle.mjs`, as `git show 63c085dc6:scripts/throttle.mjs` gives it, in the copy. The test then fails with "never
  ran its command: it printed no RAN line" and `"status":0`.
- **AC2** (`bodies.test.ts`).
  - `node <copy>/scripts/bays.mjs` and `node <link>/scripts/bays.mjs`, no arguments: each must print
    `BLOCKED bays: usage: bays.mjs <base|change> -- <command>` and exit 2.
  - Each of the eighteen scripts is started by `node <copy>/scripts/<s> …` and by `node <link>/scripts/<s> …`. The test
    then requires the same stdout, stderr, exit status and signal from both, with the link's path written as the copy's.
    The invocations: `affected.mjs --list`; `agent-eval.mjs`; `app-copy-lint.mjs confirm`; `bays.mjs`;
    `budget-table.mjs`; `canvas-skill.mjs --check`; `config-eval.mjs`; `known-failures-record.mjs`; `lifecycle.mjs`;
    `player-sets.mjs --root <empty>`; `player-shaders.mjs --root <empty>`; `proof-binaries.mjs <folder>`;
    `shards.mjs <empty> 1`; `skill.mjs`; `throttle.mjs` and `throttle.mjs load --x` (one for each of its two guards);
    `tool-load.mjs`; `train.mjs`; `verdict-proofs.mjs nope`.
  - Every invocation except one prints a usage line, a BLOCKED, INVALID or FAIL line, or an error from its body, and
    exits non-zero (`lifecycle.mjs` exits 2 on its usage). None of them writes or builds anything, but four go no
    further than an error in the copy: `canvas-skill.mjs` (no cargo), `skill.mjs` (no `docs/`), `tool-load.mjs` (no
    `packages/hub/dist`) and `shards.mjs` (no git there).
  - The exception is `proof-binaries.mjs`, whose body is the watcher `watchBinaries` forks: it removes a run's folder
    when its parent's IPC channel closes. The test starts it with an IPC channel, and a preload tells the test when the
    script has added its `disconnect` listener. The test then closes the channel and reads whether the folder is gone.
    By the real path it is gone. At the base, through the link, it stays.
  - A guard is only a check here if the real-path run of each invocation shows that its body ran: a non-zero exit, or
    any output, or for `proof-binaries.mjs` the folder removed. If one doesn't, the test reads BLOCKED and names it.
  - The wrong program puts the base's `verdict-proofs.mjs` in a copy whose other scripts are right. The test must fail
    with `differ: ["verdict-proofs.mjs"]`, the planted script named, and no other.
- **AC3** (`lint.test.ts`).
  - Two git checkouts, each with an empty `packages/jobs/`. The first holds the three planted scripts:
    - `scripts/dh4288-equal.mjs`, guard `process.argv[1] === fileURLToPath(import.meta.url)` on line 3;
    - `scripts/dh4288-file-url.mjs`, guard ``import.meta.url === `file://${process.argv[1]}` `` on line 2;
    - `scripts/dh4288-resolved.mjs`, guard `resolve(process.argv[1]) === fileURLToPath(import.meta.url)` on line 4.
  - The second holds the base's `lanes.mjs`, `reach.mjs`, `issue-time.mjs`, `studied-names.mjs`, `search-reading.mjs`,
    `advisories.mjs` and `color-literal-guard.mjs`, byte for byte.
  - The test reads the `lint` lane's commands from `scripts/lanes.mjs` (`checks`) and runs each `node scripts/<x>.mjs …`
    command with `--root <planted checkout>`, from the repo. The lint is the command whose output names the most planted
    scripts as `<file>:<line>`. That run must name all three, each at its guard's line, and must exit non-zero. Then the
    same command with `--root <seven checkout>` must name none of the seven and exit 0.
  - The wrong program is a copy of `scripts/` whose lint file is replaced by one that knows only the
    `=== fileURLToPath(import.meta.url)` form. The test must fail on `scripts/dh4288-file-url.mjs:2`.
- **AC4** (`import.test.ts`).
  - The test itself runs `await import(<checkout>/scripts/throttle.mjs)`. It must get `acquire` back, and
    `process.exitCode` must not change.
  - A child program is started with a throttle command line,
    `node imports-throttle.mjs build --wait 1 -- sh -c 'echo BODY; touch …'`. The program imports the copy's
    `throttle.mjs` and then prints its exports. Its output must hold no `BODY`, the test's table must log no `granted`
    line, the program must print its exports line with `acquire` and `release` in it, and it must exit 0.
  - A command line in the child is needed because a guard only counts when `process.argv` looks like a command. Without
    that, a fix that drops the guard would show nothing.
  - The wrong program is the base's `throttle.mjs` with both `process.argv[1] === fileURLToPath(import.meta.url) && `
    guards removed. On import it asks for a grant and runs the command, so the test fails.

## Readings of words the issue leaves open

- **"A lint in the lint lane"**: a `node scripts/<x>.mjs …` command in the `lint` lane of `scripts/lanes.mjs`'s
  `checks`, run with `--root <checkout>` the way more than twenty lint-lane scripts take a checkout (`exit-lint.mjs`,
  `command-lint.mjs` and others). The issue names no file, so the test finds the lint by its output and not by its
  name.
- **"Naming the file and the line"**: the output holds `<path from the root>:<line>`, such as
  `scripts/dh4288-equal.mjs:3`, with no digit after it. Where on the line it appears, and what words go round it, is
  left to the lint.
- **"Refuses" and "passes"**: refuses means a non-zero exit on the planted checkout. Passes means exit 0 on a checkout
  holding the seven, with none of them named. The test lets the lint print other findings about a checkout that
  holds only scripts. That is why each checkout holds no other source, so other lints in the lane find nothing of
  theirs.
- **The four job tools under `packages/jobs`.** Scope says the lint refuses "a job tool under `packages/jobs`" whose
  guard compares `process.argv[1]` unresolved, and puts the four tools that carry the guard today out of the task. The
  four are typeset, urdf, table and lottie, each `import.meta.url === pathToFileURL(process.argv[1]).href`. Because
  their bytes are part of a package's digest, they keep their guard. So the lint must not fail the repo for them: it
  must exempt them by name or path, or the lint lane goes red on main. These tests don't fix which of the two it does.
  The planted checkouts' `packages/jobs/` is empty, and no test reads the real repo's lint result.
- **"The same lines and exits with the same status"**: stdout, stderr, the exit status and the signal are the same,
  after the link's path in the output is written as the copy's. A script that prints its own path prints the path it
  was started by, and the issue's "same lines" is read as the same work.
- **"At any depth of the path"**: the link the tests make is the folder that holds `scripts/`, one level up from the
  script, and the temp folder above it is itself a link on macOS (`/var` → `/private/var`). A link at another depth
  isn't tried.
- **"Neither waits for a grant nor exits"**: no `granted` line in the table, no command run, the importer's code runs
  on after the `await`, and it exits 0 of its own accord. In the test's own process, the exit code is unchanged.

## How each test fails on a wrong program

- AC1: the base's comparison in `throttle.mjs` skips the body through the link, so `lease` exits 0 with no `RAN`.
  Shown by the planted twin, and by the base itself.
- AC2: any one of the eighteen that keeps the base's comparison differs between its two paths. The planted twin shows
  that the test names that script and only that one. If an invocation stopped running a script's body, its real-path
  run would show no sign and the test would read BLOCKED in place of PASS.
- AC3: a lint that misses any of the three guard forms fails on that file's line. A lint that refuses `realpathSync`
  guards fails on the seven. A lint missing from the lane fails, naming the commands the lane runs.
- AC4: a throttle with no guard runs the command and takes a grant on import, as the planted twin shows.

## What isn't covered

- Windows. No criterion asks for it, and the tests read BLOCKED there.
- A checkout moved while a script runs (out of scope in the issue).
- `affected.mjs --list` beyond the line it prints with no merge base. The copy has no git, so both paths stop at
  `BLOCKED affected: no merge base with origin/main`, which `main()` prints. A full selection needs cargo and a git
  checkout.
- The rest of each script's work past the invocation named above, and the four job tools' own behavior.
- Whether the real repository passes the new lint (the lint lane's own run proves that).

## Twins

Added after the suite was written, for the proof lane (`node scripts/proof.mjs before`), for the two criteria the base
can't prove: AC3's lint doesn't exist on the base, so its test throws before an assertion, and AC4 passes on the base,
whose guard already keeps an import from running the body. Each twin is a `lines.json` laid over the change's file, its
`find` lines matched once in the change as it was read (`fix/4288-linked-path-guard`).

| Criterion | Twin | What it plants | Fails at the assertion of |
|---|---|---|---|
| `#4288.cd239147` | `guard-lint-misses-file-url` | `scripts/main-guard-lint.mjs` reads a comparison only as `argv === own`, never `own === argv`, so it misses ``import.meta.url === `file://${process.argv[1]}` `` | the lint test: it names no `scripts/dh4288-file-url.mjs:2` |
| `#4288.39612417` | `throttle-body-on-import` | `scripts/throttle.mjs` with `import.meta.main &&` dropped from both guards, the issue's "planted fix that drops the guard" | the test-program test: `BODY` printed. The in-process test fails here at `process.exit`, inside throttle.mjs, which is no assertion |
| `#4288.39612417` | `throttle-exit-code-on-import` | `scripts/throttle.mjs` that sets `process.exitCode = 2` when imported | the in-process test (exit code set) and the test-program test (exit 2) |

The three in-test wrong-program tests, AC3's and AC4's here and AC1's and AC2's on the base, read `BLOCKED` on every
twin, since the right-program run they check first fails there too. No twin proves them.
