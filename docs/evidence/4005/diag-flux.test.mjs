import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const BIN = join(REPO, 'target', 'debug', 'deep-gpu');
const R = 0.1;
const CAUSTICS = { enabled: true, max_iterations: 8, max_chain: 2 };

const look = () => ({
  id: 'look-4005-diag', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'The #4005 flux diagnostic: no tone map.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3' },
  roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone' },
  themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ground_3d: { kind: 'none' },
  status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
  status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } },
  min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
  samples: { live: 1, export: 1, at_rest: 'none' }, filter: 'box', filter_px: 1, vary: ['pixel'], sequence: 'r2', motion_blur: 'none',
});

function sceneDoc(id, seed, items) {
  const withIds = {};
  Object.entries(items).forEach(([key, item], k) => { withIds[key] = { id: key, name: key, order: `a${String(k).padStart(4, '0')}`, layer: 'main', ...item }; });
  return {
    format: 1, id, profile: 'scene', title: id, description: `${id}: a #4005 diagnostic fixture.`, size: [64, 64], camera: 'cam', seed, transport: { span: '10s' },
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'showpiece' },
    layers: { main: { writer: 'agent:sess-alpha', title: 'main', order: 'a0' } }, items: withIds,
  };
}
const box = (size, pos, mat) => ({ kind: 'mark.box@1', params: { size }, at: { pos }, material: mat });
const matte = (rgb) => ({ kind: 'material@1', params: { base_color: [...rgb, 1], metallic: 0, roughness: 1, specular_level: 0, diffuse_roughness: 0 } });
const DARK_SKY = { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } };
const glass = (marked) => ({ kind: 'material@1', params: { base_color: [1, 1, 1, 1], metallic: 0, roughness: 0, transmission: 1, ior: 1.5, ...(marked ? { caustics: true } : {}) } });
const ball = (pos) => ({ kind: 'ball@1', params: { radius: R, segments: 256 }, at: { pos }, material: 'glass' });

const WALLS = [['wall_floor', '+y'], ['wall_ceiling', '-y'], ['wall_west', '+x'], ['wall_east', '-x'], ['wall_north', '+z'], ['wall_south', '-z']];
function boxDoc(sphere, lamp = 'point') {
  const c = 0.51; const s = 1;
  const items = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 0, 0.45], target: [0, 0, 0], fov: 60, near: 0.01, far: 100 } },
    sky: DARK_SKY,
    lamp: lamp === 'rect'
      ? { kind: 'light.area@1', params: { power: 800, color: [1, 1, 1], size: [0.1, 0.1], range: 20, shadow: true }, at: { pos: [0, 3 * R, 0], rot: [-90, 0, 0] } }
      : { kind: 'light.point@1', params: { power: 800, color: [1, 1, 1], radius: lamp === 'sizeless' ? 0 : 0.02, range: 20, shadow: true }, at: { pos: [0, 2 * R, 0] } },
    glass: glass(sphere === 'marked'), black: matte([0, 0, 0]),
    ...(sphere === 'none' ? {} : { sphere: ball([0, 0, 0]) }),
    wall_floor: box([s, 0.02, s], [0, -c, 0], 'black'), wall_ceiling: box([s, 0.02, s], [0, c, 0], 'black'),
    wall_west: box([0.02, s, s], [-c, 0, 0], 'black'), wall_east: box([0.02, s, s], [c, 0, 0], 'black'),
    wall_north: box([s, s, 0.02], [0, 0, -c], 'black'), wall_south: box([s, s, 0.02], [0, 0, c], 'black'),
  };
  return sceneDoc('diag-box', 4005, items);
}
function floorDoc(sphere) {
  return sceneDoc('diag-floor', 4005, {
    cam: { kind: 'camera@1', params: { projection: 'perspective', position: [0, 0.35, 0.7], target: [0, 0.08, 0], fov: 40, near: 0.05, far: 100 } },
    sky: DARK_SKY,
    sun: { kind: 'light.sun@1', params: { illuminance: 1000, color: [1, 1, 1], angle: 0.5, shadow: true }, at: { rot: [-90, 0, 0] } },
    glass: glass(sphere === 'marked'), floor_mat: matte([0.8, 0.8, 0.8]),
    ...(sphere === 'none' ? {} : { sphere: ball([0, 1.5 * R, 0]) }),
    floor: box([2 * R, 0.02, 2 * R], [0, -0.01, 0], 'floor_mat'),
  });
}

