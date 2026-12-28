import { readFileSync } from 'node:fs';
import { readAccessor, readGlb, Refused, worldMatrices, writeGlb } from './gltf.mjs';

let loaded;
export function manifoldLibrary() {
  loaded ??= import('./manifold.mjs').then(async ({ default: create }) => {
    const wasm = await create({ wasmBinary: readFileSync(new URL('./manifold.wasm', import.meta.url)), print: () => {}, printErr: () => {} });
    wasm.setup();
    return wasm;
  });
  return loaded;
}

export function namedParts(bytes, what) {
  const glb = readGlb(bytes);
  const parts = [];
  for (const [node, m] of worldMatrices(glb.json)) {
    const n = glb.json.nodes[node];
    const mesh = glb.json.meshes?.[n.mesh];
    if (!mesh) continue;
    mesh.primitives.forEach((p, k) => {
      if ((p.mode ?? 4) !== 4) throw new Refused(`${what}'s mesh ${mesh.name ?? n.mesh} has a primitive that isn't triangles`);
      const pos = readAccessor(glb, p.attributes.POSITION).values;
      const positions = new Float64Array(pos.length);
      for (let i = 0; i < pos.length; i += 3) {
        const [x, y, z] = [pos[i], pos[i + 1], pos[i + 2]];
        positions[i] = m[0] * x + m[4] * y + m[8] * z + m[12];
        positions[i + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
        positions[i + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
      }
      const indices = p.indices === undefined ? Uint32Array.from({ length: pos.length / 3 }, (_, i) => i) : Uint32Array.from(readAccessor(glb, p.indices).values);
      const base = n.name ?? mesh.name ?? `part_${node}`;
      const material = p.material === undefined ? null : glb.json.materials?.[p.material] ?? null;
      const uv0 = p.attributes.TEXCOORD_0 === undefined ? undefined : Float64Array.from(readAccessor(glb, p.attributes.TEXCOORD_0).values);
      parts.push({ name: mesh.primitives.length > 1 ? `${base}.${k}` : base, positions, indices, material, ...(uv0 && { uv0 }) });
    });
  }
  if (!parts.length) throw new Refused(`${what} holds no triangles`);
  return parts;
}

export function weld(parts, tolerance) {
  const grid = tolerance > 0 ? tolerance : 1e-9;
  const at = new Map();
  const points = [];
  const triangles = [];
  const faceParts = [];
  parts.forEach((part, p) => {
    const remap = new Uint32Array(part.positions.length / 3);
    for (let i = 0; i < remap.length; i++) {
      const v = [part.positions[i * 3], part.positions[i * 3 + 1], part.positions[i * 3 + 2]];
      const key = v.map((c) => Math.round(c / grid)).join(',');
      if (!at.has(key)) { at.set(key, points.length / 3); points.push(...v); }
      remap[i] = at.get(key);
    }
    for (let t = 0; t < part.indices.length; t += 3) {
      const f = [remap[part.indices[t]], remap[part.indices[t + 1]], remap[part.indices[t + 2]]];
      if (f[0] === f[1] || f[1] === f[2] || f[0] === f[2]) continue;
      triangles.push(...f);
      faceParts.push(p);
    }
  });
  return { points: Float64Array.from(points), triangles: Uint32Array.from(triangles), faceParts: Uint32Array.from(faceParts) };
}

export function edgeDefects(triangles) {
  const uses = new Map();
  for (let t = 0; t < triangles.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = triangles[t + k];
      const b = triangles[t + ((k + 1) % 3)];
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      const u = uses.get(key) ?? { forward: 0, back: 0 };
      if (a < b) u.forward++; else u.back++;
      uses.set(key, u);
    }
  }
  let open = 0;
  let crowded = 0;
  let flipped = 0;
  for (const u of uses.values()) {
    const n = u.forward + u.back;
    if (n < 2) open++;
    else if (n > 2) crowded++;
    else if (u.forward !== 1) flipped++;
  }
  return { open, crowded, flipped };
}

export function toManifold(wasm, welded, what, firstFace = 0) {
  const defects = edgeDefects(welded.triangles);
  const named = [defects.open && `${defects.open} open edges`, defects.crowded && `${defects.crowded} edges shared by more than two faces`, defects.flipped && `${defects.flipped} edges whose faces disagree on which side is out`].filter(Boolean);
  if (named.length) throw new Refused(`${what} isn't a closed manifold (${named.join(', ')}); remesh it first (kind remesh, mode voxel), nothing is repaired silently`);
  const mesh = new wasm.Mesh({
    numProp: 3,
    vertProperties: Float32Array.from(welded.points),
    triVerts: Uint32Array.from(welded.triangles),
    faceID: Uint32Array.from(welded.faceParts, (p) => p + firstFace),
  });
  let solid;
  try {
    solid = new wasm.Manifold(mesh);
  } catch (e) {
    throw new Refused(`${what} isn't a closed manifold (${e instanceof Error ? e.message : String(e)}); remesh it first (kind remesh, mode voxel), nothing is repaired silently`);
  }
  if (solid.status() !== 'NoError') throw new Refused(`${what} isn't a closed manifold (${solid.status()}); remesh it first (kind remesh, mode voxel), nothing is repaired silently`);
  return solid;
}

export function glbOf(nodes, generator, from) {
  const parts = [];
  const json = { asset: { version: '2.0', generator }, scene: 0, scenes: [{ nodes: [] }], nodes: [], meshes: [], materials: [], buffers: [], bufferViews: [], accessors: [] };
  const materialIndex = new Map();
  let offset = 0;
  const view = (data, target) => {
    json.bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: data.length, target });
    parts.push(data);
    offset += data.length;
    return json.bufferViews.length - 1;
  };
  const material = (m) => {
    const key = JSON.stringify(m);
    if (!materialIndex.has(key)) { materialIndex.set(key, json.materials.length); json.materials.push(m); }
    return materialIndex.get(key);
  };
  for (const node of nodes) {
    const primitives = [];
    for (const prim of node.primitives) {
      const pos = Float32Array.from(prim.positions);
      const min = [0, 1, 2].map((a) => { let v = Infinity; for (let i = a; i < pos.length; i += 3) v = Math.min(v, pos[i]); return v; });
      const max = [0, 1, 2].map((a) => { let v = -Infinity; for (let i = a; i < pos.length; i += 3) v = Math.max(v, pos[i]); return v; });
      json.accessors.push({ bufferView: view(Buffer.from(pos.buffer), 34962), componentType: 5126, count: pos.length / 3, type: 'VEC3', min, max });
      const attributes = { POSITION: json.accessors.length - 1 };
      if (prim.uv0) {
        json.accessors.push({ bufferView: view(Buffer.from(Float32Array.from(prim.uv0).buffer), 34962), componentType: 5126, count: prim.uv0.length / 2, type: 'VEC2' });
        attributes.TEXCOORD_0 = json.accessors.length - 1;
      }
      json.accessors.push({ bufferView: view(Buffer.from(Uint32Array.from(prim.indices).buffer), 34963), componentType: 5125, count: prim.indices.length, type: 'SCALAR' });
      primitives.push({ attributes, indices: json.accessors.length - 1, mode: 4, ...(prim.material && { material: material(prim.material) }) });
    }
    json.meshes.push({ name: node.name, primitives });
    json.nodes.push({ name: node.name, mesh: json.meshes.length - 1 });
    json.scenes[0].nodes.push(json.nodes.length - 1);
  }
  if (!json.materials.length) delete json.materials;
  if (from?.json.textures) json.textures = from.json.textures;
  if (from?.json.samplers) json.samplers = from.json.samplers;
  if (from?.json.images) {
    json.images = from.json.images.map((im, i) => {
      if (im.bufferView === undefined) return im;
      const v = from.json.bufferViews?.[im.bufferView];
      const start = v?.byteOffset ?? 0;
      if (!v || (v.buffer ?? 0) !== 0 || start + v.byteLength > from.bin.length) throw new Refused(`the image ${i} reads a buffer view the .glb file's binary chunk doesn't hold`);
      const raw = from.bin.subarray(start, start + v.byteLength);
      const at = view(Buffer.concat([raw, Buffer.alloc((4 - (raw.length % 4)) % 4)]));
      json.bufferViews[at].byteLength = raw.length;
      delete json.bufferViews[at].target;
      return { ...im, bufferView: at };
    });
  }
  const bin = Buffer.concat(parts);
  json.buffers.push({ byteLength: bin.length });
  return writeGlb(json, bin);
}

export function compact(positions, triangles, keep) {
  const remap = new Map();
  const points = [];
  const indices = [];
  for (let t = 0; t < triangles.length; t += 3) {
    if (!keep(t / 3)) continue;
    for (let k = 0; k < 3; k++) {
      const v = triangles[t + k];
      if (!remap.has(v)) { remap.set(v, points.length / 3); points.push(positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]); }
      indices.push(remap.get(v));
    }
  }
  return { positions: points, indices };
}
