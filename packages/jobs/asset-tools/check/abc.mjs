const DATA_BIT = 0x8000000000000000n;
const POD_BYTES = [1, 1, 1, 2, 2, 4, 4, 8, 8, 2, 4, 8, 0, 0];
const ACYCLIC = Number.MAX_VALUE / 32;
const DROPPED = {
  AbcGeom_SubD_v1: 'a subdivision surface, which a mesh sequence doesn\'t hold',
  AbcGeom_Curve_v2: 'curves, which a mesh sequence can\'t hold',
  AbcGeom_Points_v1: 'points, which a mesh sequence can\'t hold',
  AbcGeom_Camera_v1: 'a camera, which a mesh sequence can\'t hold',
  AbcGeom_NuPatch_v2: 'a NURBS patch, which a mesh sequence can\'t hold',
};
const POLYMESH = 'AbcGeom_PolyMesh_v1';
const POSITIONS_AND_INDICES = ['P', '.faceIndices', '.faceCounts'];
const PARAMS = ['.arbGeomParams', '.userProperties'];
const XFORM = 'AbcGeom_Xform_v3';
const TOLERANCE = 1e-5;

function u64(b, at) {
  if (at + 8 > b.length) throw Error(`it ends at byte ${b.length}, inside a field at byte ${at}`);
  return b.readBigUInt64LE(at);
}

function group(b, at) {
  if (at === 0) return [];
  const n = Number(u64(b, at));
  if (at + 8 + n * 8 > b.length) throw Error(`a group at byte ${at} lists ${n} children past the file's end`);
  return Array.from({ length: n }, (_, i) => {
    const v = u64(b, at + 8 + i * 8);
    return { data: (v & DATA_BIT) !== 0n, at: Number(v & ~DATA_BIT) };
  });
}

function data(b, child) {
  if (!child?.data) throw Error('a group stands where the layout puts data');
  if (child.at === 0) return Buffer.alloc(0);
  const size = Number(u64(b, child.at));
  if (child.at + 8 + size > b.length) throw Error(`data at byte ${child.at} runs past the file's end`);
  return b.subarray(child.at + 8, child.at + 8 + size);
}

function metadata(text) {
  return Object.fromEntries(text.split(';').filter(Boolean).map((kv) => { const at = kv.indexOf('='); return [kv.slice(0, at), kv.slice(at + 1)]; }));
}

function timeSamplings(bytes) {
  const out = [];
  for (let at = 0; at < bytes.length;) {
    at += 4;
    const perCycle = bytes.readDoubleLE(at);
    const n = bytes.readUInt32LE(at + 8);
    at += 12;
    const times = Array.from({ length: n }, (_, i) => bytes.readDoubleLE(at + i * 8));
    at += n * 8;
    out.push({ perCycle, times });
  }
  return out;
}

function sampleTime(sampling, i) {
  const { perCycle, times } = sampling;
  if (perCycle >= ACYCLIC) return times[i];
  return times[i % times.length] + Math.floor(i / times.length) * perCycle;
}

function propertyHeaders(bytes, indexed) {
  const out = [];
  for (let at = 0; at < bytes.length;) {
    const info = bytes.readUInt32LE(at);
    at += 4;
    const hint = (info >> 2) & 3;
    const word = () => { const v = hint === 0 ? bytes[at] : hint === 1 ? bytes.readUInt16LE(at) : bytes.readUInt32LE(at); at += [1, 2, 4][hint]; return v; };
    const type = info & 3;
    const h = { type: type === 0 ? 'compound' : type === 1 ? 'scalar' : 'array', samples: 0, first: 0, last: 0, sampling: 0, pod: (info >> 4) & 0xf, extent: (info >> 16) & 0xff };
    if (type !== 0) {
      h.samples = word();
      if (info & 0x200) { h.first = word(); h.last = word(); } else if (info & 0x800) { h.first = 0; h.last = 0; } else { h.first = 1; h.last = h.samples - 1; }
      if (info & 0x100) h.sampling = word();
    }
    const nameSize = word();
    h.name = bytes.toString('utf8', at, at + nameSize);
    at += nameSize;
    const index = (info >>> 24) & 0xff;
    if (index === 0xff) { const size = word(); h.meta = metadata(bytes.toString('utf8', at, at + size)); at += size; } else h.meta = indexed[index] ?? {};
    out.push(h);
  }
  return out;
}

