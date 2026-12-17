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

It passes 2 of 2 on the work, on the Mac17,10 on 2026-12-17, with the call in this folder's `TASTE.json`.

There is one redraft, not two: the owner's words above ask for it, and the PR's merge gives the approval (#3850). `scripts/known-failures.json` lists the first draft as retired.
