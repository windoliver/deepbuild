import { writeGlb } from '../../../packages/jobs/game/vehicle/glb.mjs';

const power = (x, e) => Math.sign(x) * Math.abs(x) ** e;
export const quads = (rows, closed = false) => rows.slice(1).flatMap((row, i) => Array.from({ length: row.length - (closed ? 0 : 1) }, (_, j) => {
  const [a, b, c, d] = [rows[i][j], rows[i][(j + 1) % row.length], row[(j + 1) % row.length], row[j]];
  return [[a, b, c], [a, c, d]];
}).flat());
export const flipped = (faces) => faces.map(([a, b, c]) => [a, c, b]);
export const mirrored = (faces) => flipped(faces.map((f) => f.map(([x, y, z]) => [-x, y, z])));
export const both = (faces) => [...faces, ...mirrored(faces)];
const moved = (faces, move) => faces.map((f) => f.map(move));
const normal = ([a, b, c]) => { const u = b.map((x, k) => x - a[k]), v = c.map((x, k) => x - a[k]); return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; };
const outward = (faces, centre) => faces.map((f) => (normal(f).reduce((s, n, k) => s + n * (f[0][k] + f[1][k] + f[2][k] - 3 * centre[k]), 0) < 0 ? [f[0], f[2], f[1]] : f));
const sliver = (f) => Math.hypot(...normal(f)) < 1e-9;

export function welded(faces) {
  const at = new Map(), positions = [], order = [];
  for (const f of faces.filter((t) => !sliver(t))) for (const p of f) {
    const q = p.map((x) => Math.fround(Math.round(x * 1e5) / 1e5) + 0), k = q.join();
    if (!at.has(k)) { at.set(k, positions.length); positions.push(q); }
    order.push(at.get(k));
  }
  return { positions, order };
}

export function block(rows, { floor = false, nose = 0, tail = 0 } = {}) {
  const rings = rows.map(([y, w, front, rear]) => [[0, y, rear], [w - tail, y, rear], [w, y, rear + tail], [w, y, front - nose], [w - nose, y, front], [0, y, front]]);
  const lid = (ring) => ring.slice(1, -1).map((p, i) => [ring[0], p, ring[i + 2]]);
  const [low, high] = [rows[0], rows.at(-1)];
  return both(outward([...quads(rings), ...lid(rings.at(-1)), ...(floor ? lid(rings[0]) : [])], [0, (low[0] + high[0]) / 2, (low[2] + low[3]) / 2]));
}
export function slab([x0, x1], [y0, y1], [z0, z1]) {
  const at = (x, y, z) => [[x0, x1][x], [y0, y1][y], [z0, z1][z]];
  const sides = [[[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], [[1, 0, 0], [1, 0, 1], [1, 1, 1], [1, 1, 0]], [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]]];
  return both(outward(sides.flatMap((q) => { const [a, b, c, d] = q.map((i) => at(...i)); return [[a, b, c], [a, c, d]]; }), [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2]));
}

const DECK = 0.6;
const tub = () => [
  ...block([[0.24, 0.42, 1.5, -1.5], [0.4, 0.64, 1.88, -1.88], [0.52, 0.64, 1.9, -1.9], [DECK, 0.57, 1.8, -1.8]], { floor: true, nose: 0.16, tail: 0.16 }),
  ...block([[DECK, 0.5, 1.72, 0.62], [0.72, 0.5, 1.66, 0.62], [0.82, 0.44, 1.44, 0.62], [0.87, 0.36, 0.98, 0.62]], { nose: 0.1 }),
  ...block([[DECK, 0.5, -0.92, -1.72], [0.78, 0.5, -0.92, -1.64], [0.9, 0.4, -0.96, -1.4]], { tail: 0.1 }),
  ...slab([0.5, 0.56], [DECK, 0.76], [-0.92, 0.62]),
];

export function blob([cx, cy, cz], [hx, hy, hz], e = 0.4, n = 12, m = 8, tilt = 0) {
  const rows = Array.from({ length: m + 1 }, (_, i) => Array.from({ length: n }, (_, j) => {
    const v = -Math.PI / 2 + (Math.PI * i) / m, u = (2 * Math.PI * j) / n, r = i % m ? power(Math.cos(v), e) : 0;
    const [x, y, z] = [hx * r * power(Math.cos(u), e), hy * power(Math.sin(v), e), hz * r * power(Math.sin(u), e)];
    return [cx + x, cy + y * Math.cos(tilt) + z * Math.sin(tilt), cz - y * Math.sin(tilt) + z * Math.cos(tilt)];
  }));
  return flipped(quads(rows, true));
}

