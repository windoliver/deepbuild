# Dispute: the first draft judges resident memory where the criterion names the core's footprint

This redraft exists because of this dispute. The first draft is `tests/acceptance/4214/ac3-bounded-core.test.mjs`
("AC3 #4214.b9df09dd after 3200 shows of four six-item documents, no line plays more calls than the core holds
documents plus one, and the core's footprint is within 16 MiB of its footprint after 50"). This file is the work's, not
the blind jobs': the jobs wrote the other files of their folders and never saw this one.

## What fails

#4214's criterion 3: "After 3,200 shows of four six-item documents, no line plays more calls than the core holds
documents plus one, and the core's footprint is within 16 MiB (drafted) of its footprint after 50."

The first draft reads both the core's resident memory (`ps -o rss`) and its physical footprint, but judges only the
resident memory. On this Mac, under memory pressure (`kern.memorystatus_vm_pressure_level` 2, swap 34.8 of 36.0 GiB
used, by other sessions' work), macOS compresses the core's idle pages, and its resident memory falls while the
footprint, which counts compressed pages, holds. Two runs on the work, December 5, 2026:

```
resident memory 93.0 MiB, -28.2 MiB from 121.2 MiB after 50; physical footprint 55.4 MiB, -6.6 MiB from 62.0 MiB;
3229 lines, 0 without `played`, 0 playing more than 5 calls (one-minute load 11.9 at the start and 9.9 at the end)

resident memory 88.0 MiB, -33.0 MiB from 121.0 MiB after 50; physical footprint 55.9 MiB, -5.8 MiB from 61.8 MiB;
3229 lines, 0 without `played`, 0 playing more than 5 calls (one-minute load 9.9 at the start and 7.9 at the end)
```

The same build's live heap (`heap`) grew 3.3 MB over the same 3,150 shows (42,349,152 to 45,658,704 bytes). The build
before the review fixes passed the first draft twice at a load of about 4, with normal memory pressure: +8.7 and
+8.6 MiB.

## The redraft

Two fresh runs of the acceptance-test job for this one criterion, with the first job's inputs (the issue, the design
sections it links, the base `c228d141b`) and the definition of `played` the suite gives, and not the work, the diff,
the first draft or this dispute.

## How it ended

Both redrafts read the core's physical footprint from `footprint -f bytes --noCategories -p <pid>`, which counts
compressed and swapped pages, and both pass on the work at pressure level 2, so the two decide against the first draft's
AC3 test with no ask (design: Dogfooding). The first draft runs by hand only (`scripts/lanes-lists.mjs`, `redrafted`);
`4214-redraft-ac3/` holds the criterion, and `4214-redraft-ac3-2/` runs beside it.

| Draft | What it judges | Merge base | Its twin | The work, December 5 and 6, 2026 |
|---|---|---|---|---|
| First (`4214/ac3-bounded-core`) | resident memory | fails: +95.4 MiB | n/a | fails twice under pressure: -28.2 and -33.0 MiB (footprint -6.6 and -5.8 MiB) |
| `4214-redraft-ac3/` | `phys_footprint`, a pass under pressure counted only if the peak also holds | fails: no `played`; footprint +67.2 MiB | fails: 51 calls on one line; +91.6 MiB | passes 2 of 2: most a line played 2; footprint -2.3 MiB, peak +0.0 MiB (load 15.7, pressure level 2) |
| `4214-redraft-ac3-2/` | `phys_footprint_peak` | fails: no `played`; peak +123.1 MiB | fails: peak +192.2 MiB at the base, and +60.0 MiB laid on the work (pressure level 2) | passes 2 of 2: most a line played 1; peak +0 B (load 12.6, pressure level 2) |

The second redraft's first run on the work failed its count test with a `TypeError`: its message called
`describeLine(first)` before the assertion, and `first` is undefined when every line is within the bound. Its job was
told that fact about its own file, and its fix (`4e88ae950`, the message built only for a line over the bound) is the
only change after its blind commit; the run above is on that fix.
