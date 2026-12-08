import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';

const [bin, out, label] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const SIZE = [480, 240];
const PX_PER_M = 100;
const CELL = 40;
const MODES = ['replace', 'over', 'add', 'multiply', 'screen'];

const LOOK = {
  id: 'look-4392-evidence', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'A #4392 evidence look.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3' },
  roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone' },
  themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  tone_map: 'none', exposure: 0, finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
  status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
  status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } },
  min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
};
const WRITER = 'agent:sess-alpha';
const FRAME_COLOR = { type: 'texture', from: { texture: { target: { op: 'core', output: 'color' } } } };

function paint(blend, fuse) {
  return {
    kind: 'gpu.pass@1', name: 'Operator paint',
    params: {
      origin: 'composed', about: 'The #4392 evidence paint: an orange disc whose alpha ramps from 0.15 at its left edge to 0.85 at its right.',
      inputs: {},
      steps: {
        uv: { op: 'screen_uv@1', args: {} },
        d: { op: 'sub@1', args: { a: 'uv', b: [0.5, 0.5] } },
        ds: { op: 'mul@1', args: { a: 'd', b: [2, 1] } },
        r: { op: 'length@1', args: { x: 'ds' } },
        edge: { op: 'smoothstep@1', args: { lo: 0.4, hi: 0.42, x: 'r' } },
        inside: { op: 'sub@1', args: { a: 1, b: 'edge' } },
        u: { op: 'split@1', args: { x: 'uv', pick: 'x' } },
        ramp0: { op: 'sub@1', args: { a: 'u', b: 0.3 } },
        ramp1: { op: 'mul@1', args: { a: 'ramp0', b: 1.75 } },
        ramp: { op: 'clamp@1', args: { x: 'ramp1', lo: 0.15, hi: 0.85 } },
        oa: { op: 'mul@1', args: { a: 'inside', b: 'ramp' } },
        rgb: { op: 'mul@1', args: { a: [1.0, 0.45, 0.1], b: 'oa' } },
        o_r: { op: 'split@1', args: { x: 'rgb', pick: 'x' } }, o_g: { op: 'split@1', args: { x: 'rgb', pick: 'y' } }, o_b: { op: 'split@1', args: { x: 'rgb', pick: 'z' } },
        out: { op: 'compose@1', args: { x: 'o_r', y: 'o_g', z: 'o_b', w: 'oa' } },
      },
      outputs: { color: 'out', blend },
      chain: 'effects', order: 'a0', resolution: process.env.RES ?? 'full', cost: { ns_per_px: 0.1 }, fallback: 'look',
      ...(fuse === 'none' ? { fuse } : {}),
    },
  };
}

function grade(fuse) {
  return {
    kind: 'gpu.pass@1', name: 'Operator grade',
    params: {
      origin: 'composed', about: 'The #4392 evidence grade: a gentle square curve over the frame color.',
      inputs: { src: FRAME_COLOR },
      steps: {
        px: { op: 'pixel@1', args: {} },
        c: { op: 'load@1', args: { tex: 'src', ixy: 'px' } },
        rgb_r: { op: 'split@1', args: { x: 'c', pick: 'x' } }, rgb_g: { op: 'split@1', args: { x: 'c', pick: 'y' } }, rgb_b: { op: 'split@1', args: { x: 'c', pick: 'z' } },
        rgb: { op: 'compose@1', args: { x: 'rgb_r', y: 'rgb_g', z: 'rgb_b' } },
        ca: { op: 'split@1', args: { x: 'c', pick: 'w' } },
        sq: { op: 'mul@1', args: { a: 'rgb', b: 'rgb' } }, s2: { op: 'mul@1', args: { a: 'sq', b: 0.9 } },
        res: { op: 'add@1', args: { a: 's2', b: 0.05 } },
        o_r: { op: 'split@1', args: { x: 'res', pick: 'x' } }, o_g: { op: 'split@1', args: { x: 'res', pick: 'y' } }, o_b: { op: 'split@1', args: { x: 'res', pick: 'z' } },
        out: { op: 'compose@1', args: { x: 'o_r', y: 'o_g', z: 'o_b', w: 'ca' } },
      },
      outputs: { color: 'out', blend: 'replace' },
      chain: 'effects', order: 'a1', resolution: 'full', cost: { ns_per_px: 0.1 }, fallback: 'look',
      ...(fuse === 'none' ? { fuse } : {}),
    },
  };
}

