import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { loadavg, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { idleMark, idleSince } from '../../../scripts/benchmark.mjs';

export const REPO = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const ID = '#164.cd0ad6e1';
export const PER_RUN = 5;
export const ENTRIES = 1000;
export const ROWS = 1000;
export const PRESSES = 500;

const TARGET = process.env.CARGO_TARGET_DIR ? resolve(REPO, process.env.CARGO_TARGET_DIR) : join(REPO, 'target');
const FLICKS = 705_600_000;
const STEP = FLICKS / 120;
const UNSET = /^(?:DEEP_|GH_|GITHUB_|PLANT_|NODE_OPTIONS$|NODE_TEST_CONTEXT$|CARGO_MAKEFLAGS$|MAKEFLAGS$|MFLAGS$)/;

let built;
export function deepShow() {
  if (built) return built;
  const args = [join(REPO, 'scripts', 'throttle.mjs'), 'build', '--', 'cargo', 'build', '--locked', '--release', '-p', 'deep-show', '--bin', 'deep-show'];
  const run = spawnSync(process.execPath, args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 3_600_000 }); // deadline: one release build of deep-show, queued behind the machine's build slot
  const bin = join(TARGET, 'release', 'deep-show');
  if (run.error || run.status !== 0 || !existsSync(bin)) throw Error(`BLOCKED: cargo build --release -p deep-show failed (${run.error?.message ?? `exit ${run.status}`}): ${`${run.stdout ?? ''}${run.stderr ?? ''}`.slice(-3000)}`);
  built = bin;
  return bin;
}

const slider = (value) => ({ kind: 'slider', class: 'document', label: 'Slider', role: 'slider', range: [0, 90], default: value });
const item = (id, k, body) => [id, { id, name: id, order: `a${k}`, ...body }];
const scene = (title, span, items, extra) => ({
  format: 1, profile: 'scene', title, description: `${title}.`, size: [960, 540], seed: 164, camera: 'cam', transport: { span: `${span}s`, frame_rate: [60, 1] },
  requires: { modules: { scene3d: '^1', physics: '^1' } }, ...extra, items: Object.fromEntries(items.map(([id, body], k) => item(id, k, body))),
});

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
const cam = { kind: 'camera@1', params: { projection: 'perspective', position: [5, 4, 22], target: [5, 2, 0], fov: 40, near: 0.1, far: 500 } };
const lab = scene('The launch lab under a long track', 12, [['cam', cam], ['ball', { kind: 'mark.sphere@1', params: { size: [0.2, 0.2, 0.2] }, at: { pos: [0, 0.1, 0] } }]], {
  controls: { angle: slider(45), speed: slider(10), fire: { kind: 'press', class: 'document', label: 'Fire', role: 'button' } }, worlds: { lab: world },
});

export function controlTrack() {
  const track = [];
  const add = (control, value, t) => track.push({ t, seq: track.length, control, value, writer: 'you', player: 1 });
  for (let i = 0; i < (ENTRIES - PRESSES) / 2; i++) {
    add('angle', 30 + (i % 31), 4 * i * STEP + 1);
    add('speed', 10 - (i % 5), 4 * i * STEP + 2);
  }
  for (let i = 0; i < PRESSES; i++) add('fire', true, (2 * i + 8) * STEP + 3);
  track.sort((a, b) => a.t - b.t).forEach((e, seq) => { e.seq = seq; });
  return track;
}

const markers = Object.fromEntries(Array.from({ length: ROWS }, (_, k) => [`m${String(k).padStart(4, '0')}`, { kind: 'cue', t: `${30 + k}f`, payload: { v: k % 97 } }]));
const chart = { kind: 'marks@1', params: { mark: 'point', rows: { from: { list: 'markers.cue' } }, encode: { x: { column: 'v' }, y: 50 }, paint: { fill: { role: 'ink' } } } };
const charted = scene('A chart of 1,000 occurrence rows', 20, [['cam', { kind: 'camera@1', params: { projection: 'perspective', position: [0, 2, 8], target: [0, 0, 0], fov: 40 } }], ['chart', chart]], { markers });

export const LAST_ROW_FRAME = 30 + ROWS - 1;
const LAB = '01JB0164B00000000000000001';
const CHARTS = Array.from({ length: PER_RUN }, (_, k) => `01JB0164C${String(k + 1).padStart(17, '0')}`);

