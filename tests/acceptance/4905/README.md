# Acceptance tests for #4905: an idle hub re-reads the agents' reach with nothing changed

Written first and blind from issue #4905, `docs/technical-design.md` and base commit `7eea0e46c` (origin/main, "Merge
pull request #4963"), by a job that never saw an implementation of #4905, another branch or worktree. The implementing
agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## Criterion

| Criterion | ID | Test |
|---|---|---|
| `tests/acceptance/2648/files.test.ts` passes on the reference Mac | `#4905.5438b372` | `idle-reach.test.ts` |

The ID is `#4905.` and the first 8 hex of the SHA-256 of the checkbox text, trimmed and white space collapsed, as
`scripts/proof-change.mjs`'s `criterionId` computes it (checked by running that formula on the text).

## The surface

The criterion names a suite file, and the issue's Proof names the command:
`npx vitest run --root tests/acceptance/2648 --no-file-parallelism files.test.ts`. The test runs exactly that (vitest
from this checkout's `node_modules`, the same arguments, with a verbose and a JSON reporter added so the outcome can be
read), from the repo root, with the parent run's `VITEST*` variables left out so the child is a run of its own.

It passes only when all of these hold:

- the run reports one test file, `tests/acceptance/2648/files.test.ts`, and nothing else;
- that file ran a test named with `#2648.db254030` (AC1), and every such test reads `passed`;
- the file reads `passed`;
- the command exits 0.

A run that writes no report is `BLOCKED`, as is a checkout without the file or without vitest. A `BLOCKED:` failure
inside #2648's test (its hub ended, its counter didn't load) comes through as that test's failure, so it never passes.

## Why this proves the criterion

"That file passes" is a fact about running that file, so the test runs it rather than restating its reading through
#2648's helpers: a copy of AC1's judgement here could drift from the file the criterion names, and the file is itself
a blind suite no one edits. The test can't pass on nothing: with no report, no file result, no AC1 test, a non-passed
status or a non-zero exit it fails, and each of those is what a stubbed run would give.

The wrong program is the merge base: there AC1 fails at its first assertion, the idle hub opening the agents' reach
files over the 60 s window (the issue's reading: 45 opens at `c228d141b`, read most Claude Code's `settings.json`).
This test then fails naming `#2648.db254030` with #2648's own failure message. See BASE-FAILURE.txt.

## Running

On macOS with Node 24, after `npm ci`, `npm run build --workspaces` and `cargo build -p deep-hook` (#2648's hub needs
`target/debug/deep-hook`), from the repo root:

```sh
npx vitest run --no-file-parallelism --testTimeout=900000 --silent=false --reporter=verbose tests/acceptance/4905
npx tsc --noEmit -p tests/acceptance/4905
```

The run takes about as long as #2648's `files.test.ts` (about 80 s idle, longer under load). `lane.json` puts the folder
on `alone`, reason `binary` (the hub needs deep-hook under `target/`), and on `slow`. With `--root`, the child writes
`tests/acceptance/2648/node_modules/.vite/`; delete it before committing.

## Readings where the issue leaves a choice, and what could not be decided

1. **"On the reference Mac"**: the issue's reference Mac is a Mac17,10. The test can't tell which Mac runs it and
   doesn't try: it judges the file's outcome on whatever Mac runs it, and the run record names the machine. A run on
   another machine is the reader's to weigh.
2. **The issue's Scope** (find what wakes `agents-reach`, stop it when nothing it reads changed) has no criterion of
   its own beyond AC1's counts, so no test here names the cause (the `appended` path, a beat, the ten-minute check).
3. **#2648's other files** are not run: the criterion names `files.test.ts` only.
4. **The file's own content** is not checked against the merge base here; that #2648's suite stays unedited is the
   repo's rule for blind suites, not this criterion's.
5. **Load.** #2648's AC1 counts calls, not time, so load mostly lengthens the run. A run whose hub ends in the window is
   `BLOCKED` by #2648's own check.

## Files

- `idle-reach.test.ts`: the test.
- `lane.json`: alone (binary) and slow.
- `tsconfig.json`: type check of the folder, as #2648's.
- `BASE-FAILURE.txt`: the run at the base.
