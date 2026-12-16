import { Refused, childPath, parentPath } from './specs.mjs';
import { Package, Stage } from './stage.mjs';
import { GltfBuilder } from './gltf.mjs';
import { primitiveGeometry } from './shapes.mjs';
import * as X from './xform.mjs';

const NODE_TYPES = new Set(['Xform', 'Scope', 'Mesh', 'SkelRoot', 'Skeleton', 'PointInstancer', 'Cube', 'Sphere', 'Cylinder', 'Cone']);
const GEOMETRY = new Set(['Mesh', 'Cube', 'Sphere', 'Cylinder', 'Cone']);
const UNHELD = ['clearcoat', 'clearcoatRoughness', 'ior', 'displacement', 'specularColor'];
const FACTORS = ['diffuseColor', 'emissiveColor', 'opacity', 'opacityThreshold', 'metallic', 'roughness', 'normal', 'occlusion', ...UNHELD];
const MAX_JOINTS = 256;
const MAX_INFLUENCES = 4;
const EARLIEST = -Infinity;

const clamp01 = (v) => Math.min(1, Math.max(0, Number(v)));
const clean = (v, one = 0) => (Math.abs(v - one) < 1e-12 ? one : v + 0);

function splitProperty(path) {
  const dot = path.indexOf('.', path.lastIndexOf('/'));
  return dot < 0 ? [path, ''] : [path.slice(0, dot), path.slice(dot + 1)];
}

function setTRS(node, m) {
  const { t, q, s } = X.decompose(m);
  const tt = t.map((v) => clean(v));
  const qq = q.map((v, i) => clean(v, i === 3 ? 1 : 0));
  const ss = s.map((v) => clean(v, 1));
  if (tt.some((v) => v !== 0)) node.translation = tt;
  if (qq[0] || qq[1] || qq[2] || qq[3] !== 1) node.rotation = qq;
  if (ss.some((v) => v !== 1)) node.scale = ss;
}

export function convertScene(bytes, params = {}, plant) {
  const pkg = new Package(bytes, plant === 'missing-layer-empty');
  const stage = new Stage(pkg, params.variants ?? {}, plant);
  return new Converter(pkg, stage, plant).run();
}

class Converter {
  constructor(pkg, stage, plant) {
    this.pkg = pkg;
    this.stage = stage;
    this.plant = plant;
    this.rate = plant === 'assumes-30' ? 30 : stage.rate;
    this.R = stage.upAxis === 'Z' ? X.axisRotation('X', -90) : [...X.IDENTITY4];
    this.C = X.multiply(X.scaling(stage.metersPerUnit), this.R);
    this.Cinv = X.invert(this.C);
    this.b = new GltfBuilder();
    this.json = this.b.json;
    this.report = {
      format: pkg.format, layers: [], meters_per_unit: stage.metersPerUnit, up_axis: stage.upAxis, time_codes_per_second: stage.rate,
      nodes: 0, meshes: 0, dropped: [], bindings: [], variants: [], clips: [], skins: [],
    };
    this.prims = new Map();
    this.jobs = [];
    this.meshCache = new Map();
    this.materials = new Map();
    this.colors = new Map();
    this.seen = new Set();
    this.skeletons = new Map();
    this.tracks = [];
  }

  run() {
    const roots = this.stage.rootPrims();
    for (const path of roots) this.visit(path, null, null);
    for (const job of this.jobs) this.attachMesh(job);
    this.animation(roots);
    this.report.layers = [...this.pkg.read];
    this.report.nodes = this.json.nodes.length;
    this.report.meshes = this.json.meshes.length;
    return { glb: this.b.glb(), report: this.report };
  }

  prim(path) {
    let p = this.prims.get(path);
    if (!p) { p = this.stage.prim(path); this.prims.set(path, p); }
    return p;
  }

  value(prim, name) {
    return X.valueAt(this.stage.attribute(prim, name), EARLIEST, /^(orient|orientations|rotations)$/.test(name));
  }

  conv(m) {
    return X.multiply(this.C, X.multiply(m, this.Cinv));
  }

