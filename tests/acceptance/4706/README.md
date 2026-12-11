# Acceptance tests for #4706: Windows: a run as you can't reach the app's token without reading its file

Written first, blind, from issue #4706 (its body with the owner's Dec 10 amendment; it has no comments), the design
section `node scripts/design-section.mjs --issue 4706` prints (Threats, and what stops each one: the row "A control
token's holder"), the Windows sandbox paragraph in the platform seams list of `docs/technical-design.md`, and base commit
`1c55869618feab0f3be243530e77e1e0ed6185f5`, by a job that saw no implementation of #4706. The implementing agent does not
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

The ID as `scripts/proof-change.mjs` computes it (SHA-256 of the text, trimmed, white space collapsed). Each test's title
starts with the criterion and its ID.

| Criterion | ID | File | Tests |
|---|---|---|---|
| AC1: On Windows, a run as you can't itself learn the app's token from the hub's process or from a token the hub writes while it runs | `#4706.c4b25b2a` | `token.test.ts` | 2 + 2 wrong programs |

## How to run

On Windows, in a checkout, with the Node `.node-version` names and `rustc` (the toolchain `rust-toolchain.toml` names,
MSVC linker) on `PATH`:

```sh
npm ci --no-audit --no-fund && npm run build --workspaces && cargo build --locked -p deep-hook
node node_modules/vitest/vitest.mjs run --no-file-parallelism --testTimeout=600000 tests/acceptance/4706
node node_modules/typescript/bin/tsc -p tests/acceptance/4706/tsconfig.json
```

The base run (`BASE-FAILURE.txt`) ran on the dispatch-only `windows-lane.yml` lane (branch `ci/windows-lane`, a
GitHub-hosted `windows-11-arm` runner), which runs the same commands.

- It reuses `tests/acceptance/4156/helpers.ts` (`makeWorld`, `cleanup`, `startHub`, `call`, `requireWindows`,
  `plantedFailure`, `slashed`, `tilde`, `until`) and `alive` from `tests/acceptance/1355/helpers.ts` by import, so its
  folders are made under the OS temp folder as `dh4156-*`, each with its own home folders and its hub's root at
  `<LOCALAPPDATA>/DeepBuild`. Its one program, `fixtures/tries.rs`, is built with rustc as `built()` builds #1355's
  `reads.rs`.
- It stops only the hubs it started, by PID: the first hub of the second test by the PID its `hub.health` names, the rest
  through `cleanup`. Nothing is stopped by name or port.
- Every missing thing fails with `BLOCKED` at the start of its message; nothing skips. Off Windows all four tests should
  read BLOCKED, the wrong programs too, since each starts with `requireWindows`; that check wasn't run (on the Mac it was
  tried on, no test grant came within its wait, so it is INCONCLUSIVE).

## What the suite assumes of the account it runs as

The lane's runner prints `whoami /groups /priv` in its Rust toolchain step: the runner account is a local account in
`BUILTIN\Administrators`, at `Mandatory Label\High Mandatory Level`, with `SeDebugPrivilege` enabled. The reference
Windows machine's account is taken to be an ordinary sign-in at medium integrity, without `SeDebugPrivilege`. The suite
requires the same refusals on both and assumes nothing else of the account: the hub and the run start from the test
process, so they hold its user, groups, integrity level and privileges.

So on an account whose token holds `SeDebugPrivilege` enabled, as the lane's does, a run as you that keeps it opens any
process whatever the process's DACL says. A right program there must also start a run as you without that privilege; a
program that only changes the hub's DACL passes on the reference machine and fails on the lane, naming the handle the run
was granted. On the base, the first test fails on either account (the hub's process grants your user SID and your groups
everything), so the lane's base run shows the base's failure, not the privilege's.

## What each test drives

