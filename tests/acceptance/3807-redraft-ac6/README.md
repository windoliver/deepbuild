# #3807 AC6, blind redraft for the owner's Dec 15 amendment

Criterion (`#3807.e97e703e`, as `scripts/proof-change.mjs` makes it from the issue's checkbox text):

> The kept count refuses no document as `feature_absent` for maps, insets, lens dirt, `arrange@1`, `overlay.view@1` or `overlay.frame@1`, nor as `asset_missing` for a map whose image sits beside its document, and `node scripts/view-count.mjs` passes

It replaces `#3807.c0fb8367` (a total below 13). Written from the issue, the design and base `4e16c97ca1` only.

## What was read

- `AGENTS.md`; issue #3807 with its Amendments section; `node scripts/design-section.mjs --issue 3807` (Draw path, Render-back, Transport).
- The surface: `scripts/view-count.mjs`, the kept count `crates/deep-app/view-count.json`, `count` in `crates/deep-app/src/canvas_fixture.rs` and the reasons the view gives in `crates/deep-app/src/scene_view.rs` (`lacks`, `dressed`, `undrawn`).
- `tests/acceptance/3517/` (its helpers are imported, not copied); for document shapes only: #1729 (a material's map), #506 (an inset, a view overlay), #378's `anchored.json` (an overlay frame), #1732 (`arrange@1`), #418 (lens dirt).

## Surface

`node scripts/view-count.mjs`: it builds the app's `canvas-fixture` build, counts every 3D document under `packs/examples` and `tests/acceptance` with the app's view and compares that with the kept count. On macOS only; elsewhere it exits 3 and the tests throw `BLOCKED`.

## Fixtures

`fixtures/` holds six 3D documents, each with one thing AC6 names, and otherwise built from parts the base's view draws:

| Document | What it carries | The base's view reads |
| --- | --- | --- |
| `map.json` | a slab whose material samples `maps.base_color`, the image `checker.png` beside it, by its sha256 | `feature_absent: maps` |
| `inset.json` | an `inset@1` on a box's front face | drawn |
| `lens-dirt.json` | the look `dirt.look.json` (beside it), whose `bloom.dirt.texture` is `checker.png` | `feature_absent: look/bloom/dirt` |
| `arrange.json` | `arrange@1`: a crate on a floor | `feature_absent: arrange@1` |
| `overlay-view.json` | `overlay.view@1`: a picture in picture of the stage | `feature_absent: overlay.view@1` |
| `overlay-frame.json` | `overlay.frame@1`: a dot held on a box, in a second writer layer | `feature_absent: overlay.frame@1` |

The same six with the named part taken out (no map, no inset, `bloom: "none"`, no arrangement, no overlay) were each drawn by the base's view (`deep-app --view-count` on a scratch tree: counted 6, refused none), so on the base each document is refused for its named part alone. The base already draws insets, so `inset.json` guards against their return. They sit under `tests/acceptance/`, so `scripts/view-count.mjs` counts them on every tree, the base's too, whose kept count doesn't list them. The change that meets AC6 rewrites the kept count with them in it (`node scripts/view-count.mjs --write`).

## Tests (`ac6-view-count.test.ts`)

1. The kept count on the checkout names none of the refusals below, and `node scripts/view-count.mjs` exits 0 with one `PASS view count:` line.
2. A tree of this folder's fixtures alone, counted with `node scripts/view-count.mjs --root <tree> --write`: the view counts all six as 3D documents and refuses none of them for what AC6 names.
3. Planted: the same tree under `DEEP_CANVAS_PLANT=count_reads_json_assets_only`; the map's refusal is `asset_missing` with its image beside it, and test 2's check names it.

A refusal AC6 names is a kept reason `feature_absent: <name>` or `feature_absent: <name>/…` for `maps`, `insets`, `look/bloom/dirt`, `arrange@1`, `overlay.view@1` or `overlay.frame@1`, or a reason starting `asset_missing` for a document one of whose items names, under `params.maps`, the sha256 of a file in the document's own folder.

## Planted program

`DEEP_CANVAS_PLANT=count_reads_json_assets_only`, read only in a `canvas-fixture` build: the count (`count` in `crates/deep-app/src/canvas_fixture.rs`) finds a document's assets among the `.json` files beside it alone, as the base's count does, so `checker.png` is never found, and the view, which draws maps on the change, refuses `map.json` with a reason starting `asset_missing`. The base alone can't show this leg: there the view refuses the map as `feature_absent: maps` before it reads any image, so a change that draws maps but whose count still can't find an image beside its document would be seen by no base run. The change that meets AC6 adds this plant.

## Readings where the issue leaves a choice

- "Lens dirt" is the base's `feature_absent: look/bloom/dirt` (`dressed` in `scene_view.rs`). AC6 doesn't name the operator finish (`look/finish`), which the Scope lets the design keep out of the live view, so no test reads it.
- "Beside its document" is the document's own folder. `checker.png` sits there, which is inside its suite folder too, where the count looks.
- "The kept count refuses no document" is read over the checkout's population, which this folder's documents join, so each named refusal has a document that would carry it: the base's population has one (`378/anchored.json`, `overlay.frame@1`).
- A fixture refused for a reason AC6 doesn't name doesn't fail test 2. It fails test 1 through `node scripts/view-count.mjs`, which keeps the count only falling against the merge base, unless another refusal falls with it.

## Run

```
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/3807-redraft-ac6 --no-file-parallelism --silent=false --reporter=verbose --testTimeout=3600000
```

`lane.json` runs the folder alone: each test builds the app's release build and runs its view.

## BLOCKED and INCONCLUSIVE legs

- Off macOS each test is `BLOCKED` (`scripts/view-count.mjs` exits 3). So is a run whose build fails.
- Whether render-back draws each fixture was not run here: AC1 to AC3 judge drawing, and this folder reads only the count.
