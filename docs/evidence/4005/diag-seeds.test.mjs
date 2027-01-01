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

const fmt = (x) => Number(x.toPrecision(5));
const CELL = (2 * R) / 256;
const within = (cells, r) => {
  let sum = 0;
  for (let v = 0; v < 256; v++) for (let u = 0; u < 256; u++) if (Math.hypot(-R + (u + 0.5) * CELL, -R + (v + 0.5) * CELL) <= r) sum += cells[(v * 256 + u) * 3 + 1];
  return sum * CELL * CELL;
};
const SEEDS = Array.from({ length: 8 }, (_, k) => 4005 + k);

for (const samples of [64, 256]) {
  test(`the floor within 0.9 R over 8 seeds at ${samples} samples with caustics`, () => {
    const read = SEEDS.map((seed) => {
      const doc = floorDoc('marked'); doc.seed = seed;
      const { faces, seconds } = irradiance(`seeds-${samples}-${seed}`, doc, [['floor', '+y', 256]], { samples, caustics: CAUSTICS });
      const at = [0.25, 0.5, 0.9].map((k) => within(faces[0].cells, k * R));
      console.log(`DIAG seeds ${samples} seed ${seed}: within 0.25R ${fmt(at[0])}, 0.5R ${fmt(at[1])}, 0.9R ${fmt(at[2])} lm; ${seconds} s`);
      return at[2];
    });
    const mean = read.reduce((a, b) => a + b, 0) / read.length;
    const sd = Math.sqrt(read.reduce((a, b) => a + (b - mean) ** 2, 0) / (read.length - 1));
    console.log(`DIAG seeds ${samples}: 0.9R mean ${fmt(mean)} lm, sd ${fmt(sd)} lm, lowest ${fmt(Math.min(...read))}, highest ${fmt(Math.max(...read))}`);
  });
}
