import { readAccessor, triangles } from '../mesh/gltf.mjs';

const UNITS = { m: 1, cm: 0.01, mm: 0.001, in: 0.0254 };
const PLACE_TOLERANCE = 1e-5;
const MDD_TOLERANCE = 1e-5;

const scaleOf = (params) => params.unit_scale ?? UNITS[params.units] ?? 1;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const shown = (v) => `(${v.map((x) => +x.toFixed(6)).join(', ')})`;
const near = (a, b, tolerance) => a.every((v, k) => Math.abs(v - b[k]) <= tolerance * Math.max(1, Math.abs(v)));

function newell(points) {
  const n = [0, 0, 0];
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length];
    n[0] += (p[1] - q[1]) * (p[2] + q[2]);
    n[1] += (p[2] - q[2]) * (p[0] + q[0]);
    n[2] += (p[0] - q[0]) * (p[1] + q[1]);
  });
  return n;
}

function facingHolds(glb, points, pieces, what) {
  let mesh;
  try { mesh = triangles(glb); } catch (e) { return [`the .glb's triangles can't be read: ${e.message}`]; }
  const key = (p) => p.map((v) => v.toFixed(4)).join(' ');
  const at = new Map();
  points.forEach((p, i) => at.set(key(p), [...(at.get(key(p)) ?? []), i]));
  const of = new Map();
  pieces.forEach((piece) => piece.ids.forEach((id) => of.set(id, [...(of.get(id) ?? []), piece])));
  const want = pieces.reduce((sum, piece) => sum + piece.ids.length - 2, 0);
  const found = mesh.indices.length / 3 === want ? [] : [`the .glb holds ${mesh.indices.length / 3} triangles, and ${what} fans to ${want}`];
  const faulted = new Set();
  for (let t = 0; t < mesh.indices.length / 3; t++) {
    const corners = [0, 1, 2].map((c) => Array.from(mesh.positions.subarray(mesh.indices[t * 3 + c] * 3, mesh.indices[t * 3 + c] * 3 + 3)));
    const ids = corners.map((c) => (at.get(key(c)) ?? []).filter((i) => near(points[i], c, PLACE_TOLERANCE)));
    const piece = (of.get(ids[0][0]) ?? []).concat(...ids[0].slice(1).map((i) => of.get(i) ?? [])).find((p) => ids.every((list) => list.some((i) => p.ids.includes(i))));
    if (!piece) { found.push(`the .glb's triangle ${t} at ${corners.map(shown).join(' ')} lies on no cell of ${what}`); continue; }
    const facing = cross(sub(corners[1], corners[0]), sub(corners[2], corners[0]));
    if (dot(facing, piece.normal) > 0 || faulted.has(piece.label)) continue;
    faulted.add(piece.label);
    found.push(`${piece.label} faces ${shown(piece.normal.map((v) => v / Math.hypot(...piece.normal)))} in the .glb's axes, and the .glb's triangle ${t} on it faces ${shown(facing.map((v) => v / (Math.hypot(...facing) || 1)))}`);
  }
  return found;
}

function readLwo(bytes) {
  const b = Buffer.from(bytes);
  if (b.toString('latin1', 0, 4) !== 'FORM') throw Error('it doesn\'t start with FORM');
  const kind = b.toString('latin1', 8, 12);
  if (!['LWO2', 'LWO3', 'LWOB'].includes(kind)) throw Error(`its FORM holds ${kind}, not LWO2, LWO3 or LWOB`);
  if (b.readUInt32BE(4) + 8 > b.length) throw Error(`its FORM says ${b.readUInt32BE(4)} bytes and it holds ${b.length - 8}`);
  const points = [];
  const layers = [];
  let layer = { label: 'the layer 1', base: 0, polygons: [] };
  for (let at = 12; at + 8 <= b.length;) {
    const id = b.toString('latin1', at, at + 4);
    const size = b.readUInt32BE(at + 4);
    const body = b.subarray(at + 8, at + 8 + size);
    if (body.length < size) throw Error(`its ${id} chunk runs past the file's end`);
    at += 8 + size + (size % 2);
    if (id === 'LAYR') {
      const name = body.toString('latin1', 16, body.indexOf(0, 16) < 0 ? body.length : body.indexOf(0, 16));
      layer = { label: `the layer ${body.readUInt16BE(0)}${name ? ` (${name})` : ''}`, base: points.length, polygons: [] };
    } else if (id === 'PNTS') {
      if (!layers.includes(layer)) layers.push(layer);
      layer.base = points.length;
      for (let k = 0; k + 12 <= body.length; k += 12) points.push([body.readFloatBE(k), body.readFloatBE(k + 4), -body.readFloatBE(k + 8)]);
    } else if (id === 'POLS' && kind !== 'LWOB') {
      const type = body.toString('latin1', 0, 4);
      if (type !== 'FACE' && type !== 'PTCH' && type !== 'SUBD') continue;
      for (let k = 4; k + 2 <= body.length;) {
        const count = body.readUInt16BE(k) & 0x3ff;
        k += 2;
        const ids = [];
        for (let v = 0; v < count; v++) {
          if (body[k] === 0xff) { ids.push(layer.base + (body.readUInt32BE(k) & 0xffffff)); k += 4; } else { ids.push(layer.base + body.readUInt16BE(k)); k += 2; }
        }
        layer.polygons.push(ids);
      }
    } else if (id === 'POLS') {
      for (let k = 0; k + 2 <= body.length;) {
        const count = body.readUInt16BE(k);
        const ids = Array.from({ length: count }, (_, v) => layer.base + body.readUInt16BE(k + 2 + v * 2));
        k += 2 + count * 2;
        layer.polygons.push(ids);
        if (body.readInt16BE(k) < 0) k += 2;
        k += 2;
      }
    }
  }
  return { points, layers };
}

