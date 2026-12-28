import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { METERS_A_TICK, positionAfterStep, sha256, walkerProgram } from './programs.mjs';
import { activeCellsByRule, cellKey } from './rule.mjs';

export const WALKER = 'walk';
export const CELLS = 'cells';
const ANCHOR = `${WALKER}.pos`;
export const CELL_SIZE_M = 75;
const TICKS_A_CELL = CELL_SIZE_M / METERS_A_TICK;
export const MAP_SIDE = 16;
export const LOAD_RADIUS = 1;
export const UNLOAD_RADIUS = 2;
export const JITTER_MS = 20;
export const CHECKPOINT_EVERY = 60;
const MAX_RESIDENT_CELLS = 256;
const CELL_HEIGHT_M = 16;

const middleOfCellInTicks = (c) => c * TICKS_A_CELL + TICKS_A_CELL / 2;
const START_IN_CELL_0_0 = [middleOfCellInTicks(0), middleOfCellInTicks(0)];

export const TRAVERSE = {
  start: START_IN_CELL_0_0,
  steps: 3600,
  borders: 12,
  legs: [
    { from: 0, to: 900, dx: 1, dz: 0 },
    { from: 900, to: 1800, dx: 0, dz: 1 },
    { from: 1800, to: 2700, dx: -1, dz: 0 },
    { from: 2700, to: 3600, dx: 0, dz: -1 },
  ],
};

const WALK_IN_STEPS = 120, PASS_STEPS = 60, TICKS_A_PACING_STEP = 5;
export const PACES = 10;
export const PACED_BORDER = { west: [2, 2], east: [3, 2] };
export const PACING = {
  start: START_IN_CELL_0_0,
  steps: WALK_IN_STEPS + PACES * 2 * PASS_STEPS,
  legs: [
    { from: 0, to: WALK_IN_STEPS, dx: TICKS_A_PACING_STEP, dz: TICKS_A_PACING_STEP },
    ...Array.from({ length: PACES * 2 }, (_, pass) => ({
      from: WALK_IN_STEPS + pass * PASS_STEPS, to: WALK_IN_STEPS + (pass + 1) * PASS_STEPS, dx: pass % 2 === 0 ? TICKS_A_PACING_STEP : -TICKS_A_PACING_STEP, dz: 0,
    })),
  ],
};

export function squareMap(side) {
  const cells = [];
  for (let cx = 0; cx < side; cx++) for (let cz = 0; cz < side; cz++) cells.push([cx, cz]);
  return cells;
}
export const cellDocument = ([cx, cz]) => Buffer.from(JSON.stringify({ cell: [cx, cz], ground: 'g'.repeat((cx * 5 + cz * 3) % 13) }), 'utf8');
const cellBounds = ([cx, cz]) => [[cx * CELL_SIZE_M, 0, cz * CELL_SIZE_M], [(cx + 1) * CELL_SIZE_M, CELL_HEIGHT_M, (cz + 1) * CELL_SIZE_M]];

export function worldOf(mapCells, documentOf = cellDocument) {
  const documents = new Map(mapCells.map((cell) => {
    const bytes = documentOf(cell);
    return [cellKey(cell), { cell, bytes, doc: sha256(bytes) }];
  }));
  const cells = Object.fromEntries([...documents].map(([key, { cell, doc }]) => [key, { doc, bounds: cellBounds(cell) }]));
  return { mapCells, documents, cells };
}

export function writeCellDisk(dir, world) {
  mkdirSync(dir, { recursive: true });
  for (const { doc, bytes } of world.documents.values()) writeFileSync(join(dir, doc), bytes);
  return dir;
}

const cellsParams = (world, radii = {}) => ({
  cell_size: CELL_SIZE_M, anchor: ANCHOR, load_radius: radii.load ?? LOAD_RADIUS, unload_radius: radii.unload ?? UNLOAD_RADIUS,
  max_resident_cells: MAX_RESIDENT_CELLS, cells: world.cells,
});

function pieceOf(path, world) {
  const program = walkerProgram(path);
  return {
    seed: 3969,
    assets: { [program.sha]: program.b64 },
    items: {
      [WALKER]: { kind: 'logic@1', params: { program: program.sha, writes: { pos: { type: 'vec3' } }, checkpoint: { every: CHECKPOINT_EVERY } } },
      [CELLS]: { kind: 'world.cells@1', params: cellsParams(world) },
    },
  };
}

export const bakeCall = (path, world, disk) => ({ call: 'bake', piece: pieceOf(path, world), track: [], steps: path.steps, cell_disk: disk });

export function activeByRule(path, world, radii = {}) {
  const sets = activeCellsByRule({
    mapCells: world.mapCells, cellSize: CELL_SIZE_M, loadRadius: radii.load ?? LOAD_RADIUS, unloadRadius: radii.unload ?? UNLOAD_RADIUS,
    steps: path.steps, anchorAfterStep: (step) => positionAfterStep(path, step),
  });
  return sets.map((cells) => cells.map((cell) => {
    const { doc, bytes } = world.documents.get(cellKey(cell));
    return { cell, doc, bytes: bytes.length };
  }));
}

const CAMERA = 'cam';
export const CAMERA_POSITION = `${CAMERA}.position`;
const FIGURE_SIZE = [320, 180];
const LICENSE = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #3969 acceptance tests.' };
const groundOf = (name) => ({ id: 'ground', kind: 'rect@1', name, role: 'decoration', order: 'a0001', params: { box: [0, 0, ...FIGURE_SIZE], paint: { fill: { role: 'ground' } } }, at: { pos: [0, 0, 0] } });

const cellSubDocument = (cell) => Buffer.from(JSON.stringify({
  format: 1, profile: 'figure', title: `Cell ${cellKey(cell)}`, description: `Cell ${cellKey(cell)} of a #3969 acceptance fixture.`, size: FIGURE_SIZE,
  items: { ground: groundOf(`Ground of cell ${cellKey(cell)}`) },
}), 'utf8');

export function documentWithCells(putInEvidence, { anchor = ANCHOR, load = LOAD_RADIUS, unload = UNLOAD_RADIUS } = {}) {
  const program = walkerProgram(TRAVERSE);
  putInEvidence(program.bytes);
  const world = worldOf(squareMap(2), cellSubDocument);
  for (const { bytes } of world.documents.values()) putInEvidence(bytes);
  return {
    format: 1, profile: 'figure', title: 'World cells', description: 'A walker and the cells its position keeps active: a #3969 acceptance fixture.', size: FIGURE_SIZE, camera: CAMERA, seed: 3969,
    transport: { span: '10s', frame_rate: [60, 1] }, requires: { modules: { logic: '^1' } },
    items: {
      [CAMERA]: { id: CAMERA, kind: 'camera@1', name: 'Camera', order: 'a0000', params: { projection: 'orthographic', target: [160, 90, 0], position: [160, 90, 100], view_width: 320 } },
      ground: groundOf('Backdrop'),
      [WALKER]: { id: WALKER, kind: 'logic@1', name: 'Walker', order: 'a0002', params: { program: program.sha, step_rate: 60, writes: { pos: { type: 'vec3' } } } },
      [CELLS]: { id: CELLS, kind: 'world.cells@1', name: 'Cells', order: 'a0003', params: { ...cellsParams(world, { load, unload }), anchor } },
    },
    assets: { [`${WALKER}_program`]: { sha256: program.sha, license: LICENSE } },
  };
}
