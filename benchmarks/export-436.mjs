import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const SHOW = join(process.env.CARGO_TARGET_DIR ?? join(root, 'target'), 'debug', 'deep-show');
const DOC = '01JB0436B00000000000000001';
const YOU = { pid: 3002, start: 3_000 };
const PROCESSES = [{ pid: 1, ppid: 0, start: 0 }, { pid: 3000, ppid: 1, start: 100 }, { pid: 3001, ppid: 3000, start: 110 }, { pid: 3002, ppid: 3001, start: 3_000 }];
const LICENSE = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'The #436 budget fixture.' };
const CAMERA = { kind: 'camera@1', params: { projection: 'perspective', position: [8, 6, 10], target: [2, 1, 1], fov: 45 } };
const CUTS = 9;
const FAMILIAR_ITEMS = 1_000;
const EXTENSIONS = { usdz: 'usdz', usd: 'usda', print: '3mf', obj: 'obj', ply: 'ply' };

function sceneOf(id, items, extra = {}) {
  const named = Object.fromEntries(Object.entries(items).map(([key, item], k) => [key, { id: key, name: key, order: `a${String(k).padStart(4, '0')}`, ...item }]));
  return { id, format: 1, profile: 'scene', title: id, description: `${id}: the #436 budget fixture.`, size: [960, 540], camera: 'cam', safe: 24,
    requires: { modules: { scene3d: '^1' } }, ...extra, items: named };
}

function stored(evidence, bytes) {
  const sha = createHash('sha256').update(bytes).digest('hex');
  mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
}

function house() {
  const wall = (a, b) => ({ kind: 'arch.wall@1', params: { a, b, thickness: 0.2, height: 2.7, justify: 'center', outside: 'left', cut_height: 1.2 } });
  return sceneOf('house-436', {
    cam: CAMERA,
    brick: { kind: 'material@1', params: { base_color: [0.55, 0.22, 0.15, 1], roughness: 0.8 } },
    wa: wall([0, 0], [4, 0]),
    wb: wall([4, 0], [4, 3]),
    door: { kind: 'arch.opening@1', parent: 'wa', params: { wall: 'wa', type: 'door', at_along: 1, width: 0.9, height: 2.1, sill: 0, swing: 'in', hinge: 'left', open: 0 } },
    floor: { kind: 'arch.slab@1', params: { outline: [[-1, -1], [9, -1], [9, 7], [-1, 7]], holes: ['stair'], thickness: 0.2 }, at: { pos: [0, -0.2, 0] } },
    roof: { kind: 'arch.roof@1', params: { type: 'gable', size: [4.4, 3.4], pitch: 30, overhang: 0.2 }, at: { pos: [2, 2.7, 1.5] } },
    stair: { kind: 'arch.stair@1', params: { type: 'straight', rise: 2.6, width: 0.9 }, at: { pos: [5, 0, 1] } },
    chimney: { kind: 'mark.box@1', params: { size: [0.5, 1.5, 0.5] }, at: { pos: [3.2, 3.6, 0.6] }, material: 'brick' },
  }, { requires: { modules: { scene3d: '^1', building: '^1' } } });
}

function boxGrid(positions, indices, min, max) {
  const at = new Map();
  const vertex = (p) => {
    const key = p.map((c) => c.toFixed(6)).join(',');
    if (!at.has(key)) { at.set(key, positions.length / 3); positions.push(...p); }
    return at.get(key);
  };
  const corner = (i) => [i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]];
  for (const [a, b, , d] of [[0, 4, 6, 2], [1, 3, 7, 5], [0, 1, 5, 4], [2, 6, 7, 3], [0, 2, 3, 1], [4, 5, 7, 6]]) {
    const [pa, pb, pd] = [corner(a), corner(b), corner(d)];
    const grid = (s, t) => vertex([0, 1, 2].map((k) => pa[k] + (s / CUTS) * (pb[k] - pa[k]) + (t / CUTS) * (pd[k] - pa[k])));
    for (let j = 0; j < CUTS; j++) for (let i = 0; i < CUTS; i++) {
      const [p00, p10, p11, p01] = [grid(i, j), grid(i + 1, j), grid(i + 1, j + 1), grid(i, j + 1)];
      indices.push(p00, p10, p11, p00, p11, p01);
    }
  }
}

function chestGlb() {
  const positions = [];
  const indices = [];
  boxGrid(positions, indices, [0, 0, 0], [1, 0.6, 0.5]);
  boxGrid(positions, indices, [-0.05, 0.55, -0.05], [1.05, 0.75, 0.55]);
  const pos = Buffer.from(new Float32Array(positions).buffer);
  const idx = Buffer.from(new Uint16Array(indices).buffer);
  const idxPadded = Buffer.concat([idx, Buffer.alloc((4 - (idx.length % 4)) % 4)]);
  const [min, max] = [0, 1].map((m) => [0, 1, 2].map((c) => positions.filter((_, i) => i % 3 === c).map(Math.fround).reduce((x, y) => (m ? Math.max(x, y) : Math.min(x, y)))));
  const json = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'chest', mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4 }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: positions.length / 3, type: 'VEC3', min, max }, { bufferView: 1, componentType: 5123, count: indices.length, type: 'SCALAR' }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: pos.length, target: 34962 }, { buffer: 0, byteOffset: pos.length, byteLength: idx.length, target: 34963 }],
    buffers: [{ byteLength: pos.length + idxPadded.length }] };
  let text = Buffer.from(JSON.stringify(json));
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const bin = Buffer.concat([pos, idxPadded]);
  const chunk = (body, type) => { const h = Buffer.alloc(8); h.writeUInt32LE(body.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, body]); };
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + text.length + 8 + bin.length, 8);
  return Buffer.concat([head, chunk(text, 0x4e4f534a), chunk(bin, 0x004e4942)]);
}

