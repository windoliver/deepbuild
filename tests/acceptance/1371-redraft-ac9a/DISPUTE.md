# Dispute: the first draft's AC9 spike map leaves its key out of the frame

This file belongs to the work, not the blind jobs. The redraft jobs wrote the other files of their folders and never saw this one.

## The disputed test

`tests/acceptance/1371/ac9-taste.test.ts`, "the check run draws a thematic grid with a hole, the grid draped on a plate and a spike map with its key from the canvas's own frames, and the recorded call on exactly those says they look right" (`#1371.5b3f5aee`).

The criterion asks for a spike map with its key. The first draft puts the key at (0.03°, −0.025°) and looks through the camera `ASKEW`, 800 px wide with a 40° field of view. The key's nearest spike then lands at about x = 1,027, outside the frame, and so does the place `port`. The scene also has no ground, so its spikes stand on bare sky.

The work draws each spike where the projection puts it. No program that does so can show the key in that frame. The call on those pictures is recorded as `looks_wrong` in `../1371/TASTE.json`, so the test fails on the work.

## The redrafts

Two blind jobs redrafted criterion 9: this folder and `tests/acceptance/1371-redraft-ac9b/`. They worked from the issue, the design, the base and the suite's cover and drape builders, never the work, the diff, the first draft's test or this dispute. Their brief said that each picture must show its whole subject to the person judging it, and told them to build the spike map themselves.

- **What redraft b saw.** While listing `fixtures.ts` it printed the first 140 characters of each of the first draft's spike-map declarations. Its README says so. Its own map has other places, another key position, other heights, a plate and another camera. It shares the 0–1,000 domain and the key values 100 and 1,000 with the first draft. It also tried to open the first suite's `BASE-FAILURE.txt`, which its brief ruled out. The command was blocked and it saw nothing.
- **At the base.** Neither job got a test grant within its 60 minutes, so each `BASE-FAILURE.txt` infers its failure from a probe. Both have since run at the base. Each fails 1 of 1 at the first import: `geo.tiff_type: its samples are 8-bit unsigned; a height import reads i16, i32 or f32`, as the probes said.
- **On the work.** Both drew their three pictures and stopped INCONCLUSIVE with no call recorded. Both pass with the call in their `TASTE.json`, and the second run drew the same bytes.

The calls are the implementing agent's, on the owner's delegation, so "two that pass" rests here on one judge. The pictures are in the PR, and the owner can overrule by reopening the issue.

`scripts/lanes-lists.mjs` maps the first draft's file to this folder and keeps it by hand. No test was edited.
