import { REQUEST_BYTES, RESULT_BYTES, assemble, box, rayBytes, sceneDoc, sphere, world, type JsonObject, type Program, type Vec3 } from '../213/helpers.ts';
import { I32_PER_RESULT, SERVICE } from '../3979/helpers.ts';

export const CRITERION = '#5179.4db98600';

export const LEVEL = 'level';
export const SHAPES = 2000;
export const BALLS = 24;
export const QUERIES = 500;
export const ITEMS = ['first', 'second'] as const;
const WALLS = 4;
const PILLARS = SHAPES - BALLS - WALLS - 1;

export function levelWorld(): JsonObject {
  let a = 3979;
  const next = (): number => { a = (Math.imul(a, 1103515245) + 12345) >>> 0; return a / 4_294_967_296; };
  const use = (shape: string): JsonObject => ({ shape, contact_material: 'stone' });
  const bodies: JsonObject = { floor: { kind: 'static', shapes: [use('floor')], pose: { pos: [0, -0.1, 0] } } };
  for (let i = 0; i < PILLARS;) {
    const x = -20 + 40 * next();
    const z = -20 + 40 * next();
    if (Math.hypot(x, z) < 1.5) continue;
    bodies[`p${String(i).padStart(4, '0')}`] = { kind: 'static', shapes: [use('pillar')], pose: { pos: [x, 1, z] } };
    i++;
  }
  for (const [id, shape, pos] of [['w_n', 'ns', [0, 1, 22]], ['w_s', 'ns', [0, 1, -22]], ['w_e', 'ew', [22, 1, 0]], ['w_w', 'ew', [-22, 1, 0]]] as const) {
    bodies[id] = { kind: 'static', shapes: [use(shape)], pose: { pos: [...pos] } };
  }
  for (let i = 0; i < BALLS; i++) {
    const t = (2 * Math.PI * i) / BALLS;
    bodies[`ball${String(i).padStart(2, '0')}`] = { kind: 'dynamic', shapes: [use('ball')], pose: { pos: [10 * Math.cos(t), 4 + 0.25 * i, 10 * Math.sin(t)] }, sleep: false };
  }
  return world({
    capacity: { bodies: SHAPES, shapes: SHAPES, joints: 0, contacts: 4096, particles: 0 },
    contact_materials: { stone: { friction: 0.5, restitution: 0.3, density: 1000 } },
    shapes: { floor: box([25, 0.1, 25]), pillar: box([0.2, 1, 0.2]), ns: box([23, 2, 0.5]), ew: box([0.5, 2, 23]), ball: sphere(0.2) },
    bodies,
  });
}
export const levelScene = (evidence: string, logic: Parameters<typeof sceneDoc>[1]['logic']): JsonObject =>
  sceneDoc(evidence, { title: 'Two-item level', span: '2s', worlds: { [LEVEL]: levelWorld() }, logic });

export function levelRays(): Buffer[] {
  return Array.from({ length: QUERIES }, (_, i) => {
    const t = (2 * Math.PI * i) / QUERIES;
    return rayBytes(0, -1, 100, [0, 1, 0] as Vec3, [Math.cos(t), 0, Math.sin(t)] as Vec3);
  });
}

const PAGE = 65_536;
const hexData = (b: Buffer): string => Array.from(b, (x) => `\\${x.toString(16).padStart(2, '0')}`).join('');
export function syncAndCastAll(requests: Buffer[], ask: number): Program {
  const n = requests.length;
  const w = 4096;
  const castAt = w + n * RESULT_BYTES;
  const s = Math.ceil((castAt + n * RESULT_BYTES) / PAGE) * PAGE;
  const castResults = s + 16 + REQUEST_BYTES * n;
  const r = Math.ceil((castResults + n * RESULT_BYTES) / PAGE) * PAGE;
  const pages = Math.ceil((r + n * REQUEST_BYTES) / PAGE);
  return assemble(`sync_and_cast_all_${n}_${ask}`, `
(module
  (import "${SERVICE}" "query" (func $query (param i32 i32)))
  (memory (export "memory") ${pages} ${pages})
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const ${w}))
  (global (export "services_at") i32 (i32.const ${s}))
  (data (i32.const ${r}) "${hexData(Buffer.concat(requests))}")
  (func (export "init") (param $seed i64))
  (func (export "step") (param $k i64) (local $i i32)
    (memory.copy (i32.const ${castAt}) (i32.const ${castResults}) (i32.const ${n * RESULT_BYTES}))
    (if (i64.eq (local.get $k) (i64.const ${ask}))
      (then
        (block $done (loop $each
          (br_if $done (i32.ge_u (local.get $i) (i32.const ${n})))
          (call $query
            (i32.add (i32.const ${r}) (i32.mul (local.get $i) (i32.const ${REQUEST_BYTES})))
            (i32.add (i32.const ${w}) (i32.mul (local.get $i) (i32.const ${RESULT_BYTES}))))
          (local.set $i (i32.add (local.get $i) (i32.const 1)))
          (br $each)))
        (memory.copy (i32.const ${s + 8}) (i32.const ${r}) (i32.const ${n * REQUEST_BYTES}))
        (i32.store (i32.const ${s}) (i32.const ${n})))
      (else (i32.store (i32.const ${s}) (i32.const 0))))))`);
}
export const syncAndCastAllWrites = (n: number): JsonObject => ({ sync: { type: 'i32', count: n * I32_PER_RESULT }, cast: { type: 'i32', count: n * I32_PER_RESULT } });