function grainSteps() {
  const step = (op, args = {}) => ({ op, args });
  const s = {
    world: step('position@1', { space: 'world' }), pos: step('clamp@1', { x: 'world', lo: -16, hi: 16 }),
    px: step('split@1', { x: 'pos', pick: 'x' }), py: step('split@1', { x: 'pos', pick: 'y' }), pz: step('split@1', { x: 'pos', pick: 'z' }),
    pxy: step('add@1', { a: 'px', b: 'py' }), pmz: step('sub@1', { a: 'px', b: 'pz' }), pyz: step('add@1', { a: 'py', b: 'pz' }),
  };
  const wave = (name, of, cycles, phase, amp, mid) => {
    s[`${name}a`] = step('mul@1', { a: of, b: 2 * Math.PI * cycles });
    s[`${name}b`] = step('add@1', { a: `${name}a`, b: phase });
    s[`${name}c`] = step('sin@1', { x: `${name}b` });
    s[`${name}d`] = step('mul@1', { a: `${name}c`, b: amp });
    s[name] = step('add@1', { a: `${name}d`, b: mid });
  };
  wave('r', 'px', 3.1, 0.3, 0.35, 0.5);
  wave('g', 'pyz', 2.7, 1.1, 0.35, 0.5);
  wave('b', 'pxy', 2.3, 2.0, 0.35, 0.5);
  wave('rough', 'pmz', 2.9, 0.7, 0.2, 0.6);
  wave('nx', 'pxy', 4.1, 0.2, 0.45, 0);
  wave('ny', 'pyz', 3.7, 1.0, 0.45, 0);
  s.base = step('compose@1', { x: 'r', y: 'g', z: 'b' });
  s.nv = step('compose@1', { x: 'nx', y: 'ny', z: 1 });
  s.n = step('normalize@1', { x: 'nv' });
  return s;
}

function chest(evidence) {
  const sha = stored(evidence, chestGlb());
  return sceneOf('chest-436', {
    cam: CAMERA,
    wood: { kind: 'material@1', params: { base_color: [0.8, 0.8, 0.8, 1], metallic: 0.25, roughness: 0.6, op: 'grain' } },
    grain: { kind: 'gpu.material@1', params: { about: 'Waves of position across the chest: base colour, roughness and a tangent-space relief.', origin: 'composed', inputs: {}, steps: grainSteps(), outputs: { base_color: 'base', roughness: 'rough', normal: 'n' }, cost: { ns_per_px: 200 } } },
    chest: { kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, material: 'wood' },
  }, { assets: { chest: { sha256: sha, kind: 'mesh', license: LICENSE } } });
}

function familiar() {
  const items = { cam: CAMERA };
  for (let i = 0; i < FAMILIAR_ITEMS; i++) items[`b${String(i).padStart(4, '0')}`] = { kind: 'familiar.box@1', params: { position: [2 * (i % 40), 0, 2 * Math.floor(i / 40)] } };
  return sceneOf('familiar-boxes-436', items, { packs: ['deepbuild/familiar@1.0.0'] });
}

const exported = (out, gltf) => ({ call: 'export', doc: DOC, out, video: { codec: 'gltf' }, range: { still: { t: 0 } }, gltf: { keep: { ids: 'extras' }, ...gltf } });

function calls(mode, evidence) {
  if (mode === 'house') return { document: house(), more: [exported(join(evidence, 'house.glb'), { outputs: { house: { profile: 'gltf', file: join(evidence, 'house-gltf.glb') } } })] };
  if (mode === 'chest') {
    const rows = JSON.parse(readFileSync(join(root, 'crates', 'deep-canvas-scene3d', 'src', 'profiles.json'), 'utf8'));
    const outputs = Object.fromEntries(rows.map(({ name, format }) => [name, { profile: name, file: join(evidence, `chest-${name}.${EXTENSIONS[name] ?? format}`) }]));
    return { document: chest(evidence), more: [exported(join(evidence, 'chest.glb'), { outputs })] };
  }
  if (mode === 'familiar') return { document: familiar(), more: [], packs: [{ id: 'deepbuild/familiar', dir: join(root, 'packs', 'familiar-1.0.0') }] };
  throw Error(`node benchmarks/export-436.mjs house|chest|familiar, not ${mode}`);
}

const mode = process.argv[2];
const evidence = mkdtempSync(join(tmpdir(), 'deep-436-bench-'));
try {
  const { document, more, packs = [] } = calls(mode, evidence);
  const scenario = { evidence, sessions: {}, processes: PROCESSES, panels: { main: { rect: [0, 0, 1920, 1080] } }, docs: { [DOC]: { panel: 'main' } }, packs,
    calls: [{ call: 'deep show', peer: YOU, doc: DOC, document, include: ['issues'] }, ...more] };
  const ran = spawnSync(SHOW, ['run'], { cwd: root, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30 });
  if (ran.status !== 0) throw Error(`deep-show run exited ${ran.status}: ${ran.stderr.slice(-2000)}`);
  const answer = JSON.parse(ran.stdout.trim().split('\n').at(-1));
  const [shown, ...replies] = answer.replies ?? [];
  if (answer.ok !== true || shown?.outcome !== 'presented' || replies.some((r) => !r.receipt)) throw Error(`deep-show answered ${JSON.stringify(answer).slice(0, 2000)}`);
  console.log(JSON.stringify({ task: `${mode}-436`, expansions: shown.expansions?.length ?? 0, outputs: replies.flatMap((r) => Object.keys(r.receipt.outputs ?? {})) }));
} finally {
  rmSync(evidence, { recursive: true, force: true });
}
