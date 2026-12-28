import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fingerprint, idleMark, idleSince, judgeLimit, parsePeakRss } from '../../../scripts/benchmark.mjs';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const TARGET = process.env.CARGO_TARGET_DIR || join(REPO, 'target');
export const MERGE_LIMIT_MS = 25;
export const ABOVE_FLOOR_LIMIT_MB = 200;
export const ALPHA = 'agent:thread-alpha';
export const BRAVO = 'agent:thread-bravo';

export function childEnv(extra = {}) {
  const { GIT_DIR, GIT_WORK_TREE, ...rest } = process.env;
  return { ...rest, ...extra };
}

export function cargoBuild(args, { cwd = REPO, target = TARGET } = {}) {
  const r = spawnSync('cargo', ['build', '--locked', ...args], { cwd, env: childEnv({ CARGO_TARGET_DIR: target }), encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status === 0) return '';
  const said = (r.stderr || r.error?.message || '').split('\n').filter((line) => !/Blocking waiting/.test(line)).slice(-40).join('\n');
  return `cargo build --locked ${args.join(' ')} exited ${r.status}:\n${said}`;
}

function lastJsonLine(stdout) {
  return JSON.parse(stdout.trim().split('\n').at(-1));
}

export function runLine(binary, args, line) {
  const r = spawnSync(binary, args, { input: `${JSON.stringify(line)}\n`, env: childEnv(), encoding: 'utf8', maxBuffer: 1 << 30 });
  if (r.status !== 0) throw Error(`${binary} ${args.join(' ')} exited ${r.status}: ${(r.stderr ?? '').slice(-2000)}`);
  return lastJsonLine(r.stdout);
}

export function runLineForPeakResident(binary, args, line) {
  const r = spawnSync('/usr/bin/time', ['-l', binary, ...args], { input: `${JSON.stringify(line)}\n`, env: childEnv(), encoding: 'utf8', maxBuffer: 1 << 30 });
  if (r.status !== 0) throw Error(`${binary} ${args.join(' ')} exited ${r.status}: ${(r.stderr ?? '').slice(-2000)}`);
  return { answer: lastJsonLine(r.stdout), peakBytes: parsePeakRss(r.stderr, 'darwin') };
}

export function fiveReadingsAfterWarmUp(take) {
  take();
  return Array.from({ length: 5 }, () => {
    const start = loadavg()[0], mark = idleMark();
    const value = take();
    return { value, idle: idleSince(mark), loads: { start, end: loadavg()[0] }, fingerprint: fingerprint() };
  });
}

const unfit = (machine) => machine?.power !== 'ac' || machine?.lowPowerMode !== false || machine?.thermalState !== 'nominal';

export function judgeReadings(limit, readings) {
  const machines = readings.map((reading) => reading.fingerprint);
  return judgeLimit({
    limit,
    runs: readings.map((reading) => reading.value),
    fingerprint: machines.find(unfit) ?? machines[0],
    loads: readings.map((reading) => reading.loads),
    idle: readings.map((reading) => reading.idle),
  });
}

export function mergeMsOf(answer) {
  return answer?.timing?.merge_ms;
}

export function megabytesAboveFloor({ runPeakBytes, floorPeakBytes }) {
  return (runPeakBytes - floorPeakBytes) / 1e6;
}

const LICENSE = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'The #4372 heavy.scene fixture.' };
const sha256Of = (text) => createHash('sha256').update(text).digest('hex');
const HEAVY_LAYERS = [['alpha', 'alpha-main', ALPHA, 'a1'], ['bravo', 'bravo-main', BRAVO, 'a2']];

