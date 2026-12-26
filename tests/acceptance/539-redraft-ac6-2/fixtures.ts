import { assemble, encodeRgbaPng, putEvidence, type JsonObject, type Program, type Pt, type Rect } from '../542/helpers.ts';

export type Cell = [number, number];
export const WINDOW: [number, number] = [1512, 982];
const POINTS_A_UNIT = 4;
const PAGE: [number, number] = [WINDOW[0] / POINTS_A_UNIT, WINDOW[1] / POINTS_A_UNIT];
const SIDE = 12;
const CELL = 16;
const GRID_CORNER: Pt = [93, 32];
const OFF_PAGE = -CELL;

const cellCorner = ([cx, cy]: Cell): Pt => [GRID_CORNER[0] + CELL * cx, GRID_CORNER[1] + CELL * cy];
export const cellIndex = ([cx, cy]: Cell): number => cx + SIDE * cy;
export function cellBoxInWindow(cell: Cell): Rect {
  const [x, y] = cellCorner(cell);
  return [x * POINTS_A_UNIT, y * POINTS_A_UNIT, CELL * POINTS_A_UNIT, CELL * POINTS_A_UNIT];
}
export function cellCentreInWindow(cell: Cell): Pt {
  const [x, y, w, h] = cellBoxInWindow(cell);
  return [x + w / 2, y + h / 2];
}

const TILE_PIXELS = 8;
const TILE_COLORS: [number, number, number][] = [[216, 228, 210], [192, 210, 186], [238, 178, 52]];
export const PICKED_TILE = 2;
const tileAtlas = (): Buffer => encodeRgbaPng(TILE_PIXELS * TILE_COLORS.length, TILE_PIXELS, (x) => [...TILE_COLORS[Math.floor(x / TILE_PIXELS)]!, 255]);

const READS_AT = 1024;
const WRITES_AT = 4096;
const LAST_PICK_AT = 64;
const rulesMarkingThePickedCell = (): Program => assemble('rules', `
(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const ${READS_AT}))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64) (local $i i32)
    (if (i32.load (i32.const ${READS_AT}))
      (then
        (i32.store (i32.const ${LAST_PICK_AT})
          (i32.add (i32.const 1)
            (i32.add
              (i32.load (i32.const ${READS_AT + 24}))
              (i32.mul (i32.const ${SIDE}) (i32.load (i32.const ${READS_AT + 32}))))))))
    (loop $each
      (i32.store
        (i32.add (i32.const ${WRITES_AT}) (i32.shl (local.get $i) (i32.const 2)))
        (if (result i32) (i32.eq (i32.load (i32.const ${LAST_PICK_AT})) (i32.add (local.get $i) (i32.const 1)))
          (then (i32.const ${PICKED_TILE}))
          (else
            (i32.and
              (i32.add
                (i32.rem_u (local.get $i) (i32.const ${SIDE}))
                (i32.div_u (local.get $i) (i32.const ${SIDE})))
              (i32.const 1)))))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br_if $each (i32.lt_u (local.get $i) (i32.const ${SIDE * SIDE}))))))`);

const ordered = (items: Record<string, JsonObject>): JsonObject =>
  Object.fromEntries(Object.entries(items).map(([id, item], k) => [id, { id, name: id, order: `a${String(k).padStart(4, '0')}`, ...item }]));
const publicDomain = (sha: string): JsonObject =>
  ({ sha256: sha, license: { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #539 acceptance tests.' } });
const nameInCell = (n: number, cell: Cell): JsonObject => ({
  kind: 'text@1', at: { pos: [...cellCorner(cell), 0] },
  params: { text: String(n), name: true, font: 'body', size: 7, box: { w: CELL, h: CELL }, autosize: 'none', align: 'center', valign: 'middle', paint: { fill: { role: 'ink' } } },
});
const ghostFollowsHover = (axis: 0 | 1): JsonObject => ({
  target: `items/ghost/at/pos/${axis}`, expr: `${GRID_CORNER[axis] + CELL / 2} + ${CELL} * c`, vars: { c: `controls/place/hover/${axis}` }, fallback: OFF_PAGE,
});

export function gridDoc(evidence: string): JsonObject {
  const atlas = putEvidence(evidence, tileAtlas());
  const rules = putEvidence(evidence, rulesMarkingThePickedCell().bytes);
  const along = Array.from({ length: SIDE }, (_, n) => n);
  return {
    format: 1, profile: 'figure', title: '#539 the 12 x 12 grid', description: 'A 12 x 12 atlas grid: a pick turns its cell gold, and a ghost lies on the cell under the pointer.',
    size: PAGE, seed: 539, camera: 'cam', transport: { span: '4s', frame_rate: [60, 1] }, requires: { modules: { input: '^1', logic: '^1' } },
    items: ordered({
      cam: { kind: 'camera@1', params: { projection: 'orthographic', target: [PAGE[0] / 2, PAGE[1] / 2, 0], view_width: PAGE[0] } },
      rules: { kind: 'logic@1', params: { program: rules, step_rate: 60, reads: ['place'], writes: { tile: { type: 'i32', count: SIDE * SIDE } } } },
      board: {
        kind: 'marks@1', at: { pos: [GRID_CORNER[0] + CELL / 2, GRID_CORNER[1] + CELL / 2, 0] },
        params: {
          mark: 'image', atlas: { asset: atlas, cell: [TILE_PIXELS, TILE_PIXELS], padding: 1 }, grid: { shape: 'square', cell: [CELL, CELL], size: [SIDE, SIDE] },
          columns: { tile: { array: 'rules.tile', as: 'u16' } },
        },
      },
      ghost: {
        kind: 'rect@1', role: 'decoration', at: { pos: [OFF_PAGE, OFF_PAGE, 0] },
        params: { box: [-CELL / 2, -CELL / 2, CELL, CELL], paint: { fill: { role: 'accent' } } }, adjust: { opacity: 0.35 },
      },
      ...Object.fromEntries(along.map((n) => [`column-${n}`, nameInCell(n, [n, -1])])),
      ...Object.fromEntries(along.map((n) => [`row-${n}`, nameInCell(n, [-1, n])])),
    }),
    assets: { tile_atlas: publicDomain(atlas), rules_program: publicDomain(rules) },
    controls: { place: { kind: 'press', class: 'document', verb: 'pick', label: 'Pick a cell', role: 'grid', rows: ['board'], focus: {} } },
    drivers: { ghost_x: ghostFollowsHover(0), ghost_y: ghostFollowsHover(1) },
  };
}
