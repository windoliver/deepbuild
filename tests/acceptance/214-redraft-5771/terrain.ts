import { CHUNK_CELLS, SIDE, TERRAIN as CELL_BY_CELL } from '../214-redraft-5674/terrain.ts';
import type { LogicProgram } from '../214-redraft-5773/helpers.ts';

const ROW = SIDE + 2;
const LAYER = ROW * ROW;
const CELL = LAYER + ROW + 1;
const NEIGHBORS = [1, -1, LAYER, -LAYER, ROW, -ROW];
const GROUP = 16;

const sixteen = (from: number): string => `(v128.load offset=${CELL + from} (local.get $cell))`;
const isAir = (cells: string): string => `(i8x16.eq ${cells} (v128.const i32x4 0 0 0 0))`;
const lowestNeighbor = NEIGHBORS.map(sixteen).reduce((a, b) => `(i8x16.min_u ${a} ${b})`);
const faces = NEIGHBORS.map((from, d) => `
            (if (i32.eqz (i32.load8_u offset=${CELL + from} (local.get $at)))
              (then (call $face${d} (local.get $at) (local.get $px) (i32.shl (local.get $y) (i32.const 3)) (i32.shl (i32.add (local.get $z0) (local.get $z)) (i32.const 3)))))`).join('');

const OPEN_CELLS_BY_SIXTEEN = `(loop $groups
          (local.set $open (i8x16.bitmask (v128.andnot ${isAir(lowestNeighbor)} ${isAir(sixteen(0))})))
          (if (local.get $open) (then (loop $cells
            (local.set $bit (i32.ctz (local.get $open)))
            (local.set $at (i32.add (local.get $cell) (local.get $bit)))
            (local.set $px (i32.shl (i32.add (i32.add (local.get $x0) (local.get $x)) (local.get $bit)) (i32.const 3)))${faces}
            (br_if $cells (local.tee $open (i32.and (local.get $open) (i32.sub (local.get $open) (i32.const 1))))))))
          (local.set $cell (i32.add (local.get $cell) (i32.const ${GROUP})))
          (local.set $x (i32.add (local.get $x) (i32.const ${GROUP})))
          (br_if $groups (i32.lt_u (local.get $x) (i32.const ${CHUNK_CELLS}))))
        `;

function swapped(text: string, from: string, until: string, by: string): string {
  const start = text.indexOf(from);
  const stop = text.indexOf(until, start + from.length);
  if (start < 0 || stop < 0 || text.indexOf(from, start + 1) >= 0) throw Error(`the terrain's text must hold ${from} exactly once, before ${until}`);
  return text.slice(0, start) + by + text.slice(stop);
}

const MESH = '(func $mesh (param $chunk i32)';
const withLocals = swapped(CELL_BY_CELL.text, MESH, ' (local $x0 i32)', `${MESH} (local $open i32) (local $bit i32) (local $at i32) (local $px i32)`);

export const TERRAIN: LogicProgram = {
  ...CELL_BY_CELL,
  text: swapped(withLocals, '(loop $cells', '(local.set $z (i32.add (local.get $z) (i32.const 1)))', OPEN_CELLS_BY_SIXTEEN),
};
