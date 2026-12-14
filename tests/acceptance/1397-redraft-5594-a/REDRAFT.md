# Blind redraft a of #1397's last-writer case (#5594)

## What it read

- Issue #1397's body as filed, and the design sections it links: Document check; What holds a document to its rules, with every check input kind under it (`frames.finite` among the export kinds); The closed function list.
- The base commit `2f4303fcdd`, for surfaces only: `crates/deep-show/src/scene3d/finite.rs`, `crates/deep-scene3d-render/src/exposure/finite.rs` and its `finite.wgsl`, `crates/deep-show/src/export/test_guards.rs`, the `test.guards` kinds in `crates/deep-canvas-test-modules/src/lib.rs`, `plant_nan` and `finite` in `crates/deep-show/src/scene3d.rs`, `present` in `crates/deep-show/src/hub.rs`, the scenario's `planted` in `crates/deep-show/src/main.rs`, `fn pick` and its callers in `crates/deep-scene3d-render/src/lib.rs`, how a scene layer's solids are ordered in `crates/deep-canvas-scene3d/src/scene.rs` and kept in order by `lod.rs`, and the orthographic camera's `view_width` in `scene.rs`'s `posed`.
- `tests/acceptance/1401/`, `tests/acceptance/2513/` and `tests/acceptance/157/`, read only for the scenario shape and the build pattern. No earlier draft of #1397 was read.

## The criterion

`#1397.a937d47d`, AC7:

> A ledgered first-party operator planted to divide 0 by 0 at one pixel of a 1080p render-back: the snapshot is refused with a count of 1, and `camera.framing` and `render.exposure` reading it fail, naming the operator and the item; with its guard restored both pass. A planted settle path that skips the count returns the frame and fails. A planted counter that keeps the last writer instead of the minimum names different items on two runs and fails

This folder covers its last sentence only, read with the issue's Scope: every frame that settles for evidence carries `frames.finite`'s count over its float targets, "with the smallest offending item ID kept by an atomic minimum". The other parts are covered elsewhere.

## The frame

`last-writer.test.ts` draws one 1920 × 1080 render-back (`deep_show` with `include: ["pixels"]`) of a scene document through `deep-show run`, from the test build (`--no-default-features --features full,test-export-guards`). Three unlit grey cards (`mark.box@1`) face an orthographic camera whose `view_width` is 19.2 m, so a metre is 100 px. A `test.divide@1` item with no guard, the ledgered first-party operator, divides 0 by 0 over one rect inside each card, at least 40 px in from its edges so every non-finite px lies on its card and none on the background:

| card | order | px on screen `[x, y, w, h]` | 0 / 0 rect | non-finite px |
| --- | --- | --- | --- | --- |
| `card-a` | first | `[160, 140, 200, 100]`, top left | `[259, 189, 1, 1]` | 1 |
| `card-b` | second | `[60, 590, 1800, 400]`, the lower half | `[100, 630, 1720, 320]` | 550,400 |
| `card-c` | third | `[1160, 140, 600, 200]`, top right | `[1200, 180, 520, 120]` | 62,400 |

So the frame holds 612,801 non-finite px over three items, and the test holds the refused frame's `count` to that number, which shows the frame was drawn as planned.

## The smallest offending item

On the GPU an item's ID is the renderer's u32 pick. `fn pick` gives an item the next pick, from 1, the first time the renderer meets it, and it meets solids layer by layer in each layer's order, which `scene.rs` sorts by order key and then ID (`lod.rs` keeps that order). The cards are one layer's only solids, and their order keys and their IDs both sort `card-a`, `card-b`, `card-c`, so either reading gives `card-a` pick 1, `card-b` pick 2 and `card-c` pick 3. The smallest offending item is therefore `card-a`, the card with the single non-finite px. The `frames.finite` issue's `item` gives that item's name, so the judge reads `item` and wants `card-a` on every run.

## How it judges the plant

The judge is `smallestItemFailures`: every run's `frames.finite` issue must name `card-a`. The first test runs the frame twice, in two `deep-show run` processes, and wants no failure: the same, smallest item both times.

The second test runs the same frame twice with `planted: "nonfinite_last_writer"`, the base's counter that stores the pick of whichever thread writes last instead of taking the minimum, and wants the same judge to fail. Both planted runs must still be refused with the full count, so the plant fails on the item it names and nothing else.

The judge doesn't compare two runs with each other, because on this Mac the last writer can come out the same on every run. It compares each run with the item the pick order makes smallest. The plant names `card-a` only when the very last of 612,801 stores comes from `card-a`'s single px, near the top of the frame. That px is in one of the first workgroups dispatched, while 550,400 of the others lie in the bottom 450 rows. The plant's time-based column shift moves which thread reads that px but never its row. So the plant fails on every run, and its result doesn't rest on two runs happening to differ.

Off macOS, or where the frame couldn't be drawn on a GPU (`unsupported_platform`, `gpu_unavailable`, `software_adapter`), a test fails with a message that starts `INCONCLUSIVE:`.

## How it runs

`lane.json` runs it alone: it builds `deep-show` under `scripts/lease` into this checkout's `target/` and draws four 1080p frames on the shared GPU.

```
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/1397-redraft-5594-a --no-file-parallelism
```

## The base run

See `BASE-RUN.txt`.
