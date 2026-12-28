import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const step = (op, args = {}) => ({ op, args });
const u32 = (value) => step('const@1', { value, type: 'u32' });
const storageFrom = (type, count, op, output) => ({ type, count, from: { storage: { op, output } } });
const compute = (id, steps, outputs, extra, elements) => ({
  id, kind: 'compute', origin: 'composed', about: `The #3524 fixture ${id}.`, inputs: {}, steps, outputs, elements, workgroup: 256, cost: { ns_per_element: 100_000 }, ...extra,
});

export function writeJson(dir, name, value) {
  const path = join(dir, `${name}.json`);
  writeFileSync(path, JSON.stringify(value));
  return path;
}
function writeWords(dir, name, words) {
  const path = join(dir, `${name}.u32`);
  writeFileSync(path, Buffer.from(words.buffer, words.byteOffset, words.byteLength));
  return path;
}

export const estimateCalls = (operators) => operators.map((operator) => ({ call: 'check_operator', operator }));

export function withEstimates(operators, replies) {
  const problems = [];
  const costed = operators.map((op, i) => {
    const reply = replies[i];
    if (reply?.outcome !== 'accepted' || typeof reply.estimate_ns !== 'number') problems.push(`INVALID: the check doesn't accept this suite's operator ${op.id}: ${JSON.stringify(reply?.issues ?? reply ?? null).slice(0, 600)}`);
    return { ...op, cost: { ns_per_element: reply?.estimate_ns } };
  });
  return { operators: costed, problems };
}

const GRID = 32;
export const AGENTS = GRID * GRID;
export const LIST_SIZE = [512, 512];
const PITCH = LIST_SIZE[0] / GRID;
const placeOf = (e) => [(e % GRID) - (GRID - 1) / 2, Math.floor(e / GRID) - (GRID - 1) / 2];
const pixelOf = (e) => { const [x, y] = placeOf(e); return [Math.floor(LIST_SIZE[0] / 2 + x * PITCH), Math.floor(LIST_SIZE[1] / 2 - y * PITCH)]; };
const LAST = AGENTS - 1;
const cellOf = (e, names, why, ifNot) => ({ at: pixelOf(e), names, why, ifNot });

export const LIST = {
  item: 'agents',
  rows: AGENTS,
  cells: [
    cellOf(0, null, 'the cell of agents#0, the batch\'s first row, which no row of its list draws', 'a row past the batch\'s last drew'),
    cellOf(1, 'agents#1', 'the cell of agents#1, the list\'s first row', 'the batch\'s own rows didn\'t draw, as a draw the backend\'s indirect validation zeroed doesn\'t'),
    cellOf(LAST, `agents#${LAST}`, `the cell of agents#${LAST}, the list's last row`, 'the batch\'s own rows didn\'t draw, as a draw the backend\'s indirect validation zeroed doesn\'t'),
  ],
};
export const listClicks = () => LIST.cells.map(({ at }) => ({ frame: 0, at: [at[0] + 0.5, at[1] + 0.5] }));

export function listOperators(oneShort) {
  const shared = { e: step('element@1'), zero: u32(0), one: u32(1), first: step('eq@1', { a: 'e', b: 'zero' }) };
  const full = { named: step('select@1', { f: 'e', t: 'one', cond: 'first' }), w_alive: step('write@1', { buf: 'alive', i: 'e', v: 'one' }), w_index: step('write@1', { buf: 'index', i: 'e', v: 'named' }) };
  const short = { alive_bit: step('select@1', { f: 'one', t: 'zero', cond: 'first' }), w_alive: step('write@1', { buf: 'alive', i: 'e', v: 'alive_bit' }), w_index: step('write@1', { buf: 'index', i: 'e', v: 'e' }) };
  const state = compute('list_state', { ...shared, ...(oneShort ? short : full) }, { alive: { storage: { type: 'u32', count: AGENTS } }, index: { storage: { type: 'u32', count: AGENTS } } }, {}, AGENTS);
  const kept = compute('list', { c: step('compact@1', { in: 'index', flag: 'alive', count: AGENTS }) }, {
    kept: { storage: { type: 'u32', count: AGENTS }, from: 'c.out' },
    count: { storage: { type: 'u32', count: 1 }, from: 'c.count' },
    drawn: { instances: { instancer: 'agents', columns: [], count: 'c' } },
  }, { inputs: { index: storageFrom('u32', AGENTS, 'list_state', 'index'), alive: storageFrom('u32', AGENTS, 'list_state', 'alive') }, after: ['list_state'] }, AGENTS);
  return [state, kept];
}

