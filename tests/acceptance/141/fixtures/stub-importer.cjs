'use strict';
const { appendFileSync, readFileSync } = require('node:fs');
const { dirname, resolve } = require('node:path');
const { createInterface } = require('node:readline');

const self = process.argv[1];
const plan = JSON.parse(readFileSync(`${self}.plan.json`, 'utf8'));
const log = (entry) => appendFileSync(`${self}.log`, `${JSON.stringify(entry)}\n`);
log({ op: 'start', argv: process.argv.slice(2) });

const DEFAULTS = {
  bake_fps: 15, trimming: true, remove_unchanging_tracks: true, root_scale: 1, apply_root_scale: false, bones_kept_as_nodes: false,
  name_suffixes: false, node_type_suffixes: false, generate_lods: true, key_optimization: true, key_compression: true,
};
const OWN_NAMES = {
  bake_fps: 'animation/fps', trimming: 'animation/trimming', remove_unchanging_tracks: 'animation/remove_unchanging',
  root_scale: 'nodes/root_scale', apply_root_scale: 'nodes/apply_root_scale', bones_kept_as_nodes: 'skins/bones_as_nodes',
  name_suffixes: 'nodes/name_suffixes', node_type_suffixes: 'nodes/node_type_suffixes', generate_lods: 'meshes/generate_lods',
  key_optimization: 'animation/optimizer', key_compression: 'animation/compression',
};
const PER_ANIMATION = ['key_optimization', 'key_compression'];
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function multiply(a, b) {
  const out = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return out;
}
function unit(q) {
  const length = Math.hypot(q[0], q[1], q[2], q[3]);
  return length > 0 ? q.map((v) => v / length) : [0, 0, 0, 1];
}
function trs(t, rotation, s) {
  const [x, y, z, w] = unit(rotation);
  return [
    (1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0,
    2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0,
    2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0,
    t[0], t[1], t[2], 1,
  ];
}
const uniform = (k) => [k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0, 0, 0, 0, 1];

function buffersOf(gltf, file) {
  return (gltf.buffers ?? []).map((buffer) => {
    const uri = buffer.uri ?? '';
    const data = uri.match(/^data:[^,]*;base64,(.*)$/s);
    return data ? Buffer.from(data[1], 'base64') : readFileSync(resolve(dirname(file), decodeURIComponent(uri)));
  });
}
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const COMPONENTS = {
  5120: [1, (b, o) => b.readInt8(o), (v) => Math.max(v / 127, -1)],
  5121: [1, (b, o) => b.readUInt8(o), (v) => v / 255],
  5122: [2, (b, o) => b.readInt16LE(o), (v) => Math.max(v / 32767, -1)],
  5123: [2, (b, o) => b.readUInt16LE(o), (v) => v / 65535],
  5125: [4, (b, o) => b.readUInt32LE(o), (v) => v],
  5126: [4, (b, o) => b.readFloatLE(o), (v) => v],
};
function rowsOf(gltf, buffers, index) {
  const accessor = gltf.accessors[index];
  const width = WIDTH[accessor.type];
  const [size, read, normalize] = COMPONENTS[accessor.componentType];
  const view = gltf.bufferViews[accessor.bufferView];
  const bytes = buffers[view.buffer];
  const stride = view.byteStride ?? width * size;
  const base = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const scale = accessor.normalized ? normalize : (v) => v;
  const rows = [];
  for (let r = 0; r < accessor.count; r++) rows.push(Array.from({ length: width }, (_, k) => scale(read(bytes, base + r * stride + k * size))));
  return rows;
}

function channelsOf(gltf, buffers, animation) {
  return (animation.channels ?? [])
    .filter((c) => ['translation', 'rotation', 'scale'].includes(c.target?.path) && Number.isInteger(c.target?.node))
    .map((c) => {
      const sampler = animation.samplers[c.sampler];
      const own = sampler.interpolation ?? 'LINEAR';
      return {
        node: c.target.node, path: c.target.path, own, interpolation: plan.interpolation ?? own,
        times: rowsOf(gltf, buffers, sampler.input).map((row) => row[0]), values: rowsOf(gltf, buffers, sampler.output),
      };
    });
}
function lerp(a, b, f) {
  return a.map((v, i) => v + (b[i] - v) * f);
}
function slerp(a, b, f) {
  const dot = a.reduce((sum, v, i) => sum + v * b[i], 0);
  const to = dot < 0 ? b.map((v) => -v) : b;
  if (Math.abs(dot) > 1 - 1e-12) return lerp(a, to, f);
  const theta = Math.acos(Math.min(1, Math.abs(dot)));
  const sin = Math.sin(theta);
  return a.map((v, i) => (v * Math.sin((1 - f) * theta) + to[i] * Math.sin(f * theta)) / sin);
}
function sample(c, t) {
  const n = c.times.length;
  const value = (k) => (c.own === 'CUBICSPLINE' ? c.values[3 * k + 1] : c.values[k]);
  if (t <= c.times[0]) return value(0);
  if (t >= c.times[n - 1]) return value(n - 1);
  let k = 0;
  while (c.times[k + 1] <= t) k++;
  const span = c.times[k + 1] - c.times[k];
  const s = (t - c.times[k]) / span;
  if (c.interpolation === 'STEP') return value(k);
  if (c.interpolation === 'CUBICSPLINE') {
    const v0 = value(k), out = c.values[3 * k + 2], v1 = value(k + 1), into = c.values[3 * (k + 1)];
    const s2 = s * s, s3 = s2 * s;
    const p = v0.map((_, i) => (2 * s3 - 3 * s2 + 1) * v0[i] + span * (s3 - 2 * s2 + s) * out[i] + (-2 * s3 + 3 * s2) * v1[i] + span * (s3 - s2) * into[i]);
    return c.path === 'rotation' ? unit(p) : p;
  }
  return c.path === 'rotation' ? slerp(value(k), value(k + 1), s) : lerp(value(k), value(k + 1), s);
}

function parentsOf(nodes) {
  const parents = new Map();
  nodes.forEach((node, i) => (node.children ?? []).forEach((child) => parents.set(child, i)));
  return parents;
}
function worldsOf(gltf, posed, root) {
  const nodes = gltf.nodes ?? [];
  const worlds = new Map();
  const walk = (i, parent) => {
    const node = nodes[i];
    const local = Array.isArray(node.matrix) ? node.matrix.slice()
      : trs(posed.get(`${i}/translation`) ?? node.translation ?? [0, 0, 0], posed.get(`${i}/rotation`) ?? node.rotation ?? [0, 0, 0, 1], posed.get(`${i}/scale`) ?? node.scale ?? [1, 1, 1]);
    const world = multiply(parent, local);
    worlds.set(i, world);
    for (const child of node.children ?? []) walk(child, world);
  };
  const parents = parentsOf(nodes);
  const scene = (gltf.scenes ?? [])[gltf.scene ?? 0];
  const roots = scene?.nodes ?? nodes.map((_, i) => i).filter((i) => !parents.has(i));
  for (const r of roots) walk(r, root);
  return worlds;
}
function worldsAt(gltf, channels, t, root) {
  const posed = new Map();
  for (const c of channels) posed.set(`${c.node}/${c.path}`, sample(c, t));
  return worldsOf(gltf, posed, root);
}

function keyTimes(length, fps, optimized) {
  const last = Math.floor(length * fps + 1e-9);
  const times = Array.from({ length: last + 1 }, (_, k) => k / fps);
  if (Math.abs(last / fps - length) > 1e-9) times.push(length);
  const kept = optimized ? times.filter((_, i) => i === 0 || i === times.length - 1 || i % 2 === 0) : times;
  const shift = plan.off_grid ?? 0;
  return kept.map((t, i) => (i === kept.length - 1 && t === length ? t : t + shift));
}
const quantized = (m) => m.map((v) => Math.round(v * 1000) / 1000);

const SHAPE_DEFAULTS = { box: { size: [1, 1, 1] }, sphere: { radius: 0.5 }, capsule: { radius: 0.5, height: 2 }, cylinder: { radius: 0.5, height: 2 } };
function shapeOf(gltf, index) {
  const shape = gltf.extensions?.OMI_physics_shape?.shapes?.[index];
  const own = shape?.[shape?.type] ?? {};
  const fallback = SHAPE_DEFAULTS[shape?.type] ?? {};
  if (shape?.type === 'box') return { kind: 'box', size: own.size ?? fallback.size };
  if (shape?.type === 'sphere') return { kind: 'sphere', radius: own.radius ?? fallback.radius };
  return { kind: shape?.type ?? 'unknown', radius: own.radius ?? own.radiusBottom ?? fallback.radius, height: own.height ?? fallback.height };
}
function physicsOf(gltf, parents) {
  const nodes = gltf.nodes ?? [];
  const bodyOf = (i) => nodes[i]?.extensions?.OMI_physics_body;
  const moving = (i) => i !== undefined && (Boolean(bodyOf(i)?.motion) || moving(parents.get(i)));
  const bodies = [], shapes = [];
  nodes.forEach((_, i) => {
    const body = bodyOf(i);
    if (!body) return;
    if (body.motion) bodies.push({ node: i, type: body.motion.type });
    else if (!moving(parents.get(i))) bodies.push({ node: i, type: body.trigger ? 'trigger' : 'static' });
    for (const part of ['collider', 'trigger']) if (Number.isInteger(body[part]?.shape)) shapes.push({ node: i, ...shapeOf(gltf, body[part].shape) });
  });
  return { bodies, shapes };
}

let scene = [];
function imported(request) {
  const gltf = JSON.parse(readFileSync(request.gltf, 'utf8'));
  const buffers = buffersOf(gltf, request.gltf);
  const applied = { ...DEFAULTS, ...(request.settings ?? {}), ...(plan.force ?? {}) };
  const nodes = gltf.nodes ?? [];
  const parents = parentsOf(nodes);
  const own = nodes.map((node, i) => ({ node: i, name: node.name ?? `node${i}`, parent: parents.has(i) ? parents.get(i) : null }));
  const listed = [...own, ...scene.map((n, k) => ({ node: own.length + k, name: `${n.name}2`, parent: n.parent === null ? null : n.parent + own.length }))];
  scene = listed;
  const root = applied.apply_root_scale ? uniform(applied.root_scale) : IDENTITY;
  const skins = (gltf.skins ?? []).map((skin) => ({ joints: skin.joints.slice() }));
  const joints = [...new Set(skins.flatMap((skin) => skin.joints))];
  const rest = worldsOf(gltf, new Map(), root);
  const finish = (m) => (applied.key_compression ? quantized(m) : m);
  const clips = (gltf.animations ?? []).map((animation, a) => {
    const channels = channelsOf(gltf, buffers, animation);
    const length = channels.length ? Math.max(...channels.map((c) => c.times[c.times.length - 1])) : 0;
    const times = keyTimes(length, applied.bake_fps, applied.key_optimization);
    const posed = times.map((t) => worldsAt(gltf, channels, t, root));
    return { name: animation.name ?? `animation${a}`, length, times, worlds: Object.fromEntries(joints.map((j) => [String(j), posed.map((w) => finish(w.get(j)))])) };
  });
  const globals = Object.fromEntries(Object.entries(applied).filter(([key]) => !PER_ANIMATION.includes(key)));
  const animations = Object.fromEntries(clips.map((clip) => [clip.name, { key_optimization: applied.key_optimization, key_compression: applied.key_compression }]));
  return {
    applied: { ...globals, animations },
    nodes: listed,
    meshes: nodes.flatMap((node, i) => (node.mesh === undefined ? [] : [i])),
    skins,
    bind: Object.fromEntries(joints.map((j) => [String(j), rest.get(j)])),
    clips,
    ...physicsOf(gltf, parents),
  };
}

function answer(request) {
  if (request.op === 'describe') {
    return { importer: { name: plan.name ?? 'stub importer', version: plan.version ?? '1.0' }, runner: { version: plan.runner ?? '1.0' }, options: [...Object.values(OWN_NAMES), ...(plan.extra_options ?? [])] };
  }
  if (request.op === 'reset') {
    if (!plan.ignores_reset) scene = [];
    return { reset: true };
  }
  if (request.op === 'import') return imported(request);
  return { error: `unknown op ${request.op}` };
}

createInterface({ input: process.stdin }).on('line', (line) => {
  if (!line.trim()) return;
  let reply;
  try {
    const request = JSON.parse(line);
    log(request);
    reply = answer(request);
  } catch (error) {
    reply = { error: String(error?.message ?? error) };
  }
  process.stdout.write(`${JSON.stringify(reply)}\n`);
});
