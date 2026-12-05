import { readGlb, Refused, triangles, worldMatrices } from './gltf.mjs';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };

function mix(h) {
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
const draw = (seed, a, b, c) => mix(mix(mix(seed ^ 0x9e3779b9) ^ Math.imul(a + 1, 0x27d4eb2f)) ^ mix(Math.imul(b + 1, 0x165667b1) ^ c)) / 4294967296;

const SPLIT = 8;
const GOLDEN = 0.6180339887498949;
const R2 = [0.7548776662466927, 0.5698402909980532];

function bvh(tris) {
  const nodes = [];
  const build = (items) => {
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (const t of items) for (const p of t.p) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
    const node = { lo, hi };
    nodes.push(node);
    if (items.length <= 4) { node.items = items; return node; }
    const axis = [0, 1, 2].sort((a, b) => hi[b] - lo[b] - (hi[a] - lo[a]))[0];
    const sorted = [...items].sort((a, b) => a.c[axis] - b.c[axis] || a.i - b.i);
    const half = sorted.length >> 1;
    node.left = build(sorted.slice(0, half));
    node.right = build(sorted.slice(half));
    return node;
  };
  return build(tris);
}

function slab(node, o, inv, far) {
  let near = 0;
  let end = far;
  for (let k = 0; k < 3; k++) {
    let a = (node.lo[k] - o[k]) * inv[k];
    let b = (node.hi[k] - o[k]) * inv[k];
    if (a > b) [a, b] = [b, a];
    near = Math.max(near, a);
    end = Math.min(end, b);
    if (near > end) return false;
  }
  return true;
}

function hit(root, o, d, far = Infinity) {
  const inv = d.map((x) => 1 / x);
  let best = null;
  let reach = far;
  const stack = [root];
  while (stack.length) {
    const n = stack.pop();
    if (!slab(n, o, inv, reach)) continue;
    if (!n.items) { stack.push(n.left, n.right); continue; }
    for (const t of n.items) {
      const h = cross(d, t.e2);
      const det = dot(t.e1, h);
      if (Math.abs(det) < 1e-14) continue;
      const s = sub(o, t.p[0]);
      const u = dot(s, h) / det;
      if (u < 0 || u > 1) continue;
      const q = cross(s, t.e1);
      const v = dot(d, q) / det;
      if (v < 0 || u + v > 1) continue;
      const dist = dot(t.e2, q) / det;
      if (dist > 1e-6 && dist < reach) { reach = dist; best = { t, dist }; }
    }
  }
  return best;
}

function lightsOf(json) {
  const defs = json.extensions?.KHR_lights_punctual?.lights ?? [];
  const out = [];
  for (const [node, m] of worldMatrices(json)) {
    const at = json.nodes[node].extensions?.KHR_lights_punctual?.light;
    if (at === undefined) continue;
    const l = defs[at];
    if (!l) throw new Refused(`the scene's node ${node} names the light ${at}, which it doesn't hold`);
    const colour = (l.color ?? [1, 1, 1]).map((c) => c * (l.intensity ?? 1));
    if (l.type === 'directional') out.push({ kind: 'sun', towards: unit([-m[8], -m[9], -m[10]]), colour });
    else if (l.type === 'point') out.push({ kind: 'point', at: [m[12], m[13], m[14]], colour });
    else throw new Refused(`the light ${at} is a ${l.type} light; the tracer takes directional and point lights`);
  }
  return out;
}

function frame(n) {
  const t = Math.abs(n[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = unit(cross(t, n));
  return [u, cross(n, u)];
}

export function light(params, sceneBytes, probeBytes) {
  const glb = readGlb(sceneBytes);
  const probe = JSON.parse(Buffer.from(probeBytes).toString('utf8'));
  const cells = probe.cells;
  if (!Array.isArray(cells) || cells.length !== 3 || !cells.every((c) => Number.isInteger(c) && c >= 1 && c <= 64)) throw new Refused('the probe names its grid as cells [x, y, z], each 1 to 64');
  const { positions, indices, colours } = triangles(glb);
  const tris = [];
  for (let t = 0; t < indices.length; t += 3) {
    const p = [0, 1, 2].map((k) => [positions[indices[t + k] * 3], positions[indices[t + k] * 3 + 1], positions[indices[t + k] * 3 + 2]]);
    const e1 = sub(p[1], p[0]);
    const e2 = sub(p[2], p[0]);
    const nrm = cross(e1, e2);
    if (Math.hypot(...nrm) === 0) continue;
    tris.push({ i: t / 3, p, e1, e2, n: unit(nrm), albedo: colours[t / 3].slice(0, 3), c: [0, 1, 2].map((k) => (p[0][k] + p[1][k] + p[2][k]) / 3) });
  }
  const root = bvh(tris);
  const lights = lightsOf(glb.json);
  const sky = glb.json.scenes?.[glb.json.scene ?? 0]?.extras?.sky ?? [0, 0, 0];
  const seed = Number(BigInt.asUintN(32, BigInt(params.seed)));
  const direct = (p, n) => {
    const out = [0, 0, 0];
    for (const l of lights) {
      const to = l.kind === 'sun' ? l.towards.map((x) => -x) : sub(l.at, p);
      const dist = l.kind === 'sun' ? Infinity : Math.hypot(...to);
      const d = unit(to);
      const cos = dot(n, d);
      if (cos <= 0 || hit(root, p.map((x, k) => x + n[k] * 1e-5), d, dist)) continue;
      const fall = l.kind === 'sun' ? 1 : 1 / (dist * dist);
      for (let k = 0; k < 3; k++) out[k] += l.colour[k] * cos * fall;
    }
    return out;
  };
  const scatter = (n, stream, cell, bounce) => {
    const [u, v] = frame(n);
    const r1 = (stream * R2[0] + draw(seed, cell, bounce, 2)) % 1;
    const r2 = (stream * R2[1] + draw(seed, cell, bounce, 3)) % 1;
    const r = Math.sqrt(r1);
    const phi = 2 * Math.PI * r2;
    const z = Math.sqrt(1 - r1);
    return unit([0, 1, 2].map((k) => u[k] * r * Math.cos(phi) + v[k] * r * Math.sin(phi) + n[k] * z));
  };
  const surface = (o, d) => {
    const h = hit(root, o, d);
    if (!h) return null;
    const p = o.map((x, k) => x + d[k] * h.dist);
    const n = dot(h.t.n, d) < 0 ? h.t.n : h.t.n.map((x) => -x);
    return { p, n, albedo: h.t.albedo, lit: direct(p, n), from: p.map((x, k) => x + n[k] * 1e-5) };
  };
  const path = (o, d, cell, stream) => {
    const total = [0, 0, 0];
    const weight = [1, 1, 1];
    for (let bounce = 1; bounce <= params.bounces; bounce++) {
      const s = surface(o, d);
      if (!s) { for (let k = 0; k < 3; k++) total[k] += weight[k] * sky[k]; break; }
      for (let k = 0; k < 3; k++) { weight[k] *= s.albedo[k]; total[k] += (weight[k] * s.lit[k]) / Math.PI; }
      d = scatter(s.n, stream, cell, bounce);
      o = s.from;
    }
    return total;
  };
  const radiance = (o, d, cell, ray) => {
    const s = surface(o, d);
    if (!s) return [...sky];
    const total = [0, 1, 2].map((k) => (s.albedo[k] * s.lit[k]) / Math.PI);
    if (params.bounces < 1) return total;
    for (let j = 0; j < SPLIT; j++) {
      const stream = ray * SPLIT + j;
      const l = path(s.from, scatter(s.n, stream, cell, 0), cell, stream);
      for (let k = 0; k < 3; k++) total[k] += (s.albedo[k] * l[k]) / SPLIT;
    }
    return total;
  };
  const [lo, hi] = [probe.bounds.min, probe.bounds.max];
  const values = new Float32Array(cells[0] * cells[1] * cells[2] * 12);
  let cell = 0;
  for (let z = 0; z < cells[2]; z++) for (let y = 0; y < cells[1]; y++) for (let x = 0; x < cells[0]; x++, cell++) {
    const at = [x, y, z].map((i, k) => lo[k] + ((i + 0.5) / cells[k]) * (hi[k] - lo[k]));
    const sh = new Float64Array(12);
    for (let ray = 0; ray < params.rays; ray++) {
      const zc = 1 - (2 * (ray + draw(seed, cell, ray, 0))) / params.rays;
      const phi = 2 * Math.PI * ((ray * GOLDEN + draw(seed, cell, 0, 1)) % 1);
      const s = Math.sqrt(Math.max(0, 1 - zc * zc));
      const d = [s * Math.cos(phi), s * Math.sin(phi), zc];
      const l = radiance(at, d, cell, ray);
      const basis = [0.282095, 0.488603 * d[1], 0.488603 * d[2], 0.488603 * d[0]];
      for (let c = 0; c < 3; c++) for (let b = 0; b < 4; b++) sh[c * 4 + b] += (l[c] * basis[b] * 4 * Math.PI) / params.rays;
    }
    values.set(Array.from(sh, Math.fround), cell * 12);
  }
  const head = Buffer.from(`${JSON.stringify({ format: 'irradiance-grid@1', basis: 'sh-l1', channels: ['r', 'g', 'b'], cells, bounds: probe.bounds, probe: params.probe, rays: params.rays, bounces: params.bounces, seed: String(params.seed) })}\n`);
  const length = Buffer.alloc(4);
  length.writeUInt32LE(head.length, 0);
  return { grid: Buffer.concat([length, head, Buffer.from(values.buffer)]) };
}