export function heavyScene() {
  const assets = {};
  for (let k = 0; k < 8; k++) assets[`mesh${k}`] = { sha256: sha256Of(`heavy.scene mesh ${k}: 100,000 triangles`), license: LICENSE };
  for (let k = 0; k < 4; k++) assets[`image${k}`] = { sha256: sha256Of(`heavy.scene image ${k}: 2,048 x 2,048 rgba8, 12 mips`), license: LICENSE };
  const items = {};
  const put = (item) => { items[item.id] = { name: item.id, ...item }; };
  put({ id: 'cam', kind: 'camera@1', layer: 'alpha-main', order: 'a0', params: { projection: 'perspective', position: [0, 60, 120], target: [0, 0, 0] } });
  HEAVY_LAYERS.forEach(([prefix, layer], side) => {
    for (let k = 0; k < 2; k++) {
      const n = 2 * side + k;
      put({ id: `${prefix}.light${k}`, kind: 'light.point@1', layer, order: `b${n}`, params: { power: 800, color: [1, 1, 1], range: 200 }, at: { pos: [n * 40 - 60, 30, 0] } });
      put({ id: `${prefix}.paint${k}`, kind: 'material@1', layer, order: `c${n}`, params: { base_color: [1, 1, 1, 1], metallic: 0, roughness: 0.6, maps: { base_color: { sha256: assets[`image${n}`].sha256 } } } });
    }
    for (let k = 0; k < 4; k++) {
      const n = 4 * side + k;
      put({ id: `${prefix}.mesh${k}`, kind: 'mesh.asset@1', layer, order: `d${n}`, material: `${prefix}.paint${k % 2}`, params: { sha256: assets[`mesh${n}`].sha256, node: 0 }, at: { pos: [n * 20 - 70, 0, -40] } });
    }
    for (let i = 0; i < 4_996; i++) {
      put({ id: `${prefix}.box${i}`, kind: 'mark.box@1', layer, order: `e${side}${String(i).padStart(4, '0')}`, material: `${prefix}.paint${i % 2}`, params: { size: [1, 1, 1] }, at: { pos: [(i % 100) * 2 - 100, side * 4, Math.floor(i / 100) * 2 - 50] } });
    }
  });
  return {
    format: 1, id: '01jb4372h0000000000000000a', profile: 'scene', title: 'heavy.scene', description: 'Two writer layers: 8 meshes placed once, a box placed 9,992 times, 4 images and 4 lights.',
    size: [1280, 720], seed: 4372, camera: 'cam',
    layers: Object.fromEntries(HEAVY_LAYERS.map(([prefix, layer, writer, order]) => [layer, { writer, title: prefix, order }])),
    assets, items,
  };
}

export function placementCount(doc) {
  return Object.values(doc.items).filter((item) => item.kind === 'mesh.asset@1' || item.kind === 'mark.box@1').length;
}

export function sideMovingItsBoxes(base, prefix, lift) {
  const side = structuredClone(base);
  for (const item of Object.values(side.items)) if (item.id.startsWith(`${prefix}.box`)) item.at = { pos: [item.at.pos[0], item.at.pos[1] + lift, item.at.pos[2]] };
  return side;
}

export function heavyMergeLine() {
  const base = heavyScene();
  return { base, a: sideMovingItsBoxes(base, 'alpha', 1), b: sideMovingItsBoxes(base, 'bravo', 2), writers: { a: ALPHA, b: BRAVO }, include: ['timing'] };
}

const W = 4096;
const head = (pages) => `(memory (export "memory") ${pages} ${pages}) (global (export "reads_at") i32 (i32.const 0)) (global (export "writes_at") i32 (i32.const ${W})) (func (export "init") (param $seed i64))`;
const loop = (n, body) => `(loop $each ${body} (local.set $i (i32.add (local.get $i) (i32.const 1))) (br_if $each (i32.lt_u (local.get $i) (i32.const ${n}))))`;
const at = (base, shift) => `(i32.add (i32.const ${base}) (i32.shl (local.get $i) (i32.const ${shift})))`;
const GAME_STATE_GPU_PROGRAMS = {
  crowd: `(module ${head(49)} (func (export "step") (param $k i64) (local $i i32) ${loop(100000, `(i32.store ${at(W, 2)} (i32.const 1)) (i32.store ${at(W + 400000, 2)} (i32.const 1))
    (f64.store (i32.add (i32.const ${W + 800000}) (i32.mul (local.get $i) (i32.const 24))) (f64.convert_i32_s (i32.sub (i32.rem_u (local.get $i) (i32.const 400)) (i32.const 200))))
    (f64.store (i32.add (i32.const ${W + 800008}) (i32.mul (local.get $i) (i32.const 24))) (select (f64.const 0.25) (f64.const 0) (i64.le_s (i64.extend_i32_u (i32.div_u (local.get $i) (i32.const 1000))) (local.get $k))))
    (f64.store (i32.add (i32.const ${W + 800016}) (i32.mul (local.get $i) (i32.const 24))) (f64.convert_i32_s (i32.sub (i32.div_u (local.get $i) (i32.const 400)) (i32.const 125))))`)}))`,
  fogger: `(module ${head(5)} (func (export "step") (param $k i64) (local $i i32) ${loop(65536, `(i32.store ${at(W, 2)} (i32.rem_u (i32.add (i32.add (i32.rem_u (local.get $i) (i32.const 256)) (i32.div_u (local.get $i) (i32.const 256))) (i32.wrap_i64 (local.get $k))) (i32.const 3)))`)}))`,
};