function objectHeaders(bytes, indexed) {
  const out = [];
  const end = bytes.length - 32;
  for (let at = 0; at < end;) {
    const size = bytes.readUInt32LE(at);
    const name = bytes.toString('utf8', at + 4, at + 4 + size);
    at += 4 + size;
    const index = bytes[at];
    at += 1;
    let meta = indexed[index] ?? {};
    if (index === 0xff) { const n = bytes.readUInt32LE(at); meta = metadata(bytes.toString('utf8', at + 4, at + 4 + n)); at += 4 + n; }
    out.push({ name, meta });
  }
  return out;
}

class Archive {
  constructor(bytes) {
    const b = Buffer.from(bytes);
    if (b.length < 16 || b.toString('latin1', 0, 5) !== 'Ogawa') throw Error('it isn\'t an Alembic file in the Ogawa layout');
    this.b = b;
    const root = group(b, Number(u64(b, 8)));
    if (root.length < 6) throw Error(`its root group holds ${root.length} children, where an Alembic archive holds 6`);
    this.samplings = timeSamplings(data(b, root[4]));
    const indexed = [{}];
    const table = data(b, root[5]);
    for (let at = 0; at < table.length;) { const n = table[at]; indexed.push(metadata(table.toString('utf8', at + 1, at + 1 + n))); at += 1 + n; }
    this.indexed = indexed;
    this.top = this.object(root[2], '', {}, null);
  }

  object(child, path, meta, parent) {
    const kids = group(this.b, child.at);
    const last = kids.at(-1);
    const headers = last?.data ? objectHeaders(data(this.b, last), this.indexed) : [];
    const node = { path: path || '/', meta, parent, props: kids[0] && !kids[0].data ? this.compound(kids[0]) : {}, children: [] };
    node.children = headers.map((h, i) => this.object(kids[i + 1], `${path}/${h.name}`, h.meta, node));
    return node;
  }

  compound(child) {
    const kids = group(this.b, child.at);
    const last = kids.at(-1);
    if (!last?.data) return {};
    const headers = propertyHeaders(data(this.b, last), this.indexed);
    return Object.fromEntries(headers.map((h, i) => [h.name, h.type === 'compound' ? { ...h, props: this.compound(kids[i]) } : { ...h, at: kids[i] }]));
  }

  stored(prop, i) {
    if (prop.first === 0 && prop.last === 0) return 0;
    if (i < prop.first) return 0;
    if (i > prop.last) return prop.last - prop.first + 1;
    return i - prop.first + 1;
  }

  values(prop, i) {
    const kids = group(this.b, prop.at.at);
    const s = this.stored(prop, i);
    const raw = data(this.b, prop.type === 'array' ? kids[s * 2] : kids[s]);
    const body = raw.length < 16 ? Buffer.alloc(0) : raw.subarray(16);
    const width = POD_BYTES[prop.pod];
    const n = width ? Math.floor(body.length / width) : 0;
    const read = [
      (k) => body[k], (k) => body[k], (k) => body.readInt8(k), (k) => body.readUInt16LE(k * 2), (k) => body.readInt16LE(k * 2),
      (k) => body.readUInt32LE(k * 4), (k) => body.readInt32LE(k * 4), (k) => Number(body.readBigUInt64LE(k * 8)), (k) => Number(body.readBigInt64LE(k * 8)),
      () => NaN, (k) => body.readFloatLE(k * 4), (k) => body.readDoubleLE(k * 8),
    ][prop.pod];
    if (!read) throw Error(`the property ${prop.name} holds strings, where numbers were expected`);
    return Array.from({ length: n }, (_, k) => read(k));
  }

  time(prop, i) {
    const sampling = this.samplings[prop.sampling];
    if (!sampling) throw Error(`the property ${prop.name} names time sampling ${prop.sampling}, which the archive doesn't hold`);
    return sampleTime(sampling, i);
  }
}

function flatten(node) {
  return [node, ...node.children.flatMap(flatten)];
}

function multiply(a, b) {
  const out = new Array(16).fill(0);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) for (let k = 0; k < 4; k++) out[r * 4 + c] += a[r * 4 + k] * b[k * 4 + c];
  return out;
}

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function rotation(axis, degrees) {
  const len = Math.hypot(...axis) || 1;
  const [x, y, z] = axis.map((v) => v / len);
  const a = (degrees * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const t = 1 - c;
  return [
    c + x * x * t, y * x * t + z * s, z * x * t - y * s, 0,
    x * y * t - z * s, c + y * y * t, z * y * t + x * s, 0,
    x * z * t + y * s, y * z * t - x * s, c + z * z * t, 0,
    0, 0, 0, 1,
  ];
}

function opMatrix(type, v) {
  if (type === 0) return [v[0], 0, 0, 0, 0, v[1], 0, 0, 0, 0, v[2], 0, 0, 0, 0, 1];
  if (type === 1) return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, v[0], v[1], v[2], 1];
  if (type === 2) return rotation([v[0], v[1], v[2]], v[3]);
  if (type === 3) return v.slice(0, 16);
  if (type >= 4 && type <= 6) return rotation([type === 4 ? 1 : 0, type === 5 ? 1 : 0, type === 6 ? 1 : 0], v[0]);
  throw Error(`an xform op of type ${type}, which Alembic doesn't define`);
}

