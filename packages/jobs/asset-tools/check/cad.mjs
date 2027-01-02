import { readAccessor, readGlb, worldMatrices } from '../mesh/gltf.mjs';
import { readOcc, readStep, readUsd } from './brep.mjs';
import { counted } from './shading.mjs';

const UNIT = { m: 1, cm: 0.01, mm: 0.001, in: 0.0254 };
const STATES = ['pass', 'fail', 'invalid', 'blocked', 'inconclusive', 'running', 'needs_you', 'stale', 'idle'];
const ID = /^[a-z0-9_]+$/;

function lengthOf(error, diagonal) {
  if (typeof error === 'number') return error * diagonal;
  const m = /^\s*([0-9]*\.?[0-9]+(?:e-?[0-9]+)?)\s*(m|cm|mm|in)\s*$/.exec(String(error));
  if (!m) throw Error(`the error ${JSON.stringify(error)} is a ratio or a length such as "0.5 mm"`);
  return Number(m[1]) * UNIT[m[2]];
}
const larger = (error) => (typeof error === 'number' ? String(error * 2) : `"${String(error).replace(/[0-9.e-]+/, (n) => String(Number(n) * 2))}"`);
const diagonalOf = (points) => {
  if (!points.length) return 0;
  const lo = [...points[0]];
  const hi = [...points[0]];
  for (const p of points) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
  return Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
};
const srgb = (c) => Math.round(255 * Math.min(1, Math.max(0, c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)));
const hexOf = (factor) => `#${factor.slice(0, 3).map((c) => srgb(c).toString(16).padStart(2, '0')).join('')}`;

function nodesOf(bytes) {
  const glb = readGlb(bytes);
  const out = [];
  for (const [index, m] of worldMatrices(glb.json)) {
    const node = glb.json.nodes[index];
    const mesh = glb.json.meshes?.[node.mesh];
    if (!mesh) continue;
    const points = [];
    const faces = [];
    const groups = [];
    const colors = new Set();
    for (const p of mesh.primitives ?? []) {
      if ((p.mode ?? 4) !== 4) continue;
      const pos = readAccessor(glb, p.attributes.POSITION).values;
      const base = points.length;
      for (let i = 0; i < pos.length; i += 3) points.push([0, 1, 2].map((r) => m[r] * pos[i] + m[4 + r] * pos[i + 1] + m[8 + r] * pos[i + 2] + m[12 + r]));
      const idx = p.indices === undefined ? Array.from({ length: pos.length / 3 }, (_, i) => i) : Array.from(readAccessor(glb, p.indices).values);
      const from = faces.length;
      for (let t = 0; t + 2 < idx.length; t += 3) faces.push([base + idx[t], base + idx[t + 1], base + idx[t + 2]]);
      const factor = p.material === undefined ? undefined : glb.json.materials?.[p.material]?.pbrMetallicRoughness?.baseColorFactor ?? [1, 1, 1, 1];
      groups.push({ part: p.extras?.part, from, to: faces.length, color: factor ? hexOf(factor) : null });
      colors.add(factor ? hexOf(factor) : null);
    }
    out.push({ name: node.name ?? '', mesh: node.mesh, meshName: mesh.name, points, faces, groups, colors: [...colors] });
  }
  return out;
}

function bodiesOf(nodes, known) {
  const seen = new Map();
  for (const node of nodes) for (const g of node.groups) {
    const id = g.part ?? (known.has(node.name) || node.meshName === undefined ? node.name : node.meshName);
    const key = `${node.mesh}/${id}`;
    const body = seen.get(key) ?? { id, at: node, points: node.points, faces: [], colors: [] };
    if (body.at !== node) continue;
    for (let f = g.from; f < g.to; f += 1) body.faces.push(node.faces[f]);
    body.colors.push(g.color);
    seen.set(key, body);
  }
  return [...seen.values()];
}
const reportOf = (bytes) => {
  const report = JSON.parse(Buffer.from(bytes).toString('utf8'));
  return new Map((Array.isArray(report?.parts) ? report.parts : []).map((p) => [p.id, p]));
};
const cornersOf = (body) => [...new Set(body.faces.flat())].map((i) => body.points[i]);