export function lwoHolds(file, glb) {
  let lwo;
  try { lwo = readLwo(file ?? []); } catch (e) { return [`the LWO source can't be read: ${e.message}`]; }
  const pieces = lwo.layers.flatMap((layer) => layer.polygons.filter((ids) => ids.length >= 3).map((ids, n) => {
    const reversed = [...ids].reverse();
    return { label: `${layer.label}'s polygon ${n} (points ${ids.map((i) => i - layer.base).join(' ')}) once z is negated`, ids, normal: newell(reversed.map((i) => lwo.points[i])) };
  }));
  return facingHolds(glb, lwo.points, pieces, 'the LWO source');
}

export function sampleAt(times, values, width, interpolation, t) {
  const cubic = interpolation === 'CUBICSPLINE';
  const part = (k, at) => values.slice((k * 3 + at) * width, (k * 3 + at + 1) * width);
  const key = (k) => (cubic ? part(k, 1) : values.slice(k * width, (k + 1) * width));
  let k = 0;
  while (k + 1 < times.length && times[k + 1] <= t + 1e-9) k++;
  if (t <= times[0] || k + 1 >= times.length || Math.abs(times[k] - t) <= 1e-9 || interpolation === 'STEP') return key(k);
  const span = times[k + 1] - times[k];
  const f = (t - times[k]) / span;
  if (!cubic) return key(k).map((v, i) => v + (key(k + 1)[i] - v) * f);
  const [f2, f3] = [f * f, f * f * f];
  const [leave, arrive, next] = [part(k, 2), part(k + 1, 0), key(k + 1)];
  return key(k).map((v, i) => (2 * f3 - 3 * f2 + 1) * v + span * (f3 - 2 * f2 + f) * leave[i] + (-2 * f3 + 3 * f2) * next[i] + span * (f3 - f2) * arrive[i]);
}

export function mddHolds(params, file, glb) {
  const b = Buffer.from(file ?? []);
  if (b.length < 8) return ['the MDD source can\'t be read: it is shorter than its header'];
  const frames = b.readInt32BE(0);
  const count = b.readInt32BE(4);
  if (b.length < 8 + frames * 4 + frames * count * 12) return [`the MDD source can't be read: its header says ${frames} frames of ${count} points and it holds ${b.length} bytes`];
  const scale = scaleOf(params);
  const times = Array.from({ length: frames }, (_, f) => b.readFloatBE(8 + f * 4));
  const point = (f, i) => { const at = 8 + frames * 4 + (f * count + i) * 12; return [b.readFloatBE(at) * scale, b.readFloatBE(at + 4) * scale, -b.readFloatBE(at + 8) * scale]; };
  const { json } = glb;
  const meshIndex = (json.meshes ?? []).findIndex((m) => (m.primitives ?? []).some((p) => p.targets?.length));
  if (meshIndex < 0) return ['the .glb holds no mesh with morph targets, and an MDD converts to one target per frame'];
  const node = (json.nodes ?? []).findIndex((n) => n.mesh === meshIndex);
  const clip = (json.animations ?? []).find((a) => a.name === 'mdd') ?? (json.animations ?? [])[0];
  const channel = clip?.channels?.find((c) => c.target?.node === node && c.target?.path === 'weights');
  if (!channel) return [`the .glb holds no clip whose weights move the mesh ${json.meshes[meshIndex].name ?? meshIndex}`];
  const sampler = clip.samplers[channel.sampler];
  const keyTimes = Array.from(readAccessor(glb, sampler.input).values);
  const weights = readAccessor(glb, sampler.output).values;
  const primitives = json.meshes[meshIndex].primitives;
  const base = primitives.flatMap((p) => Array.from(readAccessor(glb, p.attributes.POSITION).values));
  const targetCount = primitives[0].targets?.length ?? 0;
  const deltas = Array.from({ length: targetCount }, (_, k) => primitives.flatMap((p) => Array.from(p.targets?.[k]?.POSITION === undefined ? new Float64Array(readAccessor(glb, p.attributes.POSITION).values.length) : readAccessor(glb, p.targets[k].POSITION).values)));
  if (base.length / 3 !== count) return [`the MDD source moves ${count} points and the .glb's mesh holds ${base.length / 3} vertices`];
  const found = [];
  for (let f = 0; f < frames; f++) {
    const w = sampleAt(keyTimes, weights, targetCount, sampler.interpolation, times[f]);
    for (let i = 0; i < count; i++) {
      const got = [0, 1, 2].map((c) => base[i * 3 + c] + deltas.reduce((sum, d, k) => sum + w[k] * d[i * 3 + c], 0));
      const want = point(f, i);
      if (got.every((v, c) => Math.abs(v - want[c]) <= MDD_TOLERANCE)) continue;
      found.push(`the clip ${clip.name ?? 0} puts vertex ${i} at frame ${f} (t = ${times[f]} s) at ${shown(got)}, and the MDD's frame ${f} puts it at ${shown(want)}`);
      break;
    }
  }
  return found;
}