  visit(path, parent, ctx) {
    const prim = this.prim(path);
    if (!prim.defined || !prim.active) return;
    for (const row of this.stage.variantsOf(prim)) this.once(`variant\u0000${row.prim}\u0000${row.set}`, () => this.report.variants.push(row));
    const type = prim.typeName;
    if (!NODE_TYPES.has(type)) {
      if (type === '') for (const c of prim.children) this.visit(childPath(path, c), parent, ctx);
      return;
    }
    const node = this.addNode(prim, parent, prim.name, { path });
    const inner = prim.instance ? { key: prim.protoKey, root: path } : ctx;
    if (GEOMETRY.has(type)) this.jobs.push({ node, prim, ctx });
    if (type === 'Skeleton') this.addSkeleton(prim, node);
    const hidden = type === 'PointInstancer' ? this.addInstances(prim, node) : [];
    for (const c of prim.children) {
      const cp = childPath(path, c);
      if (hidden.some((p) => p === cp || p.startsWith(`${cp}/`))) continue;
      this.visit(cp, node, inner);
    }
  }

  addNode(prim, parent, name, extras, extra) {
    const node = { name, extras };
    if (prim.typeName !== 'Scope') {
      const { ops } = X.xformOps(this.stage, prim);
      const times = X.sampleTimes(ops.map((o) => o.attr));
      let local = X.opsMatrix(ops, times.length ? times[0] : 0);
      if (extra) local = X.multiply(extra, local);
      setTRS(node, this.conv(local));
      if (times.length && !extra) this.tracks.push({ node: this.json.nodes.length, times, matrices: times.map((t) => this.conv(X.opsMatrix(ops, t))) });
    } else if (extra) setTRS(node, this.conv(extra));
    const index = this.json.nodes.push(node) - 1;
    if (parent === null) this.json.scenes[0].nodes.push(index);
    else (this.json.nodes[parent].children ??= []).push(index);
    return index;
  }

  addInstances(prim, node) {
    const protos = this.stage.targets(prim, 'prototypes');
    const indices = this.value(prim, 'protoIndices') ?? [];
    const positions = this.value(prim, 'positions') ?? [];
    const orientations = this.value(prim, 'orientations') ?? [];
    const scales = this.value(prim, 'scales') ?? [];
    indices.forEach((k, i) => {
      const proto = protos[k];
      if (!proto) return;
      const protoPrim = this.prim(proto);
      if (!protoPrim.defined) return;
      const placed = X.fromTRS(positions[i] ?? [0, 0, 0], orientations[i] ?? [0, 0, 0, 1], scales[i] ?? [1, 1, 1]);
      const inst = this.addNode(protoPrim, node, `${prim.name}_${i}`, { path: proto, instance: i }, placed);
      const ctx = { key: `instancer:${prim.path}:${proto}`, root: proto };
      if (GEOMETRY.has(protoPrim.typeName)) this.jobs.push({ node: inst, prim: protoPrim, ctx: { ...ctx, root: parentPath(proto) } });
      for (const c of protoPrim.children) this.visit(childPath(proto, c), inst, ctx);
    });
    return protos;
  }