function readFile(from, bytes) {
  const text = Buffer.from(bytes).toString('utf8');
  if (from === 'step') return readStep(text);
  if (from === 'brep') return readOcc(text);
  return readUsd(text);
}

export function frameHolds(params, file, mesh) {
  const read = readFile(params.from, file);
  const scale = params.units === 'from_file' ? read.metres : UNIT[params.units];
  const up = params.up === 'from_file' ? read.up : params.up;
  const place = (p) => (up === 'z' ? [p[0] * scale, p[2] * scale, -p[1] * scale] : p.map((c) => c * scale));
  const points = nodesOf(mesh).flatMap((n) => n.points).sort((a, b) => a[0] - b[0]);
  const xs = points.map((p) => p[0]);
  const near = (v, tol) => {
    let lo = 0;
    for (let hi = xs.length; lo < hi;) { const mid = (lo + hi) >> 1; if (xs[mid] < v[0] - tol) lo = mid + 1; else hi = mid; }
    for (let i = lo; i < xs.length && xs[i] <= v[0] + tol; i++) if (Math.hypot(points[i][0] - v[0], points[i][1] - v[1], points[i][2] - v[2]) <= tol) return true;
    return false;
  };
  const found = [];
  read.bodies.forEach((body, b) => {
    const vertices = body.vertices.map(place);
    const tol = Math.max(lengthOf(params.error, diagonalOf(vertices)), 1e-9);
    const missed = vertices.find((v) => !near(v, tol));
    if (missed) found.push(`tessellate.frame: the body ${body.name || b}'s B-rep vertex at [${missed.map((c) => +c.toPrecision(9)).join(', ')}] m (the file in units of ${scale} m with +${up.toUpperCase()} up, turned to +Y) lies more than ${tol.toPrecision(3)} m from every mesh vertex`);
  });
  return found;
}

function measure(points, faces) {
  let volume = 0;
  let area = 0;
  for (const [a, b, c] of faces.map((f) => f.map((i) => points[i]))) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    volume += (a[0] * n[0] + a[1] * n[1] + a[2] * n[2]) / 6;
    area += Math.hypot(...n) / 2;
  }
  return { volume, area };
}

function openEdge(points, faces, weld) {
  const key = (p) => p.map((c) => Math.round(c / weld)).join(',');
  const count = new Map();
  for (const f of faces) for (let k = 0; k < 3; k++) {
    const [a, b] = [key(points[f[k]]), key(points[f[(k + 1) % 3]])];
    if (a === b) continue;
    const edge = a < b ? `${a}|${b}` : `${b}|${a}`;
    const seen = count.get(edge) ?? { n: 0, at: [points[f[k]], points[f[(k + 1) % 3]]] };
    seen.n++;
    count.set(edge, seen);
  }
  for (const { n, at } of count.values()) if (n !== 2) return { n, at };
  return undefined;
}

