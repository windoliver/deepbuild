import { assemble, encodeRgbaPng, putEvidence, type JsonObject, type Program, type Pt } from '../542/helpers.ts';

export const SIDE = 12;
export const PAGE: Pt = [378, 244];
const CELLS = SIDE * SIDE;
const CELL = 16;
const CORNER: Pt = [93, 26];
const OFF_PAGE = -64;

export const fromCorner = ([x, y]: Pt): Pt => [CORNER[0] + x, CORNER[1] + y];
export const cellCentre = ([cx, cy]: Pt): Pt => fromCorner([CELL * cx + CELL / 2, CELL * cy + CELL / 2]);

const TILE = 128;
const GROUND = 0;
const BLOCK = 1;
const GHOST = 2;
const atlasPng = (): Buffer => encodeRgbaPng(3 * TILE, TILE, (x, y) => {
  const tile = Math.floor(x / TILE);
  const across = x % TILE;
  const inset = Math.min(across, y, TILE - 1 - across, TILE - 1 - y);
  if (tile === GROUND) return inset < 2 ? [186, 198, 168, 255] : [226, 232, 216, 255];
  const solid = tile === BLOCK ? 255 : 128;
  return [201, 84, 52, inset < 24 ? 0 : solid];
});

const WRITES_AT = 1024;
const LAST_AT = 8192;
const boardProgram = (): Program => assemble('board', `
(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64) (local $i i32) (local $value i32) (local $cx i64) (local $cy i64)
    (block $read
      (loop $entry
        (br_if $read (i32.ge_u (local.get $i) (i32.load (i32.const 0))))
        (local.set $value (i32.add (i32.const 16) (i32.mul (local.get $i) (i32.const 32))))
        (local.set $cx (i64.load offset=8 (local.get $value)))
        (local.set $cy (i64.load offset=16 (local.get $value)))
        (if (i32.and (i64.lt_u (local.get $cx) (i64.const ${SIDE})) (i64.lt_u (local.get $cy) (i64.const ${SIDE})))
          (then
            (i32.store (i32.const ${LAST_AT})
              (i32.wrap_i64 (i64.add (i64.const 1) (i64.add (i64.mul (local.get $cy) (i64.const ${SIDE})) (local.get $cx)))))))
        (local.set $i (i32.add (local.get $i) (i32.const 1)))
        (br $entry)))
    (memory.fill (i32.const ${WRITES_AT}) (i32.const 0) (i32.const ${4 * CELLS}))
    (if (i32.load (i32.const ${LAST_AT}))
      (then
        (i32.store offset=${WRITES_AT - 4} (i32.shl (i32.load (i32.const ${LAST_AT})) (i32.const 2)) (i32.const 1))))))`);

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #539 acceptance tests.' };

export function gridDoc(evidence: string): JsonObject {
  const atlas = putEvidence(evidence, atlasPng());
  const program = boardProgram();
  putEvidence(evidence, program.bytes);
  const origin = cellCentre([0, 0]);
  const tiles = (id: string, name: string, order: string, [x, y]: Pt, side: number, tile: number, rows: JsonObject): JsonObject => ({
    id, kind: 'marks@1', name, order, at: { pos: [x, y, 0] },
    params: {
      mark: 'image', atlas: { asset: atlas, cell: [TILE, TILE], padding: 1 }, grid: { shape: 'square', cell: [CELL, CELL], size: [side, side] },
      columns: { tile: { const: tile } }, ...rows,
    },
  });
  const onHoveredCell = (axis: 0 | 1): JsonObject => ({
    target: `items/ghost/at/pos/${axis}`, expr: `${origin[axis]} + ${CELL} * cell`, vars: { cell: `controls/place/hover/${axis}` }, fallback: OFF_PAGE,
  });
  return {
    format: 1, id: 'pick-focus-hover', profile: 'figure', title: '#539 pick, focus and hover', description: 'A 12 x 12 atlas grid under a pick control, its picked cell lit by a logic item and a ghost on the hovered cell.',
    size: PAGE, seed: 539, camera: 'cam', transport: { span: '4s', frame_rate: [60, 1] }, requires: { modules: { input: '^1', logic: '^1' } },
    items: {
      cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [PAGE[0] / 2, PAGE[1] / 2, 0], view_width: PAGE[0] } },
      terrain: tiles('terrain', 'Terrain', 'a1', origin, SIDE, GROUND, { n: CELLS }),
      picked: tiles('picked', 'Picked cell', 'a2', origin, SIDE, BLOCK, { alive: { array: 'board.picked', as: 'bool' } }),
      ghost: tiles('ghost', 'Ghost', 'a3', [OFF_PAGE, OFF_PAGE], 1, GHOST, { n: 1 }),
      board: { id: 'board', kind: 'logic@1', name: 'Board rules', order: 'a9', params: { program: program.sha, step_rate: 60, reads: ['place'], writes: { picked: { type: 'bool', count: CELLS } } } },
    },
    assets: { tile_atlas: { sha256: atlas, license: LICENSE }, board_program: { sha256: program.sha, license: LICENSE } },
    controls: { place: { kind: 'press', class: 'document', verb: 'pick', label: 'Place a block', role: 'grid', rows: ['terrain'], focus: {} } },
    drivers: { ghost_x: onHoveredCell(0), ghost_y: onHoveredCell(1) },
  };
}
