# Dispute: the first draft's AC2 twin expects a charged total no whole-interval reading gives

This file is the work's, not the blind jobs': the redraft jobs wrote the other files of their folders and never saw it.

## The disputed test

`tests/acceptance/2889/recorded.test.ts`, "AC2 #2889.8ee3b041 a planted calibration that adds whole intervals
(--planted adds_whole_intervals) charges the recorded run 7.5 ms against its 5 ms extent and fails, naming the run".
It expects exactly:

```
recorded.two_frames@1 run 1's charged total, 7.5 ms, is above its extent, 5 ms
```

## Why no program can pass it

The recorded run is AC1's: passes at 0–2, 1–3, 2.5–4 and 4–5 ms. Charging each pass its whole interval gives
2 + 2 + 1.5 + 1 = 6.5 ms, the sum of the two frames the same draft's AC1 twin expects from the same plant (4 ms and
2.5 ms). No reading of "adds whole intervals" gives 7.5 ms, so the twin fails on a plant that reads AC1's 4 ms and
2.5 ms. On the work the plant answers:

```
"charged_total_ns":[6500000.0],"extent_ns":[5000000.0],"frames_ns":[[4000000.0,2500000.0]]
```

The rest of the first draft stands, AC2's release-record test in `release.test.ts` included.

## The redrafts

Two blind jobs redrafted AC2's recorded-run test and its twin from the issue, the design, the base and the first
draft's surface section, never the work, the diff or this dispute: `tests/acceptance/2889-redraft-ac2a/` and
`tests/acceptance/2889-redraft-ac2b/`. Both work out the plant's charged total for AC1's run as 6.5 ms, and both pass
on the work (2 files, 4 tests). Two passing redrafts decide against the first draft's twin (design: Dogfooding), so
`scripts/lanes-lists.mjs` holds `tests/acceptance/2889/recorded.test.ts` by `tests/acceptance/2889-redraft-ac2a/`.
The lanes hold files, not tests, so that file's AC1 and AC4 tests, which pass on the work, run by hand from then on.