  addSkeleton(prim, node) {
    const joints = this.value(prim, 'joints') ?? [];
    if (joints.length > MAX_JOINTS) throw new Refused('skin_joints', `the skeleton ${prim.path} has ${joints.length} joints, past the ${MAX_JOINTS} skinned playback holds`);
    const bind = this.value(prim, 'bindTransforms') ?? joints.map(() => [...X.IDENTITY4]);
    const at = new Map(joints.map((j, i) => [j, i]));
    const parentOf = joints.map((j) => (j.includes('/') ? at.get(j.slice(0, j.lastIndexOf('/'))) ?? -1 : -1));
    const rest = this.value(prim, 'restTransforms') ?? joints.map((j, i) => (parentOf[i] < 0 ? bind[i] : X.multiply(X.invert(bind[parentOf[i]]), bind[i])));
    const nodes = [];
    joints.forEach((j, i) => {
      const joint = { name: j.slice(j.lastIndexOf('/') + 1), extras: { path: prim.path, joint: j } };
      setTRS(joint, this.conv(rest[i]));
      const index = this.json.nodes.push(joint) - 1;
      const parent = parentOf[i] < 0 ? node : nodes[parentOf[i]];
      (this.json.nodes[parent].children ??= []).push(index);
      nodes.push(index);
    });
    this.skeletons.set(prim.path, { prim, node, nodes, joints, bind, skin: undefined });
    const animPath = this.inherited(prim.path, 'skel:animationSource');
    if (!animPath) return;
    const anim = this.prim(animPath);
    const names = this.value(anim, 'joints') ?? [];
    const attrs = ['translations', 'rotations', 'scales'].map((n) => this.stage.attribute(anim, n));
    const times = X.sampleTimes(attrs);
    if (!times.length) return;
    names.forEach((name, k) => {
      const j = at.get(name);
      if (j === undefined) return;
      const local = (t) => {
        const tr = X.valueAt(attrs[0], t)?.[k] ?? X.decompose(rest[j]).t;
        const ro = X.valueAt(attrs[1], t, true)?.[k] ?? X.decompose(rest[j]).q;
        const sc = X.valueAt(attrs[2], t)?.[k] ?? X.decompose(rest[j]).s;
        return this.conv(X.fromTRS(tr, ro, sc));
      };
      this.tracks.push({ node: nodes[j], times, matrices: times.map(local) });
    });
  }

  inherited(path, rel) {
    for (let p = path; p !== '/'; p = parentPath(p)) {
      const targets = this.stage.targets(this.prim(p), rel);
      if (targets.length) return targets[0];
    }
    return undefined;
  }

  binding(path, ctx) {
    let held;
    for (let p = path; p !== '/'; p = parentPath(p)) {
      const prim = this.prim(p);
      for (const rel of ['material:binding:preview', 'material:binding']) {
        const targets = this.stage.targets(prim, rel);
        if (!targets.length) continue;
        const strength = this.stage.propertyMeta(prim, rel, 'bindMaterialAs') ?? 'weakerThanDescendants';
        if (!held || (strength === 'strongerThanDescendants' && this.plant !== 'nearest-binding')) held = { material: targets[0], from: p, strength };
        break;
      }
    }
    if (!held) return undefined;
    const target = this.prim(held.material);
    if (!target.defined || target.typeName !== 'Material') return undefined;
    this.once(`binding\u0000${path}`, () => this.report.bindings.push({ prim: path, ...held }));
    const inside = ctx && held.material.startsWith(`${ctx.root}/`);
    return this.material(held.material, inside ? `${ctx.key}|${held.material.slice(ctx.root.length)}` : held.material);
  }

  once(key, then) {
    if (this.seen.has(key)) return;
    this.seen.add(key);
    then();
  }

  drop(prim, what, why) {
    this.once(`dropped\u0000${prim}\u0000${what}`, () => this.report.dropped.push({ prim, what, why }));
  }

  input(prim, name, depth = 0) {
    const source = this.stage.targets(prim, name, 'connectionPaths')[0];
    if (source && depth < 16) {
      const [p, attr] = splitProperty(source);
      const from = this.prim(p);
      if (from.typeName === 'Shader') return { texture: this.value(from, 'info:id') ?? 'Shader' };
      return this.input(from, attr, depth + 1);
    }
    const attr = this.stage.attribute(prim, name);
    if (attr && (attr.value !== undefined || attr.samples)) return { value: this.value(prim, name) };
    return undefined;
  }