export function tube(path, r, n, shape = 'half') {
  const sub = (a, b) => a.map((x, k) => x - b[k]), unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const ring = shape === 'ring', middle = (p) => !ring && p[0] === 0;
  const at = (i) => path[ring ? (i + path.length) % path.length : Math.max(0, Math.min(path.length - 1, i))];
  let side = [0, 0, 1];
  const rows = path.map((p, i) => {
    const step = sub(at(i + 1), at(i - 1)), along = middle(p) ? [Math.sign(step[0]), 0, 0] : unit(step), up = unit(cross(along, Math.abs(along[2]) > 0.9 ? [0, 1, 0] : side));
    side = unit(cross(up, along));
    return Array.from({ length: n }, (_, j) => { const a = (2 * Math.PI * j) / n; return p.map((x, k) => x + r * (Math.cos(a) * up[k] + Math.sin(a) * side[k])); });
  });
  if (ring) return flipped(quads([...rows, rows[0]], true));
  const cap = middle(path[0]) ? [] : rows[0].map((q, j) => [q, path[0], rows[0][(j + 1) % n]]);
  return both(flipped([...quads(rows, true), ...cap]));
}

const SIDES = 48;
export const R = 0.36;
const TYRE = [[-0.12, 0.21], [-0.13, 0.29], [-0.115, 0.335], [-0.08, R], [0, R], [0.08, R], [0.115, 0.335], [0.13, 0.29], [0.12, 0.21]];
const RIM = [[0.12, 0.21], [0.085, 0.195], [0.07, 0.09], [0.1, 0.05], [0.105, 0]];
const INNER = [[-0.09, 0], [-0.09, 0.19], [-0.12, 0.21]];
function lathe(profile, sectors) {
  const at = ([x, r], k) => { const a = (2 * Math.PI * (k % SIDES)) / SIDES; return [x, r * Math.cos(a), r * Math.sin(a)]; };
  return profile.slice(1).flatMap((q, i) => sectors.flatMap((k) => { const [a, b, c, d] = [at(profile[i], k), at(q, k), at(q, k + 1), at(profile[i], k + 1)]; return [[a, b, c], [a, c, d]]; }));
}
const all = Array.from({ length: SIDES }, (_, k) => k);
export function wheel(outer) {
  const face = outer > 0 ? (f) => flipped(f) : (f) => flipped(mirrored(f));
  const [marked, dark] = [(k) => k < 3, (k) => k % 12 < 4];
  return [
    { faces: face(lathe(TYRE, all.filter((k) => !marked(k)))), material: 1 }, { faces: face(lathe(TYRE, all.filter(marked))), material: 2 },
    { faces: face([...lathe(RIM, all.filter((k) => !dark(k))), ...lathe(INNER, all)]), material: 3 }, { faces: face(lathe(RIM, all.filter(dark))), material: 6 },
  ];
}

function fender(z) {
  const arc = (r) => Array.from({ length: 11 }, (_, i) => { const a = (Math.PI * (25 + 13 * i)) / 180; return [r * Math.sin(a), z + r * Math.cos(a)]; });
  const [low, high] = [arc(0.45), arc(0.475)];
  const plate = (ring, lift = 0) => ring.map(([y, zz]) => [0.5, 0.62, 0.76, 0.9].map((x, i) => [x, R + y - (i === 3 ? 0.02 : 0) + lift, zz]));
  const [under, over] = [plate(low), plate(high)];
  const rim = [...under.map((r) => r[0]), ...under.at(-1).slice(1), ...under.slice(0, -1).reverse().map((r) => r[3]), ...under[0].slice(1, -1).reverse()];
  const rimOver = [...over.map((r) => r[0]), ...over.at(-1).slice(1), ...over.slice(0, -1).reverse().map((r) => r[3]), ...over[0].slice(1, -1).reverse()];
  return [...quads(over), ...flipped(quads(under)), ...flipped(quads([rim, rimOver], true))];
}

function screen() {
  const at = (u, v, d) => { const w = 0.56 - 0.06 * v; return [w * (2 * u - 1), 0.85 + 0.38 * v, 0.7 - 0.27 * v - 0.12 * (2 * u - 1) ** 2 + d]; };
  const sheet = (d) => Array.from({ length: 5 }, (_, j) => Array.from({ length: 11 }, (_, i) => at(i / 10, j / 4, d)));
  const [front, back] = [sheet(0.012), sheet(0)];
  const half = (s) => [...s[0].slice(5), ...s.slice(1).map((r) => r.at(-1)), ...s.at(-1).slice(5, 10).reverse()].map(([x, y, z]) => [Math.abs(x) < 1e-9 ? 0 : x, y, z]);
  const edge = (s) => [...s[0], ...s.slice(1).map((r) => r.at(-1)), ...[...s.at(-1)].reverse().slice(1), ...s.slice(1, -1).reverse().map((r) => r[0])];
  return { faces: [...quads(front), ...flipped(quads(back)), ...flipped(quads([edge(front), edge(back)], true))], frame: half(sheet(0.006)) };
}

