# Dispute: #2758's first-draft walker doesn't walk like a person

This file belongs to the work, not the blind job. The redraft job wrote the other files of this folder and never saw the work or the diff.

The disputed test is `tests/acceptance/2758/ac10-taste.test.ts` (`#2758.268cc622`, "Shown to you"). It draws `walkerByPond` of `tests/acceptance/2758/fixtures.ts` through two cameras and asks for one taste call on the two pictures.

The #2758 session first called them "looks right", as the owner's delegate. The owner then saw the PR's pictures and film and wrote "The walk looks unnautal , pelse ifx". The session withdrew its call: `tests/acceptance/2758/TASTE.json` now reads `looks_wrong`, so the first draft fails.

## What is wrong, and where

The fault is the fixture's figure, which no renderer can draw as a person walking:

- Both arms are held out sideways, the hands 1.4 m apart, and neither swings with a leg.
- The feet stand 0.42 m apart from side to side. The measured person's stand 0.12 m apart.
- The body is four bent tubes and a ball, with no neck, hands or feet.

The film on the PR moved the same kind of figure by sine waves. It was the session's own and isn't part of any suite. Against the measured mean of 24 adults, 125 of its 200 joint angles were more than 7° off.

## The redraft

One blind job wrote this folder from the issue, the design, the base with the first draft, and a brief naming the faults above. Its person and walk are those of `tests/acceptance/526-redraft-ac15/`, whose clip follows the measured gait of 24 adults. Its pose test holds the drawn moment to that gait, so a figure like the first draft's fails before any picture is judged.

### Second round

The person and the walk were right, but one of the two pictures didn't read. A reviewer who hadn't seen the work called the second camera's picture "fine to show" and said of the other "don't show it to a client as it is". The back hand's shadow stuck out between the legs "like a tail". The shape in the pond was cut by the bank and a stone, and looked "like a black frog beside the stone". No call was recorded on those pictures.

The same blind job then changed the scene and kept the person and the walk:

- The pond on stepping stones became a pool as thin as a film, laid at a slant over a paved court, so nothing cuts the reflection.
- The moment is the left heel strike and the sun stands on the other side, so both arms' shadows are clear of the body.
- The sky over the pool is brighter, so the dark shape stands out.

The session found those numbers by drawing the job's own scene with other values, and gave it the numbers and the reviewer's words, nothing about the implementation. The framing test now holds what the reviewer missed: every part of the mirrored person that can show lies in open water, and neither arm's shadow comes near the legs'. The first round's moment and sun are planted in it and fail.

Shown the new pictures, the same reviewer called both "fine to show". The call in `TASTE.json` is the session's own.

There is one redraft, not two: the owner's words above ask for it, and the PR's merge gives the approval (#3850). `known-failures/acceptance-2758.json` lists the first draft as retired.
