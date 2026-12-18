import { itemsOf, primitivesOf, readGlb } from './glb.mjs';

const signature = (p, v, names) => names.map((n) => p.attributes[n].raw.subarray(v * p.attributes[n].size, (v + 1) * p.attributes[n].size).toString('hex')).join('|');

export function checkLevels(params, input, outputs) {
  const found = [];
  const glb = readGlb(input);
  const [mesh] = new Set(itemsOf(glb.json).map((i) => i.mesh));
  const source = primitivesOf(glb, mesh);
  const names = source.map((p) => Object.keys(p.attributes).sort());
  const known = source.map((p, k) => new Set(Array.from({ length: p.count }, (_, v) => signature(p, v, names[k]))));
  const lods = readGlb(outputs.lods);
  const levels = (lods.json.nodes ?? []).filter((n) => /^lod\d+$/.test(n.name ?? ''));
  if (Array.isArray(params.levels) && levels.length !== params.levels.length) found.push(`the lods hold ${levels.length} levels, and the params ask for ${params.levels.length}`);
  levels.forEach((node, i) => {
    const level = node.name;
    const primitives = primitivesOf(lods, node.mesh);
    const triangles = primitives.reduce((n, p) => n + p.indices.length / 3, 0);
    const max = Array.isArray(params.levels) ? params.levels[i]?.max_triangles : null;
    if (max !== null && max !== undefined && triangles > max) found.push(`${level} has ${triangles} triangles, over its max_triangles ${max}; a larger error lets the simplifier reach it`);
    primitives.forEach((p, k) => {
      const lacks = (names[k] ?? []).filter((n) => !p.attributes[n]);
      if (lacks.length) { found.push(`${level}'s primitive ${k} lacks ${lacks.join(', ')}, which the input has`); return; }
      const bad = Array.from({ length: p.count }, (_, v) => v).find((v) => !known[k]?.has(signature(p, v, names[k])));
      if (bad !== undefined) found.push(`${level}'s primitive ${k} vertex ${bad} isn't one of the input's vertices byte for byte`);
    });
  });
  return found;
}

const sub = (a, b) => a.map((x, i) => x - b[i]);
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const TOLERANCE = 1e-3;

export function checkFrames(params, outputs) {
  const found = [];
  const glb = readGlb(outputs.mesh);
  const uvName = params.uv === 'uv1' ? 'TEXCOORD_1' : 'TEXCOORD_0';
  (glb.json.meshes ?? []).forEach((_, m) => primitivesOf(glb, m).forEach((p, k) => {
    const where = `mesh ${m} primitive ${k}`;
    const t = p.attributes.TANGENT?.values;
    const n = p.attributes.NORMAL?.values;
    const uv = p.attributes[uvName]?.values;
    if (!t || !n || !uv) { found.push(`${where} lacks ${['TANGENT', 'NORMAL', uvName].filter((a) => !p.attributes[a]).join(', ')}`); return; }
    for (let v = 0; v < p.count; v += 1) {
      const xyz = t[v].slice(0, 3);
      if (Math.abs(Math.hypot(...xyz) - 1) > TOLERANCE) { found.push(`${where} vertex ${v}: its tangent isn't unit length`); return; }
      if (Math.abs(dot(xyz, n[v])) > TOLERANCE) { found.push(`${where} vertex ${v}: its tangent isn't orthogonal to its normal`); return; }
      if (Math.abs(t[v][3]) !== 1) { found.push(`${where} vertex ${v}: its tangent's w is ${t[v][3]}, not ±1`); return; }
    }
    const pos = p.attributes.POSITION.values;
    const faces = [];
    let total = 0;
    for (let i = 0; i < p.indices.length; i += 3) {
      const [a, b, c] = p.indices.slice(i, i + 3);
      const [du1, dv1] = sub(uv[b], uv[a]);
      const [du2, dv2] = sub(uv[c], uv[a]);
      const det = du1 * dv2 - du2 * dv1;
      total += Math.abs(det) / 2;
      faces.push({ corners: [a, b, c], det, e1: sub(pos[b], pos[a]), e2: sub(pos[c], pos[a]), du1, dv1, du2, dv2 });
    }
    for (const f of faces) {
      if (Math.abs(f.det) / 2 < 1e-12 * total) continue;
      const dpdu = f.e1.map((x, i) => (x * f.dv2 - f.e2[i] * f.dv1) / f.det);
      const dpdv = f.e2.map((x, i) => (x * f.du1 - f.e1[i] * f.du2) / f.det);
      for (const v of f.corners) {
        const xyz = t[v].slice(0, 3);
        const bitangent = cross(n[v], xyz).map((x) => x * t[v][3]);
        if (dot(xyz, dpdu) <= 0) { found.push(`${where} vertex ${v}: its tangent points against its face's ∂position/∂u`); return; }
        if (dot(bitangent, dpdv) <= 0) { found.push(`${where} vertex ${v}: its tangent's w gives a bitangent against its face's ∂position/∂v`); return; }
      }
    }
  }));
  return found;
}

const vertexAttributes = (json) => new Set((json.meshes ?? []).flatMap((m) => m.primitives.flatMap((p) => Object.keys(p.attributes ?? {}))).filter((n) => !n.startsWith('_')));

export function checkCompressed(params, input, outputs) {
  const { json } = readGlb(outputs.mesh);
  const required = json.extensionsRequired ?? [];
  const found = [];
  const want = [['EXT_meshopt_compression', params.mesh === 'meshopt'], ['KHR_draco_mesh_compression', params.mesh === 'draco'], ['KHR_mesh_quantization', params.quantize === true]];
  for (const [ext, on] of want) if (required.includes(ext) !== on) found.push(`the mesh ${on ? 'lacks' : 'requires'} ${ext}, which compress {mesh: ${params.mesh}, quantize: ${params.quantize}} ${on ? 'writes' : "doesn't write"}`);
  const triangles = (json.meshes ?? []).flatMap((m) => m.primitives).reduce((n, p) => n + (p.indices !== undefined ? json.accessors[p.indices].count / 3 : 0), 0);
  if (!triangles) found.push('the mesh holds no triangles');
  const kept = vertexAttributes(json);
  for (const name of vertexAttributes(readGlb(input).json)) if (!kept.has(name)) found.push(`the mesh lacks ${name}, which the input mesh has`);
  return found;
}

function slotsOf(value, path = '') {
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, v]) => (/Texture$/.test(key) && Number.isInteger(v?.index) ? [[`${path}${key}`, v.index]] : slotsOf(v, `${path}${key}.`)));
}

export function texturesHeld(kind, name, output) {
  const { json } = readGlb(output);
  const found = [];
  (json.materials ?? []).forEach((m, i) => {
    for (const [slot, t] of slotsOf(m)) {
      const say = (rest) => found.push(`${kind}'s output ${name}: the material ${i}${m.name ? ` (${m.name})` : ''}'s ${slot} names texture ${t}, ${rest}`);
      const texture = json.textures?.[t];
      if (!texture) { say('which the file doesn\'t hold'); continue; }
      if (texture.sampler !== undefined && !json.samplers?.[texture.sampler]) say(`whose sampler ${texture.sampler} the file doesn't hold`);
      if (texture.source === undefined) continue;
      const image = json.images?.[texture.source];
      if (!image) say(`whose image ${texture.source} the file doesn't hold`);
      else if (image.bufferView !== undefined && !json.bufferViews?.[image.bufferView]) say(`whose image ${texture.source} reads buffer view ${image.bufferView}, which the file doesn't hold`);
    }
  });
  return found;
}
