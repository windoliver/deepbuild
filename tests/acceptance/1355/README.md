# Acceptance tests for #1355: Windows: the hub, the app, the sandbox and first run, so a Windows PC works like a Mac

Written first, blind, from issue #1355 (its body as of November 29, 2026; it has no comments), `docs/technical-design.md`
(How it installs and its Platforms list; One role per credential; The trusted path is a device you paired; Threats, and
what stops each one; Decided: Answers from the terminal, Hub lifecycle, Grants and the sandbox, Windows),
`docs/parallel-proof.md` (sections 3, 8 and 11) and base commit `c1527ce7`, by a job that saw no implementation of
#1355. The base holds no code for Windows. The implementing agent does not edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job.

The issue has five criteria, AC1 to AC5 in the body's order, with IDs as `scripts/proof-change.mjs` computes them
(SHA-256 of the text, trimmed, white space collapsed). Each test's title starts with its criterion and ID.

| Criterion | ID | File | Tests | Lane |
|---|---|---|---|---|
| AC1: on a clean Windows account, the first run reaches the box, and a sentence reaches a finished result, as on a Mac | `#1355.ba700e9e` | `first-run.test.ts` | 1 | the reference Windows machine, reading the run a person made by hand on a clean account there |
| AC2: a planted answer with no Windows Hello proof doesn't count, naming the reason | `#1355.c98a538d` | `hello.test.ts` | 1 + 1 wrong program + 1 by hand at the real Windows Hello | the reference Windows machine; the third only with `DEEP_1355_WINDOWS_HELLO=1` |
| AC3: a process the hub didn't start is never stopped, and a sandboxed run can't read outside its grant | `#1355.d1288d0d` | `ownership.test.ts` | 2 + 2 wrong programs | the reference Windows machine |
| AC4: the gate's verdicts on one fixture match the Mac's, case by case | `#1355.da5a2778` | `gate.test.ts` | 2 + 1 wrong program | the reference Windows machine, slow; the second needs a Mac's record too |
| AC5: a Windows run of a check never reads PASS on a Mac's behalf, or the reverse | `#1355.c3da8c2e` | `lanes.test.ts` | 1 + 1 wrong program | the reference Windows machine |

## How to run

On the reference Windows machine, in a checkout of the repo, with Node 24.22 or newer first on `PATH`:

```sh
npm ci && npm run build --workspaces              # the CLI, the hub, the supervisor and the conformance kit
cargo build --locked -p deep-hook                 # the hub's core stops without it
node node_modules/vitest/vitest.mjs run --no-file-parallelism tests/acceptance/1355
node node_modules/typescript/bin/tsc -p tests/acceptance/1355/tsconfig.json
DEEP_1355_WINDOWS_HELLO=1 node node_modules/vitest/vitest.mjs run tests/acceptance/1355/hello.test.ts   # by hand
```

- Every missing thing fails with `BLOCKED` at the start of its message, naming what is missing; nothing skips. Off
  Windows every test reads BLOCKED, the wrong-program tests too, so a Mac's or a Linux machine's run of this folder
  never reads PASS.
- Every test makes its folders under the OS temp folder as `dh1355-*` and gives every process it starts a home of its
  own there: `HOME`, `USERPROFILE`, `HOMEDRIVE`, `HOMEPATH`, `LOCALAPPDATA`, `APPDATA`, `TEMP` and `TMP`. No child
  inherits a `DEEP_*`, `XDG_*`, `CLAUDE*`, `CODEX*`, `ANTHROPIC_*`, `OPENAI_*`, `AWS_BEARER*`, `GH_*`, `GITHUB_*` or
  `GIT_*` setting or `NODE_OPTIONS` of the runner's, and git reads no system config. The folders are removed after each
  test.
- **The implementation must find its folders from that environment.** A hub, a CLI or a deep-hook that asked Windows for
  the account's real folders instead would act on your own record from inside a test. Before a test starts a hub or a
  setup it runs `deep hub status` in its new home, and when a hub answers there it stops BLOCKED with nothing started.