const arch = (points, n = 6) => points.flatMap((p, i) => (i === 0 || i === points.length - 1 ? [p] : Array.from({ length: n + 1 }, (_, k) => {
  const t = k / n, [a, c] = [points[i - 1], points[i + 1]].map((q) => { const d = Math.hypot(...q.map((x, j) => x - p[j])); return p.map((x, j) => x + ((q[j] - x) * 0.14) / d); });
  return p.map((x, j) => a[j] * (1 - t) ** 2 + 2 * x * t * (1 - t) + c[j] * t * t);
})));

export const MATERIALS = [
  ['paint', [0.85, 0.3, 0.04, 1], 0, 0.35], ['tyre', [0.03, 0.03, 0.032, 1], 0, 0.9], ['mark', [0.9, 0.9, 0.86, 1], 0, 0.7], ['rim', [0.72, 0.73, 0.75, 1], 0.6, 0.35],
  ['glass', [0.35, 0.5, 0.56, 1], 0, 0.1], ['lamp', [1, 0.93, 0.72, 1], 0, 0.3], ['trim', [0.09, 0.09, 0.1, 1], 0.2, 0.6], ['seat', [0.32, 0.2, 0.12, 1], 0, 0.8],
].map(([name, baseColorFactor, metallicFactor, roughnessFactor]) => ({ name, pbrMetallicRoughness: { baseColorFactor, metallicFactor, roughnessFactor } }));

export function buggy({ merged = false } = {}) {
  const { faces: pane, frame } = screen();
  const ring = Array.from({ length: 20 }, (_, i) => { const a = (2 * Math.PI * i) / 20; return [0.32 + 0.15 * Math.cos(a), 0.98 + 0.13 * Math.sin(a), 0.32 - 0.06 * Math.sin(a)]; });
  const seat = (x) => [...blob([x, 0.66, -0.26], [0.22, 0.08, 0.26]), ...blob([x, 0.93, -0.58], [0.22, 0.28, 0.07], 0.4, 12, 8, -0.2)];
  const [lamp, tail] = [blob([0.34, 0.7, 1.71], [0.1, 0.1, 0.07], 0.9, 12, 8), blob([0.34, 0.69, -1.7], [0.09, 0.05, 0.04], 0.6, 12, 6)];
  const hubs = { wheel_fl: [0.76, R, 1.2], wheel_fr: [-0.76, R, 1.2], wheel_rl: [0.76, R, -1.2], wheel_rr: [-0.76, R, -1.2] };
  const wheels = Object.entries(hubs).map(([name, at]) => ({ name, at, primitives: wheel(at[0]) }));
  const parts = [
    { name: 'body', primitives: [{ faces: tub(), material: 0 }] }, ...(merged ? [] : wheels),
    { name: 'glass', primitives: [{ faces: pane, material: 4 }] },
    { name: 'light_fl', primitives: [{ faces: lamp, material: 5 }] }, { name: 'light_fr', primitives: [{ faces: mirrored(lamp), material: 5 }] },
    { name: 'light_rl', primitives: [{ faces: tail, material: 5 }] }, { name: 'light_rr', primitives: [{ faces: mirrored(tail), material: 5 }] },
    { name: 'interior', primitives: [{ faces: [...seat(0.32), ...seat(-0.32), ...blob([0, 0.8, 0.54], [0.48, 0.05, 0.08])], material: 7 }, { faces: tube(ring, 0.016, 6, 'ring'), material: 6 }] },
    { name: 'fenders', primitives: [{ faces: both([...fender(1.2), ...fender(-1.2)]), material: 0 }] },
    { name: 'bars', primitives: [{ faces: [...tube(frame, 0.018, 6), ...tube(arch([[0.53, 0.75, -0.84], [0.5, 1.28, -0.9], [0, 1.28, -0.9]]), 0.03, 8),
      ...tube(arch([[0.45, 0.46, 1.7], [0.62, 0.46, 2.02], [0, 0.46, 2.02]]), 0.035, 8), ...tube(arch([[0.42, 0.48, -1.7], [0.6, 0.48, -2.02], [0, 0.48, -2.02]]), 0.035, 8)], material: 6 }] },
  ];
  if (merged) parts[0].primitives.push(...wheels.flatMap((w) => w.primitives.map((p) => ({ ...p, faces: moved(p.faces, (v) => v.map((x, k) => x + w.at[k])) }))));
  const drawn = parts.map(({ name, at, primitives }) => ({
    name, ...(at && { translation: at }),
    primitives: primitives.map(({ faces, material }) => { const { positions, order } = welded(faces); return { material, attributes: { POSITION: positions }, order }; }),
  }));
  return writeGlb([{ name: 'buggy', children: drawn }], { json: { materials: MATERIALS } });
}
