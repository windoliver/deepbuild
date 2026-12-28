import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const FLICKS = 705_600_000;
const MS = FLICKS / 1000;
const DOC = '01JB1186B00000000000000001';
const SESSION = 'sess-bench-1186';
const CLIP = join(root, 'tests', 'fixtures', 'hands@1', 'open-fist-pinch.mov');
const PAGE = [480, 240];

const piece = (hands) => ({
  format: 1, profile: 'figure', title: 'Hands bench', description: 'A figure-class piece read with the camera live.', size: PAGE, seed: 1186, camera: 'cam',
  transport: { span: '30s', frame_rate: [60, 1] }, requires: { modules: { input: '^1' } },
  items: {
    cam: { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [PAGE[0] / 2, PAGE[1] / 2, 0], view_width: PAGE[0] } },
    ground: { id: 'ground', kind: 'rect@1', name: 'Ground', role: 'part', order: 'a1', params: { box: [0, 0, PAGE[0], PAGE[1]], paint: { fill: { role: 'muted' } } } },
  },
  controls: {
    level: { kind: 'slider', class: 'document', label: 'Hand height', role: 'slider', range: [0, 100], default: 50, increment: 1 },
    ...(hands ? {
      hands: { kind: 'device', class: 'document', label: 'Your hands, from the camera', role: 'application', device: { class: 'hands@1' }, fallback: 'level' },
      preview: { kind: 'device', class: 'viewer', label: 'Camera preview', role: 'img', device: { class: 'hands@1' }, fallback: 'level', preview: { corner: 'bottom_right', size: [160, 90] } },
    } : {}),
  },
});

function run(hands, camera) {
  const evidence = mkdtempSync(join(tmpdir(), 'deep-bench-1186-'));
  try {
    const press = hands ? { type: 'down', pos: [24, 24], button: 'primary', aim: { camera: 'hands' } } : { type: 'down', pos: [240, 120], button: 'primary' };
    const calls = [
      { call: 'deep_show', session: SESSION, doc: DOC, document: piece(hands), at: 1 },
      { call: 'input', panel: 'p1', event: press, at: FLICKS },
      { call: 'input', panel: 'p1', event: { type: 'up', pos: press.pos, button: 'primary' }, at: FLICKS + 1 },
      { call: 'meter', panel: 'p1', frames: 600, at: 12 * FLICKS },
      { call: 'camera_state', timings: true, at: 12 * FLICKS + MS },
    ];
    const scenario = {
      evidence, window: [1512, 982], clock: { lead: 2 * MS, check: MS / 2 },
      sessions: { [SESSION]: { thread: 'thread-bench-1186', name: 'Bench agent', process: { pid: 4100, start: 1_000 } } },
      processes: [{ pid: 1, ppid: 0, start: 0 }, { pid: 4100, ppid: 1, start: 1_000 }],
      displays: [{ uuid: '37D8832A-2D66-02CA-B9F7-8F30A301B230', bounds: [0, 0, 1512, 982], scale: 2, refresh_hz: 120, next_vsync: FLICKS / 120, color_space: 'p3' }],
      panels: { p1: { rect: [0, 0, 480, 240] } }, docs: { [DOC]: { panel: 'p1' } },
      ...(camera ? { devices: [{ kind: 'camera', uuid: 'CAMERA-BENCH-1186', backend: 'camera.clip', file: CLIP, mirrored: false }], permissions: { camera: 'granted', microphone: 'denied' } } : {}),
      calls,
    };
    const out = spawnSync(join(root, 'target', 'debug', 'deep-show'), ['run'], { input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
    if (out.status !== 0) throw Error(`deep-show run exited ${out.status}: ${out.stderr}`);
    const answer = JSON.parse(out.stdout.trim().split('\n').pop());
    const [, , , meter, state] = answer.replies;
    return { frames: meter.meter.frames, latencies: state.timings.capture_to_step_ns };
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}

const p95 = (values) => [...values].sort((a, b) => a - b)[Math.max(0, Math.ceil(values.length * 0.95) - 1)];
const passes = (frames) => [...new Set(frames.flatMap((f) => f.passes.map((p) => p.pass)))].sort().join(',');

const live = run(true, true);
const plainWith = run(false, true);
const plainWithout = run(false, false);
console.log(JSON.stringify({
  task: 'canvas-hands-camera',
  frame_p95_ms: p95(live.frames.map((f) => f.total_ns)) / 1e6,
  capture_to_step_p95_ms: p95(live.latencies) / 1e6,
  plain_frame_work: passes(plainWith.frames) === passes(plainWithout.frames) ? 0 : 1,
}));
