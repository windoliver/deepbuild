# Acceptance tests for #1392: finals that keep the GPU

Written blind, before any implementation, from issue #1392, the design sections it links (Export: path-traced finals,
and Export, through `node scripts/design-section.mjs --issue 1392`), its dependency issues and the base commit
`658b8cd641`. No other branch or worktree was read. The implementer never edits these files; a dispute goes to this
job's blind redraft (AGENTS.md, Proof).

## Criteria

| AC | ID | The criterion | File | Tests | Planted twin |
| --- | --- | --- | --- | --- | --- |
| 1 | `#1392.ce9777d8` | The spike's readings are recorded for the M1 and the M3, and the limit is set from them | `ac1-spike-limit.test.ts` | the record holds both readings, and the limit in force is a quarter of the longest submission that survives on both | wrong records in the same judge: a limit at half the reading, another chip's reading as the M3's; no M3 reading is BLOCKED |
| 2 | `#1392.89db04b9` | A 1080p final at 64 samples, tiled and untiled, gives one frame hash; a planted seed from tile-local pixels gives two and fails, naming the tile | `ac2-tiles-one-hash.test.ts` | the tiled final and `final_untiled` give one frame hash and the same light in every tile | `seed_from_tile_pixel` |
| 3 | `#1392.d0cdca26` | A 4K still on the M1 holds `longest_submission_ms` under the limit, reported in the receipt | `ac3-m1-still.test.ts` | the still on an Apple M1, judged from its receipt; BLOCKED on any other chip | wrong receipts in the same judge: one over the limit, one without the field |
| 4 | `#1392.1a212417` | A test adapter that fails any submission over the limit kills an untiled final, naming the frame, and the tiled one completes | `ac4-failing-adapter.test.ts` | the tiled final completes on that adapter, its longest submission under the limit | `final_untiled` is killed on it, naming frame 7 |
| 5 | `#1392.7940b8b0` | Peak GPU memory at 4K is within 10% of 1080p at the same tile size | `ac5-peak-memory.test.ts` | both sizes in tiles of 1,024², their peaks within 10% | `final_untiled` |
| 6 | `#1392.bdafe733` | A forced device loss at frame 100 leaves no file, and a rerun traces only frames from 100 on | `ac6-device-loss.test.ts` | frames 98 to 101 lose the device at 100, then run again on the same store | `loss_leaves_files_and_drops_frames` |

`twins.json` maps each criterion's ID to its planted programs. AC1's and AC3's twins are wrong inputs to their judges,
so they run on any machine.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/1392 \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1392/tsconfig.json
```

A test builds `deep-gpu` with the test seam through `scripts/lease` when it first needs it; no build grant reads
`INCONCLUSIVE:`. Off macOS, or on a Mac whose GPU grants no `ray_query`, every final reads `BLOCKED:`. AC1 reads
`BLOCKED:` until the record holds both Macs' readings, and AC3 on every chip but an Apple M1. Nothing missing or unrun
passes. `lane.json` runs the folder alone, since it shares the GPU.

## At the base

`BASE-FAILURE.txt` holds the one run at `658b8cd641`: 10 of the 12 tests fail. The base accepts the scene and renders
every final it is asked for without a planted program.

- AC1 is `BLOCKED:` for want of the spike's record, and AC3 because the Mac is an Apple M5 Max.
- AC2's and AC4's finals complete and their receipts name no `tile`; AC5's frame names no `trace_peak_bytes`.
- AC6's final carries on past the lost device: it names no frame, leaves four pictures in `out` and stores all four
  frames, so the rerun traces none.
- The four twins that need a planted program fail as the base refuses the name, so none of them is shown to be caught
  yet. AC1's and AC3's twins pass: they judge wrong inputs and need no program.

## Assumed surfaces

The issue and the design name two receipt fields, `longest_submission_ms` and `tile: [w, h]`. The rest are the natural
extensions of the base's `deep-gpu run` surface. No export or document field is added.

1. **The receipt.** `receipt.final.tile` is the `[w, h]` of the tiles a final's frames were traced in: the whole frame
   up to 1 MP, `[1024, 1024]` above it. `receipt.final.longest_submission_ms` is its longest submission, in ms.
2. **The limit in force.** The `adapter` reply adds `submission_limit_ms`: the limit `deep-gpu` holds a submission to,
   which is the record's `limit_ms`, or null while none is set.
3. **The adapter that fails a long submission.** A row of the `--adapters` file may add `submission_limit_ms` and
   `ns_per_path`. That adapter stands on the real device and keeps a clock of its own: a final's submission takes
   `ns_per_path` for each path it traces (its pixels × its samples), whatever the real device took. A submission over
   `submission_limit_ms` fails there as one the system timed out, and `longest_submission_ms` reads the same clock.
4. **A stopped final.** A final whose submission fails, or whose device is lost (`lose_device_at`), answers
   `{code, issues: [{code, frame, …}]}`, as a stopped film export does, with one issue naming the frame; a lost
   device's code is `device_lost`. Its `out` folder holds nothing. Frames traced before a lost device stay in `store`,
   so the rerun's `receipt.final.traced` names only the later ones; a final whose check failed still keeps none (#178).
5. **The trace's peak memory.** With `timings: true`, a final's frame row adds `trace_peak_bytes` beside `gpu_bytes`:
   the highest `currentAllocatedSize` read at the frame's submissions, less what the device held when its trace began.
6. **The spike's record.** `docs/spikes/1392/record.json` holds `{"readings": {"m1": {"chip": "Apple M1", "window":
   true, "longest_ms": <ms>}, "m3": {"chip": "Apple M3", …}}, "limit_ms": <ms>}`, and any other key it needs. A Mac
   that was not read is `{"blocked": "<why>"}`.
7. **Planted programs** are reachable only through `deep-gpu run --planted <name>`, as at the base.

## Planted programs

| Name | What it does wrong | Criterion |
| --- | --- | --- |
| `final_untiled` | traces each frame whole: one submission a batch, accumulators the size of the frame, `tile` the frame's size | 2 (the untiled side), 4, 5 |
| `seed_from_tile_pixel` | seeds each path from its pixel's place in the tile, not in the frame | 2 |
| `loss_leaves_files_and_drops_frames` | stops at the lost device, leaves the pictures already written in `out` and keeps none of the frames it traced | 6 |

## Readings

- **A quarter of it.** The longest submission that survives on an M1 and an M3 is the shorter of the two readings, so
  `limit_ms` is a quarter of that one, rounded by less than 1 ms.
- **The failing adapter's numbers.** A 2,048² final of 8 samples in batches of 2, at 100 ns a path against 420 ms: one
  tile's submission takes 210 ms, a whole frame's 839 ms, and one that holds all of a tile's batches 839 ms. The clock
  is the adapter's own, so what else runs on the Mac changes no verdict.
- **Peak memory** is the trace's own. The rasterized frame a final is compared with has targets that grow with the frame
  whatever the tile, so the device's total can't stay within 10%; the design ties the accumulators to the tile.
- **The M1's still** is a real reading: one over the limit with under one core idle is `INCONCLUSIVE:`, not a failure.
- **final.match** is #178's, so every final here passes it with `match: {iou: 0, exposure: 100}`.
- Where a criterion names no sample count, the finals take few: 16 in AC3, 8 in AC4, 2 in AC5 and 4 in AC6.