export function meshHolds(params, mesh, reportBytes) {
  const nodes = nodesOf(mesh);
  const parts = reportOf(reportBytes);
  const bodies = bodiesOf(nodes, parts);
  const found = [];
  if (!parts.size && !bodies.length) found.push('tessellate.mesh: the output holds zero bodies, so there is no volume to check');
  for (const [id, part] of parts) {
    const failed = Object.entries(part.features ?? {}).filter(([, f]) => f?.failed).map(([name]) => name);
    if (failed.length || part.faces?.failed > 0) found.push(`tessellate.mesh: the body ${id}'s ${failed.length ? `face ${failed.join(', ')}` : `${part.faces.failed} faces`} failed to tessellate, and a partial mesh is never kept`);
  }
  const total = nodes.reduce((s, n) => s + n.faces.length, 0);
  if (total > params.max_triangles) {
    const most = bodies.reduce((a, b) => (b.faces.length > a.faces.length ? b : a));
    found.push(`tessellate.mesh: the mesh holds ${total} triangles, past max_triangles ${params.max_triangles}; the body ${most.id} holds the most, ${most.faces.length}; fix: a larger error, such as ${larger(params.error)}`);
  }
  const names = bodies.map((n) => n.id);
  for (const name of names) {
    if (!ID.test(name)) found.push(`tessellate.mesh: the part ID ${JSON.stringify(name)} isn't sanitized to a–z, 0–9 and _`);
    else if (names.indexOf(name) !== names.lastIndexOf(name)) found.push(`tessellate.mesh: the part ID ${name} names two parts`);
    else if (!parts.has(name)) found.push(`tessellate.mesh: the part ${name} has no entry in the report`);
  }
  for (const [id, part] of parts) if (!names.includes(id)) found.push(`tessellate.mesh: the report's part ${id} has no node in the mesh, so its mesh volume is 0 m³ against an exact volume of ${Number(part.exact?.volume ?? 0).toPrecision(6)} m³`);
  for (const body of bodies) {
    const part = parts.get(body.id);
    if (!part?.solid) continue;
    const corners = cornersOf(body);
    const diagonal = diagonalOf(corners);
    const exact = part.exact ?? {};
    const target = lengthOf(params.error, diagonal);
    const stated = part.error?.measured ?? target;
    const measured = typeof stated === 'number' && stated >= 0 ? stated : Infinity;
    if (measured > target) found.push(`tessellate.mesh: the body ${body.id}'s measured error ${typeof stated === 'number' ? `${stated.toPrecision(3)} m` : JSON.stringify(stated)} is past its target ${target.toPrecision(3)} m`);
    if (!(exact.volume > 0 && exact.area > 0 && exact.accuracy > 0 && exact.accuracy <= 1e-6)) found.push(`tessellate.mesh: the report gives the solid body ${body.id} no exact volume and area at a relative accuracy of 1e-6 or finer`);
    else {
      const { volume } = measure(body.points, body.faces);
      const rounding = corners.reduce((most, p) => Math.max(most, Math.abs(p[0]), Math.abs(p[1]), Math.abs(p[2])), 0) * 2 ** -23;
      const bound = exact.accuracy * exact.volume + (measured + rounding) * exact.area;
      if (Math.abs(volume - exact.volume) > bound) found.push(`tessellate.mesh: the body ${body.id}'s mesh holds ${volume.toPrecision(6)} m³, and its exact volume is ${exact.volume.toPrecision(6)} m³: ${Math.abs(volume - exact.volume).toPrecision(3)} m³ apart, past the bound ${bound.toPrecision(3)} m³`);
    }
    const open = openEdge(body.points, body.faces, Math.max(diagonal * 1e-7, 1e-12));
    if (open) found.push(`tessellate.mesh: the solid body ${body.id} isn't closed: its edge [${open.at[0].map((c) => +c.toPrecision(6))}]–[${open.at[1].map((c) => +c.toPrecision(6))}] has ${open.n} faces, not 2`);
  }
  return found;
}

function faceOf(part, corners) {
  for (const [name, f] of Object.entries(part?.features ?? {})) {
    const { origin, normal } = f?.params ?? {};
    if (f?.surface !== 'plane' || !Array.isArray(origin) || !Array.isArray(normal)) continue;
    const tol = Math.max(part.error?.target ?? 0, 1e-9);
    if (corners.every((p) => Math.abs((p[0] - origin[0]) * normal[0] + (p[1] - origin[1]) * normal[1] + (p[2] - origin[2]) * normal[2]) <= tol * Math.hypot(...normal))) return name;
  }
  return undefined;
}

