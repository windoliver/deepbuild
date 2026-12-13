import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { fileURLToPath } from 'node:url';
import { fingerprint, idleMark, idleSince, judgeLimit } from '../scripts/benchmark.mjs';

const JOBS = fileURLToPath(new URL('../packages/jobs/', import.meta.url));
const LIMIT_MS = 10_000;
const OCCLUSION_MS = 180_000;
const RUNS = 5;
const LOCAL = ['unwrap', 'bake', 'simplify', 'tangents', 'pack', 'texture.encode', 'compress', 'convex', 'impostor', 'bone_map', 'retarget'];
const RUNNER_ONLY = ['convert', 'preview', 'bake.occlusion'];
const CELLS = [20, 30, 38];
const CELL_M = 0.05;
const OUTSIDE = ['convert', 'preview', 'bake.occlusion', 'import.headless'];

async function kinds(pkg) {
  const held = {};
  const deep = new Proxy({}, {
    get: (_t, name) => {
      if (name === 'then') return undefined;
      if (name === 'registerJob') return async (kind, d) => { held[kind] = { ...held[kind], schema: d.schema.params }; };
      if (name === 'registerJobTool') return async (kind, d) => { held[kind] = { ...held[kind], [d.tool]: { dir: `${JOBS}${pkg}/${d.run.dir}`, entry: d.run.entry } }; };
      return async () => undefined;
    },
  });
  await (await import(`${JOBS}${pkg}/index.ts`)).default(deep);
  return held;
}

function filled(schema, value) {
  if (schema?.type !== 'object' || typeof value !== 'object' || value === null || Array.isArray(value)) return value;
  const out = { ...value };
  for (const [name, sub] of Object.entries(schema.properties ?? {})) {
    if (out[name] === undefined && sub.default !== undefined) out[name] = sub.default;
    else if (out[name] !== undefined) out[name] = filled(sub, out[name]);
  }
  return out;
}

function boxGlb() {
  const positions = [];
  const indices = [];
  const size = CELLS.map((n) => n * CELL_M);
  for (const axis of [0, 1, 2]) for (const side of [0, 1]) {
    const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
    const base = positions.length / 3;
    for (let j = 0; j <= CELLS[v]; j++) for (let i = 0; i <= CELLS[u]; i++) {
      const p = [0, 0, 0];
      p[axis] = side * size[axis];
      p[u] = (i / CELLS[u]) * size[u];
      p[v] = (j / CELLS[v]) * size[v];
      positions.push(...p);
    }
    const at = (i, j) => base + j * (CELLS[u] + 1) + i;
    for (let j = 0; j < CELLS[v]; j++) for (let i = 0; i < CELLS[u]; i++) {
      const quad = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
      const [a, b, c, d] = side ? quad : quad.reverse();
      indices.push(a, b, c, a, c, d);
    }
  }
  const pos = Buffer.from(new Float32Array(positions).buffer);
  const idx = Buffer.from(new Uint32Array(indices).buffer);
  const lo = [0, 0, 0];
  const json = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'box', mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: positions.length / 3, type: 'VEC3', min: lo, max: size },
      { bufferView: 1, componentType: 5125, count: indices.length, type: 'SCALAR' },
    ],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: pos.length }, { buffer: 0, byteOffset: pos.length, byteLength: idx.length }],
    buffers: [{ byteLength: pos.length + idx.length }],
  };
  const text = Buffer.from(JSON.stringify(json).padEnd(Math.ceil(JSON.stringify(json).length / 4) * 4, ' '));
  const bin = Buffer.concat([pos, idx]);
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + text.length + 8 + bin.length, 8);
  const chunk = (type, body) => { const h = Buffer.alloc(8); h.writeUInt32LE(body.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, body]); };
  return { glb: Buffer.concat([head, chunk(0x4e4f534a, text), chunk(0x004e4942, bin)]), triangles: indices.length / 3 };
}

const document = {
  format: 1, id: 'asset-jobs', profile: 'scene', title: 'asset-jobs', description: 'The asset jobs budget\'s box.', requires: { modules: { scene3d: '^1' } },
  items: { wood: { id: 'wood', name: 'wood', order: 'a0', kind: 'material@1', params: { base_color: [0.8, 0.6, 0.4, 1], metallic: 0.25, roughness: 0.6 } } },
};

function run(timings, held, kind, tool, params, inputs) {
  const at = held[kind][tool];
  const files = Object.fromEntries(Object.entries(inputs).map(([n, b]) => [n, Array.isArray(b) ? b.map((x) => x.toString('base64')) : b.toString('base64')]));
  return new Promise((resolve, reject) => {
    const t0 = performance.now();
    const child = spawn(process.execPath, [`${at.dir}/${at.entry}`], { cwd: at.dir, stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, DEEP_TARGET_TRIPLE: `${process.arch}-${process.platform}` } });
    const out = [];
    let err = '';
    child.stdout.on('data', (d) => out.push(d));
    child.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
    child.on('error', reject);
    child.on('close', (code) => {
      timings[kind] = Math.max(timings[kind] ?? 0, Math.round(performance.now() - t0));
      let answer;
      try { answer = JSON.parse(Buffer.concat(out).toString('utf8')); } catch { answer = undefined; }
      if (code !== 0 || !answer?.outputs) return reject(Error(`${kind} on ${tool} exited ${code}: ${JSON.stringify(answer?.refused ?? '')} ${err}`));
      resolve(Object.fromEntries(Object.entries(answer.outputs).map(([n, b]) => [n, Buffer.from(String(b), 'base64')])));
    });
    child.stdin.end(JSON.stringify({ params: filled(held[kind].schema, params), inputs: files }));
  });
}

