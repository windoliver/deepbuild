import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { positionAfterStep, sha256, walkerProgram } from './programs.mjs';
import { activeCellsByRule, byCxThenCz, cellKey } from './rule.mjs';

export const WALKER = 'walk';
export const CELLS = 'cells';
const ANCHOR = `${WALKER}.pos`;
export const CELL_SIZE_M = 20;
export const LOAD_RADIUS = 1;
export const UNLOAD_RADIUS = 2;
const CHECKPOINT_EVERY = 60;
const CELL_HEIGHT_M = 16;
const FLICKS_A_STEP = 705_600_000 / 60;

export const PROP_CELL = [0, 0];
export const PROP_ID = 'crate';
export const PROP_FROM = [10, 0, 10];
export const PROP_TO = [14, 0, 12];
export const MOVE_BEFORE_STEP = 50;
export const UNLOAD_STEP = 300;
export const RELOAD_STEP = 900;
export const LAST_STEP = 1200;
export const SEEK_TO = 400;

export const ROUND_TRIP = {
  start: [40, 40],
  steps: LAST_STEP + 1,
  legs: [
    { from: 100, to: 400, dx: 1, dz: 0 },
    { from: 719, to: 1019, dx: -1, dz: 0 },
  ],
};


export const MAP = Array.from({ length: 6 }, (_, cx) => [cx, 0]);

const box = (id, size, pos) => ({ id, shape: 'box', size, pos });
export function cellContents([cx, cz]) {
  const x0 = cx * CELL_SIZE_M, z0 = cz * CELL_SIZE_M;
  const colliders = [box('ground', [10, 0.5, 10], [x0 + 10, -0.5, z0 + 10]), box('wall_n', [10, 2, 0.5], [x0 + 10, 2, z0 + 19.5])];
  if (cx % 2 === 0) colliders.push(box('pillar', [1, 3, 1], [x0 + 5, 3, z0 + 5]));
  const probes = [{ id: 'probe_a', pos: [x0 + 10, 3, z0 + 10], radius: 12 }];
  if (cx % 3 === 0) probes.push({ id: 'probe_b', pos: [x0 + 4, 2, z0 + 16], radius: 6 });
  const emitters = [{ id: 'hum', pos: [x0 + 2, 1, z0 + 2], clip: `hum_${cx}` }];
  const props = cellKey([cx, cz]) === cellKey(PROP_CELL) ? [{ id: PROP_ID, pos: PROP_FROM, broken: false, open: false }] : [];
  return { colliders, probes, emitters, props };
}

const cellBounds = ([cx, cz]) => [[cx * CELL_SIZE_M, 0, cz * CELL_SIZE_M], [(cx + 1) * CELL_SIZE_M, CELL_HEIGHT_M, (cz + 1) * CELL_SIZE_M]];

export function worldOf(mapCells = MAP) {
  const documents = new Map(mapCells.map((cell) => {
    const contents = cellContents(cell);
    const bytes = Buffer.from(JSON.stringify(contents), 'utf8');
    return [cellKey(cell), { cell, contents, bytes, doc: sha256(bytes) }];
  }));
  const cells = Object.fromEntries([...documents].map(([key, { cell, doc }]) => [key, { doc, bounds: cellBounds(cell) }]));
  return { mapCells, documents, cells };
}

export function writeCellDisk(dir, world) {
  mkdirSync(dir, { recursive: true });
  for (const { doc, bytes } of world.documents.values()) writeFileSync(join(dir, doc), bytes);
  return { dir, jitter_ms: 0, seed: 3970 };
}

function pieceOf(path, world) {
  const program = walkerProgram(path);
  return {
    seed: 3970,
    assets: { [program.sha]: program.b64 },
    items: {
      [WALKER]: { kind: 'logic@1', params: { program: program.sha, writes: { pos: { type: 'vec3' } }, checkpoint: { every: CHECKPOINT_EVERY } } },
      [CELLS]: {
        kind: 'world.cells@1',
        params: { cell_size: CELL_SIZE_M, anchor: ANCHOR, load_radius: LOAD_RADIUS, unload_radius: UNLOAD_RADIUS, max_resident_cells: world.mapCells.length, cells: world.cells },
      },
    },
  };
}

export const MOVE_ENTRY = { t: Math.round((MOVE_BEFORE_STEP - 0.5) * FLICKS_A_STEP), prop: { cell: PROP_CELL, id: PROP_ID, pos: PROP_TO } };

export const bakeCall = (path, world, disk, extra = {}) => ({ call: 'bake', piece: pieceOf(path, world), track: [MOVE_ENTRY], steps: path.steps, cell_disk: disk, ...extra });

export const activeSetsByRule = (path, world) => activeCellsByRule({
  mapCells: world.mapCells, cellSize: CELL_SIZE_M, loadRadius: LOAD_RADIUS, unloadRadius: UNLOAD_RADIUS,
  steps: path.steps, anchorAfterStep: (step) => positionAfterStep(path, step),
});

const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const residentOf = (cells, world, list, poseOf) => [...cells].sort(byCxThenCz).flatMap((cell) =>
  [...world.documents.get(cellKey(cell)).contents[list]].sort(byId).map((entry) => (poseOf ? poseOf(cell, { cell, ...entry }) : { cell, ...entry })));

export function expectedRow(cells, world, propMoved) {
  const movedPose = (cell, entry) => (propMoved && cellKey(cell) === cellKey(PROP_CELL) && entry.id === PROP_ID ? { ...entry, pos: PROP_TO } : entry);
  const row = {
    active: [...cells].sort(byCxThenCz).map((cell) => {
      const { doc, bytes } = world.documents.get(cellKey(cell));
      return { cell, doc, bytes: bytes.length };
    }),
    colliders: residentOf(cells, world, 'colliders'),
    probes: residentOf(cells, world, 'probes'),
    emitters: residentOf(cells, world, 'emitters'),
    props: residentOf(cells, world, 'props', movedPose),
  };
  return { ...row, deep_hash: sha256(Buffer.from(JSON.stringify(row), 'utf8')).slice(0, 16) };
}