export function scenario(evidence) {
  const track = controlTrack();
  const sessions = { 'sess-alpha': { thread: 'thread-alpha', name: 'Alpha', process: { pid: 4100, start: 1000 } } };
  const panels = { p0: { rect: [0, 0, 960, 540] } };
  const docs = { [LAB]: { panel: 'p0' } };
  CHARTS.forEach((doc, k) => { panels[`p${k + 1}`] = { rect: [0, 0, 960, 540] }; docs[doc] = { panel: `p${k + 1}` }; });
  const calls = [
    { call: 'deep_show', session: 'sess-alpha', doc: LAB, document: lab },
    ...CHARTS.map((doc) => ({ call: 'deep_show', session: 'sess-alpha', doc, document: charted })),
    ...CHARTS.map(() => ({ call: 'physics_bake', doc: LAB, world: 'lab', track })),
    ...CHARTS.map((doc) => ({ call: 'frames', doc, from: `${LAST_ROW_FRAME - 2}f`, step: '1f', count: 4, timings: true })),
  ];
  return { evidence, sessions, panels, docs, calls };
}

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length / 2;
  return sorted.length % 2 ? sorted[Math.floor(mid)] : (sorted[mid - 1] + sorted[mid]) / 2;
};

function readingsOf(answer) {
  const problems = [];
  const replies = Array.isArray(answer?.replies) ? answer.replies : [];
  if (replies.length !== 1 + 3 * PER_RUN) problems.push(`deep-show answered ${replies.length} calls, not ${1 + 3 * PER_RUN}: ${JSON.stringify(answer).slice(0, 1500)}`);
  const derives = [];
  const charts = [];
  for (let k = 0; k < PER_RUN; k++) {
    const bake = replies[1 + PER_RUN + k];
    const launches = (Array.isArray(bake?.inputs) ? bake.inputs : []).filter((e) => e?.kind === 'launch');
    if (bake?.ok !== true) problems.push(`bake ${k + 1} of the lab on ${ENTRIES} control entries did not run: ${JSON.stringify(bake).slice(0, 1500)}`);
    else if (launches.length !== PRESSES) problems.push(`bake ${k + 1} derived ${launches.length} launch inputs from ${ENTRIES} control entries, not one per press (${PRESSES})`);
    if (!Number.isFinite(bake?.derive_ms) || bake.derive_ms < 0) problems.push(`bake ${k + 1} reports no time for deriving its inputs: derive_ms ${JSON.stringify(bake?.derive_ms)}`);
    else derives.push(bake.derive_ms);
    const frames = replies[1 + 2 * PER_RUN + k]?.frames;
    const at = Array.isArray(frames) ? frames[2] : undefined;
    const row = Array.isArray(at?.remaps) ? at.remaps.find((m) => m?.set === 'chart') : undefined;
    if (row?.rows !== 1) problems.push(`chart ${k + 1}: the frame at ${LAST_ROW_FRAME}f, where its ${ROWS}th occurrence row appears, updates ${JSON.stringify(row?.rows)} rows, not 1: ${JSON.stringify(at?.remaps ?? frames).slice(0, 1500)}`);
    if (!Number.isFinite(row?.ms) || row.ms < 0) problems.push(`chart ${k + 1}: no time for the update at ${LAST_ROW_FRAME}f: ms ${JSON.stringify(row?.ms)}`);
    else charts.push(row.ms);
  }
  return { problems, derives, charts, derive: derives.length ? median(derives) : NaN, chart: charts.length ? median(charts) : NaN };
}

export function runOnce(bin) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-164r-')));
  try {
    for (const folder of ['home', 'tmp', 'evidence']) mkdirSync(join(dir, folder));
    const input = `${JSON.stringify(scenario(join(dir, 'evidence')))}\n`;
    const env = { ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !UNSET.test(name))), HOME: join(dir, 'home'), TMPDIR: join(dir, 'tmp') };
    const start = loadavg()[0];
    const mark = idleMark();
    const started = performance.now();
    const out = spawnSync(bin, ['run'], { cwd: dir, env, input, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 600_000 }); // deadline: one deep-show process of five bakes and five charts; a hung one fails here instead of holding the lane
    const ms = performance.now() - started;
    const idle = idleSince(mark);
    const end = loadavg()[0];
    if (out.error || out.status !== 0) throw Error(`BLOCKED: deep-show run exited ${out.status} (${out.error?.message ?? 'no spawn error'}): ${(out.stderr ?? '').slice(-3000)}`);
    let answer;
    try {
      answer = JSON.parse(out.stdout.trim().split('\n')[0]);
    } catch {
      answer = { unread: out.stdout.slice(0, 1500) };
    }
    return { ms, idle, load: { start, end }, ...readingsOf(answer) };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