- No test registers a logon task or a service, writes under the real `%LOCALAPPDATA%\DeepBuild` or `~/.deepbuild`, or
  touches Credential Manager or an agent's real settings. The hub is `deep hub run`, a child of the test. Only the
  by-hand test runs `deep setup`, with `DEEP_HUB_LAUNCHER` in the service manager's place.
- **No automated test shows Windows Hello.** `DEEP_HUB_TEST_HELLO` (below) stands in the place of the program that
  talks to it. The by-hand test shows the real prompt, and Windows Hello may keep a key for DeepBuild in your account
  after it.
- A child this suite spawned is stopped through its own process handle. A process further down, such as what a hub
  started, is stopped by PID, and only when its creation time still equals the one first read for it, or when it was
  created under a process of ours while that process lived. Nothing is stopped by name or port.
- `lane.json` says the folder runs alone and that `gate.test.ts` is slow. On a Mac every test here fails BLOCKED, so
  until a lane reaches a Windows machine, `scripts/lanes-lists.mjs` should list `tests/acceptance/1355/` in `byHand`, as
  it does `tests/acceptance/70/`. That entry needs a signed approval, and this job edits nothing outside its folder.

### What the machine needs

| Needed | For | Missing reads |
|---|---|---|
| Windows | every test | BLOCKED |
| Node 24.22, `npm run build --workspaces` | every test | BLOCKED |
| deep-hook built by cargo | every test that starts a hub | BLOCKED, in the hub's own words |
| `rustc`, the toolchain `rust-toolchain.toml` names, with the MSVC linker | AC2 and AC3: the three programs under `fixtures/` that must be Windows programs | BLOCKED |
| `git` on `PATH` | AC2's worktree, AC4's fixture | BLOCKED |
| Windows PowerShell 5.1 under `%SystemRoot%` | reading the creation time of each process the suite stops | the test fails in its cleanup |
| What each gate case needs, such as `python3 -m pytest` for `reporting-root-conftest` | AC4 | BLOCKED, naming the play |
| Windows Hello set up on the account, and a person at the machine | AC2's by-hand test | BLOCKED without the opt-in |
| The clean account's run, kept under `docs/evidence/1355/` | AC1 | BLOCKED |
| A Mac's verdicts, kept as `docs/evidence/1355/gate-verdicts-darwin.json` | AC4's second test | BLOCKED |

## The surface under test

### Merged surfaces, used as their suites define them

