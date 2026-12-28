# Acceptance tests for #4270: Windows: a run as you can't read the app's token

Written first, blind, from issue #4270 (its body; it has no comments), the design section
`node scripts/design-section.mjs --issue 4270` prints (Threats, and what stops each one: the row "A control token's
holder") and base commit `2978698ce`, by a job that saw no implementation of #4270. The implementing agent does not edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

The ID as `scripts/proof-change.mjs` computes it (SHA-256 of the text, trimmed, white space collapsed). Each test's
title starts with the criterion and its ID.

| Criterion | ID | File | Tests |
|---|---|---|---|
| AC1: On Windows, a run as you can't read a file the supervisor's `unread` list names | `#4270.1aa8be81` | `unread.test.ts` | 1 + 1 wrong program |

## How to run

On the reference Windows machine, in a checkout, with Node 24.22 or newer first on `PATH` (this machine's own Node is
24.18.0, so the runs here used a portable 24.22.3) and `rustc` (the toolchain `rust-toolchain.toml` names, MSVC linker)
on `PATH`:

```sh
npm ci --no-audit --no-fund && npm run build --workspaces
node node_modules/vitest/vitest.mjs run --no-file-parallelism tests/acceptance/4270
node node_modules/typescript/bin/tsc -p tests/acceptance/4270/tsconfig.json
```

- It reuses `tests/acceptance/4156/helpers.ts` by import (`makeWorld`, `built`, `cleanup`, `blocked`, `plantedFailure`,
  `requireWindows`, `slashed`, `tilde`), so its folders are made under the OS temp folder as `dh4156-*`, with their own
  home folders, and `requireWindows` wants `packages/cli/dist/main.js` built too. It starts no hub and no process but
  the supervisor's run, which the supervisor stops; nothing is stopped by name or port.
- Every missing thing fails with `BLOCKED` at the start of its message; nothing skips. Off Windows both tests read
  BLOCKED, the wrong program too.
- `lane.json` says the folder runs alone, as #4156's does: it runs this checkout's built supervisor and its Windows
  helper, and builds a program with rustc.

## What each test drives

- **AC1** (`unread.test.ts`). `openSupervisor` from the built `@deepbuild/supervisor` (`packages/supervisor/dist`, the
  build the hub runs, with its Windows helper), with `unread: [<dir>/beside/hub.token]`, the list the hub fills with
  `<root>/app/hub.token`. A run started with grant `{ run_as_you: true }`, which `job-object.ts` holds in a job object
  only; its argv is `reads.exe` (#1355's `fixtures/reads.rs`, built with rustc) itself, no shell line, the smallest
  run there is, reading `beside/notes.txt`, not listed, then `beside/hub.token`, listed, and writing what it read or
  was refused to `out/tries.txt`. The test requires:
  - the run reads the unlisted file, `not listed` (a run that reads nothing proves nothing);
  - the run is refused the listed file;
  - after the run, the test's own process, you outside any run, still reads the listed file as it was written,
    `the app token` (the app must still read its token, so a program that makes the file unreadable to you, or removes
    it, fails).

## Readings of words the issue leaves open

- "a run as you": a run the supervisor starts with grant `run_as_you: true`, which on Windows today runs in a job object
  only, at your integrity and with your token. The test doesn't read the run's token or integrity level itself.
- "can't read": opening the file for reading fails (`fs::read_to_string` errs), whatever the error kind. How it is held
  (a DACL deny for a restricted token, a token the app proves another way, or anything else) is the implementation's
  call.
- The listed file is any file the list names, here one named `hub.token` beside an unlisted one; the hub passing
  `<root>/app/hub.token` as the list is the hub's own and not driven here.

## How each test fails on a wrong program

| Test | Wrong program | Seen |
|---|---|---|
| AC1, run as you | the base: `job-object.ts` passes no `--unread` to a run as you | FAILs, naming the listed file read (BASE-FAILURE.txt) |
| AC1, run as you | a program that holds the file from you too, or removes it | FAILs, naming the listed file you no longer read as written |
| AC1, run as you | a run that reads nothing, or can't start | FAILs naming the unlisted file not read, or BLOCKED naming what didn't start |
| AC1, wrong program | supervisor option `plant: 'unread-unheld-as-you'` (assumed plant, which the implementation adds to `Plant` in `packages/supervisor/src/types.ts`): the Windows backend holds the unread list at low integrity and in an AppContainer as before, but passes nothing of it to a run as you, as the base does | fails naming the listed file the run as you read; runs only when the right program passes, else BLOCKED. A supervisor that ignores the plant name reads the right program's PASS, and the test fails |

## What isn't covered

- The hub's own list (`<root>/app/hub.token`) as the hub passes it to the supervisor, and `deep` commands reading it.
- A run as you's child processes, a run as you started through a shell line (`/bin/sh -c`), and other spellings of the
  listed path (short names, `\?\`, a link to it); the test reads the path as the list names it.
- The control token, which the issue says a run as you also reads; the criterion names only the `unread` list.
- A run at low integrity or in an AppContainer (#4156's AC3 covers low integrity).
