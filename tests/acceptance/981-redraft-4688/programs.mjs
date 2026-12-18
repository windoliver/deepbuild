import { BAYS, VEHICLES } from './graph.mjs';
import { F64, I32, I64, object, op } from './wasm.mjs';

export const RATE = 60;
export const SEARCHES = 40;
const STATE_AT = 1 << 20;
const WRITES_AT = 4096;
const VARS_AT = 16384;
const ASSETS_AT = 65536;
const PAGES = 32;
const [GRAPH, VEHICLE, ROUTE, PARK, GO, INIT, STEP] = [0, 1, 2, 3, 4, 5, 6];

export const fleetWrites = {
  pos: { type: 'vec2', count: VEHICLES },
  heading: { type: 'f64', count: VEHICLES },
  speed: { type: 'f64', count: VEHICLES },
  state: { type: 'i32', count: VEHICLES },
  fork: { type: 'f64', count: VEHICLES },
  load: { type: 'vec3', count: VEHICLES },
  counts: { type: 'i32', count: 2 },
};
export const routeWrites = { times: { type: 'f64', count: SEARCHES } };

const SIZE = { i32: 4, f64: 8, vec2: 16, vec3: 24 };
export function offsets(writes) {
  let at = 0;
  const out = {};
  for (const [name, w] of Object.entries(writes)) {
    at = Math.ceil(at / 8) * 8;
    out[name] = at;
    at += SIZE[w.type] * (w.count ?? 1);
  }
  return out;
}
const fleetAt = offsets(fleetWrites);
const STATE_ARRAY = WRITES_AT + fleetAt.state;
const COUNTS_AT = WRITES_AT + fleetAt.counts;

const TYPES = [[[I32, I32], [I32]], [[I32, I32, I32], [F64]], [[I32, F64, I32], []], [[I64], []]];
const IMPORTS = [
  { module: 'lib:lanes@1', name: 'graph', type: 0 },
  { module: 'lib:lanes@1', name: 'vehicle', type: 0 },
  { module: 'lib:lanes@1', name: 'route', type: 1 },
  { module: 'lib:lanes@1', name: 'park', type: 1 },
  { module: 'lib:lanes@1', name: 'go', type: 2 },
];
const EXPORTS = [
  { name: 'reads_at', kind: 'global', index: 0 },
  { name: 'writes_at', kind: 'global', index: 1 },
  { name: 'assets_at', kind: 'global', index: 2 },
  { name: 'init', kind: 'func', index: INIT },
  { name: 'step', kind: 'func', index: STEP },
];

const build = (init, step) => object({
  pages: PAGES,
  types: TYPES,
  imports: IMPORTS,
  funcs: [{ type: 3, ...init }, { type: 3, ...step }],
  globals: [0, WRITES_AT, ASSETS_AT],
  exports: EXPORTS,
  data: [{ at: 8192, bytes: [0] }],
});

const startGraph = [op.i32(STATE_AT), op.i32(ASSETS_AT + 4), op.call(GRAPH), op.drop];

const placeFleet = {
  locals: [[1, I32]],
  code: [
    ...startGraph,
    op.loop,
    op.i32(STATE_AT), op.get(1), op.call(VEHICLE), op.drop,
    op.get(1), op.i32(1), op.add, op.tee(1), op.i32(VEHICLES), op.ltU, op.brIf(0),
    op.end,
  ],
};

const driveFleet = {
  locals: [[3, I32]],
  code: [
    op.loop,
    op.get(1), op.i32(2), op.shl, op.set(3),
    op.get(3), op.load(STATE_ARRAY), op.eqz,
    op.if,
    op.get(3), op.load(VARS_AT), op.set(2),
    op.i32(STATE_AT), op.get(1),
    op.get(1), op.i32(29), op.mul, op.get(2), op.i32(31), op.mul, op.add, op.i32(BAYS / 2), op.add, op.i32(BAYS), op.remU,
    op.call(PARK), op.drop,
    op.get(3), op.get(2), op.i32(1), op.add, op.store(VARS_AT),
    op.end,
    op.get(1), op.i32(1), op.add, op.tee(1), op.i32(VEHICLES), op.ltU, op.brIf(0),
    op.end,
    op.i32(STATE_AT), op.f64(1 / RATE), op.i32(WRITES_AT), op.call(GO),
    op.i32(0), op.i32(STATE_AT), op.load(4), op.store(COUNTS_AT),
    op.i32(0), op.i32(STATE_AT), op.load(12), op.store(COUNTS_AT + 4),
  ],
};

const searchRoutes = {
  locals: [[2, I32]],
  code: [
    op.loop,
    op.get(1), op.get(0), op.wrap, op.add, op.i32(BAYS), op.remU, op.set(2),
    op.get(1), op.i32(3), op.shl,
    op.i32(STATE_AT), op.get(2), op.get(2), op.i32(BAYS / 2), op.add, op.i32(BAYS), op.remU, op.call(ROUTE),
    op.storeF64(WRITES_AT),
    op.get(1), op.i32(1), op.add, op.tee(1), op.i32(SEARCHES), op.ltU, op.brIf(0),
    op.end,
  ],
};

const nothing = { locals: [], code: [] };

export const fleetProgram = () => build(placeFleet, driveFleet);
export const fleetIdleProgram = () => build(placeFleet, nothing);
export const routeProgram = () => build({ locals: [], code: startGraph }, searchRoutes);
export const routeIdleProgram = () => build({ locals: [], code: startGraph }, nothing);
