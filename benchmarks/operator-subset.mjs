import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fingerprint } from '../scripts/benchmark.mjs';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
function run(binary, scenario) {
  const out = spawnSync(join(root, 'target', 'debug', binary), ['run'], { input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
  if (out.status !== 0) throw Error(`${binary} run exited ${out.status}: ${out.stderr}`);
  return JSON.parse(out.stdout.trim().split('\n')[0]).replies;
}
const sha = (text) => createHash('sha256').update(text).digest('hex');
const lines = (...l) => `${l.join('\n')}\n`;

function longSource() {
  const helpers = Array.from({ length: 6 }, (_, h) => [
    `fn h${h}(x: f32) -> f32 {`, '  let v0 = x * 0.9999 + 0.0001;',
    ...Array.from({ length: 44 }, (_, k) => `  let v${k + 1} = v${k} * 0.9999 + ${((h + 1) * 0.0001).toFixed(4)};`),
    '  return v44;', '}',
  ]).flat();
  return lines('struct In { screen_uv: vec2<f32> }', 'struct Out { color: vec4<f32> }', ...helpers, 'fn pass(i: In) -> Out {',
    '  let a0 = h0(i.screen_uv.x);', ...Array.from({ length: 5 }, (_, k) => `  let a${k + 1} = h${k + 1}(a${k});`),
    '  let s = a5 * 0.5 + 0.25;', '  return Out(vec4<f32>(s, s, s, 1.0));', '}');
}
const SHADE = lines('struct In { screen_uv: vec2<f32> }', 'struct Out { color: vec4<f32> }', 'fn pass(i: In) -> Out {',
  '  let u = i.screen_uv.x;', '  let w = i.screen_uv.y;', '  let v = u * 3.0 - 1.0;', '  let c = clamp(v, 0.0, 1.0);',
  '  let s = sin(w * 6.2831853) * 0.5 + 0.25;', '  return Out(vec4<f32>(c, c * s, 1.0 - c, 1.0));', '}');
const pass = (id, extra) => ({ id, kind: 'pass', origin: 'composed', about: `The operator-subset budget's ${id}.`, inputs: {}, outputs: { color: 'color', blend: 'replace' },
  chain: 'effects', order: 'a0', resolution: 'full', cost: { ns_per_px: 50 }, fallback: 'look', ...extra });

function bulk() {
  const functions = {};
  const operators = {};
  for (let k = 0; k < 50; k++) {
    functions[`bulk.f${k}@1`] = { about: `Function ${k}.`, ports: { in: { x: 'f32' }, out: { y: 'f32' } }, steps: {
      a: { op: 'mul@1', args: { a: 'x', b: 1 + k / 100 } }, b: { op: 'add@1', args: { a: 'a', b: k / 1000 } }, y: { op: 'clamp@1', args: { x: 'b', lo: 0, hi: 1 } } } };
    operators[`bulk.g${k}@1`] = { id: `bulk.g${k}@1`, kind: 'pass', origin: 'pack', about: `Graph ${k}.`,
      inputs: { src: { type: 'texture', from: { texture: { target: { op: 'core', output: 'color' } } } } },
      steps: { uv: { op: 'screen_uv@1', args: {} }, c: { op: 'sample@1', args: { tex: 'src', uv: 'uv', lod: 0 } }, cr: { op: 'split@1', args: { x: 'c', pick: 'x' } },
        call: { op: 'use@1', args: { name: `bulk.f${k}@1`, x: 'cr' } }, out: { op: 'compose@1', args: { x: 'call.y', y: 'call.y', z: 'call.y', w: 1 } } },
      outputs: { color: 'out', blend: 'replace' }, chain: 'effects', order: 'a0', resolution: 'full', cost: { ns_per_px: 50 }, fallback: 'look' };
  }
  return { name: 'bulk', version: '1.0.0', license: 'Apache-2.0', description: 'bulk@1: 50 graphs and 50 step functions.', requires: { core: '>=0.0.0', modules: { effects: '>=0.0.0' } }, functions, operators };
}

const out = mkdtempSync(join(tmpdir(), 'deep-operator-subset-'));
try {
  const long = longSource();
  writeFileSync(join(out, 'long.wgsl'), long);
  const shade = join(out, 'shade.wgsl');
  writeFileSync(shade, SHADE);
  const [lowered, written] = run('deep-gpu', { out, calls: [
    { call: 'check_operator', operator: pass('long-source', { source: { wgsl: sha(long) } }), assets: { [sha(long)]: join(out, 'long.wgsl') } },
    { call: 'check_operator', operator: pass('shade', { source: { wgsl: sha(SHADE) } }), assets: { [sha(SHADE)]: shade }, reference: { size: [640, 360] } },
  ] });
  const packDir = join(out, 'bulk-1.0.0');
  mkdirSync(packDir);
  writeFileSync(join(packDir, 'pack.json'), JSON.stringify(bulk(), null, 2));
  const [installed] = run('deep-show', { evidence: join(out, 'evidence'), packs: [], calls: [{ call: 'install_pack', id: 'deepbuild/bulk', dir: packDir }] });
  const steps = written.canonical?.steps ?? [];
  const byHand = { ...pass('shade', {}), steps: Object.fromEntries(steps.map((s, k) => [`s${k}`, { op: s.op, args: JSON.parse(JSON.stringify(s.args).replace(/"@(\d+)/g, '"s$1')) }])), outputs: { color: String(written.canonical?.outputs?.color ?? '').replace('@', 's'), blend: 'replace' } };
  const look = {
    id: 'look-operator-subset', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'The operator-subset budget\'s look.',
    palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3' }, roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone' },
    themes: { light: {}, dark: {} },
    fonts: { body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
      mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false } },
    tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
    status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
    status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } },
    min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
  };
  const figure = (name, op) => {
    const params = { ...op };
    delete params.id;
    delete params.kind;
    const items = {
      cam: { kind: 'camera@1', params: { projection: 'orthographic', position: [0, 0, 20], target: [0, 0, 0], view_width: 10, near: 0.1, far: 100 } },
      m: { kind: 'material@1', params: { base_color: [0.8, 0.5, 0.2, 1], unlit: true } },
      b: { kind: 'mark.box@1', params: { size: [2, 2, 0.2] }, at: { pos: [0, 0, 0] }, material: 'm' },
      shade: { kind: 'gpu.pass@1', name: 'Shade', params },
    };
    let order = 0;
    for (const [k, v] of Object.entries(items)) Object.assign(v, { id: k, name: v.name ?? k, order: `a${String(order++).padStart(3, '0')}` });
    const doc = { format: 1, profile: 'scene', title: name, description: `${name}.`, size: [640, 360], camera: 'cam', transport: { span: '10s' },
      requires: { modules: { scene3d: '^1', effects: '^1' } }, budget: { class: 'figure' }, items,
      channels: { slide: { target: 'items/b/at/pos/0', type: 'f32', keys: { k0: { t: '0s', value: -3, interp: 'linear' }, k1: { t: '2s', value: 3, interp: 'linear' } } } } };
    const path = join(out, `${name}.json`);
    writeFileSync(path, JSON.stringify(doc));
    return path;
  };
  const span = (op, name, assets) => {
    const [r] = run('deep-gpu', { out, calls: [{ call: 'live', look, fps: 60, frames: 120, report: ['passes'], assets,
      sessions: [{ session: 's', writer: 'agent:sess-alpha', doc: figure(name, op), size: [640, 360] }] }] });
    const spans = (r.frames ?? []).filter((f) => f.frame > 3).flatMap((f) => (f.passes ?? []).filter((p) => p.operator === 'shade').map((p) => (p.end_ns - p.start_ns) / 1e6)).sort((x, y) => x - y);
    return spans[Math.floor(spans.length / 2)];
  };
  const a = span(pass('shade', { source: { wgsl: sha(SHADE) }, cost: { ns_per_px: 0.5 } }), 'from-source', { [sha(SHADE)]: shade });
  const b = span({ ...byHand, cost: { ns_per_px: 0.5 } }, 'by-hand', {});
  console.log(JSON.stringify({ task: 'operator-subset', fingerprint: fingerprint(), lower_ms: lowered.timing?.lower_ms, pack_check_ms: installed.check_ms, gpu_time_ratio: a > 0 && b > 0 ? Math.abs(a / b - 1) : null }));
} finally {
  rmSync(out, { recursive: true, force: true });
}
