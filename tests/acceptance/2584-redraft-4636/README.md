# Blind redraft for #4636 of #2584's suite, `tests/acceptance/2584/listening.test.ts`

Written blind: this job saw only issues #2584 and #4636, the design (Dogfooding), AGENTS.md, the original suite
`tests/acceptance/2584/` and the base commit `1c55869618` ("Merge pull request #5264 …"). It never saw an
implementation of #4636; none existed, and no other branch, worktree, pull request or stash was read. The implementing
agent doesn't edit these files (AGENTS.md, Proof). The original folder is unchanged.

Criteria kept, with their IDs (`criterionId` in `scripts/proof-change.mjs`, checked against the live issue text):

| ID | Criterion |
|---|---|
| `#2584.ae5eab8b` | A warning lsof prints about a mount it can't stat doesn't make `listening` reject for a port nothing listens on |
| `#2584.6f1bcc3c` | An lsof that fails for another reason still rejects |

## Why a redraft

#4636's third Scope bullet switches `packages/supervisor/src/procs.ts`'s `listening(port)` from running `lsof` to
`crates/deep-supervisor`'s native `listening`, "reconciling `tests/acceptance/2584/listening.test.ts` which currently
asserts that `listening(port)` invokes `lsof`". The original suite stands lsof in at `node:child_process`'s `execFile`,
so it judges `listening` only through an lsof it can make fail. Four of its five tests contradict #4636:

| Original test | Under a correct #4636 | Why |
|---|---|---|
| `#2584.ae5eab8b` … a port nothing listens on as empty | fails | its last assertion, "listening never ran lsof", wants at least one lsof run; #4636 runs none |
| `#2584.ae5eab8b` … a port a process listens on still yields that process | passes | the helper answers it; the stand-in never fires |
| `#2584.6f1bcc3c` an lsof that exits 1 with a real error … still rejects | fails | the stand-in's failing lsof is never run, so the free port answers `{ pids: [], empty: true }` and nothing rejects |
| `#2584.6f1bcc3c` an lsof that is missing still rejects | fails | the same |
| `#2584.6f1bcc3c` an lsof killed by a signal … still rejects | fails | the same |

## What was kept, and what changed

- Kept: both criteria and their IDs; `listening` imported from the supervisor's source entry
  (`packages/supervisor/src/index.ts`), as the original does, so no TypeScript build is needed; "a port nothing listens
  on" as one the OS just handed out on 127.0.0.1 and took back; a port this test process holds yielding
  `{ pids: [process.pid], empty: false }`; a failed read wanted as a rejection, never an answer.
- Changed, AC1: lsof's mount warning can reach `listening` only through an lsof it runs. Read against the native
  `listening`, the criterion holds when a free port answers `{ pids: [], empty: true }`, a held port still yields this
  process, and no lsof runs to warn: not in the test's process (every spawn it makes is recorded), and on macOS not
  anywhere in the process tree (the same reads rerun under `sandbox-exec` with lsof's exec refused, so an lsof the
  helper ran would fail them). The original's stand-in that adds the warning is dropped: with no lsof run it never
  fires, and with one run the test fails anyway.
- Changed, AC2: "an lsof that fails" becomes a native read that fails. The surface's two failures are the helper's
  `ERR` and a helper that is gone. The real helper answers `ERR invalid port` for a port past 65535, so the test asks
  `listening(65536)`; the gone helper is the one `listening` asked, stopped (`SIGSTOP`) before the next ask and killed
  (`SIGKILL`) while that ask waits. Both must reject.

## The tests (`listening.test.ts`)

| ID | Test |
|---|---|
| `#2584.ae5eab8b` | listening answers a port nothing listens on as empty and a port this process holds with this process, running no lsof whose mount warning could reach it |
| `#2584.ae5eab8b` | under a macOS sandbox that refuses to exec lsof anywhere in the process tree, listening still answers … (reruns the test above; skipped INCONCLUSIVE off macOS) |
| `#2584.6f1bcc3c` | a listening read the supervisor's helper answers with an error, for a port past 65535, rejects |
| `#2584.6f1bcc3c` | a listening read whose supervisor helper is gone before it answers rejects |

