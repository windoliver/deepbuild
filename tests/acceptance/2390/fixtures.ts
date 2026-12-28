import {
  DOC, cellsCall, encodeRgbaPng, pageOf, putEvidence, repliesOf, shows, snapshotOf,
  type Box, type ColorName, type Image, type JsonObject, type Page, type Planted, type Pt, type Rgb,
} from './helpers.ts';

type Rgba = [number, number, number, number];
const CLEAR: Rgba = [0, 0, 0, 0];
const opaque = ([r, g, b]: Rgb): Rgba => [r, g, b, 255];

export const SET = 'tiles';
export const PLAIN_SET = 'labels';
export const CELL = 16;
export const COLUMNS = 4;
export const CELLS = 8;
export const CLEAR_CELL = 7;
export const SEVEN: readonly Rgb[] = [
  [236, 84, 110], [240, 138, 24], [250, 204, 80], [46, 160, 67], [0, 190, 170], [72, 64, 200], [170, 60, 190],
];
export const GUTTER: Rgb = [255, 0, 160];
export const MARGIN = 2;
export const SEPARATION = 1;

export type Sheet = 'packed' | 'spaced';
export const SHEET_SIZE: Record<Sheet, Pt> = { packed: [64, 32], spaced: [69, 35] };
export const SHEET_NAME: Record<Sheet, string> = {
  packed: 'the atlas of 64 × 32 px',
  spaced: 'the atlas of 69 × 35 px with margin 2 and separation 1',
};

export function cellRect(sheet: Sheet, k: number): Box {
  const [col, row] = [k % COLUMNS, Math.floor(k / COLUMNS)];
  return sheet === 'packed'
    ? [col * CELL, row * CELL, CELL, CELL]
    : [MARGIN + col * (CELL + SEPARATION), MARGIN + row * (CELL + SEPARATION), CELL, CELL];
}
const inside = ([x, y, w, h]: Box, px: number, py: number): boolean => px >= x && px < x + w && py >= y && py < y + h;

export function eightCellAtlas(sheet: Sheet): Buffer {
  const rects = Array.from({ length: CELLS }, (_, k) => cellRect(sheet, k));
  const [width, height] = SHEET_SIZE[sheet];
  return encodeRgbaPng(width, height, (x, y) => {
    const k = rects.findIndex((r) => inside(r, x, y));
    if (k < 0) return opaque(GUTTER);
    return k === CLEAR_CELL ? CLEAR : opaque(SEVEN[k]!);
  });
}

export const MANY = { size: [160, 120] as Pt, cell: 8, columns: 20, cells: 300, page: 256, perRow: 16 };
export const codeColor = (k: number): Rgb => [4 + 8 * (k % 32), 4 + 8 * Math.floor(k / 32), 200];
export function cellOfCode([r, g, b]: readonly number[], tolerance = 1): number | null {
  const [low, high] = [Math.round((r! - 4) / 8), Math.round((g! - 4) / 8)];
  const k = low + 32 * high;
  if (low < 0 || low > 31 || high < 0 || k >= MANY.cells) return null;
  const want = codeColor(k);
  return [r!, g!, b!].every((v, i) => Math.abs(v - want[i]!) <= tolerance) ? k : null;
}
export const manyCellAtlas = (): Buffer =>
  encodeRgbaPng(MANY.size[0], MANY.size[1], (x, y) => opaque(codeColor(Math.floor(y / MANY.cell) * MANY.columns + Math.floor(x / MANY.cell))));

function column(dtype: 'f32' | 'u16', values: number[]): JsonObject {
  const bytes = Buffer.alloc((dtype === 'u16' ? 2 : 4) * values.length);
  values.forEach((v, i) => { if (dtype === 'u16') bytes.writeUInt16LE(v, i * 2); else bytes.writeFloatLE(v, i * 4); });
  return { dtype, len: values.length, data: bytes.toString('base64') };
}
const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #2390 acceptance tests.' };