const CHANNELS = [3, 3, 4, 16, 1, 1, 1];

function nearest(archive, prop, t) {
  let best = 0;
  for (let i = 1; i < prop.samples; i++) if (Math.abs(archive.time(prop, i) - t) <= Math.abs(archive.time(prop, best) - t)) best = i;
  return best;
}

function xformAt(archive, node, t) {
  const x = node.props['.xform']?.props ?? {};
  const vals = x['.vals'];
  const ops = x['.ops'];
  if (!vals || !ops) return { matrix: IDENTITY, inherits: true };
  const i = nearest(archive, vals, t);
  const codes = archive.values(ops, Math.min(i, ops.samples - 1));
  const v = archive.values(vals, i);
  const inherits = x['.inherits'] ? archive.values(x['.inherits'], Math.min(i, x['.inherits'].samples - 1))[0] !== 0 : true;
  let matrix = IDENTITY;
  let at = 0;
  for (const code of codes) {
    const type = code >> 4;
    matrix = multiply(opMatrix(type, v.slice(at, at + CHANNELS[type])), matrix);
    at += CHANNELS[type];
  }
  return { matrix, inherits };
}

function worldAt(archive, node, t) {
  let world = IDENTITY;
  for (let at = node.parent; at; at = at.parent) {
    if (at.meta.schema !== XFORM) continue;
    const { matrix, inherits } = xformAt(archive, at, t);
    world = multiply(world, matrix);
    if (!inherits) break;
  }
  return world;
}

function meshOf(archive, node) {
  const geom = node.props['.geom']?.props ?? {};
  const p = geom.P;
  const counts = geom['.faceCounts'];
  const corners = geom['.faceIndices'];
  if (!p || !counts || !corners) throw Error(`the mesh ${node.path} lacks P, .faceIndices or .faceCounts`);
  const times = Array.from({ length: p.samples }, (_, i) => archive.time(p, i));
  return { path: node.path, node, p, counts, corners, uv: geom.uv, times };
}

export function readAlembic(bytes) {
  const archive = new Archive(bytes);
  const objects = flatten(archive.top).slice(1);
  return { archive, objects, meshes: objects.filter((o) => o.meta.schema === POLYMESH).map((o) => meshOf(archive, o)) };
}

function arrays(props) {
  return Object.values(props).flatMap((p) => {
    if (PARAMS.includes(p.name)) return arrays(p.props ?? {});
    if (POSITIONS_AND_INDICES.includes(p.name)) return [];
    return p.type === 'array' || p.props?.['.vals'] ? [p.name] : [];
  });
}

export function alembicEntries(bytes) {
  const { objects } = readAlembic(bytes);
  return objects.flatMap((o) => {
    if (DROPPED[o.meta.schema]) return [{ kind: 'object', path: o.path, why: DROPPED[o.meta.schema] }];
    if (o.meta.schema !== POLYMESH) return [];
    return [{ kind: 'object', path: o.path }, ...arrays(o.props['.geom']?.props ?? {}).map((name) => ({ kind: 'attribute', path: `${o.path}/${name}` }))];
  });
}

const shown = (v) => String(Number(v.toPrecision(6)));