const VTK_TYPES = { float: [4, 'readFloatBE'], double: [8, 'readDoubleBE'], int: [4, 'readInt32BE'], unsigned_int: [4, 'readUInt32BE'], vtktypeint32: [4, 'readInt32BE'], vtktypeint64: [8, 'readBigInt64BE'], long: [8, 'readBigInt64BE'] };

function readVtk(bytes) {
  const b = Buffer.from(bytes);
  let at = 0;
  const line = () => {
    while (at < b.length) {
      const end = b.indexOf(10, at) < 0 ? b.length : b.indexOf(10, at);
      const text = b.toString('latin1', at, end).trim();
      at = end + 1;
      if (text) return text;
    }
    return undefined;
  };
  const version = /^# vtk DataFile Version (\d+)\.(\d+)/.exec(line() ?? '');
  if (!version) throw Error('it doesn\'t start with "# vtk DataFile Version"');
  line();
  const binary = (line() ?? '').toUpperCase() === 'BINARY';
  const dataset = line() ?? '';
  if (!/^DATASET\s+POLYDATA$/i.test(dataset)) throw Error(`it holds ${dataset || 'no DATASET'}, and the check reads POLYDATA`);
  const values = (n, type) => {
    const out = [];
    if (!binary) {
      while (out.length < n) { const text = line(); if (text === undefined) throw Error('it ends inside its data'); out.push(...text.split(/\s+/).map(Number)); }
      return out;
    }
    const [size, read] = VTK_TYPES[type] ?? [];
    if (!size) throw Error(`it holds binary values of type ${type}`);
    if (at + n * size > b.length) throw Error('it ends inside its data');
    for (let k = 0; k < n; k++) out.push(Number(b[read](at + k * size)));
    at += n * size;
    if (b[at] === 10) at++;
    return out;
  };
  const cells = (word) => {
    const [first, second] = word.slice(1).map(Number);
    if (Number(version[1]) < 5) {
      const flat = values(second, 'int');
      const list = [];
      for (let k = 0; list.length < first; k += flat[k] + 1) list.push(flat.slice(k + 1, k + 1 + flat[k]));
      return list;
    }
    const offsets = values(first, line().split(/\s+/)[1]);
    const flat = values(second, line().split(/\s+/)[1]);
    return offsets.slice(1).map((end, k) => flat.slice(offsets[k], end));
  };
  const out = { points: [], VERTICES: [], LINES: [], POLYGONS: [], TRIANGLE_STRIPS: [] };
  for (let text = line(); text !== undefined && !/^(POINT_DATA|CELL_DATA)\b/i.test(text); text = line()) {
    const word = text.split(/\s+/);
    const name = word[0].toUpperCase();
    if (name === 'POINTS') {
      const flat = values(Number(word[1]) * 3, word[2]);
      for (let k = 0; k < flat.length; k += 3) out.points.push(flat.slice(k, k + 3));
    } else if (name in out) out[name] = cells(word);
    else if (name === 'METADATA') at = b.indexOf('\n\n', at) < 0 ? b.length : b.indexOf('\n\n', at) + 2;
  }
  return out;
}

export function vtkHolds(params, file, glb) {
  let vtk;
  try { vtk = readVtk(file ?? []); } catch (e) { return [`the VTK source can't be read: ${e.message}`]; }
  const scale = scaleOf(params);
  const points = vtk.points.map(([x, y, z]) => (params.up === 'z' ? [x * scale, z * scale, -y * scale] : [x * scale, y * scale, z * scale]));
  let cell = vtk.VERTICES.length + vtk.LINES.length;
  const pieces = [];
  vtk.POLYGONS.forEach((ids, n) => { pieces.push({ label: `the cell ${cell++}, polygon ${n} (points ${ids.join(' ')})`, ids, normal: newell(ids.map((i) => points[i])) }); });
  vtk.TRIANGLE_STRIPS.forEach((ids, n) => {
    const label = `the cell ${cell++}, triangle strip ${n} (points ${ids.join(' ')})`;
    for (let k = 0; k + 2 < ids.length; k++) {
      const tri = k % 2 ? [ids[k + 1], ids[k], ids[k + 2]] : ids.slice(k, k + 3);
      if (new Set(tri).size === 3) pieces.push({ label: `${label} at its triangle ${k} (${tri.join(' ')})`, ids: tri, normal: newell(tri.map((i) => points[i])) });
    }
  });
  return facingHolds(glb, points, pieces, 'the VTK source');
}
