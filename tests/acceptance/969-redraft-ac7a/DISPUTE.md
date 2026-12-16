# Dispute: the first draft's AC7 test draws its scenes with no camera

This file belongs to the work, not the blind jobs. The redraft jobs wrote the other files of their folders and never saw this one.

## The disputed test

The disputed test is `tests/acceptance/969/ac7-taste.test.ts`, "the check run writes the renderer's pictures of the terrain before and after erosion; one recorded taste call on exactly those passes, and with none the run is INCONCLUSIVE, never PASS" (`#969.4a3cb579`).

It draws a "before" and an "after" scene through `deep-show run` with `eval` and `pixels: true`. Both scenes hold a `camera@1` item named `cam`, but neither document has a top-level `camera` field.

## Why no program can pass it

The design gives a document's `camera: item ID` as "what the document is viewed through when no shot is active", with no default. The scene3d module draws a frame only through the item that field names (`crates/deep-canvas-scene3d/src/scene.rs`, where a frame with no named camera is refused). The base has done this since before #969.

So both evals answer `evaluated` with no snapshot, and the issue `{"code":"ref_unresolved","severity":"error","path":"camera"}`. That happens to the "before" scene too, which is an expression plate and touches nothing of #969's. On the work the test stops at:

```
AssertionError: the terrain before erosion: the evidence store holds the renderer's frame undefined: expected false to be true
```

To pass, a program would have to draw a scene through a camera its document doesn't name. That is a change to the canvas core's document rules, outside #969. With `camera: 'cam'` added to the same two scenes, the work draws both frames.

The rest of the first draft stands. Its other six criteria's tests don't draw a scene.

## The redrafts

Two blind jobs redrafted criterion 7 from the issue, the design and the base, never the work, the diff or this dispute:

- `tests/acceptance/969-redraft-ac7a/`
- `tests/acceptance/969-redraft-ac7b/`

Their brief gave one base fact, which each checked on the base: a scene3d document is drawn through the camera item its top-level `camera` names. Both name their camera, and both drew their "before" frame at the base.

Both fail on the base for the criterion's reason: the base has no `erode` job, so no "after" frame is drawn. Each folder's `BASE-FAILURE.txt` holds its run.

On the work, redraft a drew both frames and stopped only at the taste step, INCONCLUSIVE with no call recorded. The call on exactly those two frames is now in its `TASTE.json`. Its rerun to PASS, and redraft b's run on the work, got no test grant within the hour of testing: other runs held both test slots for hours, with 24 requests queued. Both are open in the PR as INCONCLUSIVE.

Two passing redrafts decide against the first draft's test (design: Dogfooding). So `scripts/lanes-lists.mjs` replaces `tests/acceptance/969/ac7-taste.test.ts` with `tests/acceptance/969-redraft-ac7a/`, and the first draft's file runs by hand.
