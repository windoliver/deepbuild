# #2330, redrafted blind for #4688: `deep hub start` and `deep hub stop` return when the hub is ready or gone

Written blind at base `8bb1ff2e8` from the issue, the design and the base's code only. The issue's own first-draft
folders were not read.

## What was read

- Issue #2330's body and its three criteria with their IDs; issue #4609's body (the timing rule).
- `AGENTS.md`; `docs/technical-design.md`, "How we know version 0 works" (Criteria to tests, the edit guard's timing
  rule, Wrong programs, Dogfooding); `docs/parallel-proof.md` 12a.
- Code, as surfaces: `packages/hub/src/service.ts` (`startHub`, `waitForHub`, `stopHub`, `control`, `waitForStop`,
  today's 15 s message), `packages/hub/src/hub-command.ts`, `packages/cli/src/main.ts` (how `deep hub` is reached),
  `packages/hub/src/paths.ts` (`rootOf`, `rootToken`), `packages/hub/src/replay.ts` (`replayingOf`),
  `packages/hub/src/settle.ts`, `packages/hub/src/wire.ts`; `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`,
  `idleSince`, `fingerprint`), `scripts/loads-lint.mjs`.
- Other suites for conventions: `../2570/helpers.mjs` and `../2570-redraft-5/` (stand-ins loaded with
  `NODE_OPTIONS=--import`, sandbox shape), `../4291-redraft-4609/` (a judged budget with `idle`), `../3551/helpers.mjs`
  (the load pin), `../1832/README.md` (the line form of a twin), and other suites' `INCONCLUSIVE` skips.

## How to run

Build first: `npm ci && npm run build --workspaces --if-present` (the test needs `packages/cli/dist/main.js`; no Rust
binary is used, so there is no cargo build). Then, alone:

```
node --test tests/acceptance/2330-redraft-4688/hub-waits.test.mjs
```

Estimated wall time on a reference Mac: about 45 s (two timed tests of six runs each of three commands, about 20 s
together; the held stop, about 2 s; the 15 s wait, about 16 s).

## The stand-in hub