export function shadingHolds(mesh, reportBytes, plant) {
  const answer = counted([], [['mesh', mesh, true]], plant);
  const readings = Object.fromEntries(Object.entries(answer.output ?? {}).map(([d, n]) => [`shading.output.${d}`, n]));
  if (answer.refused) return { found: [`the mesh probe refuses tessellate's output ${answer.refused.output}: ${answer.refused.why}, so geometry.shading doesn't read it`], readings };
  const parts = reportOf(reportBytes);
  const nodes = nodesOf(mesh);
  const found = [];
  for (const a of answer.added) {
    const node = nodes.find((n) => n.name === a.part);
    const bodies = node ? bodiesOf([node], parts) : [];
    const sheet = (p) => parts.get(node.groups[p]?.part ?? bodies[0]?.id)?.solid === false;
    if (a.defect === 'boundary_edges' && node && a.ids.every((id) => sheet(Number(id.split(':')[0])))) continue;
    const faces = new Set();
    if (node && /_faces$/.test(a.defect)) for (const id of a.ids) {
      const [p, f] = id.split(':').map(Number);
      const corners = node.faces[node.groups[p].from + f].map((i) => node.points[i]);
      const body = bodies.find((b) => b.id === (node.groups[p].part ?? b.id));
      const face = faceOf(parts.get(body?.id), corners);
      if (face) faces.add(`${body.id}#${face}`);
    }
    found.push(`geometry.shading: tessellate's output ${a.output} ${a.part} adds ${a.defect} ${a.input} → ${a.count} at ${a.ids.join(', ')}${faces.size ? `, on the face ${[...faces].join(', ')}` : ''}, and a tessellate job's input has no mesh and so no defect`);
  }
  return { found, readings };
}

const linear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
function oklab(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => linear(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function nearestRole(def, hex) {
  const target = oklab(hex);
  let best;
  for (const role of Object.keys(def.roles ?? {}).sort()) {
    const color = def.palette?.[def.roles[role]];
    if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) continue;
    const d = Math.hypot(...oklab(color.toLowerCase()).map((c, k) => c - target[k]));
    if (!best || d < best.d) best = { role, d };
  }
  return best?.role;
}

export function lookHolds(params, mesh, reportBytes, lookBytes, named) {
  const report = JSON.parse(Buffer.from(reportBytes).toString('utf8'));
  const look = JSON.parse(Buffer.from(lookBytes).toString('utf8'));
  const found = [];
  const colors = new Set();
  const nodes = nodesOf(mesh);
  for (const node of nodes) for (const c of node.colors) if (c) colors.add(c);
  for (const body of bodiesOf(nodes, reportOf(reportBytes))) {
    const part = (report?.parts ?? []).find((p) => p.id === body.id);
    const own = body.colors.find(Boolean) ?? null;
    const said = typeof part?.color === 'string' ? part.color.toLowerCase() : null;
    if (part && said !== own) found.push(`tessellate.look: the part ${body.id}'s mesh is colored ${own}, and the report says ${part.color}`);
  }
  let def;
  if (params.look !== 'generated') {
    if (named.length !== 1) return [...found, `tessellate.look: the look ${params.look} is named, so its look@1 file is the job's one input look`];
    def = JSON.parse(Buffer.from(named[0]).toString('utf8'));
    if (JSON.stringify(def) !== JSON.stringify(look)) found.push(`tessellate.look: the look written isn't the named look ${params.look}`);
  }
  for (const color of [...colors].sort()) {
    const role = def ? nearestRole(def, color) : `cad_${color.slice(1)}`;
    if (!def && (String(look.palette?.[role] ?? '').toLowerCase() !== color || look.roles?.[role] !== role)) found.push(`tessellate.look: the CAD color ${color} has no data role ${role} of that color in the generated look`);
    if (STATES.includes(role)) found.push(`tessellate.look: the CAD color ${color} became the status role ${role}`);
    const mapped = (report?.colors ?? []).find((c) => String(c.color).toLowerCase() === color);
    if (mapped?.role !== role) found.push(`tessellate.look: the report maps the CAD color ${color} to ${mapped?.role ?? 'nothing'}, not its role ${role}`);
  }
  for (const state of STATES) if (look.roles && Object.hasOwn(look.roles, state)) found.push(`tessellate.look: the look gives the status state ${state} a data role`);
  return found;
}
