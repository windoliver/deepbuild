# Acceptance tests for #833: a clock source for logic

Written blind from issue #833 and the base commit c48d119468, before any implementation: no other branch, worktree,
pull request, plan or session was read. The implementing agent doesn't edit these files; a dispute goes to a blind
redraft (AGENTS.md, Proof).

## What was read

- The issue, live. Its criteria's IDs are the first 8 hex digits of the SHA-256 of each text, white space collapsed.
- `docs/canvas-primitives.md`: Logic: readings, Logic: saves, Check input: playtest. AGENTS.md.
- For surfaces only: `crates/deep-logic` (its calls, `play.rs`, `track.rs`, `saves.rs`, the region map, `planted.rs`),
  `crates/deep-replica`'s `deep-drive` and its `play`, `packages/checks/playtest`, and the suites 533, 534, 555, 1047,
  4277 and 184-redraft-4688. Nothing is imported from another suite.

## Run

```sh
npm ci
npx vitest run --root tests/acceptance/833 --testTimeout=600000 --no-file-parallelism
npx tsc -p tests/acceptance/833/tsconfig.json
```

Linux or macOS, headless, with no GPU and no reference Mac. Two debug builds, `deep-drive` and `deep-logic`; one that
fails is `BLOCKED:`. No test judges a duration: `live.test.ts` pauses 1.2 s so that the wall clock moves, and needs the
host's time zone data for `Asia/Kolkata`. Each process a test starts is its own child and is stopped by handle.

## The surface

From the issue and the design: the source `clock`, its shape `vec {n: 2}` (Unix seconds, UTC offset in minutes),
`latest` delivery, the script `{start, rate = 1, jumps: [{at, by}]}`, a reading's slot in the read region, and the
entry of a reading on the input track. **Every choice below is this suite's**, the least the criteria need:

1. **Naming the clock.** A logic item reads it with `reads: ["reading:clock"]`; the piece declares no `sources` entry
   for it. The slot is the design's for a `latest` vec of 2: the count at 0, seconds at 8, offset at 16, as-of at 24.
2. **The script's field is `clock`**, in the playtest's input, in `deep-drive`'s `play` call, and in `deep-logic`'s
   `bake` and `open_save` calls. `start` is a number of Unix seconds, the reading's own unit. No test reads the offset a
   script gives, since the script has no field for it.
3. **What a script gives.** The reading in effect at step k is `start` + `rate` × k's time in seconds + every `by`
   whose `at` ≤ k, steps counted from the piece's step 0, across a save too. A jump is read by the step it names.
   Whole or fractional seconds both pass (within 1 s), so how often the source records between jumps is free.
4. **With a `track` and a script** in one call, the track's readings stand for the steps it covers and the script gives
   the later ones: `open_save` gets the save's own track and the script, a playtest's replay the run's track. A
   `bake`'s reply `track` holds the readings its script gave.
5. **Played live is a `deep-logic` session** (`open`, `step`) with no `clock`: each `step` call records the wall clock at
   the first step not yet run, with the offset of the process's time zone (`TZ`). A `bake` of a track with no `clock`
   reads that track alone.
6. **The machine's clock in a step** is the import `wasi_snapshot_preview1.clock_time_get`, the way a program would
   reach it. The refusal is `check`'s: `ok: false`, `item` the piece's item, `refusals` naming the import.
7. **The planted source** is `deep-logic --planted clock_drops_backwards`: a reading earlier than the last one recorded
   is dropped, and nothing else changes.

The playtest is reached as the hub reaches it: `register(deep)`, the default export of
`packages/checks/playtest/index.ts`, with `deep.canvas.play` answered by a real `deep-drive` process.

## The idle piece

`idle.wat`, 60 steps a second. It keeps the first and the last reading in its memory and writes `grown` (whole hours
since the first reading, so one unit an hour), `away` (the last gap of a minute or more between two readings, in hours),
`back` (the last backwards gap, in minutes), `now` and `offset` (the reading), and `save` (1 at step 119, which saves
slot 1 at step 120 where the item declares `saves`). `machine-clock.wat` is the planted piece's item.

Each `.wasm` is its `.wat` assembled, kept so that no assembler is built. When drafted, `idle.wasm` was run in Node on a
hand-made read region with criterion 3's script and gave `away` 72 from step 120 and `back` 60 from step 180, and
`machine-clock.wasm` read the time through a hand-made import.

## Criteria to tests

| Criterion | Test | What it holds | Expected failure at the base |
|---|---|---|---|
| 1 `#833.b6dcf12f` | `playtest.test.ts`, first | jump of 28,800 s at step 120: `grown` is 0 through step 119 and 8 from step 120, in the run and in the replay of its track, with equal final full-state hashes; the run's track holds clock readings | the playtest's outcome is `failed`, not `passed`: the replica refuses the piece, `reading:clock names no control or logic item of this piece` |
| 1 `#833.b6dcf12f` | `playtest.test.ts`, wrong program | the idle piece is admitted; with an item `peeker` that reads the machine's clock in its step it is refused, naming `peeker` and `clock_time_get` | the idle piece itself isn't admitted, for the same refusal |
| 2 `#833.f86b3738` | `live.test.ts` | readings at steps 0 and 60 with the wall clock's seconds, at least 1 s apart, and offset 330; each step reads the last one recorded; a later bake of the track gives the same arrays and step hashes at all 120 steps and the session's full-state hashes at steps 60 and 120 | `open` refuses the piece, for the same refusal |
| 3 `#833.11314f38` | `saves.test.ts`, first | jumps of 259,200 s at step 120 and −3,600 s at step 180: saved at step 120 and loaded in another process, `away` is 0 before and 72 hours from the first step after the load; at step 180 the time read is an hour earlier and `back` is 60 minutes | `bake` refuses the piece, for the same refusal |
| 3 `#833.11314f38` | `saves.test.ts`, wrong program | the same judgement on a load whose source drops the backwards reading fails first at step 180 | the same `bake` refusal, before the planted name is reached |

Criterion 2 names no planted twin.

## What the base already does

`vec` sources with `latest` delivery that a piece declares and a caller delivers with `append`; readings on the track,
replayed; saves written by a `bake` and opened by `open_save`; a playtest that replays each run's track; and the
refusal of a program that imports anything, naming its item. It has no first-party source, no clock script, nothing that
reads the wall clock into a track, and no planted source.

## Not covered

An export's clock script, a script with a `rate` other than 1, a playtest of a piece that reads the clock when its brief
gives no script, and the offset under a script: no criterion names them.
