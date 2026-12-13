# Acceptance tests for #1553: the app's canvas panel draws at the display's scale, and follows a move between displays

Written blind from issue #1553 (its problem, Scope, four criteria and Proof), its design sections (`docs/canvas-primitives.md`: GPU surface, Frame budget) and the base commit `f982cff48a`. No implementation, other branch or worktree was read. The implementer doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## Run them

```sh
npm ci && npm run build --workspaces                  # the hub runs the built CLI
scripts/lease cargo build --locked --bin deep-show    # the hub's canvas core, found under this checkout's target/
scripts/lease cargo build --locked -p deep-hook       # the hub won't start without this checkout's deep-hook under target/
node node_modules/typescript/bin/tsc -p tests/acceptance/1553/tsconfig.json
node scripts/throttle.mjs test --wait 30 -- npx vitest run --root tests/acceptance/1553 --no-file-parallelism
rm -rf tests/acceptance/1553/node_modules/.vite
```

`ac2-move.test.ts` builds the app as #1485 and #2494 do (`cargo build --locked --release -p deep-app --bin deep-app --features canvas-fixture`, through `useApp` of `../2494/helpers.ts`) and opens its window on this Mac's screen; it runs on macOS only and skips INCONCLUSIVE where the window doesn't open on a display of scale 2. Each file starts its own hub in a temporary home (`/tmp/dh806-*`, #806's helpers) and stops it by PID.

## The tests

| Criterion | File | Surface | Wrong program |
|---|---|---|---|
| AC1 | `ac1-texels.test.ts` | the hub's `canvas.drawn` as an app at scale 2 takes it, and the picture in the evidence store | the merge base: its picture is 400 × 300 |
| AC2 | `ac2-move.test.ts` | the app's canvas panel in its real window (`deep-app --canvas`, `follow`), fed by a real hub, with a simulated display move | `DEEP_CANVAS_PLANT=keeps_old_picture`, and the merge base |
| AC3 | `ac3-once.test.ts` | the hub's `canvas.drawn` at scales 2, 1, 2, 1, 2 for one revision, and the canvas core's rasterization log | `DEEP_HUB_PLANT=deep-show-rasterizes-each-drawn`, and the merge base |
| AC4 | `ac4-taste.test.ts` | `scripts/taste.mjs` on the taste records git tracks for #1553 | a planted agent-made record, which reads INCONCLUSIVE |

The document every test shows: a board of 400 × 300 pt with one `rect@1` filled with the `text` role at `[200, 20, 1, 260]`, the one-point line, on panel `main` at `[0, 0, 400, 300]` (#806's world file). A texel is covered when its alpha is above 0; the picture has no ground.

## Contracts the implementation provides *(chosen here)*

1. **The app's scale reaches the hub on `canvas.drawn`.** The app's call carries `scale`, a positive number: the scale factor of the display its window is on now (`{"scale": 2}`; with `refused` beside it when there is some). Every entry that call returns is rasterized at that scale: each layer's `picture` is the sha256 of a PNG of `round(w × scale) × round(h × scale)` texels for the panel's rect `w × h` in points, in the evidence store. A revision presented before the app gave a scale, or at another one, is handed over again at the new scale on the first call that gives it.
2. **A display move in the fixture.** A `deep-app --canvas` scenario takes `displays: [{at_ms, scale}]`: at `at_ms` (from the first frame's start, as `at_ms` is counted) the window is moved to a display of that scale, by the same path a real move takes (`WindowEvent::ScaleFactorChanged` reaching the panel and its next `canvas.drawn`), not by a call on the panel. The report gains `displays: [{at_ms, scale}]`, the time each move took effect. With `follow: true` the panel follows the hub at `HOME` as `follow` does; the scenario's `revisions` is `[]`. Each frame's `pictures` lists the shas it painted, as at the base.
3. **The planted panel.** `DEEP_CANVAS_PLANT=keeps_old_picture`, read only in the `canvas-fixture` build: after a display move the panel keeps painting the picture it held and never asks for one at the new scale.
4. **The rasterization log.** With `DEEP_SHOW_RASTER_LOG=<file>` in the hub's environment, the canvas core appends one JSON line `{"doc", "rev", "layer", "scale"}` each time it rasterizes a presented layer's picture; `doc` is the document ID as the world file names it.
5. **The planted hub.** `DEEP_HUB_PLANT=deep-show-rasterizes-each-drawn`: the hub has its canvas core rasterize the picture anew at every `canvas.drawn`, so the log holds a line per call.
6. **The taste record.** A `TASTE.json` git tracks with `issue: 1553`, `criterion: "#1553.75718912"`, a maker scripts/taste.mjs reads as a person's call (or an approved one), and `files` naming `merge-base-scale-2.png` and `change-scale-2.png` with their SHA-256: the check run's one panel at scale 2 on the merge base and on the change. Those pictures go to `refs/evidence/1553` through `node scripts/evidence-media.mjs push`, never into the tree. Without such a record AC4 fails INCONCLUSIVE. No other test reads a picture to judge how it looks: AC1 to AC3 count texels and sizes.

## The criteria's numbers

- AC1: 800 × 600 texels, and row 300's covered texels are exactly x = 400 and 401. The merge base gives 400 × 300.
- AC2: the first frame at or after the move that paints a 400 × 300 picture and not the 800 × 600 one starts within 500 ms of the move. A failure names both scales.
- AC3: one log line at scale 2 and one at scale 1 for the revision after five calls alternating 2 and 1, and the pictures handed at each scale are 800 × 600 and 400 × 300.

`BASE-FAILURE.txt` records the run at the base.