function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function doc(id, passes, live) {
  const items = {
    cam: { kind: 'camera@1', params: { projection: 'orthographic', position: [0, 0, 20], target: [0, 0, 0], view_width: SIZE[0] / PX_PER_M, near: 0.1, far: 100 } },
    sky: { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } },
  };
  const rnd = seeded(4392);
  const m = CELL / PX_PER_M;
  for (let row = 0; row < SIZE[1] / CELL; row++) {
    for (let col = 0; col < SIZE[0] / CELL; col++) {
      const v = (row + col) % 2 ? 0.75 : 0.25;
      items[`m${row}_${col}`] = { kind: 'material@1', params: { base_color: [v * (0.6 + 0.4 * rnd()), v * (0.6 + 0.4 * rnd()), v * (0.6 + 0.4 * rnd()), 1], unlit: true } };
      const cx = (col + 0.5) * m - SIZE[0] / PX_PER_M / 2;
      const cy = SIZE[1] / PX_PER_M / 2 - (row + 0.5) * m;
      items[`b${row}_${col}`] = { kind: 'mark.box@1', params: { size: [m, m, 0.02] }, at: { pos: [cx, cy, 0] }, material: `m${row}_${col}` };
    }
  }
  Object.assign(items, passes);
  const withIds = {};
  let order = 0;
  for (const [key, item] of Object.entries(items)) withIds[key] = { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, ...(live ? {} : { layer: 'main' }), ...item };
  return {
    format: 1, ...(live ? {} : { id }), profile: 'scene', title: id, description: `${id}: a #4392 evidence scene.`, size: SIZE, camera: 'cam', transport: { span: '10s' },
    requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'showpiece' },
    ...(live ? {} : { layers: { main: { writer: WRITER, title: 'main', order: 'a0' } } }), items: withIds,
  };
}

function write(name, value) {
  const p = join(out, `${name}.json`);
  writeFileSync(p, JSON.stringify(value));
  return p;
}
const view = (d) => ({ call: 'view3d', look: LOOK, frames: 1, capture: [0], doc: d, size: SIZE, targets: ['final', 'pre_tone'] });
const live = (d, session) => ({ call: 'live', look: LOOK, frames: 2, fps: 30, report: ['passes'], sessions: [{ session, writer: WRITER, doc: d, size: SIZE }] });

const cases = [{ name: 'plain', call: view(write('plain', doc('ev-4392-plain', {}, false))) }];
for (const b of MODES) cases.push({ name: `paint-${b}`, call: view(write(`paint-${b}`, doc(`ev-4392-paint-${b}`, { paint: paint(b, 'none') }, false))) });
for (const b of MODES) {
  cases.push({ name: `chain-${b}-unfused`, call: view(write(`chain-${b}-unfused`, doc(`ev-4392-chain-${b}-u`, { paint: paint(b, 'none'), grade: grade('none') }, false))) });
  cases.push({ name: `chain-${b}-fused`, call: view(write(`chain-${b}-fused`, doc(`ev-4392-chain-${b}-f`, { paint: paint(b, 'pixel_wise'), grade: grade('pixel_wise') }, false))) });
  cases.push({ name: `chain-${b}-live`, call: live(write(`chain-${b}-live`, doc(`ev-4392-chain-${b}-f`, { paint: paint(b, 'pixel_wise'), grade: grade('pixel_wise') }, true)), `fused-${b}`) });
}

const run = spawnSync(bin, ['run'], { input: `${JSON.stringify({ out, calls: cases.map((c) => c.call) })}\n`, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: 1_800_000 });
if (run.status !== 0) { console.error(run.stderr.slice(-4000)); process.exit(1); }
const answer = JSON.parse(run.stdout.trim().split('\n')[0]);
if (!answer.ok) { console.error(JSON.stringify(answer).slice(0, 4000)); process.exit(1); }
const summary = {};
answer.replies.forEach((reply, i) => {
  const name = cases[i].name;
  if (reply.code) { summary[name] = { refused: reply.code, why: JSON.stringify(reply).slice(0, 600) }; return; }
  if (name.endsWith('-live')) {
    const f = (reply.frames ?? []).find((x) => (x.passes ?? []).some((p) => Array.isArray(p.operators) && p.operators.length));
    summary[name] = { passes: (f?.passes ?? []).filter((p) => Array.isArray(p.operators) && p.operators.length).map((p) => p.operators.map((o) => o.operator)) };
    return;
  }
  const f = reply.frames.find((x) => x.frame === 0);
  copyFileSync(join(out, `${f.final}.png`), join(out, `${label}-${name}.png`));
  summary[name] = { final: f.final, pre_tone: f.pre_tone };
});
writeFileSync(join(out, `${label}-summary.json`), JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 1));