export function assembleGameStateGpuPrograms(dir) {
  const wat = join(REPO, 'tests', 'acceptance', '544', 'wat');
  const target = join(TARGET, 'acceptance-4372-wat');
  const refused = cargoBuild(['--release', '--manifest-path', join(wat, 'Cargo.toml')], { cwd: wat, target });
  if (refused) return { refused: `BLOCKED: #544's assembler, which benchmarks/game-state.mjs assembles its programs with, doesn't build: ${refused}` };
  const files = Object.entries(GAME_STATE_GPU_PROGRAMS).map(([name, text]) => { const file = join(dir, `${name}.wat`); writeFileSync(file, text); return file; });
  const r = spawnSync(join(target, 'release', 'acceptance-544-wat'), [dir, ...files], { env: childEnv(), encoding: 'utf8' });
  if (r.status !== 0) return { refused: `the assembler refused a program: ${r.stderr}` };
  return {
    programs: Object.fromEntries(Object.keys(GAME_STATE_GPU_PROGRAMS).map((name) => {
      const path = join(dir, `${name}.wasm`);
      return [name, { sha: sha256Of(readFileSync(path)), path }];
    })),
  };
}

export function gameStateLook() {
  const look2d = JSON.parse(readFileSync(join(REPO, 'tests', 'acceptance', '465', 'fixtures', 'look.json'), 'utf8'));
  return { ...look2d, id: 'plain-538', basis: 'physical', palette: { ...look2d.palette, night: '#101114', fogcloud: '#c8ccd4', dusk: '#3a3f4a' },
    roles: { ...look2d.roles, ground: 'night', fog: 'fogcloud', dim: 'dusk' }, tone_map: 'none', finish: [], deband: 'none', bloom: 'none', ao: 'none', ground_3d: { kind: 'none' } };
}

const FUEL = { budget: { fuel: 10_000_000 } };
const short = { span: '0.5s', frame_rate: [60, 1] };
function scene(id, size, items) {
  let order = 0;
  for (const [key, item] of Object.entries(items)) Object.assign(item, { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, layer: 'main' });
  return { format: 1, id, profile: 'scene', title: id, description: `#538 budgets: ${id}.`, size, seed: 538, camera: 'cam', transport: short,
    requires: { modules: { scene3d: '^1', logic: '^1' } }, layers: { main: { writer: 'agent:alpha', title: 'Main', order: 'a0' } }, items };
}
const top = (width) => ({ kind: 'camera@1', params: { projection: 'orthographic', position: [0, 50, 0], target: [0, 0, 0], view_width: width, near: 1, far: 200 } });
const sky = () => ({ kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } });
const logic3d = (p, writes, more = {}) => ({ kind: 'logic@1', params: { program: p.sha, step_rate: 60, reads: [], ...more, writes } });

export function gameStateGpuDocuments(p) {
  const swarm = scene('swarm', [640, 400], { cam: top(420), sky: sky(), paint: { kind: 'material@1', params: { base_color: [0.9, 0.9, 0.2, 1], unlit: true } },
    pebble: { kind: 'mark.box@1', params: { size: [0.6, 0.6, 0.6] }, material: 'paint', visible: false },
    crowd: logic3d(p.crowd, { live: { type: 'bool', count: 100000 }, gen: { type: 'i32', count: 100000 }, pos: { type: 'vec3', count: 100000 } }, FUEL),
    swarm: { kind: 'instance@1', params: { of: ['pebble'], live: { array: 'crowd.live', as: 'bool' }, gen: { array: 'crowd.gen', as: 'u32' }, pos: { array: 'crowd.pos', as: 'f32' } } } });
  const field = scene('field', [512, 512], { cam: top(256), sky: sky(), sun: { kind: 'light.sun@1', params: { illuminance: 3, color: [1, 1, 1], shadow: false }, at: { rot: [-60, 20, 0] } },
    soil: { kind: 'material@1', params: { base_color: [0.16, 0.3, 0.1, 1], metallic: 0, roughness: 1 } }, fogger: logic3d(p.fogger, { fog: { type: 'i32', count: 65536 } }, FUEL),
    field: { kind: 'plate@1', material: 'soil', params: { terrain: { height: '0', size: [256, 256], spacing: 1, tile: 64, lod_levels: 1 },
      overlays: [{ grid: 'fogger.fog', size: [256, 256], roles: ['fog', 'dim', 'none'], opacity: 1 }] } } });
  return { swarm, field };
}

export function withNoItems(doc) {
  return { ...doc, items: {} };
}

export function refusalsBesidesTheMissingCamera(answer) {
  return answer.replies.filter((reply) => reply.code && !(reply.code === 'ref_unresolved' && reply.reason === 'camera'));
}

export function gameStateGpuLine(out, documents, look, p) {
  const assets = { [p.crowd.sha]: p.crowd.path, [p.fogger.sha]: p.fogger.path };
  const file = (name) => { const path = join(out, `${name}.json`); writeFileSync(path, JSON.stringify(documents[name])); return path; };
  const view = (name, size) => ({ call: 'view3d', doc: file(name), look, size, fps: 60, frames: 30, counts: true, timings: true, assets });
  return { out, calls: [view('swarm', [640, 400]), view('field', [512, 512])] };
}
