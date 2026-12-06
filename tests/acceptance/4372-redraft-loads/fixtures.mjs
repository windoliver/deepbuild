import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { idleMark, idleSince } from '../../../scripts/benchmark.mjs';

export const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..');
export const RUNS = 5;
export const MIB = 1024 * 1024;
export const BOXES_PER_LAYER = 4996;
export const HEAVY_MESHES = 8;
export const PATCHES = 200;
export const DOC = '01JB4372D000000000000000001';
export const SESSION_THREAD = 'thread-4372';
export const AGENT = `agent:${SESSION_THREAD}`;

const BUILD_MS = 60 * 60 * 1000;
const RUN_MS = 20 * 60 * 1000;

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const targetDir = () => process.env.CARGO_TARGET_DIR ?? join(ROOT, 'target');

export function scratch(name) {
  return mkdtempSync(join(tmpdir(), `acceptance-4372-redraft-${name}-`));
}

export function releaseBinary(pkg, bin, kind = 'bin') {
  // deadline: a release build of the workspace that hangs is stopped and reported, not waited on
  const built = spawnSync('cargo', ['build', '--locked', '--release', '-p', pkg, `--${kind}`, bin], { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'], timeout: BUILD_MS });
  if (built.status !== 0) throw Error(`cargo build --locked --release -p ${pkg} --${kind} ${bin} exited ${built.status}`);
  return join(targetDir(), 'release', ...(kind === 'example' ? ['examples'] : []), bin);
}

export function answerOf(binary, args, line) {
  // deadline: a binary that never answers its one line is stopped and reported, not waited on
  const ran = spawnSync(binary, args, { input: `${JSON.stringify(line)}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: RUN_MS });
  if (ran.status !== 0) throw Error(`${binary} ${args.join(' ')} exited ${ran.status}: ${(ran.stderr ?? '').slice(-2000)}`);
  return JSON.parse(ran.stdout.trim().split('\n').at(-1));
}

export function peakResidentMiB(binary, args, input) {
  // deadline: a measured process that never ends is stopped and reported, not waited on
  const ran = spawnSync('/usr/bin/time', ['-l', binary, ...args], { input, encoding: 'utf8', maxBuffer: 1 << 30, timeout: RUN_MS });
  if (ran.status !== 0) throw Error(`${binary} ${args.join(' ')} exited ${ran.status}: ${(ran.stderr ?? '').slice(-2000)}`);
  const bytes = Number(/(\d+)\s+maximum resident set size/.exec(ran.stderr)?.[1]);
  if (!Number.isFinite(bytes)) throw Error(`/usr/bin/time -l printed no maximum resident set size: ${ran.stderr.slice(-800)}`);
  return { mib: bytes / MIB, stdout: ran.stdout };
}

export function measuredRuns(once) {
  once();
  const loads = [], idle = [], readings = [];
  for (let k = 0; k < RUNS; k++) {
    const start = loadavg()[0];
    const mark = idleMark();
    readings.push(once());
    loads.push({ start, end: loadavg()[0] });
    idle.push(idleSince(mark));
  }
  return { readings, loads, idle };
}

export const p95 = (values) => [...values].sort((a, b) => a - b)[Math.ceil(0.95 * values.length) - 1];

export function storeAsset(evidence, bytes) {
  const hash = sha256(bytes);
  mkdirSync(join(evidence, hash.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, hash.slice(0, 2), hash.slice(2)), bytes);
  return hash;
}

export function solidPng(side, rgba) {
  const crc = (bytes) => { let c = ~0; for (const x of bytes) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
  const chunk = (type, data) => {
    const typed = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(8 + data.length + 4);
    out.writeUInt32BE(data.length, 0);
    typed.copy(out, 4);
    out.writeUInt32BE(crc(typed), 8 + data.length);
    return out;
  };
  const row = Buffer.alloc(1 + 4 * side);
  for (let x = 0; x < side; x++) Buffer.from(rgba).copy(row, 1 + 4 * x);
  const raw = Buffer.alloc(row.length * side);
  for (let y = 0; y < side; y++) row.copy(raw, y * row.length);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(side, 0);
  header.writeUInt32BE(side, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

export function gridGlb(ripple, cols = 250, rows = 200) {
  const nx = cols + 1, ny = rows + 1, n = nx * ny;
  const pos = new Float32Array(3 * n), nor = new Float32Array(3 * n), uv = new Float32Array(2 * n);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, u = i / cols, v = j / rows;
    const p = [u - 0.5, 0.02 * Math.sin(u * 7 + ripple) * Math.cos(v * 5 + 0.3 * ripple), v - 0.5];
    pos.set(p, 3 * k);
    nor.set([0, 1, 0], 3 * k);
    uv.set([u, v], 2 * k);
    for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], Math.fround(p[a])); hi[a] = Math.max(hi[a], Math.fround(p[a])); }
  }
  const idx = new Uint32Array(6 * cols * rows);
  let w = 0;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
    idx.set([a, c, b, b, c, d], w);
    w += 6;
  }
  const parts = [pos, nor, uv, idx].map((t) => Buffer.from(t.buffer));
  const offsets = parts.reduce((acc, p) => [...acc, acc.at(-1) + p.length], [0]);
  const bin = Buffer.concat(parts);
  const gltf = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3 }] }],
    buffers: [{ byteLength: bin.length }],
    bufferViews: parts.map((p, k) => ({ buffer: 0, byteOffset: offsets[k], byteLength: p.length, ...(k === 3 ? { target: 34963 } : { target: 34962 }) })),
    accessors: [
      { bufferView: 0, componentType: 5126, count: n, type: 'VEC3', min: lo, max: hi },
      { bufferView: 1, componentType: 5126, count: n, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count: n, type: 'VEC2' },
      { bufferView: 3, componentType: 5125, count: idx.length, type: 'SCALAR' },
    ],
  };
  const pad = (b, fill) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)]);
  const json = pad(Buffer.from(JSON.stringify(gltf)), 0x20), body = pad(bin, 0);
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + json.length + 8 + body.length, 8);
  const chunkHead = (length, type) => { const h = Buffer.alloc(8); h.writeUInt32LE(length, 0); h.writeUInt32LE(type, 4); return h; };
  return Buffer.concat([head, chunkHead(json.length, 0x4e4f534a), json, chunkHead(body.length, 0x004e4942), body]);
}

export const boxId = (layer, k) => `box_${layer}_${String(k).padStart(4, '0')}`;

export function heavyScene(evidence) {
  const items = {};
  let order = 0;
  const add = (id, layer, item) => { items[id] = { id, name: id, order: `a${String(order++).padStart(5, '0')}`, layer, ...item }; };
  add('cam', 'you', { kind: 'camera@1', params: { projection: 'perspective', position: [0, 40, 90], target: [0, 0, 0], fov: 50, near: 0.5, far: 500 } });
  add('sun', 'you', { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-50, 30, 0] } });
  for (const [k, pos] of [[-30, 10, 0], [30, 10, 0], [0, 10, 30]].entries()) add(`lamp${k}`, 'you', { kind: 'light.point@1', params: { power: 400, color: [1, 1, 1] }, at: { pos } });
  for (let k = 0; k < 4; k++) {
    const map = storeAsset(evidence, solidPng(2048, [40 + 50 * k, 200 - 40 * k, 120, 255]));
    add(`mat${k}`, 'you', { kind: 'material@1', params: { base_color: [1, 1, 1, 1], roughness: 0.5, maps: { base_color: map } } });
  }
  add('box_mat', 'you', { kind: 'material@1', params: { base_color: [0.8, 0.5, 0.2, 1], roughness: 0.7 } });
  for (let k = 0; k < HEAVY_MESHES; k++) {
    const mesh = storeAsset(evidence, gridGlb(k));
    add(`mesh${k}`, k < HEAVY_MESHES / 2 ? 'you' : 'agent', { kind: 'mesh.asset@1', params: { sha256: mesh, node: 0 }, material: `mat${k % 4}`, at: { pos: [-35 + 10 * k, 1, -20], scale: [6, 6, 6] } });
  }
  for (const [side, layer] of [[-1, 'you'], [1, 'agent']]) {
    for (let k = 0; k < BOXES_PER_LAYER; k++) {
      add(boxId(layer, k), layer, { kind: 'mark.box@1', params: { size: [0.4, 0.4, 0.4] }, material: 'box_mat', at: { pos: [side * (1 + (k % 50)), 0.2, (Math.floor(k / 50) - 50)] } });
    }
  }
  return {
    format: 1, profile: 'scene', title: 'heavy.scene', description: 'heavy.scene: two writer layers, 8 heavy meshes, 9,992 boxes, 4 maps, 4 lights.',
    size: [640, 360], seed: 4372, camera: 'cam', transport: { span: '10s', frame_rate: [60, 1] }, requires: { modules: { scene3d: '^1' } },
    layers: { you: { writer: 'you:you', title: 'You', order: 'a0' }, agent: { writer: AGENT, title: 'Agent', order: 'a1' } },
    items,
  };
}

const ulid = (prefix, n) => `${prefix}${String(n).padStart(26 - prefix.length, '0')}`;
export const patchId = (n) => ulid('01JB4372P', n);
export const undoId = (n) => ulid('01JB4372U', n);

export function authoringCalls() {
  const patches = Array.from({ length: PATCHES }, (_, k) => {
    const id = boxId('agent', k);
    return { call: 'deep_show', session: 's1', doc: DOC, include: ['timing'],
      patch: { patch: patchId(k + 1), doc: DOC, base: k, reason: 'move a box', ops: [{ op: 'set', id, path: `items/${id}/at/pos`, value: [1 + (k % 50), 0.2 + 0.5 * ((k % 7) + 1), Math.floor(k / 50) - 50] }] } };
  });
  const undos = Array.from({ length: PATCHES }, (_, k) => ({ call: 'deep_show', session: 's1', doc: DOC, include: ['timing'], undo: { patch: undoId(k + 1), of: patchId(PATCHES - k) } }));
  return { patches, undos };
}

export function deepShowWorld(evidence, document, calls) {
  return {
    evidence,
    sessions: { s1: { thread: SESSION_THREAD, name: 'heavy', process: { pid: 4100, start: 1000 } } },
    processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1000 }],
    panels: { p1: { rect: [0, 0, 800, 600] } },
    docs: { [DOC]: { panel: 'p1' } },
    calls: [{ call: 'deep_show', session: 's1', doc: DOC, document, include: ['issues'] }, ...calls],
  };
}

export const heapBytesOf = (reading) => {
  const heap = reading?.heap;
  if (!Number.isFinite(heap)) return null;
  return heap + (reading.gauges ?? []).filter((g) => g.on === 'heap').reduce((sum, g) => sum + g.bytes, 0);
};

export function mergeSides(scene) {
  const moved = (layer, dy) => {
    const doc = structuredClone(scene);
    for (let k = 0; k < 100; k++) {
      const item = doc.items[boxId(layer, k)];
      item.at = { pos: [item.at.pos[0], item.at.pos[1] + dy, item.at.pos[2]] };
    }
    return doc;
  };
  return { base: scene, a: moved('agent', 1), b: moved('you', 2) };
}

export const CROWD_WAT = `(module (memory (export "memory") 49 49) (global (export "reads_at") i32 (i32.const 0)) (global (export "writes_at") i32 (i32.const 4096)) (func (export "init") (param $seed i64)) (func (export "step") (param $k i64) (local $i i32) (loop $each (i32.store (i32.add (i32.const 4096) (i32.shl (local.get $i) (i32.const 2))) (i32.const 1)) (i32.store (i32.add (i32.const 404096) (i32.shl (local.get $i) (i32.const 2))) (i32.const 1))
    (f64.store (i32.add (i32.const 804096) (i32.mul (local.get $i) (i32.const 24))) (f64.convert_i32_s (i32.sub (i32.rem_u (local.get $i) (i32.const 400)) (i32.const 200))))
    (f64.store (i32.add (i32.const 804104) (i32.mul (local.get $i) (i32.const 24))) (select (f64.const 0.25) (f64.const 0) (i64.le_s (i64.extend_i32_u (i32.div_u (local.get $i) (i32.const 1000))) (local.get $k))))
    (f64.store (i32.add (i32.const 804112) (i32.mul (local.get $i) (i32.const 24))) (f64.convert_i32_s (i32.sub (i32.div_u (local.get $i) (i32.const 400)) (i32.const 125)))) (local.set $i (i32.add (local.get $i) (i32.const 1))) (br_if $each (i32.lt_u (local.get $i) (i32.const 100000))))))`;

export function assembledCrowd(dir) {
  const wat = join(ROOT, 'tests', 'acceptance', '544', 'wat');
  const target = join(targetDir(), 'acceptance-4372-redraft-wat');
  // deadline: the assembler's build that hangs is stopped and reported, not waited on
  const built = spawnSync('cargo', ['build', '--locked', '--release', '--manifest-path', join(wat, 'Cargo.toml')], { cwd: wat, env: { ...process.env, CARGO_TARGET_DIR: target }, stdio: ['ignore', 'ignore', 'inherit'], timeout: BUILD_MS });
  if (built.status !== 0) throw Error(`#544's assembler didn't build (exit ${built.status})`);
  const source = join(dir, 'crowd.wat');
  writeFileSync(source, CROWD_WAT);
  // deadline: an assembler run that hangs is stopped and reported, not waited on
  const ran = spawnSync(join(target, 'release', 'acceptance-544-wat'), [dir, source], { encoding: 'utf8', timeout: RUN_MS });
  if (ran.status !== 0) throw Error(`the assembler refused the crowd program: ${ran.stderr}`);
  const path = join(dir, 'crowd.wasm');
  return { path, sha: sha256(readFileSync(path)) };
}

export function swarmScenes(crowd) {
  const scene = (id, items) => {
    let order = 0;
    for (const [key, item] of Object.entries(items)) Object.assign(item, { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, layer: 'main' });
    return { format: 1, id, profile: 'scene', title: id, description: `#3903's fed instancer: ${id}.`, size: [640, 400], seed: 4372, camera: 'cam', transport: { span: '0.5s', frame_rate: [60, 1] },
      requires: { modules: { scene3d: '^1', logic: '^1' } }, layers: { main: { writer: 'agent:alpha', title: 'Main', order: 'a0' } }, items };
  };
  const cam = () => ({ kind: 'camera@1', params: { projection: 'orthographic', position: [0, 50, 0], target: [0, 0, 0], view_width: 420, near: 1, far: 200 } });
  const swarm = scene('swarm', {
    cam: cam(),
    sky: { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } },
    paint: { kind: 'material@1', params: { base_color: [0.9, 0.9, 0.2, 1], unlit: true } },
    pebble: { kind: 'mark.box@1', params: { size: [0.6, 0.6, 0.6] }, material: 'paint', visible: false },
    crowd: { kind: 'logic@1', params: { program: crowd.sha, step_rate: 60, reads: [], budget: { fuel: 10_000_000 }, writes: { live: { type: 'bool', count: 100000 }, gen: { type: 'i32', count: 100000 }, pos: { type: 'vec3', count: 100000 } } } },
    swarm: { kind: 'instance@1', params: { of: ['pebble'], live: { array: 'crowd.live', as: 'bool' }, gen: { array: 'crowd.gen', as: 'u32' }, pos: { array: 'crowd.pos', as: 'f32' } } },
  });
  const floor = scene('floor', { cam: cam() });
  return { swarm, floor };
}

export function plainLook() {
  const look2d = JSON.parse(readFileSync(join(ROOT, 'tests', 'acceptance', '465', 'fixtures', 'look.json'), 'utf8'));
  return { ...look2d, id: 'plain-4372', basis: 'physical', palette: { ...look2d.palette, night: '#101114' }, roles: { ...look2d.roles, ground: 'night' },
    tone_map: 'none', finish: [], deband: 'none', bloom: 'none', ao: 'none', ground_3d: { kind: 'none' } };
}