function asItem(operator) {
  const params = JSON.parse(JSON.stringify(operator));
  delete params.id;
  delete params.kind;
  return { kind: 'gpu.compute@1', params };
}

export function listDocument(id, [state, kept]) {
  const items = {
    cam: { kind: 'camera@1', params: { projection: 'orthographic', position: [0, 0, 20], target: [0, 0, 0], view_width: GRID, near: 0.1, far: 100 } },
    sky: { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } },
    agent_mat: { kind: 'material@1', params: { base_color: [0.85, 0.35, 0.2, 1], unlit: true } },
    agent: { kind: 'mark.box@1', params: { size: [0.5, 0.5, 0.5] }, at: { pos: [0, 0, 0] }, material: 'agent_mat', visible: false },
    agents: { kind: 'instance@1', params: { of: ['agent'], ids: Array.from({ length: AGENTS }, (_, e) => e), pos: Array.from({ length: AGENTS }, (_, e) => [...placeOf(e), 0]) } },
    list_state: asItem(state),
    list: asItem(kept),
  };
  const withIds = {};
  Object.entries(items).forEach(([key, item], order) => { withIds[key] = { id: key, name: key, order: `a${String(order).padStart(3, '0')}`, layer: 'main', ...item }; });
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #3524 acceptance fixture.`, size: LIST_SIZE, camera: 'cam', transport: { span: '10s' },
    requires: { modules: { scene3d: '^1', effects: '^1' } }, layers: { main: { writer: 'agent:sess-alpha', title: 'main', order: 'a0' } }, items: withIds,
  };
}

const ELEMENTS = 4099;
const KEEPS = 3001;
const MULTIPLIER = 2_654_435_761;
const flagged = Array.from({ length: ELEMENTS }, (_, i) => (i * 7919) % ELEMENTS < KEEPS);
export const OVER_MAX = {
  elements: ELEMENTS, keeps: KEEPS, max: 1000, outRows: 4096, sentinel: 0xffffffff, flagged,
  cpu: (v) => (Math.imul(v, MULTIPLIER) << 1) >>> 0,
};

export function overMaxOperators() {
  const cull = compute('cull', { c: step('compact@1', { in: 'vals', flag: 'flags', count: ELEMENTS }) }, {
    kept: { storage: { type: 'u32', count: ELEMENTS }, from: 'c.out' },
    count: { storage: { type: 'u32', count: 1 }, from: 'c.count' },
  }, { inputs: { vals: storageFrom('u32', ELEMENTS, 'core', 'vals'), flags: storageFrom('bool', ELEMENTS, 'core', 'flags') } }, ELEMENTS);
  const worker = compute('worker', {
    e: step('element@1'), v: step('read@1', { buf: 'kept', i: 'e' }), k: u32(MULTIPLIER), one: u32(1),
    m: step('mul@1', { a: 'v', b: 'k' }), s: step('shl@1', { a: 'm', b: 'one' }), w: step('write@1', { buf: 'out', i: 'e', v: 's' }),
  }, { out: { storage: { type: 'u32', count: OVER_MAX.outRows, clear: OVER_MAX.sentinel } } }, { inputs: { kept: storageFrom('u32', ELEMENTS, 'cull', 'kept') }, after: ['cull'] }, { from: 'cull.count', max: OVER_MAX.max });
  return [cull, worker];
}

export function overMaxData(dir) {
  return {
    vals: writeWords(dir, 'vals', Uint32Array.from({ length: ELEMENTS }, (_, i) => i)),
    flags: writeWords(dir, 'flags', Uint32Array.from(flagged, (f) => (f ? 1 : 0))),
  };
}
