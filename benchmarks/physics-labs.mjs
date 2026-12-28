import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fingerprint } from '../scripts/benchmark.mjs';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
function run(binary, subcommand, lines) {
  const out = spawnSync(join(root, 'target', 'debug', binary), subcommand.split(' '), { input: `${lines.join('\n')}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
  if (out.status !== 0) throw Error(`${binary} ${subcommand} exited ${out.status}: ${out.stderr}`);
  return out.stdout.trim().split('\n').map((line) => JSON.parse(line));
}

const FLICKS = 705_600_000;
const STEP = FLICKS / 120;
const slider = (value) => ({ kind: 'slider', class: 'document', label: 'Slider', role: 'slider', range: [0, 90], default: value });
const item = (id, k, body) => [id, { id, name: id, order: `a${k}`, ...body }];
const scene = (title, span, items, extra) => ({
  format: 1, profile: 'scene', title, description: `${title}.`, size: [960, 540], seed: 164, camera: 'cam', transport: { span: `${span}s`, frame_rate: [60, 1] },
  requires: { modules: { scene3d: '^1', physics: '^1' } }, ...extra, items: Object.fromEntries(items.map(([id, body], k) => item(id, k, body))),
});
const cam = { kind: 'camera@1', params: { projection: 'perspective', position: [5, 4, 22], target: [5, 2, 0], fov: 40, near: 0.1, far: 500 } };
const world = {
  kind: 'physics.world@1', dimensions: 3, step_rate: 120, substeps: 4, gravity: [0, -9.81, 0], seed: 164, mode: 'dynamic',
  capacity: { bodies: 16, shapes: 16, joints: 0, contacts: 128, particles: 0 }, backend: { name: 'rapier3d', version: '=0.36.1' }, checkpoint: { every: 60 },
  contact_materials: { ground: { friction: 0.6, restitution: 0 }, rubber: { friction: 0.6, restitution: 0, density: 1000 } },
  shapes: { floor: { kind: 'box', half: [60, 0.1, 10] }, ball: { kind: 'sphere', radius: 0.1 } },
  bodies: {
    floor: { kind: 'static', shapes: [{ shape: 'floor', contact_material: 'ground' }], pose: { pos: [20, -0.1, 0] } },
    ball: { kind: 'dynamic', shapes: [{ shape: 'ball', contact_material: 'rubber' }], pose: { pos: [0, 0.1, 0] }, mass: 1, sleep: false },
  },
  inputs: { fire: { kind: 'launch', targets: ['ball'], on: { control: 'fire', each: 'entry' }, data: { linear: 'vec3(speed * cos(rad(angle)), speed * sin(rad(angle)), 0)' } } },
  outputs: { ball: { from: 'ball', read: 'pose', to: 'items/ball/at' } },
};
const lab = scene('The launch lab under a long track', 12, [['cam', cam], ['ball', { kind: 'mark.sphere@1', params: { size: [0.2, 0.2, 0.2] }, at: { pos: [0, 0.1, 0] } }]], {
  controls: { angle: slider(45), speed: slider(10), fire: { kind: 'press', class: 'document', label: 'Fire', role: 'button' } }, worlds: { lab: world },
});
const track = [];
const add = (control, value, t) => track.push({ t, seq: track.length, control, value, writer: 'you', player: 1 });
for (let i = 0; i < 250; i++) { add('angle', 30 + (i % 31), 4 * i * STEP + 1); add('speed', 10 - (i % 5), 4 * i * STEP + 2); }
for (let i = 0; i < 500; i++) add('fire', true, (2 * i + 8) * STEP + 3);
track.sort((a, b) => a.t - b.t).forEach((e, seq) => { e.seq = seq; });
const markers = Object.fromEntries(Array.from({ length: 1000 }, (_, k) => [`m${String(k).padStart(4, '0')}`, { kind: 'cue', t: `${30 + k}f`, payload: { v: k % 97 } }]));
const chart = { kind: 'marks@1', params: { mark: 'point', rows: { from: { list: 'markers.cue' } }, encode: { x: { column: 'v' }, y: 50 }, paint: { fill: { role: 'ink' } } } };
const charted = scene('A chart of 1,000 occurrence rows', 20, [['cam', { kind: 'camera@1', params: { projection: 'perspective', position: [0, 2, 8], target: [0, 0, 0], fov: 40 } }], ['chart', chart]], { markers });
const [LAB, CHARTED] = ['01JB0164B00000000000000001', '01JB0164B00000000000000002'];
const sessions = { 'sess-alpha': { thread: 'thread-alpha', name: 'Alpha', process: { pid: 4100, start: 1000 } } };
const calls = [
  { call: 'deep_show', session: 'sess-alpha', doc: LAB, document: lab }, { call: 'deep_show', session: 'sess-alpha', doc: CHARTED, document: charted },
  { call: 'physics_bake', doc: LAB, world: 'lab', track }, { call: 'frames', doc: CHARTED, from: '1027f', step: '1f', count: 4, timings: true },
];
const evidence = mkdtempSync(join(tmpdir(), 'deep-canvas-bench-'));
let answer;
try {
  [answer] = run('deep-show', 'run', [JSON.stringify({ evidence, sessions, panels: { p1: { rect: [0, 0, 960, 540] }, p2: { rect: [0, 0, 960, 540] } }, docs: { [LAB]: { panel: 'p1' }, [CHARTED]: { panel: 'p2' } }, calls })]);
} finally {
  rmSync(evidence, { recursive: true, force: true });
}
const [, , bake, frames] = answer.replies;
const launches = (bake.inputs ?? []).filter((k) => k.kind === 'launch').length;
const row = frames.frames?.[2]?.remaps?.find((m) => m.set === 'chart');
if (launches !== 500 || row?.rows !== 1) throw Error(`${launches} of 500 launches derived, ${row?.rows} rows added at the 1,000th`);
console.log(JSON.stringify({ task: 'labs', fingerprint: fingerprint(), derive_1000_entries_ms: bake.derive_ms, chart_row_at_1000_ms: row.ms }));