## Readings where the text leaves a choice (mine)

- **"No lsof runs"**, in the test's process: `ChildProcess.prototype.spawn` and the exported `spawnSync`,
  `execFileSync` and `execSync` are wrapped at load, as `tests/acceptance/4483/reads.ts` does, and a spawn counts as
  lsof when any word of its argv, split at shell punctuation, has the base name `lsof`.
- **"No lsof runs"**, in the tree: the sandbox profile `(deny process-exec (regex #"/lsof$"))`, the rerun through
  `/usr/bin/sandbox-exec`, its `-t` filter and JSON report are mine, after `4483-redraft-0b77cdca/spawns.test.ts`.
- **The helper `listening` asked**: the latest still-running child the test's process spawned as `HELPER serve`
  (`HELPER` from the supervisor's entry), after one `listening` call. A `listening` that asks no such helper fails here.
- **The helper's `ERR`**: port 65536, the one `ERR` the real helper gives for `listening` on demand. A `listening` that
  refuses the port before asking also rejects, which the criterion allows. At the base, `listening(65536)` resolves
  `{ pids: [], empty: true }`: lsof given `-iTCP:65536` printed neither a listener nor an error, so a port that can't
  be asked about reads as free.
- **"Gone"**: stopped, then asked, then killed 200 ms later; the test kills it in a `finally`, so no stopped helper
  outlives the test.
- The twins below, and their names, are mine.

## The wrong programs

| ID | Wrong program | Which program | Fails |
|---|---|---|---|
| both | `listening` runs lsof (`-w`) | **the merge base** | all four tests (`BASE-FAILURE.txt`) |
| `#2584.ae5eab8b` | twin `answers-every-port-empty`: `askHelper` answers every `listening` ask with an empty line, asking nothing | `twins/answers-every-port-empty/lines.json` | both AC1 tests (the held port reads empty), and both AC2 tests (nothing is asked, so nothing fails) |
| `#2584.6f1bcc3c` | twin `failed-read-answers-empty`: `askHelper` reads a failed `listening` ask (`ERR` or a gone helper) as an empty line | `twins/failed-read-answers-empty/lines.json` | both AC2 tests |

Each twin's `lines.json` edits the one line `  return helperClient.ask(line);` in `askHelper` of the change's
`procs.ts`, where every helper read, `listening` among them on #4636's surface, sends its line. If the change moves that
line, the twin is stale and needs its own blind redraft.

## Run them

On macOS or Linux, with Node 24.22.0 or later, after `npm ci` and `npm run build --workspaces` (the repo's
`vitest.config.ts` loads built workspace packages, and the supervisor's build makes the helper binary
`packages/supervisor/dist/helper`):

```sh
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run tests/acceptance/2584-redraft-4636 --testTimeout=600000 --hookTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/2584-redraft-4636/tsconfig.json
```

A few seconds. Binds only ephemeral ports on 127.0.0.1, closed after each test; stops and kills only the helper its own
process started. No network, sign-in or model call. `lane.json` runs the folder alone.

## Base results

`BASE-FAILURE.txt` is the run at the base: 4 failed, 0 passed, each at its assertion and for #4636's reason. The free
and held ports answer right but `listening` spawns `/usr/sbin/lsof -nP -w …` for each; under the sandbox the base's
lsof is refused (`spawn EPERM`); port 65536 reads as free; and `listening` asks no supervisor helper. No criterion's
tests pass at the base.

No implementation of #4636 exists, so to show the suite passes a correct #4636 and fails each twin, it also ran (each
once, after the base run) on stand-in trees of mine in a temporary folder, not committed: the base with every file
linked except `packages/supervisor/src/` (copied) and this folder (copied), where `procs.ts`'s `listening` asks the
helper through `askHelper` with `listening <port>` and reads its line of pids, and lsof is gone from it. On that
stand-in the suite passes 4 of 4; with each twin's `lines.json` laid over it, its tests fail as the table above says.
`BASE-FAILURE.txt` holds those runs after the base run.