  material(path, key) {
    if (this.materials.has(key)) return this.materials.get(key);
    const prim = this.prim(path);
    const m = { name: prim.name, extras: { path }, pbrMetallicRoughness: { baseColorFactor: [0.18, 0.18, 0.18, 1], metallicFactor: 0, roughnessFactor: 0.5 } };
    let shader;
    let source = this.stage.targets(prim, 'outputs:surface', 'connectionPaths')[0];
    for (let hops = 0; source && hops < 16; hops++) {
      const [p, attr] = splitProperty(source);
      shader = this.prim(p);
      if (shader.typeName === 'Shader') break;
      source = this.stage.targets(shader, attr, 'connectionPaths')[0];
    }
    const id = shader ? this.value(shader, 'info:id') : undefined;
    if (id !== 'UsdPreviewSurface') this.drop(path, id ?? 'outputs:surface', 'its surface is no UsdPreviewSurface, the one shader read into glTF\'s core model');
    else {
      const read = {};
      for (const n of FACTORS) {
        const got = this.input(shader, `inputs:${n}`);
        if (got?.texture) this.drop(path, `inputs:${n}`, `it reads the texture ${got.texture}, which this import doesn't carry`);
        else if (got) read[n] = got.value;
      }
      for (const n of UNHELD) if (this.stage.opinions(shader, `inputs:${n}`).length) this.drop(path, `inputs:${n}`, `glTF's core model has no ${n}`);
      const specular = this.input(shader, 'inputs:useSpecularWorkflow')?.value === 1;
      if (specular) this.drop(path, 'inputs:useSpecularWorkflow', 'glTF\'s core model is metallic-roughness, with no specular workflow');
      const pbr = m.pbrMetallicRoughness;
      const opacity = read.opacity ?? 1;
      if (read.diffuseColor) pbr.baseColorFactor = [...read.diffuseColor.map(clamp01), clamp01(opacity)];
      else pbr.baseColorFactor[3] = clamp01(opacity);
      pbr.metallicFactor = specular ? 0 : clamp01(read.metallic ?? 0);
      pbr.roughnessFactor = clamp01(read.roughness ?? 0.5);
      if (read.emissiveColor?.some((v) => v > 0)) m.emissiveFactor = read.emissiveColor.map(clamp01);
      if ((read.opacityThreshold ?? 0) > 0) { m.alphaMode = 'MASK'; m.alphaCutoff = read.opacityThreshold; } else if (opacity < 1) m.alphaMode = 'BLEND';
    }
    const index = this.json.materials.push(m) - 1;
    this.materials.set(key, index);
    return index;
  }

  colorMaterial(color, opacity) {
    const key = JSON.stringify([color, opacity]);
    if (this.colors.has(key)) return this.colors.get(key);
    const index = this.json.materials.push({ name: 'displayColor', pbrMetallicRoughness: { baseColorFactor: [...color.map(clamp01), clamp01(opacity)], metallicFactor: 0, roughnessFactor: 0.5 }, ...(opacity < 1 ? { alphaMode: 'BLEND' } : {}) }) - 1;
    this.colors.set(key, index);
    return index;
  }

  primvar(prim, name) {
    const values = this.value(prim, name);
    if (values === undefined) return undefined;
    const indices = this.value(prim, `${name}:indices`);
    const interpolation = this.stage.propertyMeta(prim, name, 'interpolation') ?? 'constant';
    const elementSize = this.stage.propertyMeta(prim, name, 'elementSize') ?? 1;
    return { values: indices ? indices.map((i) => values[i]) : values, interpolation, elementSize };
  }

  geometry(prim) {
    if (prim.typeName !== 'Mesh') return primitiveGeometry(prim.typeName, (n) => this.value(prim, n));
    const normals = this.primvar(prim, 'primvars:normals') ?? (this.value(prim, 'normals') && { values: this.value(prim, 'normals'), interpolation: this.stage.propertyMeta(prim, 'normals', 'interpolation') ?? 'vertex' });
    return {
      points: this.value(prim, 'points') ?? [],
      counts: this.value(prim, 'faceVertexCounts') ?? [],
      indices: this.value(prim, 'faceVertexIndices') ?? [],
      leftHanded: this.value(prim, 'orientation') === 'leftHanded',
      normals,
    };
  }

  groups(prim, ctx) {
    const subsets = prim.children.map((c) => this.prim(childPath(prim.path, c)))
      .filter((s) => s.defined && s.typeName === 'GeomSubset' && (this.value(s, 'familyName') ?? '') === 'materialBind' && (this.value(s, 'elementType') ?? 'face') === 'face');
    const taken = new Set();
    const groups = subsets.map((s) => {
      const faces = new Set(this.value(s, 'indices') ?? []);
      for (const f of faces) taken.add(f);
      return { faces, material: this.binding(s.path, ctx) };
    });
    let material = this.binding(prim.path, ctx);
    const color = material === undefined ? this.primvar(prim, 'primvars:displayColor') : undefined;
    let colors;
    if (color && (color.interpolation === 'constant' || color.values.length === 1)) {
      const opacity = this.value(prim, 'primvars:displayOpacity')?.[0] ?? 1;
      material = this.colorMaterial(color.values[0], opacity);
    } else if (color) colors = color;
    groups.unshift({ faces: null, taken, material, colors });
    return groups.filter((g) => g.faces === null || g.faces.size);
  }

