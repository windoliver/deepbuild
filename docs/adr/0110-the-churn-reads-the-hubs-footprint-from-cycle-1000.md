# 0110: The churn reads the hub's footprint from cycle 1,000, with the malloc pages macOS leaves out

Status: accepted (#2677, the owner's approvals of Dec 19 for the footprint and Dec 20 for the classes). Criterion 2 holds the hub's footprint growth over the 5,000 cycles of `benchmarks/hub-churn.mjs` under 10 MB (`benchmarks/tasks/0227-hub-churn-month.json`). Two effects outside the hub's code moved that reading by more than its budget; this is how the run reads it instead.

## What moved the reading

- **The kernel's page tables fill once.** V8 maps each 256 KB heap page at a random address in 64 TiB. The kernel keeps a 16 KiB table for each 64 GiB the process has ever touched and frees none, so 1,024 tables at most. The core thread, whose young generation is 2 MB (`packages/hub/src/settle.ts`, `YOUNG`), collects in full about every 7 s, and freed pages come back at new addresses, about 1.4 a second. In a run of hours nearly every window gets touched: page tables went from 14 to about 24 MB, most of it before cycle 600. `--no-compact` halved the fresh mappings; a longer page pool, no page promotion and a 1 MB young generation didn't stop them, and V8 has no flag that confines its addresses.
- **macOS counts some live malloc pages only once memory runs short.** With `MallocSpaceEfficient=1` ([0096](0096-the-hub-runs-with-space-efficient-malloc.md)) libmalloc writes live allocations to pages it marked reusable; the kernel leaves those out of `phys_footprint` until a pressure scan finds them written. At a start on the 30-day record the malloc zone held 13.0 MiB live and footprint counted 5.0 MiB of it. When another program pressed the Mac's memory, the reading stepped by 12 to 16 MB with the dirty total unchanged. No libmalloc switch tried (`MallocMaxMagazines`, `MallocRecircRetainedRegions`, `MallocAggressiveMadvise`, `MallocDeferredReclaim`, `MallocSmallFreelist`) nor `--single-threaded-gc` kept the saving without the gap; without the switch a start reads 95 to 99 MiB.
- The run of Dec 19 read 20.2 MB over 5,000 cycles, then stayed within 0.2 MB of its cycle-600 reading to the end.

## The reading

- **Each reading adds the malloc pages macOS leaves out.** `benchmarks/hub-churn.mjs`, `uncountedMalloc`: the dirty and swapped malloc pages `vmmap -summary` reads, less those `footprint -p` counts, never below 0, as `uncountedMallocBytes` beside `footprintBytes`. A pressure scan moves pages from one to the other, so their sum holds still.
- **Growth runs from the reading right after the class snapshot at cycle 1,000** (`footprintFrom`), which also drops that snapshot's step. The limit scales to the cycles spanned: 8 MB over 4,000. A store that keeps an entry per cycle still shows as a slope over them.
- The retained heap's growth is read from warm-up as before.
- `tests/acceptance/2677/README.md` still says the footprint is read from warm-up less the snapshot's step; the blind suite isn't edited, and the PR names the difference.

## The classes

- **A class has grown when its count at cycle 5,000 is more than 1% and more than 10 objects above its count at cycle 1,000.** `benchmarks/hub-churn.mjs`, `grownClasses`, which the run and its judge both use; the judge reads it from the run's counts at both cycles. Criterion 3 (`classesOver`) asked for 1% alone.
- **Why.** Of the core thread's 410 classes in the run of Dec 19, 388 held under 100 objects, where one more object is over 1%. V8 makes some objects once, the first time a code path runs: the first hourly archive pass, at about minute 60, runs `copyLines` and makes its async generator's prototype, and the run reaches cycle 1,000 at about minute 51. That one object took `AsyncGenerator` from 2 to 3 for the rest of the hub's life; a 400-cycle run with the archive pass every 12 minutes showed the same object at the same path.
- A store that keeps one small object per ended session still fails: over 4,000 cycles it adds thousands. `tests/hub-churn-snapshots.test.mjs` holds the rule to an object made once, a class 134 objects up but under 1%, one 10 objects up and one 11 up.
- `tests/acceptance/2677/README.md` still says more than 1.01 times; the blind suite isn't edited, and the PR names the difference.

## The run that passed

- The run of Dec 20 at `3af5c600f7`, at a median load of 31, read 6.84 MB of footprint and 0.45 MB of heap at cycle 5,000, no class over 1% and nothing changed in the read-back. It reached cycle 1,000 at minute 82, after the first archive pass, so it passes 1% alone too.
- **The footprint's margin is thin.** Only the last reading is judged. Five of the nine before it, from cycle 4,200 to 4,900, were over 8 MB, up to 9.49, and a straight line through cycles 1,000 to 5,000 ends at 7.08 MB, 1.8 MB per 1,000 cycles. The run of Dec 19 ended at 3.87 MB with single readings near 7.9. Over the last 1,000 cycles the reading moves by about 5 MB from one to the next while the retained heap holds within 0.5 MB.
- **The swing is V8's pages, and it doesn't build up.** The run of Dec 21, on the code merged with main at `dd61d413db`, kept each reading's `footprint -p` and `vmmap -summary`. From cycle 1,000 to 3,500 it read at most 4.53 MB, with V8's pages within about 1 MB of where they began. At cycles 3,600 and 4,300 it read 11.84 and 9.94 MB, 8.4 and 6.3 MB of that V8's pages, and the next readings were back at 2.02 and 3.85. A single last reading can land on such a spike. What grows steadily is malloc, about 3 MB over the 3,600 cycles.
- That run stopped at cycle 4,706 with no judged result, at +3.98 MB at its last reading, cycle 4,600. A check's `node` ran under another suite's temporary folder: #1108's first-draft suite, retired for its redrafts in #6234, hard-linked the Mac's own `node`, macOS named the file by the link, and the check's sandbox refused it. 9,411 of its 9,412 checks passed.
