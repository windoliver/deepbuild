// #2039's budget, the `atlas-slice` mode of benchmarks/canvas.mjs (task `canvas-atlas-slice`): what `slice` adds to a
// frame of 500 free atlas rows. A release deep-show's `frames` of two documents that differ by the issue's fields
// alone: 500 rows of one 24 × 24 px cell, 25 across and 20 down, each with `slice` 8 on each side and its own box, 32
// to 48 u wide and 32 or 40 u tall, and the same rows with no `slice`, `w` and `h`, one quad of the whole cell a row,
// each set sliding 15 u a second along x by a keyed channel on its `at.pos`, so each of the 300 frames at 60 fps
// places every row again. A side's reading is the median `frame_ms` of frames 1 to 299, and a run's the side with
// `slice` less the side without, the side that goes first alternating. One warm-up run and five, each a fresh
// process. The stage is tests/acceptance/2039/ac4-budget.test.ts's.
import { column, slidingRows } from './atlas-rows.mjs';
import { png } from './game-state.mjs';

const ROWS = 500;

function rows(atlas, slice) {
  const boxes = Array.from({ length: ROWS }, (_, i) => ({ x: 24 + 52 * (i % 25), y: 20 + 44 * Math.floor(i / 25), w: 32 + 8 * (i % 3), h: 32 + 8 * (i % 2) }));
  const of = (name) => column('f32', boxes.map((b) => b[name]));
  return { id: 'rows', kind: 'marks@1', name: 'Rows', order: 'a1', at: { pos: [4, 4, 0] }, params: {
    mark: 'image', n: ROWS, place: 'free', atlas: { asset: atlas, cell: [24, 24], padding: 1 }, grid: { shape: 'square', cell: [24, 24] },
    ...(slice ? { slice: { left: 8, top: 8, right: 8, bottom: 8 } } : {}),
    columns: { x: of('x'), y: of('y'), ...(slice ? { w: of('w'), h: of('h') } : {}), tile: column('u16', boxes.map(() => 4)) } } };
}

// Nine 24 × 24 px cells, the rows' the middle one, each texel its column and line.
const picture = () => png(72, 72, (x, y) => [10 * (x % 24) + 5, 10 * (y % 24) + 5, x >= 24 && x < 48 && y >= 24 && y < 48 ? 0 : 255, 255]);

export const atlasSlice = (deepShow) => slidingRows(deepShow, { field: 'slice', issue: 2039, says: '500 free atlas rows.', still: [1304, 884], panel: [1394, 884], picture, rows });