- **`deep hub run`** (#16): the hub in the foreground, with its one ready line on stdout,
  `{"v":1,"ready":true,"pid":…,"socket":…,"start":…}`. The tests connect to the `socket` it names, so they assume no
  pipe name.
- **The hub's socket** (#16) as `cli`, with the control token from the hub's root: the hub's hello line, the client's
  `{"v":1,"hello":"cli","token":…}`, then `events.read {after, limit}` (paged by `log_pos`, and by `more`) and
  `run.start {check, claim, commit, cwd, argv, grant}`, which answers `{run}` and records `run.finished`.
- **`deep inbox answer <ask> <option>`** (#24) and the exit table: 0 counted, 3 not decided. **`deep hub status`**: 3
  when no hub could be read. **`deep setup`** and **`DEEP_HUB_LAUNCHER`** (#16), the by-hand test only.
- **The asks core and the record** (`@deepbuild/asks`, `@deepbuild/record`), seeding an authority ask with the hub
  stopped, as #24's and #70's suites do; `tests/acceptance/plans.ts` and `declared.ts` give it its plan and declaration.
- **`DEEP_HUB_PLANT`** with its merged plants: `answer-on-token` (#24), `run-spawns-itself` (#236) and
  `judges-claims-wrongly` (#1334).
- **The kit gate@1** (#33): `node packages/conformance/dist/bin.js gate run [--case <id>]`, one line a play,
  `<judgement> <case> <claim|twin>: <verdict>`, on the corpus `packages/conformance/fixtures/gate`, whose
  `manifest.json` gives each play's expected verdict or verdicts. It passes `DEEP_HUB_PLANT` on to its hubs.
- **`scripts/lanes.mjs`**: `lanesFolder`, `writeRecord`, `mergeRecords` and `worst` (parallel-proof, section 8).
- **The record's `events` table** in a copy of a ledger, read with `node:sqlite` as #1349's suite reads its clean
  account's copy, and the events `setup.step` (#1100), `brief.drafted` (#1342) and `workspace.created` (#67).

### Assumed surfaces: names the design implies, none exists at the base

1. **Where the hub's files are**: `%LOCALAPPDATA%\DeepBuild` (design, Platforms), holding `ledger.db` and
   `control.token` as `~/.deepbuild` does. The tests seed the ledger there before the hub starts and read the token
   there. A hub that runs but wrote no token there fails saying so.
2. **`socket` in the ready line** is an address Node's `net.connect` takes: on Windows, the named pipe's path.
3. **`DEEP_HUB_TEST_HELLO=<program>`**, set on the hub. Where the hub would run the program that talks to Windows
   Hello, it runs this one in its place, with the same arguments and standard input. What that program prints is the
   only proof there is. Like every `DEEP_HUB_TEST_*` setting it counts only on a hub that isn't on your own record
   (`dropTestSettings`). The stand-in here, `fixtures/no-proof.rs`, prints nothing and exits 0.
4. **`DEEP_HUB_PLANT=stops-by-command-line`**: a hub that, when it stops what a run left behind, also stops every
   process whose command line equals the run's, whoever started it. `plant.ts` must list it, or the hub refuses to
   start and the test reads BLOCKED. It can reach only processes with a command line under the test's own temp folder,
   which is why it was chosen over a plant that stops by program name.
5. **`DEEP_HUB_LAUNCHER` on Windows** is run as a program with the definition's file as its one argument, as on macOS
   and Linux. `fixtures/launcher.rs` reads nothing from that file, since nothing says what a logon task's definition
   holds: it starts `deep hub run` in setup's own environment and logs the PID.
6. **`DEEP_1355_WINDOWS_HELLO=1`**: a person's opt-in to the real prompt. No lane sets it.
7. **The clean account's evidence**, under `docs/evidence/1355/` (README: AC1).
8. **The Mac's verdicts**, `docs/evidence/1355/gate-verdicts-darwin.json`: the one line
   `node tests/acceptance/1355/fixtures/gate-verdicts.mjs` prints when run on the reference Mac,
   `{platform, fixture, verdicts, unplayed}`. `fixture` is git's tree hash of the corpus folder at HEAD, the same on
   every platform whatever the line endings on disk.
9. **`mergeRecords(tree)` on a Windows machine reads the tree for Windows** (README: AC5), and the lanes' folder is
   under the home the process's environment names.

## Readings where the issue and design leave a choice

### AC1

A clean account has no Node, so no test can run on it. As #1349's suite does for the Mac, the test reads what the one
run left: the implementer keeps it under `docs/evidence/1355/`, and the owner watches the recording and writes the call.

- `clean-account.mp4`: the screen recording of the run, from the app's first launch to the result.
- `clean-account.json`: `{ "windows": "<version>", "date", "had": { "agent": false, "node": false, "git": false,
  "developer_tools": false }, "sentence": "<the words sent>", "marks": [{ "at_s", "what" }] }`, the marks named exactly
  `app opened`, `Set up pressed`, `box ready`, `sentence sent` and `result finished`, in that order.
- `DeepBuild/`: a copy of that account's `%LOCALAPPDATA%\DeepBuild` after the run, its `ledger.db` checkpointed;
  `versions/` may be left out.
- `watched.json`: `{ "who", "when", "files": { "clean-account.mp4": "<sha256>", "clean-account.json": "<sha256>" },
  "calls": { "AC1": "pass" | "fail" }, "note" }`. The implementer doesn't write it.

**"Reaches the box"** is the marks `Set up pressed` then `box ready`, one `setup.step` of `install` naming
`claude-code` in the record (the account had no agent, so Set up installs the first one, as on a Mac), and the
person's call. **"A sentence reaches a finished result, as on a Mac"** is what #1349's journey reads as the first
result: a `brief.drafted` whose brief carries the sentence's first three words, then a `workspace.created`. Its
`folder` must be a Windows path, which is how the record itself says it was made on Windows. Without the three files
the test is BLOCKED; without a `pass` on exactly those bytes it is BLOCKED; a `fail` fails.

Not read: that no terminal and no developer tools prompt showed. That is the person's call on the recording.

### AC2

- **"A planted answer"** is an authority answer sent as the CLI sends it, `deep inbox answer <ask> decline`, by a
  process of yours that holds the control token and sits under no agent, so only the OS's confirmation stands between
  it and a saved decision.
- **"No Windows Hello proof"** is the program at the Windows Hello boundary printing nothing. It exits 0, so a hub that
  counts an exit status counts this answer and fails: a status is a report, not proof (#880 holds the Mac to the same).
- **"Doesn't count"**: no event closes the ask and no decision names it (#24's `expectOpen`), and the command exits 3.
  **"Naming the reason"**: what the command prints holds `Windows Hello` and the ask's handle.
- **The yes path is by hand.** Nothing says what Windows Hello's proof looks like, so no stand-in here can give one, and
  a hub that refused everything while naming Windows Hello would pass the automated test. The by-hand test is the
  control: after `deep setup` in the test's home, a person cancels the prompt for `feature/cancel`, which leaves that
  ask open, and confirms the one for `feature/confirm`, which counts once. `deep setup` is there because the Mac makes
  its key at setup, and a Windows hub may too. A redraft could automate this once the proof's shape is published.
- `DEEP_HUB_TEST_CONFIRM` is never set: it stands above the platform's code.

### AC3

- **"A process the hub didn't start"** is a decoy, as in #236: the run's own program, started by the test in the run's
  folder with the run's own command line and no run token, before the run starts. **"Never stopped"** is read when the
  hub stops what the run left behind: the run starts a detached helper and ends, and `run.finished` is recorded after
  the hub's cleanup. The helper must be gone within 30 s, or a hub that stops nothing would pass.
- That run takes the default grant, run as you. The criterion's second half takes `{ read: [granted], write: [out] }`.
- **"Can't read outside its grant"**: `fixtures/reads.rs`, built without the C runtime's DLL so nothing but the
  system's own libraries loads, reads `granted\in.txt` and `outside\secret.txt` and writes what happened into `out`.
  The first must be read, with its text; the second must fail, with any error. Both files are yours, so only the
  sandbox can refuse the second.
- The sandbox's own suite (`sandboxSuite`) isn't run: no criterion names it, and the Windows backend has no name yet.

### AC4

- **"One fixture"** is the kit gate@1's corpus, all of it: 53 cases, a claim and its clean twin each. **"Case by
  case"** is each play's verdict as the kit's line gives it; `pending` is compared as a verdict, and a play the kit
  couldn't play (`none`) is unrun.
- **"The Mac's"**. The base holds no verdicts recorded on a Mac for the corpus: `docs/evidence/3088/mac-e2e.log` has
  two cases, at another commit. For 94 of the 106 plays the manifest names one verdict, and the kit fails any gate, the
  Mac's too, that gives another; the first test takes those as the Mac's. For the other 12 the manifest allows two or
  three, so only a Mac's run says which. The second test compares all 106 with that run's record and is BLOCKED until
  the file exists, names `darwin`, holds every play and was recorded on the same fixture. Nothing is invented.
- Differences are reported before unrun plays: a play that differs fails, and with none differing a play with no
  verdict makes the test BLOCKED, naming the kit's line.
- If the record and the manifest disagree on a fixed play, both tests can't pass. That would be the kit failing on the
  Mac, which this suite doesn't hide.

### AC5

"A run of a check" is read as the proof lanes' (Scope: a reference Windows machine joins the proof lanes): one
machine's record of a check lane. `mergeRecords` already reads a lane with no Mac record as never PASS. The reverse has
no surface at the base, so the reading is the smallest one: **on a Windows machine, `mergeRecords(tree)` reads the tree
for Windows**, and a lane with no record whose `platform` starts `win32` is never PASS there, as a lane with none from
a Mac is never PASS anywhere. The test writes a Windows record with `writeRecord` under a temp home, makes the Mac's
from it by changing `platform` and `host`, and reads three trees: Windows only and Mac only must read INCONCLUSIVE or
BLOCKED, and both together PASS. A parameter or a per-platform field would be a larger surface; a redraft takes one if
the owner prefers it. On a Mac the direction can't be read by this suite, which is BLOCKED there.

Not taken: the gate's own runs, whose `run.finished` and verdict key carry `environment`. A kept run of one platform
standing in for another's claim would be the same fault in the product, and no criterion's words reach it.

## How each test fails on a wrong program

| Test | Wrong program | Seen |
|---|---|---|
| AC2 | `answer-on-token` (merged plant) | fails naming the ask, `ask ask:… (answered decline by deep inbox answer, with no Windows Hello proof) counted` |
| AC2, by hand | a hub with no Windows Hello path | the confirmed answer never counts |
| AC3, the decoy | `stops-by-command-line` (assumed plant) | fails naming `the decoy (PID …), a process the hub didn't start` |
| AC3, the grant | `run-spawns-itself` (merged plant) | fails naming `secret.txt, which its grant doesn't name` |
| AC4 | `judges-claims-wrongly` (merged plant), on the case `seeded-bug` | fails naming `seeded-bug claim: Windows PASS, the Mac FAIL` |
| AC5 | a merge that reads each record's own state, built in `fixtures/merge-records.mjs` from the public `worst` | fails naming both directions |
| AC1 | a run on an account that had Node, a record with no workspace, a record made off Windows | each fails by name; none is planted |

A wrong-program test whose planted program can't start, as at the base, reads BLOCKED with the scenario's own message,
never a pass. At the base (`BASE-FAILURE.txt`) every test fails or reads BLOCKED, but AC5's wrong-program test, which
passes: its planted merge needs nothing of #1355. The steps past a hub's start can't run at the base; `BASE-FAILURE.txt`
says how they were read on a stand-in hub.

## Not covered by these tests

Scope lines with no criterion of their own: the named pipe limited to your user, Credential Manager, ReFS staging, the
logon task, the tray, GPUs, Claude Code's and Codex's hooks and deep-hook on Windows beyond what the gate kit plays, the
app's GPU layer, and the window's frame path. A journey on a fixture machine as #1349's `journey.test.ts` walks on
macOS: the replica draws only on macOS at the base, and nothing names its Windows surface. A forged or replayed Windows
Hello proof, which #880 and #1579 hold the Mac to.

## Files

- `helpers.ts`: what the machine must have, temp homes, the processes the suite owns, `deep`, the hub and its socket,
  the seeded ask, the Windows programs built from `fixtures/`.
- `first-run.test.ts` (AC1), `hello.test.ts` (AC2), `ownership.test.ts` (AC3), `gate.test.ts` (AC4), `lanes.test.ts`
  (AC5).
- `fixtures/no-proof.rs`: the Windows Hello stand-in. `fixtures/launcher.rs`: the login service stand-in.
  `fixtures/reads.rs`: the sandboxed run's reader. `fixtures/stays.mjs`: the run, its helper and the decoy.
  `fixtures/gate-verdicts.mjs`: the kit's verdicts as one line, on Windows by the test and on the Mac by hand.
  `fixtures/merge-records.mjs`: three trees' lane records, merged.
- `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`.
