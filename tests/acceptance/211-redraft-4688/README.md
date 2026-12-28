# #211 budgets, blind redraft under #4609's timing rule

Written blind for one criterion of #211 (world pages), `#211.c0b6687b`:

> Budgets, on the reference Mac in the local preflight, compared with the merge base: 8 moves a step add under 0.3 ms
> of CPU in the app; a checkpoint with 50 changed map entries adds under 0.1 ms and 2 KB; and an item without pages
> gains no work at check, per step or per frame

## What was read

The issue body of #211, the body of #4609 (the rule a timing judge follows now), the criterion, `AGENTS.md`,
`GLOSSARY.md`, `docs/technical-design.md` (How we know version 0 works) and `docs/parallel-proof.md` (12a). Source in the
export: `scripts/benchmark.mjs` (`measureOnce`, `idleMark`, `idleSince`, `judgeLimit`, `fingerprint`, `references`),
`benchmarks/world-pages.mjs` and `benchmarks/canvas.mjs` (how a bake is asked of release `deep-logic`, one JSON line on
stdin, and what it answers), `crates/deep-logic` (`main.rs`, `lib.rs`'s calls, the step row's `fuel` and `pages_ns`, a
checkpoint's `map_changed`, `map_bytes` and `map_ns`, the default page store), and other suites' conventions
(`1015-redraft-4644a`, `3503-redraft-5f4bd902`, `4609`, `1832`'s line form). Nothing is imported from another suite;
the WebAssembly programs are encoded by `helpers.mjs` itself.

## Run it

```sh
node --test tests/acceptance/211-redraft-4688/budgets.test.mjs
```

The `before` hook builds release `deep-logic` through `scripts/throttle.mjs build` (into `CARGO_TARGET_DIR`, else
`target/`). The tests then take well under a minute: three checking bakes of 750 steps, six pairs of 750-step bakes and
six processes of four 250-step bakes. The folder runs alone (`lane.json`).

## Tests

| Test | Expected |
|---|---|
| `#211.c0b6687b 8 moves a step add under 0.3 ms of CPU in the app, and an item without pages does no page work per step or at its checkpoints` | the added CPU of 8 moves, per step, PASS against 0.3 ms |
| `#211.c0b6687b a checkpoint with 50 changed page map entries adds under 0.1 ms and 2 KB` | every such checkpoint's map at most 2,048 bytes; its time PASS against 0.1 ms |

**The world.** A logic item with pages `{max 8192, slots 64, moves 8, lead 4, init zero}`, 66 memory pages (page 1 the
page region at `pages_at` 65,536, the 64 slots from 131,072). After init and after each step it asks for the next 8
pages, page p into slot p mod 64; from step 3 each step writes into 5 of the 8 slots whose pages just landed, so in the
steady state each step's 8 moves write 5 dirty pages back. Its twin asks for page 0xFFFFFFFF in every request with the
same instructions (a `select`), so the two run the same program and differ only in the moves. An item without pages runs
the same code with no `pages` and no `pages_at`.

**Moves.** Checked first: from step 10 on, each step of the asking world records exactly 8 × 65,536 = 524,288 more fuel
than the same step of the twin, and reads a nonzero `pages_ns`, and the twin's step reads 0, so the timed difference is
8 moves a step. Then a run is one bake of the asking world and one of the twin, 750 steps each, each its own
`deep-logic` process under `measureOnce` (`/usr/bin/time`'s user plus system CPU), in alternating order. The run's value
is (CPU with moves − CPU without) / 750 steps, in ms, 0 when negative. Process start, check and compile are in both and
cancel; `time`'s 10 ms truncation is at most 0.03 ms a step.

**Checkpoint.** Checkpoint every 10 steps. A run is one `deep-logic` process baking the world four times, 250 steps
each. Every checkpoint from step 30 must hold `map_changed` 50 and `map_bytes` at most 2,048; the run's value is the
median `map_ns` of those checkpoints, the CPU time the module itself reads storing the map's changes.

**An item without pages.** Its bake of 750 steps, checkpointed every 10, must read `pages_ns` 0 on every step, and no
checkpoint may carry `map`, `map_changed`, `map_bytes` or `map_ns`.

## Timing (#4609)

Each timed test: one warm-up run, then five, judged by `judgeLimit` from `scripts/benchmark.mjs` with `loads` (each
run's one-minute load at its start and end) and `idle` (the cores left idle over the run, `idleMark` before it and
`idleSince` after it for a pair; `measureOnce`'s `run.idle` for a checkpoint run). Every run lasts well over 100 ms: a
pair is two processes of 750 steps with moves costing about 0.1 to 0.3 ms a step, and a checkpoint run is one process
baking 1,000 steps with moves.

**The load is pinned.** `helpers.mjs` sets `os.loadavg` to return 2 × cores + 1 and calls `syncBuiltinESMExports()`
before it imports `scripts/benchmark.mjs`, so every load `measureOnce` and the test read is above the cores, while
`os.cpus()` stays real. The test asserts every recorded load is above the cores before it judges.

**Verdicts.** FAIL fails. PASS passes. INCONCLUSIVE fails the test on a fit reference Mac (one of `references` by
model, chip and memory, on mains power, Low Power Mode off, thermal state nominal, a macOS build read) when every run's
`idle` is 1,000 or more: the judge read the load. Any other INCONCLUSIVE skips with a message starting `INCONCLUSIVE`.

**Wrong program.** `twins/decides-by-load/lines.json` edits `judgeLimit` in `scripts/benchmark.mjs`: in place of the
`idle` reading, a run whose load at its start or end is at or above `cpus().length` (or a call with no loads) is
INCONCLUSIVE, and `idle` is ignored. Under it both tests read INCONCLUSIVE with the planted load and fail on a fit
reference Mac at the assertion on the verdict.

## Readings where the criterion leaves a choice

- "Compared with the merge base": the merge base has no world pages, so what 8 moves add is read against the same
  world on this build asking for nothing, and what a checkpoint's map adds is the module's own `map_ns` and `map_bytes`
  for the map part, which an item without pages doesn't have.
- "In the app": release `deep-logic`, the app host's logic module, not the web player.
- "2 KB" is 2,048 bytes, judged on any machine, every checkpoint from step 30.
- The checkpoint's time is the module's own CPU reading of the map part (`map_ns`); the whole checkpoint also copies
  dirty memory pages, which an item has with or without world pages.

## Not covered

- An item without pages "gains no work" **compared with the merge base's build**: no merge-base `deep-logic` is built
  and timed here. This suite shows only that such an item records no page work on any step or checkpoint.
- **At check** and **per frame** for an item without pages: no reading of check work or of a frame's work is taken.
- The budgets **in the local preflight**: the suite runs the bakes itself rather than reading a preflight run.
