# #1870 criterion 3, blind redraft a

> The same document in the app's canvas panel draws the placeholder, and the window's reply names `out_of_range` for its layer. On the merge base the layer is absent with no issue.

"The same document" is the first criterion's: a one-box 3D document with no light, whose `mark.box@1` has `size: "big"`.

Written blind from issue #1870, the design sections it links (`docs/canvas-primitives.md`: Render-back, Liveness and recovery) and base commit `f982cff48a`. No implementation was read.

## What was read

- `crates/deep-show/src/main.rs` and `answer.rs`: `deep-show screen` takes one `deep-show run` scenario line plus `out` (the PNG it writes), `window` (its size in points), `t` and `scale`, plays the scenario's calls and draws the window they leave. It answers `{ok, width, height, replies, items}`, where `items` lists each drawn item's `{id, layer, box}`.
- `crates/deep-show/src/window.rs`: each writer layer of a visible document is one entry, its picture in its panel; an agent's layer is outlined with a name tab at the panel's top left, and the full-screen button sits at its top right.
- `crates/deep-show/src/shared/calls.rs`: a scenario's `docs.<id>.document` opens at revision 0 as stored, its check issues kept, whatever they are (`tests/acceptance/1719/helpers.ts` uses the same `stored` shape).

## The test

`placeholder.test.ts` stores the document at revision 0 in an agent's layer `boxes`, its panel `p1` at `[80, 60, 480, 360]` in a 640 × 480 window, with no calls, and draws the window once through `deep-show screen`. The document's `size` is the panel's, so a picture drawn for the layer fills the panel. It reads two things:

- The placeholder: the middle half of the panel (away from the name tab and the full-screen button) differs from the window's ground, read at the window's corner, in at least 100 px by more than 8 in a channel. What the placeholder looks like is the taste criterion's, not this test's.
- The reply: outside `replies`, the window's answer holds the string `out_of_range` inside an object that names the layer `boxes` (as a value, such as `layer: "boxes"`, or as a key). No call is played, so `replies` is empty and can't carry a check refusal that stands in for the window's own word.

On another platform, or where `deep-show screen` answers `unsupported_platform`, the test fails as INCONCLUSIVE, never passes.

## The base

At `f982cff48a` the window drops the layer: `window.rs` skips a document whose 3D frame can't be evaluated or drawn with `continue`. The run answers `{"ok":true,"width":640,"height":480,"items":[]}`, and 0 of the panel middle's 43,200 px differ from the ground `#ffffff`, so the test fails on both counts. `BASE-FAILURE.txt` holds the run.

A one-off probe at the base, not committed, drew the same scenario with the box's `size` set to `[2, 2, 2]`: the window listed `box` in layer `boxes` at `[225.8, 145.8, 188.4, 188.4]`, inside the middle half the test reads. So the scenario reaches the window's 3D path, and only the refused size drops the layer.

## How it runs

```
node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/1870-redraft-ac3a/placeholder.test.ts --testTimeout=600000
```

The file builds `deep-show` with cargo in its `beforeAll` (into `CARGO_TARGET_DIR` when set), then draws one window. `lane.json` runs it alone: it shares the GPU.
