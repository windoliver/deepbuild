import type { Fixture, JsonObject } from './helpers.ts';
import { sha256 } from './helpers.ts';

export const RATE = 60;
export const STEPS = 1000;
export const BODIES = 200;
export const WORLDS = ['w1', 'w2', 'w3', 'w4'] as const;
export const UPSTREAM = 'world_a';
export const DOWNSTREAM = 'world_b';
export const COUNTERS = { c1: 3, c2: 5, c3: 7 } as const;
export const TRAPPER = 't';
export const TRAP_AT = 40;
export const LOGIC_STEPS = 200;

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #3821 acceptance tests.' };
const item = (id: string, order: number, rest: JsonObject): JsonObject => ({ id, name: id, order: `a${String(order).padStart(3, '0')}`, ...rest });
const use = (shape: string): JsonObject[] => [{ shape, contact_material: 'm' }];

function scene(title: string, worlds: [string, JsonObject][], items: Record<string, JsonObject>, modules: JsonObject, assets: JsonObject = {}): JsonObject {
  const withIds: JsonObject = { cam: item('cam', 0, { kind: 'camera@1', params: { projection: 'perspective', position: [0, 6, 18], target: [0, 1, 0], fov: 45 } }) };
  Object.entries(items).forEach(([id, rest], i) => { withIds[id] = item(id, i + 1, rest); });
  return {
    format: 1, profile: 'scene', title, description: `${title}: a #3821 acceptance fixture.`, size: [640, 360], camera: 'cam', seed: 3821,
    transport: { span: '17s', frame_rate: [RATE, 1] }, requires: { modules: { scene3d: '^1', ...modules } },
    ...(worlds.length ? { worlds: Object.fromEntries(worlds) } : {}), items: withIds, ...(Object.keys(assets).length ? { assets } : {}),
  };
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function heapWorld(n: number): JsonObject {
  const next = mulberry32(3821 + n);
  const bodies: JsonObject = { floor: { kind: 'static', shapes: use('floor'), pose: { pos: [0, -0.5, 0] } } };
  for (let i = 0; i < BODIES; i++) {
    const [col, row, layer] = [i % 5, Math.floor(i / 5) % 5, Math.floor(i / 25)];
    const jitter = (): number => Math.round((next() - 0.5) * 20) / 1000;
    bodies[`ball${String(i).padStart(3, '0')}`] = {
      kind: 'dynamic', shapes: use('ball'), sleep: false,
      pose: { pos: [(col - 2) * 0.45 + jitter(), 0.3 + layer * 0.5 + jitter(), (row - 2) * 0.45 + jitter()] },
    };
  }
  return {
    kind: 'physics.world@1', dimensions: 3, step_rate: RATE, substeps: 4, gravity: [0, -9.81 - n, 0], seed: 3821 + n, mode: 'dynamic',
    capacity: { bodies: BODIES + 1, shapes: 2, joints: 0, contacts: 4096, particles: 0 },
    contact_materials: { m: { friction: 0.5, restitution: 0.2, density: 1000 } },
    shapes: { floor: { kind: 'box', half: [20, 0.5, 20] }, ball: { kind: 'sphere', radius: 0.2 } },
    bodies,
  };
}

export function fourWorlds(order: 'document' | 'reverse' = 'document'): Fixture {
  const worlds = WORLDS.map((id, n): [string, JsonObject] => [id, heapWorld(n)]);
  return { document: scene('Four heaps', order === 'reverse' ? [...worlds].reverse() : worlds, {}, { physics: '^1' }), programs: [] };
}

export function readingWorlds(): Fixture {
  const upstream: JsonObject = {
    kind: 'physics.world@1', dimensions: 3, step_rate: RATE, substeps: 4, gravity: [0, -1, 0], seed: 3821, mode: 'dynamic',
    capacity: { bodies: 1, shapes: 1, joints: 0, contacts: 16, particles: 0 },
    contact_materials: { m: { friction: 0.5, restitution: 0, density: 1000 } },
    shapes: { ball: { kind: 'sphere', radius: 0.25 } },
    bodies: { ball: { kind: 'dynamic', shapes: use('ball'), sleep: false, pose: { pos: [0, 2, 0] }, velocity: { linear: [1, 2, 0.5] }, damping: { linear: 0, angular: 0 } } },
    outputs: { ball: { from: 'ball', read: 'pose', to: 'items/puck/at' } },
  };
  const downstream: JsonObject = {
    kind: 'physics.world@1', dimensions: 3, step_rate: RATE, substeps: 4, gravity: [0, -9.81, 0], seed: 3822, mode: 'dynamic',
    capacity: { bodies: 3, shapes: 2, joints: 0, contacts: 64, particles: 0 },
    contact_materials: { m: { friction: 0.5, restitution: 0.3, density: 1000 } },
    shapes: { paddle: { kind: 'box', half: [0.5, 0.1, 0.5] }, crate: { kind: 'box', half: [0.2, 0.2, 0.2] } },
    bodies: {
      paddle: { kind: 'kinematic', shapes: use('paddle'), pose: { pos: [0, 2, 0] }, follow: 'items/puck/at/pos' },
      crate: { kind: 'dynamic', shapes: use('crate'), sleep: false, pose: { pos: [0, 2.6, 0] } },
    },
  };
  const items = { puck: { kind: 'mark.box@1', params: { size: [0.5, 0.5, 0.5] }, at: { pos: [0, 2, 0] } } };
  return { document: scene('A world that reads another', [[DOWNSTREAM, downstream], [UPSTREAM, upstream]], items, { physics: '^1' }), programs: [] };
}

const uleb = (n: number): number[] => { const o: number[] = []; let v = n >>> 0; do { let b = v & 0x7f; v >>>= 7; if (v) b |= 0x80; o.push(b); } while (v); return o; };
function sleb(n: number): number[] {
  const o: number[] = [];
  let v = BigInt(n);
  for (;;) {
    const b = Number(v & 0x7fn);
    v >>= 7n;
    const done = (v === 0n && (b & 0x40) === 0) || (v === -1n && (b & 0x40) !== 0);
    o.push(done ? b : b | 0x80);
    if (done) return o;
  }
}
const WRITES_AT = 1024;
function program(step: number[]): Uint8Array {
  const name = (s: string): number[] => [...uleb(s.length), ...Buffer.from(s, 'utf8')];
  const vec = (xs: number[][]): number[] => [...uleb(xs.length), ...xs.flat()];
  const section = (id: number, body: number[]): number[] => [id, ...uleb(body.length), ...body];
  const fn = (code: number[]): number[] => { const b = [...vec([]), ...code, 0x0b]; return [...uleb(b.length), ...b]; };
  const i32 = (n: number): number[] => [0x41, ...sleb(n)];
  return Uint8Array.from([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, vec([[0x60, 0x01, 0x7e, 0x00]])),
    ...section(3, vec([[0x00], [0x00]])),
    ...section(5, vec([[0x01, 0x01, 0x01]])),
    ...section(6, vec([[0x7f, 0x00, ...i32(0), 0x0b], [0x7f, 0x00, ...i32(WRITES_AT), 0x0b]])),
    ...section(7, vec([[...name('memory'), 0x02, 0x00], [...name('reads_at'), 0x03, 0x00], [...name('writes_at'), 0x03, 0x01], [...name('init'), 0x00, 0x00], [...name('step'), 0x00, 0x01]])),
    ...section(10, vec([fn([]), fn(step)])),
  ]);
}
const i32c = (n: number): number[] => [0x41, ...sleb(n)];
const stepPlusOne = [0x20, 0x00, 0xa7, ...i32c(1), 0x6a];
export const counterProgram = (by: number): Uint8Array => program([
  ...i32c(WRITES_AT), ...i32c(WRITES_AT), 0x28, 0x02, 0x00, ...stepPlusOne, ...i32c(by), 0x6c, 0x6a, 0x36, 0x02, 0x00,
]);
export const trappingProgram = (at: number): Uint8Array => program([
  0x20, 0x00, 0x42, ...sleb(at), 0x51, 0x04, 0x40, 0x00, 0x0b,
  ...i32c(WRITES_AT), ...stepPlusOne, 0x36, 0x02, 0x00,
]);
export const counterAfter = (by: number, steps: number): number => (by * steps * (steps + 1)) / 2;
export const trapperAfter = (steps: number): number => Math.min(steps, TRAP_AT);

export function logicItems(): Fixture {
  const programs: Uint8Array[] = [];
  const items: Record<string, JsonObject> = {};
  const assets: JsonObject = {};
  const add = (id: string, bytes: Uint8Array): void => {
    const sha = sha256(bytes);
    programs.push(bytes);
    assets[`${id}_program`] = { sha256: sha, license: LICENSE };
    items[id] = { kind: 'logic@1', params: { program: sha, step_rate: RATE, writes: { n: { type: 'i32', count: 1 } } } };
  };
  for (const [id, by] of Object.entries(COUNTERS)) add(id, counterProgram(by));
  add(TRAPPER, trappingProgram(TRAP_AT));
  return { document: scene('Logic items, one that traps', [], items, { logic: '^1' }, assets), programs };
}
