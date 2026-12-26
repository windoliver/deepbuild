# Dispute: #5994's first recording can't show the knock

This file belongs to the work, not the blind jobs. They wrote the other files of this folder and of `tests/acceptance/5994-redraft2-ac4/`.

The disputed test is `tests/acceptance/5994/ac4-taste.test.ts` (`#5994.31f1310f`). It draws the knock through one fixed camera and asks for a taste call on the pictures.

## What is wrong, and where

The camera is at `[15.5, 2.7, 6.2]`, looks at `[0, 1.9, 4.8]`, and stays there. Drawn by this PR's program:

- From the first frame to the hit, the right edge of the picture cuts the standing person in half.
- No car is in the picture before frame 30, where the knock is, and then only a sliver of it at the edge. So nobody sees a car come.
- A wall fills most of the picture, and the test holds nothing about what can be seen. The same call could be made on pictures without the knock.

No program can move that camera, so the fault is in the test.

## What the redraft jobs were told

The design's swap rule (Dogfooding) gives a redraft job the first job's inputs and the criterion, never the work, the diff or the dispute. Both briefs kept to that. Both jobs said that their starting context showed the branch's latest commit titles, and the second also a one-line note about this issue. Each said it used neither.

Both redrafts first hold in numbers that the person, the car, the hit and where each ends can be seen, and fail with their own camera moved away. Only then do they ask for the call. Both pass on this work, which decides against the first draft with no ask. `scripts/known-failures.json` lists it as retired.

`README.md` and `BASE-FAILURE.txt` here call the base's program a debug `deep-gpu`. The job was handed a release build of the base under that name. Its stand-in pictures come from that build, and the run that counts builds its own.