function refusals(archive, mesh) {
  const found = [];
  const { times } = mesh;
  for (let i = 2; i < times.length; i++) {
    const step = times[1] - times[0];
    if (Math.abs(times[i] - times[i - 1] - step) > 1e-9 * Math.max(1, Math.abs(step)) + 1e-12) {
      found.push(`the source's Alembic mesh ${mesh.path}'s sample times aren't evenly spaced: sample ${i} (at ${shown(times[i])} s, ${shown(times[i] - times[i - 1])} s after the one before it, where its first samples are ${shown(step)} s apart); a mesh sequence plays at one frame rate, so the convert refuses it`);
      break;
    }
  }
  const vertices = archive.values(mesh.p, 0).length / 3;
  const first = faceList(archive, mesh, 0);
  for (let i = 1; i < times.length; i++) {
    const v = archive.values(mesh.p, i).length / 3;
    const faces = faceList(archive, mesh, i);
    const changed = faces.findIndex((c, f) => String(c) !== String(first[f]));
    let what;
    if (v !== vertices) what = `vertex count changes from ${vertices} to ${v}`;
    else if (faces.length !== first.length) what = `face count changes from ${first.length} to ${faces.length}`;
    else if (changed >= 0) what = `face ${changed} changes from corners (${first[changed]}) to (${faces[changed]})`;
    else continue;
    found.push(`the source's Alembic mesh ${mesh.path}'s ${what} at sample ${i} (at ${shown(times[i])} s); a mesh sequence holds one topology, so the convert refuses it`);
    break;
  }
  return found;
}

function faceList(archive, mesh, i) {
  const counts = archive.values(mesh.counts, i);
  const corners = archive.values(mesh.corners, i);
  const out = [];
  for (let f = 0, at = 0; f < counts.length; at += counts[f], f++) out.push(corners.slice(at, at + counts[f]));
  return out;
}

const INDEX_READ = { 5121: [1, (b, at) => b.readUInt8(at)], 5123: [2, (b, at) => b.readUInt16LE(at)], 5125: [4, (b, at) => b.readUInt32LE(at)] };

function accessorIndices(json, bin, index) {
  const a = json.accessors?.[index];
  const view = a && json.bufferViews?.[a.bufferView];
  const read = a && INDEX_READ[a.componentType];
  if (!view || !bin || !read) return undefined;
  const at = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const stride = view.byteStride ?? read[0];
  if (at + a.count * stride > bin.length) return undefined;
  return Array.from({ length: a.count }, (_, i) => read[1](bin, at + i * stride));
}

function vertexMap(a, world0, count) {
  const out = Array.from({ length: a.length / 3 }, (_, j) => j);
  for (let j = count; j < out.length; j++) {
    let best = -1;
    let off = TOLERANCE;
    for (let v = 0; v < count; v++) {
      const d = Math.hypot(...[0, 1, 2].map((c) => a[j * 3 + c] - world0[v * 3 + c]));
      if (d <= off) { off = d; best = v; }
    }
    out[j] = best;
  }
  return out;
}

function connectivityFault(triangles, faces) {
  const edge = (p, q) => (p < q ? `${p},${q}` : `${q},${p}`);
  const left = faces.map((c) => Math.max(0, c.length - 2));
  const used = faces.map(() => new Map());
  for (const t of triangles) {
    const f = new Set(t).size === 3 ? faces.findIndex((c, i) => left[i] > 0 && t.every((v) => c.includes(v))) : -1;
    if (f < 0) return `the triangle (${t})`;
    left[f] -= 1;
    for (const [p, q] of [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]]) used[f].set(edge(p, q), (used[f].get(edge(p, q)) ?? 0) + 1);
  }
  for (let f = 0; f < faces.length; f++) {
    const c = faces[f];
    if (c.length < 3) continue;
    const sides = new Set(c.map((v, i) => edge(v, c[(i + 1) % c.length])));
    const bad = left[f] !== 0 || [...used[f]].some(([e, n]) => n !== (sides.has(e) ? 1 : 2)) || [...sides].some((e) => !used[f].has(e));
    if (bad) return `no triangulation of face ${f} (${c})`;
  }
  return undefined;
}

function accessorFloats(json, bin, index) {
  const a = json.accessors?.[index];
  const view = a && json.bufferViews?.[a.bufferView];
  if (!a || !view || !bin || a.componentType !== 5126) return undefined;
  const width = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type] ?? 1;
  const stride = view.byteStride ?? width * 4;
  const at = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const out = new Float64Array(a.count * width);
  for (let i = 0; i < a.count; i++) for (let k = 0; k < width; k++) out[i * width + k] = bin.readFloatLE(at + i * stride + k * 4);
  return out;
}

function framePrimitive(json, f, path) {
  const root = json.nodes?.[json.scenes?.[json.scene ?? 0]?.nodes?.[f]];
  const child = (root?.children ?? []).map((c) => json.nodes?.[c]).find((n) => n?.name === path);
  return child && json.meshes?.[child.mesh]?.primitives?.[0];
}