`fixtures/hub.mjs` is loaded into every Node process of the sandbox with `NODE_OPTIONS=--import=...`. It acts only in
`deep hub run --root <folder>`, the process `deep hub start --root` starts, and only with `T2330_EVENTS` and
`T2330_MODE` set; there it takes the place of the hub (the real hub's module never loads) and writes each event, with
its time on the shared wall clock (`performance.timeOrigin + performance.now()`), to `T2330_EVENTS`:

- At its start it writes the root's `control.token` and notes `start`.
- `answers` and `held`: 30 ms after its start it listens on `<root>/hub.sock`. Each connection gets a hello; the first
  hello it writes is noted `answer`. It answers the CLI's hello, `hub.health`, and `hub.stop`.
- `answers`: 200 ms after replying to `hub.stop` it closes its listener, removes the socket, notes `exit` and exits.
  The connection that carried `hub.stop` closes with its exit.
- `held`: after replying to `hub.stop` it closes that connection at once and keeps answering on its socket until the
  test says `test.exit` on an observer connection; then it closes, notes `exit` and exits.
- `never`: it never listens, and ends by itself after 60 s.

No product code is changed and no product seam is used.

## Expected values, per criterion

| ID | Test | Expected |
|---|---|---|
| `#2330.c6939f4f` | `with a hub whose socket answers 30 ms after its start, deep hub start --root returns within 60 ms of the socket's first answer` | Each run: three `deep hub start --root` against fresh `answers` stand-ins, each exit 0 saying `The hub is up.`; the run's value is the most of the three of (the command's exit) − (the stand-in's first hello). Judged by `judgeLimit` against 60 ms. |
| `#2330.c4ac049d` | `deep hub stop --root returns within 30 ms of the hub's exit` | Each run: three `deep hub start --root` then `deep hub stop --root` against fresh `answers` stand-ins, each stop exit 0 with nothing on stderr; the run's value is the most of the three of (the stop's exit) − (the stand-in's `exit`). Judged by `judgeLimit` against 30 ms. |
| `#2330.c4ac049d` | `deep hub stop --root never returns while the hub's socket still answers, though the connection that carried hub.stop closed` | Against a `held` stand-in: once it got `hub.stop` and closed that connection, `deep hub stop --root` is still running 1 s later while the socket still answers; after the stand-in exits, the stop exits 0 and the socket no longer answers. |
| `#2330.61815fcc` | `a hub that never answers: deep hub start --root still fails at 15 s with today's message and exit 3` | Against a `never` stand-in: still running 14.5 s after it was run; ends by itself within 25 s; exit 3; stderr exactly `deep hub start: no hub answered at unix:<root>/hub.sock within 15 s; see <root>/logs/hub.log` and a line end; nothing on stdout. |

## How each budget is judged (#4609)

- One warm-up run, then five runs. Before each run `idleMark()`, after it `idleSince(mark)`; the five readings go to
  `judgeLimit` as `idle`, beside `loads` (the one-minute load at each run's start and end) and `fingerprint()`.
- Each run is three whole commands (Node's start of the CLI each time, plus a start before each stop), so each run's idle
  reading spans several hundred ms, well over the 100 ms `idleSince` needs.
- The load is pinned: in the test's own process, the one that calls `judgeLimit`, `os.loadavg` is replaced by one that
  answers twice the core count plus one, and `syncBuiltinESMExports()` runs before `scripts/benchmark.mjs` is imported.
  `os.cpus()` stays real, so the idle readings are the machine's. A judge that decides by the load reads every run
  loaded; one that decides by `idle` does not.
- Whether this machine can judge is asked of the judge itself: one more `judgeLimit` call with five runs of 0 ms against
  1 ms, `idle` of 1000 each and loads of 0, which passes only on a fit reference Mac.
- Whether the judge reads these runs by their idle cores is asked of it too: `judgeLimit` with five runs of 0 ms against
  1 ms and the runs' own `loads` and `idle`, which passes on a fit reference Mac with every run's `idle` at 1000 or more
  unless the judge decides by something else, such as the pinned load.
- Verdicts: FAIL fails. PASS passes. INCONCLUSIVE on a fit reference Mac with every run's `idle` at 1000 or more fails
  at `assert.equal(readable.status, 'PASS', ...)` when that second ask is not PASS (the judge read something other than
  the idle cores). Any other INCONCLUSIVE, such as runs spread too wide for the judge's margin, is the judge's own word
  and skips with a message starting `INCONCLUSIVE`, never a pass. Anything else fails.

## Wrong programs (`twins.json`)

- `decides-by-load` (`#2330.c6939f4f`, `#2330.c4ac049d`): `judgeLimit` in `scripts/benchmark.mjs` calls a run loaded
  when its one-minute load at start or end is at or above the core count, and ignores `idle`. Under the pin both timed
  tests read INCONCLUSIVE and, on a fit reference Mac with the cores idle, the second ask reads INCONCLUSIVE too, so they
  fail at `assert.equal(readable.status, 'PASS', ...)`.
- `stops-at-close` (`#2330.c4ac049d`): `waitForStop` in `packages/hub/src/service.ts` returns once the connection that
  carried `hub.stop` closes, without asking whether the socket still answers. The held-stop test fails at
  "returned while the hub's socket still answers".
- `waits-5-s` (`#2330.61815fcc`): `startHub` waits 5 s for the hub it started instead of 15 s (the message is
  unchanged). The never-answers test fails at "must still wait for the hub 14.5 s after it was run".

## Readings where the issue leaves a choice

- **The hub's start** is when the stand-in's own code starts in the `deep hub run` process; it listens 30 ms later.
- **The socket's first answer** is the first hello the stand-in writes. **Returns** is the command's process exit, as
  the test process sees it. **The hub's exit** is the stand-in's note just before `process.exit`, after it closed its
  listener and removed its socket.
- **One run's value** is the most of its three commands, so "returns within" holds for each command, not on average.
- **"Never while its socket still answers"** is proven by a held hub and a 1 s window, not by timing, so it holds on
  any machine; the timed stop test proves only the 30 ms.
- **"Fails at 15 s"** is read as: not before 14.5 s from when the command was run, and by itself within 25 s (10 s of
  slack for a loaded machine), with no clock difference asserted.
- **Today's message and exit 3** are read from the base's `startHub`: `deep hub start: no hub answered at
  unix:<socket> within 15 s; see <logs>/hub.log`, exit 3.
- The timed numbers are judged only on a fit reference Mac; elsewhere the two timed tests skip as `INCONCLUSIVE`, and the
  `decides-by-load` twin can only fail them on a reference Mac.

## Not tested

- The issue's scope line that the exit codes and messages stay as they are is tested only for the never-answering
  start (criterion 3); other messages are outside the three criteria.
- The installed hub's `deep hub start` / `deep hub stop` (no `--root`) are not exercised; the criteria name `--root`.