function irradiance(name, doc, receivers, path, planted) {
  const out = mkdtempSync(join(tmpdir(), `deep-4005-diag-${name}-`));
  const docPath = join(out, 'doc.json');
  writeFileSync(docPath, JSON.stringify(doc));
  const verdicts = join(out, 'verdicts.json');
  writeFileSync(verdicts, JSON.stringify({ hardware: 'yes', emulated: 'no' }));
  const call = {
    call: 'view3d', class: 'export', doc: docPath, look: look(), size: [16, 16], fps: 30, from: 0, frames: 1, capture: 'every',
    targets: ['final', 'linear'], receipt: true, store: join(out, 'store'),
    export: { frames: 'path_traced', match: { exposure: 3 }, path: { ...path, irradiance: receivers.map(([item, face, n]) => ({ item, face, grid: [n, n] })) } },
  };
  mkdirSync(join(out, 'store'), { recursive: true });
  const args = ['run', '--ray-verdicts', verdicts, ...(planted ? ['--planted', planted] : [])];
  const started = Date.now();
  const r = spawnSync(BIN, args, { input: `${JSON.stringify({ out, calls: [{ call: 'adapter' }, call] })}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 1_800_000 });
  const answer = JSON.parse((r.stdout ?? '').trim().split('\n')[0] || '{}');
  const [adapter, reply] = answer.replies ?? [];
  assert.ok(adapter?.granted?.includes('ray_query'), `${name}: the adapter grants ray queries: ${JSON.stringify(adapter)?.slice(0, 400)} ${(r.stderr ?? '').slice(-400)}`);
  assert.equal(reply?.code, undefined, `${name}: the final was rendered: ${JSON.stringify(reply)?.slice(0, 800)}`);
  const read = reply.receipt.final.irradiance;
  const faces = receivers.map(([item, face, n]) => {
    const e = read.find((x) => x.item === item && x.face === face);
    const file = join(out, `${e.cells}.f32`);
    assert.ok(existsSync(file), `${name}: ${item} cells written`);
    const b = readFileSync(file);
    return { item, face, n, cells: new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)) };
  });
  return { faces, seconds: (Date.now() - started) / 1000 };
}

const flux = (f, area, keep = () => true) => {
  const sum = [0, 0, 0];
  for (let v = 0; v < f.n; v++) for (let u = 0; u < f.n; u++) if (keep(u, v)) for (let c = 0; c < 3; c++) sum[c] += f.cells[(v * f.n + u) * 3 + c];
  return sum.map((s) => (s * area) / (f.n * f.n));
};
const fmt = (x) => Number(x.toPrecision(5));

const BOX = [
  ['caustics', 'marked', { samples: 256, caustics: CAUSTICS }],
  ['planted', 'marked', { samples: 256, caustics: CAUSTICS }, 'manifold_without_naive_suppression'],
  ['naive-marked', 'marked', { samples: 256 }],
  ['naive-unmarked', 'unmarked', { samples: 256 }],
  ['unbiased-marked', 'marked', { samples: 1024, unbiased: true }],
  ['no-sphere', 'none', { samples: 256 }],
  ['no-sphere-caustics', 'none', { samples: 256, caustics: CAUSTICS }],
  ['caustics-sizeless', 'marked', { samples: 256, caustics: CAUSTICS }, undefined, 'sizeless'],
  ['naive-sizeless', 'marked', { samples: 256 }, undefined, 'sizeless'],
  ['caustics-rect', 'marked', { samples: 256, caustics: CAUSTICS }, undefined, 'rect'],
  ['planted-rect', 'marked', { samples: 256, caustics: CAUSTICS }, 'manifold_without_naive_suppression', 'rect'],
  ['unbiased-rect', 'marked', { samples: 1024, unbiased: true }, undefined, 'rect'],
  ['no-sphere-rect', 'none', { samples: 256 }, undefined, 'rect'],
];
for (const [name, sphere, path, planted, lamp] of BOX) {
  test(`the closed box, ${name}: flux on each inner face`, () => {
    const { faces, seconds } = irradiance(`box-${name}`, boxDoc(sphere, lamp), WALLS.map(([i, f]) => [i, f, 128]), path, planted);
    const per = faces.map((f) => ({ item: f.item, lm: flux(f, 1).map(fmt) }));
    const total = [0, 1, 2].map((c) => fmt(per.reduce((s, p) => s + p.lm[c], 0)));
    console.log(`DIAG box ${name}: total ${total.join(' ')} lm; ${per.map((p) => `${p.item} ${p.lm[1]}`).join(', ')}; ${seconds} s`);
  });
}

const FLOOR = [
  ['caustics-64', 'marked', { samples: 64, caustics: CAUSTICS }],
  ['caustics-256', 'marked', { samples: 256, caustics: CAUSTICS }],
  ['planted-64', 'marked', { samples: 64, caustics: CAUSTICS }, 'manifold_without_naive_suppression'],
  ['planted-256', 'marked', { samples: 256, caustics: CAUSTICS }, 'manifold_without_naive_suppression'],
  ['naive-marked-256', 'marked', { samples: 256 }],
  ['unbiased-marked-4096', 'marked', { samples: 4096, unbiased: true }],
  ['naive-unmarked-256', 'unmarked', { samples: 256 }],
  ['no-sphere-256', 'none', { samples: 256 }],
];
for (const [name, sphere, path, planted] of FLOOR) {
  test(`the sphere on its floor, ${name}: flux in rings under the sphere`, () => {
    const { faces, seconds } = irradiance(`floor-${name}`, floorDoc(sphere), [['floor', '+y', 256]], path, planted);
    const f = faces[0];
    const cell = (2 * R) / f.n;
    const within = (r) => (u, v) => Math.hypot(-R + (u + 0.5) * cell, -R + (v + 0.5) * cell) <= r;
    const area = (2 * R) ** 2;
    const rings = [0.25, 0.5, 0.9, 1.5].map((k) => `${k}R ${fmt(flux(f, area, within(k * R))[1])}`);
    console.log(`DIAG floor ${name}: whole ${fmt(flux(f, area)[1])} lm; within ${rings.join(', ')} lm; ${seconds} s`);
  });
}

function coreSpread(path) {
  const cell = (2 * R) / 256;
  const core = [];
  for (let v = 0; v < 256; v++) for (let u = 0; u < 256; u++) if (Math.hypot(-R + (u + 0.5) * cell, -R + (v + 0.5) * cell) <= 0.25 * R) core.push(v * 256 + u);
  const runs = Array.from({ length: 16 }, (_, k) => {
    const doc = floorDoc('marked'); doc.seed = 4005 + k;
    return irradiance(`core-${k}`, doc, [['floor', '+y', 256]], path).faces[0].cells;
  });
  let variance = 0; let mean = 0;
  for (const k of core) {
    const values = runs.map((c) => (c[k * 3] + c[k * 3 + 1] + c[k * 3 + 2]) / 3);
    const m = values.reduce((a, b) => a + b, 0) / values.length;
    variance += values.reduce((a, b) => a + (b - m) ** 2, 0) / (values.length - 1);
    mean += m;
  }
  return { variance: variance / core.length, mean: mean / core.length };
}
test('the caustic core over 16 seeds at 64 samples, with caustics and unguided', () => {
  const guided = coreSpread({ samples: 64, caustics: CAUSTICS });
  const unguided = coreSpread({ samples: 64 });
  console.log(`DIAG core: caustics mean ${fmt(guided.mean)} lx variance ${fmt(guided.variance)}; unguided mean ${fmt(unguided.mean)} lx variance ${fmt(unguided.variance)}; ratio ${fmt(unguided.variance / guided.variance)}`);
});
