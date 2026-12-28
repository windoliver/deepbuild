# Dispute: #526's first-draft walk isn't a person's walk

This file belongs to the work, not the blind job. The redraft job wrote the other files of this folder and never saw the work or the diff.

The disputed test is `tests/acceptance/526/gpu/ac15-taste.test.ts` (`#526.f9e932b6`, "Shown to you"). It draws the figure of `tests/acceptance/526/gpu/walker.ts` and asks for one taste call on the pictures.

The #526 session first called them "looks right", as the owner's delegate. The owner saw them and wrote "why the human walk is so weird...", then "Redo the walk". The session withdrew its call: `tests/acceptance/526/gpu/TASTE.json` now reads `looks_wrong`, so the first draft fails.

## What is wrong, and where

The fault is the fixture's motion data, which no renderer can draw as a natural walk:

- Each arm swings forward with its own side's leg. At 0.25 s the left arm is 25° forward and the left leg 30°.
- The knees turn 25° backwards for half of every cycle, and the elbows 15°.
- The figure walks in place.
- Its parts are open 8-sided tubes, with a gap at the pelvis.

## The redraft

One blind job wrote this folder from the issue, the design, the base with the first draft, and a brief naming the faults above. Its gait test holds the clip's own f64 pose to a person's walk, so a figure with those faults fails before any picture is judged.

### Second round

The session called the redraft's first figure "looks right". The owner saw it and wrote "still wierd... pelaese deep rearch web and make the ifx", and the session withdrew the call. Measured against people, that figure was wrong where its own test could not see:

- At 56% of the cycle the rear foot was pitched 48° against people's 32°, and at 64% its ankle was at −25° against −13°.
- Its knee was still 9° bent just before landing, where people are straight.
- Its arms were mirror-image sine waves, and its body had no shoulders, with two-colour trousers and sleeves.

The same blind job then rebuilt the figure, its clip and its gait test from measured data, which `gait.json` credits: the mean leg and pelvis angles of 24 adults, and the arms and trunk of a motion-captured walk. The test now holds each leg within 7° of the measured mean at every point of the cycle and 4° by root mean square, and the arms within 6° of the capture. Run on the first figure, it finds 36 faults (README).

A reviewer who knew nothing of the work watched the new walk and judged that an ordinary viewer would not call it weird. Its one complaint visible at normal speed, arms reaching further forward than back, was fixed before the pictures in `TASTE.json` were drawn.

There is one redraft, not two: the owner's words above ask for it, and the PR's merge gives the approval (#3850). `scripts/known-failures.json` lists the first draft as retired.