const sha = (b) => createHash('sha256').update(b).digest('hex');
const fixture = (name) => readFileSync(`${JOBS}asset-tools/fixtures/${name}`);

async function chain(held, glb) {
  const timings = {};
  const { mesh: unwrapped } = await run(timings, held, 'unwrap', 'xatlas@1.0.0', { uv: 'uv1', texel_density: 256, resolution: 1024, padding: 32 }, { mesh: glb });
  const maps = await run(timings, held, 'bake', 'deep-bake@1.0.0', { from: 'document', mode: 'atlas', maps: ['base_color', 'normal', 'metallic', 'roughness', 'emission'], size: 1024, uv: 'uv1', padding: 16 }, { document: [Buffer.from(JSON.stringify(document))], mesh: [unwrapped], source: [] });
  const { orm } = await run(timings, held, 'pack', 'deep-pack@1.0.0', { orm: { r: 1, g: 'roughness', b: 'metallic' } }, { roughness: maps.roughness, metallic: maps.metallic });
  await run(timings, held, 'texture.encode', 'ktx@4.4.2', {}, { base_color: maps.base_color, emission: maps.emission, normal: maps.normal, orm });
  const { mesh: tangents } = await run(timings, held, 'tangents', 'mikktspace@1.0.0', { uv: 'uv1' }, { mesh: unwrapped });
  await run(timings, held, 'simplify', 'meshoptimizer@1.3.0', { levels: [{ ratio: 0.5 }, { ratio: 0.25 }] }, { mesh: tangents });
  await run(timings, held, 'compress', 'gltfpack@1.3.0', {}, { mesh: tangents });
  await run(timings, held, 'convex', 'coacd-wasm@1.0.11', { max_hulls: 8, max_points: 32, threshold: 0.05 }, { mesh: glb });
  await run(timings, held, 'impostor', 'impostor-ring@1.0.0', { views: 16, size: 2048, maps: ['base_color'] }, { mesh: glb });
  const { bone_map: walkerMap } = await run(timings, held, 'bone_map', 'humanoid-map@1.0.0', { profiles: ['humanoid'], require: [] }, { mesh: fixture('walker.glb') });
  const { bone_map: smallMap } = await run(timings, held, 'bone_map', 'humanoid-map@1.0.0', { profiles: ['humanoid'], require: [] }, { mesh: fixture('small.glb') });
  await run(timings, held, 'retarget', 'deep-retarget@1.0.0', { from: { asset: sha(fixture('walker.glb')), animation: 'walk' }, to: sha(fixture('small.glb')), profile: 'humanoid' }, { from: fixture('walker.glb'), to: fixture('small.glb'), from_map: walkerMap, to_map: smallMap });
  return timings;
}

const keyOf = (kind) => `${kind.replace(/\W/g, '_')}_ms`;

if (process.argv[2] === 'judge') {
  const { current } = JSON.parse(readFileSync(0, 'utf8'));
  const targets = Object.fromEntries([...LOCAL, ...RUNNER_ONLY].map((kind) => {
    const key = keyOf(kind);
    const limit = kind === 'bake.occlusion' ? OCCLUSION_MS : LIMIT_MS;
    const read = current?.targets?.[key];
    if (RUNNER_ONLY.includes(kind) && !read) return [key, { status: 'BLOCKED', limit, reason: `${kind} runs only on a private runner's tool, and no runner on this machine holds one, so it wasn't timed` }];
    return [key, judgeLimit({ limit, runs: read?.runs, loads: read?.loads, idle: read?.idle, fingerprint: current?.fingerprint })];
  }));
  const statuses = Object.values(targets).map((t) => t.status);
  const status = statuses.includes('FAIL') ? 'FAIL' : statuses.includes('BLOCKED') ? 'BLOCKED' : statuses.every((s) => s === 'PASS') ? 'PASS' : 'INCONCLUSIVE';
  const reason = Object.entries(targets).filter(([, t]) => t.status !== 'PASS').map(([key, t]) => `${key} ${t.status}: ${t.reason}`).join('; ');
  console.log(JSON.stringify({ task: 'asset-jobs', status, targets, ...(reason ? { reason } : {}) }));
} else {
  const held = { ...(await kinds('unwrap')), ...(await kinds('bake')), ...(await kinds('engine')), ...(await kinds('asset-tools')) };
  const { glb, triangles } = boxGlb();
  await chain(held, glb);
  const readings = [];
  for (let k = 0; k < RUNS; k++) {
    const mark = idleMark();
    const load = loadavg()[0];
    const timings = await chain(held, glb);
    readings.push({ timings, idle: idleSince(mark), load: { start: load, end: loadavg()[0] } });
  }
  const targets = Object.fromEntries(LOCAL.map((kind) => [keyOf(kind), { runs: readings.map((r) => r.timings[kind]), idle: readings.map((r) => r.idle), loads: readings.map((r) => r.load) }]));
  console.log(JSON.stringify({ task: 'asset-jobs', fingerprint: fingerprint(), triangles, targets, outside: OUTSIDE.filter((k) => held[k]) }));
}
