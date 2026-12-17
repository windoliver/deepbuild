# #1397 blind redraft b (5594): the smallest offending item

## What was read

- Issue #1397's body as filed: its Scope, its Fields and its acceptance criteria.
- The design sections the issue links: Document check; What holds a document to its rules, with every check input kind
  under it (`frames.finite` among the export kinds); The closed function list.
- The base commit `2f4303fcdd`, for surfaces only: `deep-show run` and its `render_back` call
  (`crates/deep-show/src/main.rs`, `crates/deep-show/src/probe.rs`), the settle count and its planted names
  (`crates/deep-show/src/scene3d/finite.rs`, `crates/deep-scene3d-render/src/exposure/finite.rs` and its shader),
  `test.divide@1`'s params (`crates/deep-show/src/export/test_guards.rs`,
  `crates/deep-canvas-test-modules/src/lib.rs`), how the renderer gives picks (`fn pick` in
  `crates/deep-scene3d-render/src/lib.rs`) and the order a scene layer's solids are drawn in
  (`crates/deep-canvas-scene3d/src/scene.rs`, `order_key` in `scene/rest.rs`).
- `tests/acceptance/1401/` and `tests/acceptance/157/` for the scenario and document shapes, read-only.

No earlier draft of #1397 was read.

## The criterion

`#1397.a937d47d`, AC7:

> A ledgered first-party operator planted to divide 0 by 0 at one pixel of a 1080p render-back: the snapshot is refused
> with a count of 1, and `camera.framing` and `render.exposure` reading it fail, naming the operator and the item; with
> its guard restored both pass. A planted settle path that skips the count returns the frame and fails. A planted
> counter that keeps the last writer instead of the minimum names different items on two runs and fails

Tests here cover its last sentence only, read with the Scope's "the smallest offending item ID kept by an atomic
minimum": a render-back whose frame holds non-finite values over several items is refused, its `frames.finite` issue
names the smallest offending item, the same one on every run, and the planted last-writer counter fails that judge.

## The frame

One scene document at 1920 × 1080, seen by a perspective `camera@1` at (0, 0, 10) looking at the origin, 60° across
the wider side. Three unlit `mark.box@1` panels 0.1 m deep at z = 0, all in one layer:

| item | order | centre (m) | size (m) | 0 ÷ 0 over (x, y, w, h px) |
|---|---|---|---|---|
| `panel-a` | a001 | (−3, 0.2, 0) | 0.6 × 0.6 | one px, (458, 506, 1, 1), the middle of its face |
| `panel-b` | a002 | (0, 2.6, 0) | 16 × 1.6 | (0, 0, 1920, 231): every px of the top rows |
| `panel-c` | a003 | (0, −2.6, 0) | 16 × 1.6 | (0, 849, 1920, 231): every px of the bottom rows |

The rects come from the pinhole projection of each panel's front face, 8 px inside its edges and clipped to the frame,
so every non-finite px lies on an item and none on the sky. A `test.divide@1` item (`guard: false`) carries the three
rects. The frame holds 887,041 non-finite px.

## The smallest offending item

At the base an item's ID on the GPU is its pick: `fn pick` gives each item it draws the next u32 from 1 the first time
it draws it, and a scene layer's solids are drawn in the order of their `(order, ID)` pair. So `panel-a`, first by
order key and by ID, holds pick 1, and it is the smallest offending item: the test works that out from the same
`(order, ID)` rule (`firstPickedAmong`). The order keys and IDs sort alike, so a reading by ID string names the same
item.

## How the plant is judged

The judge runs the render-back twice, each in its own `deep-show run`, and holds each run to: refused, with a
`frames.finite` issue whose `count` is 887,041 and whose `item` is `panel-a`; and both runs to the same item.

The plant keeps whichever thread writes last. A judge that only compares two runs' items can pass it whenever the GPU
orders its writes the same way twice. This one names the item it expects, and the frame is drawn so the last writer
can't be `panel-a` under any order that runs the dispatch's workgroups front to back or back to front: `panel-a` holds
one px in row 506, while every px of rows 0 to 230 and 849 to 1079 belongs to the other two panels. Both bands span
the whole width, so the plant's per-run shift of x reads them the same. The twin test requires each planted run to
still be refused with the full count, and the judge to fail on the item.

## How it runs

`smallest-item.test.ts` builds `deep-show` with `full,test-export-guards` under `scripts/lease`, as the brief's build
command does, then runs four 1080p render-backs: two of the base's counter and two under `nonfinite_last_writer`. Off
macOS, or where the render-back reports it couldn't draw on a GPU, each test fails with `INCONCLUSIVE:`.

## The base run

Run once at the base under the throttle: both tests pass, 2 of 2. The base's counter names `panel-a` with the full
count on both runs; under `nonfinite_last_writer` both runs are refused with the full count and the item judge fails.
The record, and what it doesn't show, is in `BASE-RUN.txt`.