  skeletonOf(prim) {
    if (prim.typeName !== 'Mesh' || this.value(prim, 'primvars:skel:jointIndices') === undefined) return undefined;
    const path = this.inherited(prim.path, 'skel:skeleton');
    return path ? this.skeletons.get(path) : undefined;
  }

  attachMesh({ node, prim, ctx }) {
    const groups = this.groups(prim, ctx);
    const skel = this.skeletonOf(prim);
    const shape = JSON.stringify(groups.map((g) => [g.material ?? null, g.faces ? [...g.faces] : null]));
    const shared = ctx && this.plant !== 'copies-mesh-per-instance';
    const key = shared ? `${ctx.key}|${prim.path.slice(ctx.root.length)}|${shape}|${skel?.prim.path ?? ''}` : `node:${node}`;
    let mesh = this.meshCache.get(key);
    if (mesh === undefined) {
      mesh = this.buildMesh(prim, groups, skel);
      this.meshCache.set(key, mesh);
    }
    if (mesh === null) return;
    this.json.nodes[node].mesh = mesh;
    if (skel) this.json.nodes[node].skin = this.skin(skel);
  }

  skin(skel) {
    if (skel.skin !== undefined) return skel.skin;
    const ibm = skel.bind.flatMap((b) => this.conv(X.invert(b)));
    this.json.skins ??= [];
    skel.skin = this.json.skins.push({ name: skel.prim.name, joints: skel.nodes, skeleton: skel.node, inverseBindMatrices: this.b.floats(ibm, 'MAT4') }) - 1;
    this.report.skins.push({ prim: skel.prim.path, joints: skel.joints });
    return skel.skin;
  }

  influences(prim, skel) {
    const indices = this.primvar(prim, 'primvars:skel:jointIndices');
    const weights = this.primvar(prim, 'primvars:skel:jointWeights');
    const n = indices.elementSize;
    if (n > MAX_INFLUENCES) throw new Refused('skin_influences', `the mesh ${prim.path} has ${n} joint influences a vertex, past the ${MAX_INFLUENCES} skinned playback holds`);
    const local = this.value(prim, 'skel:joints');
    const map = local ? local.map((j) => skel.joints.indexOf(j)) : undefined;
    return (point) => {
      const base = indices.interpolation === 'constant' ? 0 : point * n;
      const js = [0, 0, 0, 0];
      const ws = [0, 0, 0, 0];
      for (let k = 0; k < n; k++) {
        const j = indices.values[base + k] ?? 0;
        js[k] = map ? Math.max(0, map[j] ?? 0) : j;
        ws[k] = weights?.values[base + k] ?? (k === 0 ? 1 : 0);
      }
      const sum = ws.reduce((a, b) => a + b, 0);
      if (sum <= 0) return { js: [0, 0, 0, 0], ws: [1, 0, 0, 0] };
      for (let k = 0; k < 4; k++) { ws[k] /= sum; if (!ws[k]) js[k] = 0; }
      return { js, ws };
    };
  }

