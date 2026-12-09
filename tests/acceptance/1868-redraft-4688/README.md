# #1868's two budget criteria, blind redraft for #4609 (judged on each run's idle cores)

Drafted blind at the export of `main` at `8bb1ff2e8`, from issue #1868's body, issue #4609's body (the timing rule a
judge follows now) and the design. The issue's own test folder was not read.

## What was read

- Issue #1868 (scope, criteria 1 and 3) and issue #4609.
- `docs/technical-design.md`: How we know version 0 works (Criteria to tests, Wrong programs, Dogfooding, Failing on an
  assertion); `docs/parallel-proof.md` 12a; `AGENTS.md`; `GLOSSARY.md`.
- Code the tests drive: `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`),
  `packages/hub/src/hub-canvas.ts` and `canvas.ts` (`canvas.user`, the canvas core `deep-show canvas`, picked as the
  newer of `target/release` and `target/debug`), `packages/hub/src/mcp-operations.ts` (`deep_status`),
  `packages/hub/src/server.ts` and `session-state.ts` (hellos, method roles, how an MCP connection binds to a session),
  `packages/record/src` (append, the projections of `claim.made`, `run.started`, `run.finished`, `ask.created`,
  `reading.recorded`), `packages/asks/sources.json` (the taste ask), `crates/deep-app/src/views.rs` (the Terminal tab's
  `cells` call), `benchmarks/status.mjs` and `benchmarks/annotations.mjs` (how a record is seeded and a release binary
  built), `scripts/wait-ratchet.mjs`, `tests/acceptance/1832/README.md` (the line form), and the conventions of
  `tests/acceptance/3389-redraft-c0c50375`, `3517`, `4291-redraft2-merge-base` and `262-redraft-1830`.

## Run

```
npx vitest run tests/acceptance/1868-redraft-4688/
```

