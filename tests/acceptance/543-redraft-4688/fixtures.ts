import { LICENSE, atlasPng, echoProgram, putEvidence, tilesProgram, type JsonObject } from './helpers.ts';

export const COLS = 100;
export const ROWS = 100;
export const CELL = 16;
export const PAGE: [number, number] = [COLS * CELL + CELL, ROWS * CELL + CELL];
export const PANEL: [number, number] = [PAGE[0] / 2, PAGE[1] / 2];
export const cellPx = (cx: number, cy: number): [number, number] => [(CELL / 2 + CELL * cx) / 2, (CELL / 2 + CELL * cy) / 2];
export const rowId = (cx: number, cy: number): string => `rows#${cx},${cy}`;

const camera2d = (page: [number, number]): JsonObject => ({ id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [page[0] / 2, page[1] / 2, 0], view_width: page[0] } });
const assets = (list: Record<string, string>): JsonObject => Object.fromEntries(Object.entries(list).map(([name, sha]) => [name, { sha256: sha, license: LICENSE }]));
function figure(id: string, page: [number, number], items: JsonObject[], list: Record<string, string>, controls: JsonObject): JsonObject {
  return {
    format: 1, id, profile: 'figure', title: `#543 ${id}`, description: `The #543 budget fixture ${id}.`, size: page, seed: 543, camera: 'cam',
    transport: { span: '60s', frame_rate: [60, 1] }, requires: { modules: { input: '^1', logic: '^1' } },
    items: Object.fromEntries([camera2d(page), ...items].map((i) => [String(i['id']), i])),
    assets: assets(list), controls,
  };
}

export function rowsDoc(evidence: string): JsonObject {
  const atlas = putEvidence(evidence, atlasPng());
  const world = tilesProgram(COLS * ROWS);
  putEvidence(evidence, world.bytes);
  return figure('rows', PAGE, [
    { id: 'world', kind: 'logic@1', name: 'Logic world', order: 'a9', params: { program: world.sha, step_rate: 60, writes: { tiles: { type: 'i32', count: COLS * ROWS } } } },
    {
      id: 'rows', kind: 'marks@1', name: 'Rows', order: 'a1', at: { pos: [CELL / 2, CELL / 2, 0] },
      params: { mark: 'image', atlas: { asset: atlas, cell: [8, 8], padding: 1 }, grid: { shape: 'square', cell: [CELL, CELL], size: [COLS, ROWS] }, columns: { tile: { array: 'world.tiles', as: 'u16' } } },
    },
  ], { world_program: world.sha, tile_atlas: atlas }, {
    place: { kind: 'press', class: 'document', verb: 'pick', label: 'Place', role: 'grid', rows: ['rows'], focus: {} },
  });
}

export const TEXT_PAGE: [number, number] = [480, 240];
export const TEXT_BYTES = 16_384;
export function textDoc(evidence: string): JsonObject {
  const echo = echoProgram();
  putEvidence(evidence, echo.bytes);
  return figure('note', TEXT_PAGE, [
    { id: 'echo', kind: 'logic@1', name: 'Logic echo', order: 'a9', params: { program: echo.sha, step_rate: 60, reads: ['note'], writes: { len: { type: 'i32', count: 1 } } } },
  ], { echo_program: echo.sha }, {
    note: { kind: 'text', class: 'document', label: 'Note', role: 'textbox', text: { max_bytes: TEXT_BYTES, lines: 'one' } },
  });
}
