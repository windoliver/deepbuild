# Dispute: #289's first draft shows documents that nobody opened

This file belongs to the work, not the blind job. The redraft jobs wrote the other files of this folder and of `tests/acceptance/289-redraft-ac4b/`, and never saw the work, the diff or this dispute.

The disputed test is `tests/acceptance/289/draw.test.ts`, "view3d and deep show each refuse a proxy band on a skinned arm and on a morphed finger at items/<id>/lod, and take both items without it" (`#289.a74354c1`).

## What is wrong, and where

Its scenario passes `deep_show` four documents and opens none of them: `scenarioOf(evidence, {}, {}, calls)` leaves `docs` empty. Every `deep_show` on a document no panel holds is answered `ref_unresolved`, with no issue in it. So the banded items can't be refused at `items/<id>/lod`, and the items without a band can't be presented, whatever program runs. The `view3d` half of the same test passes.

## The redrafts

Two fresh jobs each got the issue, the design, the base commit, the criterion, the names of the surfaces the first job had, and two programs built without this work to try their documents on. On those programs their items without a band are presented and drawn, and the banded ones are not refused.

Both pass on the work unedited (2 of 2 tests each, Dec 25, 2026). With `deep-show` from before the work refused the band there, both fail, naming each item:

```text
redraft a: deep_show doesn't refuse arm at items/arm/lod
redraft a: deep_show doesn't refuse fin at items/fin/lod
redraft b: skinned_arm: deep_show presents the item with the proxy band
redraft b: morphed_arm: deep_show presents the item with the proxy band
```

That failure was the work's own gap: until then only `view3d` refused the band. The first draft could not show it, because it failed the same way with the gap and without it.

Two redrafts that pass decide against the first draft (design: Dogfooding), and the PR's merge gives the approval (#3850). `scripts/known-failures.json` lists the one test as retired. The first draft's other test of this criterion, the planted twin, passes and stays.