export function sequenceHolds(source, glb) {
  let read;
  try { read = readAlembic(source); } catch (e) { return [`the source can't be read as Alembic: ${e.message}`]; }
  const { archive, meshes } = read;
  if (!meshes.length) return ['the source holds no Alembic polygon mesh, so there is no mesh sequence to check'];
  const refused = meshes.flatMap((m) => refusals(archive, m));
  if (refused.length) return refused;
  const { json, bin } = glb;
  const sequence = json.extras?.sequence;
  const rate = Number(sequence?.frame_rate);
  const start = Number(sequence?.start);
  const frames = (json.scenes?.[json.scene ?? 0]?.nodes ?? []).length;
  if (!(rate > 0) || !Number.isFinite(start)) return ['the mesh output holds no extras.sequence {frame_rate, start, frames}, so no frame can be timed'];
  const found = [];
  for (const mesh of meshes) {
    const faces = faceList(archive, mesh, 0);
    const triangles = faces.reduce((s, c) => s + Math.max(0, c.length - 2), 0);
    let map;
    for (let k = 0; k < mesh.times.length && !found.length; k++) {
      const t = mesh.times[k];
      const at = (t - start) * rate;
      const f = Math.floor(at + 1e-9);
      const mix = Math.max(0, at - f);
      if (f < 0 || f >= frames) { found.push(`the mesh sequence (frame_rate ${shown(rate)}, start ${shown(start)} s, ${frames} frames) holds no frame at sample ${k} of ${mesh.path} (at ${shown(t)} s)`); break; }
      const here = framePrimitive(json, f, mesh.path);
      const next = mix > 1e-9 && f + 1 < frames ? framePrimitive(json, f + 1, mesh.path) : undefined;
      const a = here && accessorFloats(json, bin, here.attributes?.POSITION);
      const b = next ? accessorFloats(json, bin, next.attributes?.POSITION) : a;
      if (!a || !b) { found.push(`the mesh sequence's frame ${f} holds no node ${mesh.path} with float positions, where sample ${k} (at ${shown(t)} s) plays`); break; }
      const p = archive.values(mesh.p, k);
      if (a.length < p.length || b.length < p.length) { found.push(`the mesh sequence's frame ${f} holds ${a.length / 3} vertices of ${mesh.path}, where sample ${k} holds ${p.length / 3}`); break; }
      const world = worldAt(archive, mesh.node, t);
      if (k === 0) {
        if (mesh.uv && here.attributes?.TEXCOORD_0 === undefined) found.push(`the source's mesh ${mesh.path} carries uvs and the mesh sequence holds no TEXCOORD_0 for it`);
        const placed = Array.from(p, (_, i) => { const v = Math.floor(i / 3); const c = i % 3; return p[v * 3] * world[c] + p[v * 3 + 1] * world[4 + c] + p[v * 3 + 2] * world[8 + c] + world[12 + c]; });
        map = vertexMap(a, placed, p.length / 3);
      }
      for (const [frame, prim] of [[f, here], ...(next ? [[f + 1, next]] : [])]) {
        const idx = accessorIndices(json, bin, prim.indices);
        if (!idx || idx.length !== triangles * 3) { found.push(`the mesh sequence's frame ${frame} draws ${idx ? idx.length / 3 : 'no readable'} triangles of ${mesh.path}, where the source's faces make ${triangles}`); break; }
        const drawn = Array.from({ length: triangles }, (_, i) => [0, 1, 2].map((c) => map[idx[i * 3 + c]] ?? -1));
        const fault = connectivityFault(drawn, faces);
        if (fault) { found.push(`the mesh sequence's frame ${frame} of ${mesh.path} draws ${fault} in source vertices, where sample ${k} (at ${shown(t)} s) holds the faces ${faces.map((c) => `(${c})`).join(' ')}`); break; }
      }
      if (found.length) break;
      let worst = 0;
      let vertex = 0;
      for (let v = 0; v < p.length / 3; v++) {
        const [x, y, z] = [p[v * 3], p[v * 3 + 1], p[v * 3 + 2]];
        const want = [0, 1, 2].map((c) => x * world[c] + y * world[4 + c] + z * world[8 + c] + world[12 + c]);
        const off = Math.hypot(...[0, 1, 2].map((c) => a[v * 3 + c] + (b[v * 3 + c] - a[v * 3 + c]) * mix - want[c]));
        if (off > worst) { worst = off; vertex = v; }
      }
      if (worst > TOLERANCE) found.push(`the mesh sequence played at sample ${k} of ${mesh.path} (at ${shown(t)} s, frame ${shown(at)} at frame_rate ${shown(rate)}) puts vertex ${vertex} ${shown(worst)} m from the source's world position there, past ${TOLERANCE} m`);
    }
  }
  return found;
}