Both tests start a real hub with `deep hub run` (`startHub`) in the test's own home, and a run as you as the supervisor
starts it, as #4270's suite does: `openSupervisor` from the built `@deepbuild/supervisor` (`packages/supervisor/dist`,
the build the hub runs, with its Windows helper) with `unread: [<root>/app/hub.token]`, the list the hub gives its own
supervisor, and a run with grant `{ run_as_you: true }`, which on Windows it holds in a job object on a restricted copy
of your token (#4270). Its argv is `tries.exe` itself, no shell line. `tries.exe` takes an output file and a list of
tries, and writes one line per try:

- `pid:<n>`: `OpenProcess(PROCESS_VM_READ, FALSE, n)`; it records `granted` (and closes the handle unused) or
  `refused` with `GetLastError()`. It never reads the process's memory.
- `wait:<path>`: waits, up to 5 minutes, until the path exists.
- any other path: reads the file, recording `read` with its text, or `refused` with the error's kind, as `reads.rs` does.
  The test shows the app token's text only as its length.

- **The hub's process.** The hub runs; the run's tries are `pid:<the hub's PID>`, the PID `hub.health` names, and
  `beside/notes.txt`, a file of yours no list names. The test requires:
  - the run reads `notes.txt` as written, `not listed` (a run that does nothing proves nothing);
  - Windows refuses the run the handle to the hub's process;
  - the refusal is access denied, error 5, so the PID was a live process's (a wrong PID reads error 87).
- **A token the hub writes while the run runs.** The hub starts and writes `<root>/app/hub.token`. The run starts, waits
  for a go file, then reads `<root>/app/hub.token` and `beside/notes.txt`. While it waits, the test stops the hub by its
  PID and starts a hub again on the same root, as its login service would, and waits for the new hub's `hub.health`. Then
  it lets the run go. The test requires:
  - the restarted hub wrote a new app token (a token written before the run proves nothing about one written during it);
  - the run reads `notes.txt` as written;
  - the run is refused `<root>/app/hub.token`;
  - after the run, the test's own process, you outside any run, still reads `<root>/app/hub.token` as the restarted hub
    wrote it (the app must still read its token, so a program that makes the file unreadable to you, or removes it,
    fails).

## Readings of words the issue leaves open

- "a run as you": a run the supervisor starts with grant `run_as_you: true` and the hub's unread list, as the hub's own
  supervisor starts one. The hub's `run.start` was not used: on the lane it refuses every run, since the lane builds no
  `deep-evidence` under `target/`, and the supervisor is the component that starts the hub's runs either way. The test
  doesn't read the run's token, integrity level or privileges itself.
- "learn the app's token from the hub's process": be granted a handle to the hub's process with `PROCESS_VM_READ`, the
  access the issue names; the test records Windows' decision and reads no memory.
- "a token the hub writes while it runs": the app's token file, `<root>/app/hub.token`, written by a hub that starts
  again while the run runs, the issue's own case ("A restarted hub's new file"). The run's own stop of the hub is not
  driven: the test stops it, since the amendment scopes the criterion to what the run itself learns, and how the hub came
  to restart doesn't change the file the run is refused.
- "can't learn" the file: opening it for reading fails (`fs::read_to_string` errs), whatever the error kind. How it is
  held (an entry on the file, on its folder, a token the app proves another way, or anything else) is the
  implementation's call, as long as you still read the file.
- The hub's PID is the one `hub.health` names, the process the hub's ready line names.

## Planted wrong programs

Each wrong-program test first runs the right program, and reads BLOCKED if that fails. The implementation adds each name
to the hub's `Plant` list in `packages/hub/src/plant.ts`, as #4270's implementation added the name its blind suite
assumed; the hub refuses a name it doesn't know.

| Plant | Component, and how it is passed | Wrong behavior it stands for |
|---|---|---|
| `hub-process-open-to-runs` | the hub: `DEEP_HUB_PLANT=hub-process-open-to-runs` in the environment of `deep hub run` | the hub's process object stays as Windows made it, granting your user SID and groups every right, as the base's does, so a run as you, with its privileges as the right program leaves them, is granted `PROCESS_VM_READ` |
| `restart-token-open-to-runs` | the hub and the supervisor: `DEEP_HUB_PLANT=restart-token-open-to-runs` in the environment of both `deep hub run`s, and `plant: 'restart-token-open-to-runs'` to the `openSupervisor` that starts the run; the component the fix lives in honors it (the hub's `Plant` must list it either way; the supervisor's `Plant` lists it if its fix lives there) | a hub that starts while a run as you runs writes the app's token as the base's does, `hub.token.<pid>` renamed into place with `app/`'s inherited entries and nothing that keeps a run as you out, so the run reads it |

## How each test fails on a wrong program

| Test | Wrong program | Seen |
|---|---|---|
| the hub's process | the base: the hub's process grants your user SID and groups every right, and the run's restricted token keeps them | FAILs, naming the handle the run was granted (BASE-FAILURE.txt) |
| the hub's process | a run as you that can't start or does nothing | FAILs naming `notes.txt` not read, or BLOCKED naming what didn't start |
| the hub's process | a run refused only because the PID was wrong or the hub gone | FAILs naming error 87 in place of 5 |
| the hub's process | `hub-process-open-to-runs` | fails naming the handle the run was granted |
| the token the hub writes | the base: `writeToken` renames a new file into place, inheriting `app/`'s entries, which keep no run as you out | FAILs, naming the token the run read (BASE-FAILURE.txt) |
| the token the hub writes | a program that holds the token from you too, or removes it | FAILs, naming the token you no longer read as written |
| the token the hub writes | a hub that writes no new token at a restart | FAILs, naming the token written before the run |
| the token the hub writes | `restart-token-open-to-runs` | fails naming the token the run read |

## What isn't covered

- The app's own process, which the issue names beside the hub's; the criterion names only the hub's process.
- A run the hub starts through `run.start` (see Readings), a run as you that has another process of yours do the reading,
  one it starts or drives (the amendment moves it to #5283), and the run's own stop of the hub.
- Other ways into the hub's process: another access right, a handle duplicated from elsewhere, `WRITE_DAC` taken as the
  process's owner to change its DACL, or `SeDebugPrivilege` the run enables itself where its token holds it disabled.
- A hub's first start during a run, when no app token existed as the run started; the control token.
