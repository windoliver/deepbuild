// #2386's budget, the `atlas-draw` mode of benchmarks/canvas.mjs (task `canvas-atlas-draw`): what `atlas.draw` and
// `atlas.anchor` add to a frame of 10,000 atlas rows. A release deep-show's `frames` of two documents that differ by
// the two fields alone: 10,000 rows on a 100 × 100 square grid of 4 u cells, each a 4 × 8 px tile with `draw: [4, 8]`
// and `anchor: [0.5, 0.75]`, and the same set without them, each sliding 15 u a second along x by a keyed channel on
// its `at.pos`, so each of the 300 frames at 60 fps places every row again. A side's reading is the median `frame_ms`
// of frames 1 to 299, and a run's the side with `draw` less the side without, the side that goes first alternating.
// One warm-up run and five, each a fresh process. The stage is tests/acceptance/2386/ac6-budget.test.ts's.
import { gridRows, slidingRows, twoTiles } from './atlas-rows.mjs';

export const atlasDraw = (deepShow) => slidingRows(deepShow, { field: 'draw', issue: 2386, says: '10,000 atlas rows.', still: [404, 408], panel: [808, 816], picture: twoTiles, rows: gridRows });
