# #1500 criterion `#1500.d43f7964`: blind redraft under #4609's timing rule

The criterion, as the issue words it: "From the patch to the first carried-on frame takes under 200 ms (drafted) on
the reference Mac, with a 64 MiB state."

## What this draft read

The issue #1500 body, issue #4609's body (the timing rule), the criterion text, and in the export: `AGENTS.md`,
`docs/technical-design.md` (Saves across changes; How we know version 0 works), `docs/canvas-primitives.md` (Logic
`logic@1`, Logic: saves, Logic: saves across changes), `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`,
`idleSince`, `fingerprint`), `scripts/wait-ratchet.mjs`, `tests/acceptance/1832/README.md` (the line form), and as
conventions other suites (`533`, `210`, `262-redraft-1830`, `4291-redraft2-merge-base`, `1015-redraft-4644a`). The
surface is deep-show's own: `crates/deep-show/src/joins.rs` (`play_frames`), `crates/deep-logic/src/saves/host.rs`.
No earlier draft of this issue's tests was read.

## How to run

```
npx vitest run tests/acceptance/1500-redraft-4688/
```

It runs alone (`lane.json`). The test builds the release deep-show itself
(`cargo build --locked --release --bin deep-show`, default features, in this checkout's target directory or
`CARGO_TARGET_DIR`); cargo reuses a fresh `target/release/deep-show` and only rebuilds a stale one. The binary is
copied to a temporary folder before it runs.

## The surface and the workload

- The document: a board with one logic item `fill` (`logic@1`, 60 Hz, `budget: {memory: 64, fuel: 2000000}`) whose
  program, written as WebAssembly bytes by `program.ts`, has a memory of 1,024 pages, 64 MiB, its minimum and maximum.
  Steps 0 to 63 each fill one MiB of it with the byte `0x5a` (`memory.fill`), so from step 64 on every 64 KiB page of
  the 64 MiB holds nonzero bytes: the run's state is 64 MiB. Every step writes `n` (the step) and `tail` (the i32 at
  the last 4 bytes of memory, `0x5a5a5a5a` once filled).
- One `deep-show run` process presents the document and calls `play_frames` for 130 frames, with 6 patches landing at
  frames 70, 80, ..., 120: each a whole revision of the board that changes only its description, so it touches no
  program and keeps the layout, and the run carries on.
- What is timed is deep-show's own join time, each join's `ns` in `play_frames`' reply: from the moment the revision is
  admitted and current to the moment the first carried-on frame's steps have run. The test reads no clock of its own.
- Each join must be `carried` at the frame after its patch, and that frame's row must run from the join (`from` above
  0), with `n` equal to the frame and `tail` equal to `0x5a5a5a5a` (the 64 MiB state came across).

## The timing rule (#4609)

- One run is one deep-show process with its 6 joins. Its reading is the slowest of its 6 joins, in ms. A warm-up
  run, then five timed runs, judged by `judgeLimit` from `scripts/benchmark.mjs` (imported, not copied) against 200
  ms, with `fingerprint()`, `loads` (one `{start, end}` reading per run) and `idle` (`idleMark()` before the run,
  `idleSince(mark)` after it).
- Each run lasts well over 100 ms: it starts a process, presents the document, runs 64 steps that write 64 MiB, and
  holds and reopens the 64 MiB state 6 times, each with a whole revision admitted before it. A run whose `idle` is
  still unread reads INCONCLUSIVE.
- The load is pinned: before `scripts/benchmark.mjs` is imported, the test file replaces `os.loadavg` with one that
  reads twice the core count plus one and calls `module.syncBuiltinESMExports()`; `os.cpus()` stays real. The loads
  given to the judge are read through it, so they are always above the cores.
- Whether the machine is fit to judge is asked of the judge itself: one `judgeLimit` call on five runs of 0 against a
  limit of 1, with loads of 0 and every core idle. PASS there means a fit reference Mac.
- Verdicts: FAIL fails. PASS passes. INCONCLUSIVE on a fit reference Mac with every run leaving 1,000 thousandths of
  a core or more idle must be the judge's straddle verdict: the five runs neither all within 200 nor all over it by
  more than the margin (the larger of 5% and their spread over 200), with the judge's own reason for that. Any other
  reason there (the judge read the load) fails at an `expect`. An INCONCLUSIVE that passes that check, or any
  INCONCLUSIVE off a fit reference Mac, skips with a message that starts `INCONCLUSIVE`: it is never a pass.

## Expected values

| Criterion | Expected |
|---|---|
| `#1500.d43f7964` | each of the 6 joins of each run `carried`, its first carried-on frame running from the join with the 64 MiB state's last bytes `0x5a5a5a5a`; five runs' slowest join each within 200 ms, PASS by `judgeLimit` on a reference Mac |

## Twins

- `decides-by-load` (`twins/decides-by-load/lines.json`): `judgeLimit` in `scripts/benchmark.mjs` decides "loaded" by
  the load (INCONCLUSIVE when any run's load at its start or end is at or above the core count) and ignores `idle`.
  With the load pinned above the cores, it reads INCONCLUSIVE on a fit reference Mac with every core idle, and the test
  fails at its `expect` on the verdict.

## Readings where the issue leaves a choice

- "A 64 MiB state": the logic item's memory at the largest a budget may give (64 MiB), every page of it holding data,
  so a join holds and reopens all 64 MiB. The issue doesn't say which module holds the state; no world is added.
- "The patch": a whole revision of the document that keeps the program and its layout, so the run carries on, as the
  issue's scope says a revision that touches no program does.
- "From the patch to the first carried-on frame": deep-show's own `ns` of each join, as `joins.rs` times it, from the
  revision admitted and current to the steps of the first carried-on frame run. The revision's own checks before it
  are not counted, as `joins.rs` says.
- A run's reading is its slowest join, not the mean, so every patch is held to 200 ms.
- `checkpoint.budget` is set to 512 MiB on the item so the checkpoint ring can hold a 64 MiB memory; it sets no
  threshold.

## What this draft can't prove

- Only on a reference Mac does the judge pass or fail; elsewhere the test checks the joins and skips as INCONCLUSIVE.
- The twin `decides-by-load` fails the test only on a fit reference Mac; elsewhere the test skips under it too.