export interface Row { tile: number; at: Pt }
export interface TileSet { asset: string; cell: Pt; margin?: Pt; separation?: Pt; draw: Pt; rows: Row[] }
const tileSetItem = (s: TileSet): JsonObject => ({
  id: SET, kind: 'marks@1', name: 'Tiles', order: 'a1',
  params: {
    mark: 'image', n: s.rows.length, place: 'free',
    atlas: { asset: s.asset, cell: s.cell, padding: 1, ...(s.margin ? { margin: s.margin } : {}), ...(s.separation ? { separation: s.separation } : {}) },
    grid: { shape: 'square', cell: s.draw },
    columns: { x: column('f32', s.rows.map((r) => r.at[0])), y: column('f32', s.rows.map((r) => r.at[1])), tile: column('u16', s.rows.map((r) => r.tile)) },
  },
});
const plainMarkSet = (): JsonObject => ({
  id: PLAIN_SET, kind: 'marks@1', name: 'Labels', order: 'a2',
  params: {
    mark: 'text', n: 2, encode: { x: { column: 'x' }, y: { column: 'y' }, text: { column: 'text' } },
    columns: { x: column('f32', [40, 168]), y: column('f32', [66, 66]), text: { dtype: 'str', len: 2, data: ['north', 'south'] } },
  },
});
function film(id: string, size: Pt, atlas: string, items: JsonObject[]): JsonObject {
  const camera: JsonObject = { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [size[0] / 2, size[1] / 2, 0], view_width: size[0] } };
  return {
    format: 1, id, profile: 'film', title: `#2390 ${id}`, description: `The #2390 acceptance tests' document ${id}.`, size, seed: 2390, camera: 'cam',
    transport: { span: '4s', frame_rate: [60, 1] },
    items: Object.fromEntries([camera, ...items].map((item) => [String(item['id']), item])),
    assets: { atlas: { sha256: atlas, license: LICENSE } },
  };
}

export const ROWS_PAGE: Pt = [240, 80];
export const ROW_CENTERS: Pt[] = SEVEN.map((_, k) => [24 + 32 * k, 40]);
export function eightCellDocument(sheet: Sheet, atlas: string, o: { plainSet?: boolean } = {}): JsonObject {
  const spaced = sheet === 'spaced';
  const set = tileSetItem({
    asset: atlas, cell: [CELL, CELL], draw: [CELL, CELL], rows: ROW_CENTERS.map((at, tile) => ({ tile, at })),
    ...(spaced ? { margin: [MARGIN, MARGIN] as Pt, separation: [SEPARATION, SEPARATION] as Pt } : {}),
  });
  return film(`eight-cells-${sheet}${o.plainSet ? '-and-labels' : ''}`, ROWS_PAGE, atlas, o.plainSet ? [set, plainMarkSet()] : [set]);
}
export const manyCellDocument = (atlas: string): JsonObject =>
  film('three-hundred-cells', [160, 80], atlas, [tileSetItem({ asset: atlas, cell: [MANY.cell, MANY.cell], draw: [16, 16], rows: [{ tile: 0, at: [80, 40] }] })]);

export const eightCellNameOf: ColorName = (pixel) => {
  const k = SEVEN.findIndex((color) => shows(pixel, color));
  if (k >= 0) return `cell ${k}'s color`;
  return shows(pixel, GUTTER) ? 'the gutter\'s color' : null;
};
export const eightCellOwn = (index: number): string | null => (index < SEVEN.length ? `cell ${index}'s color` : null);
export const EIGHT_LISTED = { from: 0, to: CELLS - 1, total: CELLS, next: null };

export function eightCellRows(bin: string, evidence: string, sheet: Sheet, what: string): Image {
  const doc = DOC(sheet === 'packed' ? 1 : 2);
  const [shown] = repliesOf(bin, evidence, [{ doc, document: eightCellDocument(sheet, putEvidence(evidence, eightCellAtlas(sheet))) }], [], what);
  return snapshotOf(shown!, evidence, what).picture;
}
export function eightCellsShown(bin: string, evidence: string, sheet: Sheet, what: string, planted?: Planted): Page {
  const doc = DOC(sheet === 'packed' ? 1 : 2);
  const shown = [{ doc, document: eightCellDocument(sheet, putEvidence(evidence, eightCellAtlas(sheet))) }];
  const [, cells] = repliesOf(bin, evidence, shown, [cellsCall(doc, SET)], what, planted);
  return pageOf(cells!, evidence, what);
}

export const manyNameOf: ColorName = (pixel) => {
  const k = pixel[3] === 255 ? cellOfCode(pixel) : null;
  return k === null ? null : `cell ${k}'s color`;
};
export const manyOwn = (index: number): string => `cell ${index}'s color`;
export const FIRST_PAGE = { from: 0, to: MANY.page - 1, total: MANY.cells, next: MANY.page };
export const LAST_PAGE = { from: MANY.page, to: MANY.cells - 1, total: MANY.cells, next: null };
export const MANY_DOC = DOC(4);
export function manyCellReplies(bin: string, evidence: string, asks: JsonObject[], what: string, planted?: Planted): JsonObject[] {
  const shown = [{ doc: MANY_DOC, document: manyCellDocument(putEvidence(evidence, manyCellAtlas())) }];
  return repliesOf(bin, evidence, shown, asks, what, planted).slice(1);
}