  buildMesh(prim, groups, skel) {
    const g = this.geometry(prim);
    const bindXf = skel ? this.value(prim, 'primvars:skel:geomBindTransform') ?? [...X.IDENTITY4] : [...X.IDENTITY4];
    const toMesh = X.multiply(this.C, bindXf);
    const toNormal = X.multiply(this.R, X.normalTransform(bindXf));
    const points = g.points.map((p) => X.transformPoint(toMesh, p));
    const weigh = skel ? this.influences(prim, skel) : undefined;
    const faceOffsets = [];
    let at = 0;
    for (const c of g.counts) { faceOffsets.push(at); at += c; }
    if (at > g.indices.length) throw new Refused('mesh_indices', `the mesh ${prim.path} counts ${at} face corners where faceVertexIndices holds ${g.indices.length}`);
    const pick = (attr, f, corner, point) => {
      if (!attr) return undefined;
      const i = attr.interpolation === 'faceVarying' ? corner : attr.interpolation === 'uniform' ? f : attr.interpolation === 'constant' ? 0 : point;
      return attr.values[i] ?? attr.values[0];
    };
    const primitives = [];
    for (const group of groups) {
      const pos = [];
      const nor = [];
      const col = [];
      const jnt = [];
      const wgt = [];
      g.counts.forEach((count, f) => {
        if (group.faces ? !group.faces.has(f) : group.taken.has(f)) return;
        const o = faceOffsets[f];
        for (let k = 1; k + 1 < count; k++) {
          const corners = g.leftHanded ? [o, o + k + 1, o + k] : [o, o + k, o + k + 1];
          const tri = corners.map((c) => {
            const point = g.indices[c];
            if (point === undefined || point >= points.length || point < 0) throw new Refused('mesh_indices', `the mesh ${prim.path} names point ${point} of ${points.length}`);
            return { c, point };
          });
          const ps = tri.map(({ point }) => points[point]);
          const flat = faceNormal(ps);
          for (const { c, point } of tri) {
            pos.push(...points[point]);
            const n = pick(g.normals, f, c, point);
            nor.push(...(n ? unit(X.transformDirection(toNormal, n), flat) : flat));
            if (group.colors) col.push(...(pick(group.colors, f, c, point) ?? [1, 1, 1]).map(clamp01));
            if (weigh) { const { js, ws } = weigh(point); jnt.push(...js); wgt.push(...ws); }
          }
        }
      });
      if (!pos.length) continue;
      const attributes = { POSITION: this.b.floats(pos, 'VEC3', { vertex: true, bounds: true }), NORMAL: this.b.floats(nor, 'VEC3', { vertex: true }) };
      if (col.length) attributes.COLOR_0 = this.b.floats(col, 'VEC3', { vertex: true });
      if (weigh) { attributes.JOINTS_0 = this.b.joints(jnt); attributes.WEIGHTS_0 = this.b.floats(wgt, 'VEC4', { vertex: true }); }
      primitives.push({ attributes, mode: 4, ...(group.material !== undefined ? { material: group.material } : {}) });
    }
    if (!primitives.length) return null;
    return this.json.meshes.push({ name: prim.name, primitives, extras: { path: prim.path } }) - 1;
  }

  animation(roots) {
    if (this.plant === 'drops-animation' || !this.tracks.length) return;
    const name = (this.stage.defaultPrim ?? roots[0] ?? '/clip').replace(/^\//, '');
    const keys = [...new Set(this.tracks.flatMap((t) => t.times))].sort((a, b) => a - b).map((t) => t / this.rate);
    const start = keys[0];
    const channels = [];
    const samplers = [];
    for (const track of this.tracks) {
      const input = this.b.floats(track.times.map((t) => t / this.rate - start), 'SCALAR', { bounds: true });
      const parts = track.matrices.map((m) => X.decompose(m));
      for (let i = 1; i < parts.length; i++) {
        const a = parts[i - 1].q;
        const b = parts[i].q;
        if (a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0) parts[i].q = b.map((v) => -v);
      }
      for (const [path, type, of] of [['translation', 'VEC3', (p) => p.t], ['rotation', 'VEC4', (p) => p.q], ['scale', 'VEC3', (p) => p.s]]) {
        const output = this.b.floats(parts.flatMap(of), type);
        channels.push({ sampler: samplers.push({ input, output, interpolation: 'LINEAR' }) - 1, target: { node: track.node, path } });
      }
    }
    this.json.animations = [{ name, channels, samplers, extras: { start } }];
    this.report.clips.push({ name, keys, start, end: keys[keys.length - 1] });
  }
}

function faceNormal([a, b, c]) {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  return unit([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], [0, 1, 0]);
}

function unit(v, fallback) {
  const n = Math.hypot(v[0], v[1], v[2]);
  return n > 1e-20 ? v.map((x) => x / n) : fallback;
}