after `npm ci` and `npm run build --workspaces`, without `CARGO_TARGET_DIR` (the hub runs its canvas core and
`deep-hook` from this checkout's `target/`). The test builds what it times itself:
`cargo build --locked --release -p deep-show --bin deep-show` (default features, `full`) and
`cargo build --locked --release -p deep-hook --bin deep-hook`, with `RUSTC_WRAPPER` empty as `scripts/benchmark.mjs`
builds; a fresh binary is reused as cargo reuses it. One file, two tests, run one after the other.

## Criteria and expected values

| ID | Test | Expected |
|---|---|---|
| `#1868.f34f3f9c` | `budgets.test.ts`, first test | One hub on a record seeded with 200,000 `reading.recorded` events (2,000 reading names, 100 values each) and 5,000 `ask.created` taste asks; one hub on an empty record. Each run times the same `canvas.user` call as the app, `{"call": "cells", "session": …, "tab": "terminal"}` as the Terminal tab sends it, k times on each hub; the run's reading is the long record's time over the empty record's. Limit 1.2 (within 20%). |
| `#1868.bf84aa8b` | `budgets.test.ts`, second test | Two hubs, each with one live session of 10 claims, each claim with 5 finished runs (100 run events), plus 10 claims of another session holding the rest of the run events: 200,000 run events in all on one record, 1,000 on the other. Each run times `deep_status` through `mcp.call` on the session's bound MCP connection, k times on each hub; the reading is the 200,000-event record's time over the 1,000-event record's. Limit 1.2. The reply must list the session's 10 claims with their 5 runs each on both hubs before anything is timed. |

Both are judged by `judgeLimit` from `scripts/benchmark.mjs` (imported, never copied) on five runs after a warm-up,
with `loads` and `idle` given on every call:

- **Each run over 100 ms, the two sides taken in turn.** A pair is one call on each hub, the first of the pair
  alternating, each call timed alone and summed by side, so drift on the machine falls on both sides alike. After 16
  warm-up pairs, k doubles from 4 until k pairs' calls on the short (reference) record sum to 1,000 ms or more; then one
  more warm-up round of k pairs. A run is k pairs, so it lasts 2 s or more, measured as a whole by `idleMark()` before it
  and `idleSince(mark)` after it.
- **The load is pinned.** `timing.ts` sets `os.loadavg` to answer the core count plus 4 for each of its three figures
  and calls `module.syncBuiltinESMExports()` before `scripts/benchmark.mjs` is imported; `os.cpus()` stays real, so
  `idle` is the kernel's reading. Each run's `loads` are read from that planted `loadavg`, so they sit above the cores.
- **Verdicts.** FAIL fails at `expect(verdict.status).not.toBe('FAIL')`. PASS passes. On INCONCLUSIVE on a fit reference
  Mac with every run's `idle` at 1000 or more, the judge is asked whether it counts these runs at all: `judgeLimit` on
  five runs of 1 against a limit of 2 with the runs' own `loads` and `idle`; anything but PASS fails at
  `expect(these.status).toBe('PASS')`. When it counts them, the INCONCLUSIVE is the runs' own spread, the judge's word,
  and the test skips with it. Fitness is asked of the
  judge itself: `judgeLimit` on five runs of 1 against a limit of 2, with loads of 0 and 2000 thousandths idle on each,
  reads PASS only on a reference Mac on mains power, Low Power Mode off and thermal state nominal. Any other
  INCONCLUSIVE (not a reference Mac, a run under one core idle, idle unread) skips with a message that starts
  `INCONCLUSIVE`. Each test asks the same fitness first and skips as INCONCLUSIVE before building anything on a
  machine that can't count a run.
- **Both times named.** The judge line printed and carried in every failure names, for each run, the long record's ms a
  call, the short record's ms a call, k, the ratio, the cores idle and the load.

## Wrong program

`twins/decides-by-load/lines.json` edits `scripts/benchmark.mjs`'s `judgeLimit` at one place (three lines): it drops
the `idle` rule and calls a run loaded when its one-minute load at start or end is at or above `cpus().length`. With the
planted load every run reads loaded, the judge reads INCONCLUSIVE, and on a fit reference Mac with every run leaving a
core idle both tests fail at `expect(these.status).toBe('PASS')`, the judge counting none of the runs. `twins.json` lists it for both IDs. Both tests ask
the judge, so no other twin is needed.

## Readings where the issue leaves a choice

- **"An empty record"** is a fresh home the hub creates its record in.
- **The readings** are spread over 2,000 names, so the world's latest-value-by-name is 2,000 values; the asks are open,
  each with its own key, a deadline 30 days out, and no session. Opening them is what the hub would hold for weeks of
  history; answering 5,000 asks needs 5,000 synced commits and was left out.
- **The `cells` call** names a session with no terminal, so the canvas core answers `not_hosted`; the call still
  takes the hub's whole path to the canvas core and back, which is what the criterion times.
- **"A session with 10 claims"**: 5 runs a claim. The other run events belong to 10 claims of a second session, so both
  records hold the same 20 claims and differ only in run events. Every claim has a PASS verdict.
- **The session's binding** is made as Claude Code's would be: a stand-in agent process (a Node proxy) is the session's
  process in a SessionStart hook sent over the hub's socket, and its own connection says the MCP hello, so the hub
  binds it by the peer process `deep-hook` reads.
- **The release canvas core.** The hub runs the newer of `target/release/deep-show` and `target/debug/deep-show`. When
  the debug build is newer, the test sets the release binary's modification time to now, so the timed core is the
  release build; nothing else of `target/` is touched.
- **"The merge base fails this, naming both times"** is the proof's run on the merge base, not a clause this file can
  run on the change. The test prints and fails with both times for every run, so its run on the merge base names them.

## Not covered here

- The merge base's failure itself: no run was made (this job builds and runs nothing).
- Nothing here was run or type-checked with `tsc` (the export has no `node_modules`); `node --check` passed on each
  `.ts` file, and the twin's edit was checked to match one place and to parse as a module.

## Expected wall time

On a reference Mac with warm builds: about 30 s to seed each 200,000-event record, a hub start on each, and about 15
to 40 s of warm-up, sizing and timed runs a test, so 3 to 5 minutes for the folder. A cold release build of
`deep-show` adds its own minutes. Each test is bounded at 10 minutes.
