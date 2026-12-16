import { encodeGrey16 } from './png16.mjs';
import { KM2, network } from './network.mjs';

const HALVINGS = 30;
const BANK = 0.5;
const BANKS = 4;

function writeGlb(json, bin) {
  const pad = (buf, fill) => Buffer.concat([buf, Buffer.alloc((4 - (buf.length % 4)) % 4, fill)]);
  const text = pad(Buffer.from(JSON.stringify(json), 'utf8'), 0x20);
  const data = pad(Buffer.from(bin), 0);
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + text.length + (data.length ? 8 + data.length : 0), 8);
  const chunk = (type, body) => { const h = Buffer.alloc(8); h.writeUInt32LE(body.length, 0); h.writeUInt32LE(type, 4); return [h, body]; };
  return Buffer.concat([head, ...chunk(0x4e4f534a, text), ...(data.length ? chunk(0x004e4942, data) : [])]);
}

function placed({ cols, rows, spacing }) {
  const x0 = -(cols - 1) * spacing / 2;
  const z0 = -(rows - 1) * spacing / 2;
  const xz = (i) => [x0 + (i % cols) * spacing, z0 + ((i / cols) | 0) * spacing];
  const ground = (h, x, z) => {
    const u = (x - x0) / spacing;
    const v = (z - z0) / spacing;
    const c = Math.max(0, Math.min(cols - 2, Math.floor(u)));
    const r = Math.max(0, Math.min(rows - 2, Math.floor(v)));
    const [fu, fv] = [u - c, v - r];
    const at = (cc, rr) => h[rr * cols + cc];
    if (fu + fv <= 1) return at(c, r) + fu * (at(c + 1, r) - at(c, r)) + fv * (at(c, r + 1) - at(c, r));
    return at(c + 1, r + 1) + (1 - fu) * (at(c, r + 1) - at(c + 1, r + 1)) + (1 - fv) * (at(c + 1, r) - at(c + 1, r + 1));
  };
  return { xz, ground };
}

function carved(grid, at, curves, freeboard) {
  const { cols, rows, spacing, h } = grid;
  const bed = Float64Array.from(h);
  const [x0, z0] = at.xz(0);
  for (const { points } of curves) {
    const last = points.length - 2;
    for (let k = 0; k <= last; k++) {
      const [a, b] = [points[k], points[k + 1]];
      const [dx, dz] = [b.x - a.x, b.z - a.z];
      const len2 = dx * dx + dz * dz || 1;
      const reach = Math.max(a.width, b.width) / 2 + BANKS * spacing;
      const [q0, q1] = [Math.min(a.x, b.x) - reach, Math.max(a.x, b.x) + reach].map((x) => (x - x0) / spacing);
      const [r0, r1] = [Math.min(a.z, b.z) - reach, Math.max(a.z, b.z) + reach].map((z) => (z - z0) / spacing);
      for (let r = Math.max(0, Math.ceil(r0)); r <= Math.min(rows - 1, Math.floor(r1)); r++) {
        for (let q = Math.max(0, Math.ceil(q0)); q <= Math.min(cols - 1, Math.floor(q1)); q++) {
          const j = r * cols + q;
          const [x, z] = at.xz(j);
          const u = ((x - a.x) * dx + (z - a.z) * dz) / len2;
          if ((u < 0 && k === 0) || (u > 1 && k === last)) continue;
          const t = Math.max(0, Math.min(1, u));
          const d = Math.hypot(x - a.x - t * dx, z - a.z - t * dz);
          const w = a.width + t * (b.width - a.width);
          if (d > w / 2 + BANKS * spacing) continue;
          const surface = a.surface + t * (b.surface - a.surface);
          const sunk = d < w / 2 ? surface - Math.min(freeboard, w / 10) * (1 - (2 * d / w) ** 2) : surface + (d - w / 2) * BANK;
          bed[j] = Math.min(bed[j], sunk);
        }
      }
    }
  }
  return bed;
}

function clipped(poly, tri) {
  const turn = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  const sign = Math.sign(turn(...tri));
  let out = poly;
  for (let k = 0; k < 3 && out.length; k++) {
    const [a, b] = [tri[k], tri[(k + 1) % 3]];
    const side = (p) => sign * turn(a, b, p);
    const kept = [];
    out.forEach((p, n) => {
      const q = out[(n + 1) % out.length];
      const [sp, sq] = [side(p), side(q)];
      if (sp >= 0) kept.push(p);
      if ((sp >= 0) !== (sq >= 0)) kept.push([p[0] + (sp / (sp - sq)) * (q[0] - p[0]), p[1] + (sp / (sp - sq)) * (q[1] - p[1])]);
    });
    out = kept;
  }
  return out;
}

function drained(grid, at, bed, tris) {
  const { cols, rows, spacing } = grid;
  const [x0, z0] = at.xz(0);
  const node = (c, r) => r * cols + c;
  for (const tri of tris) {
    const [[ax, ay, az], [bx, by, bz], [cx, cy, cz]] = tri;
    const det = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
    if (Math.abs(det) < 1e-12) continue;
    const gx = ((by - ay) * (cz - az) - (cy - ay) * (bz - az)) / det;
    const gz = ((bx - ax) * (cy - ay) - (cx - ax) * (by - ay)) / det;
    const plane = (x, z) => ay + gx * (x - ax) + gz * (z - az);
    const flat = tri.map(([x, , z]) => [x, z]);
    const xs = flat.map((v) => (v[0] - x0) / spacing);
    const zs = flat.map((v) => (v[1] - z0) / spacing);
    for (let r = Math.max(0, Math.floor(Math.min(...zs))); r <= Math.min(rows - 2, Math.floor(Math.max(...zs))); r++) {
      for (let c = Math.max(0, Math.floor(Math.min(...xs))); c <= Math.min(cols - 2, Math.floor(Math.max(...xs))); c++) {
        for (const cell of [[node(c, r), node(c, r + 1), node(c + 1, r)], [node(c, r + 1), node(c + 1, r + 1), node(c + 1, r)]]) {
          const corners = cell.map((i) => at.xz(i));
          const over = clipped(flat, corners);
          if (over.length < 3) continue;
          const excess = cell.map((i, k) => bed[i] - plane(...corners[k]));
          if (excess.every((e) => e <= 0)) continue;
          const [[px, pz], [qx, qz], [sx, sz]] = corners;
          const area = (qx - px) * (sz - pz) - (sx - px) * (qz - pz);
          let keep = 1;
          for (const [x, z] of over) {
            const l1 = ((x - px) * (sz - pz) - (sx - px) * (z - pz)) / area;
            const l2 = ((qx - px) * (z - pz) - (x - px) * (qz - pz)) / area;
            const weights = [1 - l1 - l2, l1, l2];
            const [wet, dry] = [0, 1].map((up) => excess.reduce((m, e, k) => ((e > 0) === !!up ? m + Math.max(0, weights[k]) * e : m), 0));
            if (dry > 1e-12) keep = Math.min(keep, Math.max(0, -wet / dry));
          }
          if (keep >= 1) continue;
          cell.forEach((i, k) => { if (excess[k] > 0) bed[i] = plane(...corners[k]) + keep * excess[k]; });
        }
      }
    }
  }
}

function crossing(f, lo, hi) {
  for (let k = 0; k < HALVINGS; k++) {
    const mid = (lo + hi) / 2;
    if (f(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}

function curvesOf(grid, net, at) {
  const { cols, h } = grid;
  const { curves, surface, area, lake, lakes, wide } = net;
  const idOf = (i) => `${i % cols},${(i / cols) | 0}`;
  const owner = new Map();
  for (const c of curves) for (const i of c.cells) owner.set(i, c);
  return curves.map((c) => {
    const point = (xz, s, a, w) => ({ x: xz[0], z: xz[1], ground: null, surface: s, area: a / KM2, width: w });
    const points = c.cells.map((i) => point(at.xz(i), surface[i], area[i], wide(i)));
    const last = c.cells[c.cells.length - 1];
    const w = wide(last);
    let to = null;
    if (c.into >= 0 && lake[c.into] >= 0) {
      const level = lakes[lake[c.into]].level;
      const [a, b] = [at.xz(last), at.xz(c.into)];
      const along = (k) => [a[0] + k * (b[0] - a[0]), a[1] + k * (b[1] - a[1])];
      const dry = (k) => at.ground(h, ...along(k)) >= level;
      if (dry(0) && !dry(1)) points.push(point(along(crossing(dry, 0, 1)), level, area[last], w));
    } else if (c.into >= 0) {
      to = idOf(owner.get(c.into).cells.at(-1));
      points.push(point(at.xz(c.into), surface[c.into], area[last], w));
    }
    return { id: idOf(last), to, points, head: c.cells[0], mouth: c.into >= 0 && lake[c.into] >= 0 };
  });
}

function meshOf() {
  const pos = [];
  const flow = [];
  const idx = [];
  return {
    count: () => pos.length / 3,
    vertex: (p, f) => { pos.push(...p); flow.push(...f); },
    tri: (a, b, c) => idx.push(a, b, c),
    glb() {
      const p = Float32Array.from(pos);
      const f = Float32Array.from(flow);
      const i = Uint32Array.from(idx);
      const lo = [0, 1, 2].map((a) => p.reduce((m, v, k) => (k % 3 === a ? Math.min(m, v) : m), Infinity));
      const hi = [0, 1, 2].map((a) => p.reduce((m, v, k) => (k % 3 === a ? Math.max(m, v) : m), -Infinity));
      const bin = Buffer.concat([Buffer.from(p.buffer), Buffer.from(f.buffer), Buffer.from(i.buffer)]);
      return writeGlb({
        asset: { version: '2.0', generator: 'deep-hydro@1.0.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'water', mesh: 0 }],
        meshes: [{ name: 'water', primitives: [{ attributes: { POSITION: 0, _FLOW: 1 }, indices: 2, mode: 4 }] }],
        buffers: [{ byteLength: bin.length }],
        bufferViews: [
          { buffer: 0, byteOffset: 0, byteLength: p.byteLength, target: 34962 },
          { buffer: 0, byteOffset: p.byteLength, byteLength: f.byteLength, target: 34962 },
          { buffer: 0, byteOffset: p.byteLength + f.byteLength, byteLength: i.byteLength, target: 34963 },
        ],
        accessors: [
          { bufferView: 0, componentType: 5126, count: p.length / 3, type: 'VEC3', min: lo, max: hi },
          { bufferView: 1, componentType: 5126, count: f.length / 2, type: 'VEC2' },
          { bufferView: 2, componentType: 5125, count: i.length, type: 'SCALAR' },
        ],
      }, bin);
    },
  };
}

function ribbons(curves, mesh) {
  const tris = [];
  for (const { points } of curves) {
    if (points.length < 2) continue;
    const base = mesh.count();
    const edge = [];
    points.forEach((p, k) => {
      const a = points[Math.max(0, k - 1)];
      const b = points[Math.min(points.length - 1, k + 1)];
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const t = [(b.x - a.x) / len, (b.z - a.z) / len];
      for (const side of [-1, 1]) {
        const v = [p.x - t[1] * side * p.width / 2, p.surface, p.z + t[0] * side * p.width / 2];
        edge.push(v);
        mesh.vertex(v, t);
      }
    });
    for (let k = 0; k + 1 < points.length; k++) {
      const [l0, r0, l1, r1] = [2 * k, 2 * k + 1, 2 * k + 2, 2 * k + 3];
      mesh.tri(base + l0, base + r0, base + l1);
      mesh.tri(base + r0, base + r1, base + l1);
      tris.push([edge[l0], edge[r0], edge[l1]], [edge[r0], edge[r1], edge[l1]]);
    }
  }
  return tris;
}

function sheets(grid, net, at, mesh) {
  const { cols, rows, h } = grid;
  const { lake, lakes } = net;
  const corner = (c, r) => r * cols + c;
  for (let r = 0; r + 1 < rows; r++) {
    for (let c = 0; c + 1 < cols; c++) {
      const [p00, p10, p01, p11] = [corner(c, r), corner(c + 1, r), corner(c, r + 1), corner(c + 1, r + 1)];
      for (const tri of [[p00, p01, p10], [p01, p11, p10]]) {
        const wet = tri.find((i) => lake[i] >= 0);
        if (wet === undefined) continue;
        const level = lakes[lake[wet]].level;
        const poly = [];
        for (let k = 0; k < 3; k++) {
          const [p, q] = [tri[k], tri[(k + 1) % 3]];
          const [dp, dq] = [h[p] - level, h[q] - level];
          if (dp <= 0) poly.push(at.xz(p));
          if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) {
            const [a, b] = [at.xz(p), at.xz(q)];
            const s = dp / (dp - dq);
            poly.push([a[0] + s * (b[0] - a[0]), a[1] + s * (b[1] - a[1])]);
          }
        }
        if (poly.length < 3) continue;
        const base = mesh.count();
        for (const xz of poly) mesh.vertex([xz[0], level, xz[1]], [0, 0]);
        for (let k = 1; k + 1 < poly.length; k++) mesh.tri(base, base + k, base + k + 1);
      }
    }
  }
}

export function hydro(grid, params) {
  const net = { ...network(grid, params), freeboard: params.freeboard };
  const at = placed(grid);
  const curves = curvesOf(grid, net, at);
  const bed = carved(grid, at, curves, net.freeboard);
  const mesh = meshOf();
  const spills = new Set(net.lakes.map((l) => l.spill));
  const beyond = (p, q) => {
    const len = Math.hypot(p.x - q.x, p.z - q.z) || 1;
    return { ...p, x: p.x + ((p.x - q.x) / len) * grid.spacing, z: p.z + ((p.z - q.z) / len) * grid.spacing };
  };
  const drawn = curves.map(({ points, head, mouth }) => ({
    points: points.length < 2 ? points : [
      ...(spills.has(head) ? [beyond(points[0], points[1])] : []),
      ...points,
      ...(mouth ? [beyond(points.at(-1), points.at(-2))] : []),
    ],
  }));
  drained(grid, at, bed, ribbons(drawn, mesh));
  for (const { points } of curves) for (const p of points) p.ground = at.ground(bed, p.x, p.z);
  sheets(grid, net, at, mesh);
  let [lo, hi] = [Infinity, -Infinity];
  for (const v of bed) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  const grey = Uint16Array.from(bed, (v) => Math.round((hi > lo ? (v - lo) / (hi - lo) : 0) * 65535));
  const lakeJson = net.lakes.map((l, k) => {
    const out = curves.find((c) => c.head === l.spill);
    return { id: `lake-${k}`, level: l.level, spill: at.xz(l.spill), outlet: out ? out.id : null };
  });
  const rivers = curves.map(({ id, to, points }) => ({ id, to, points, curve: { points: points.map((p) => [p.x, p.surface, p.z]) } }));
  return {
    surface: mesh.glb(),
    bed: encodeGrey16(grid.cols, grid.rows, grey),
    'bed.f64': Buffer.from(bed.buffer, bed.byteOffset, bed.byteLength),
    rivers: Buffer.from(JSON.stringify({ curves: rivers })),
    lakes: Buffer.from(JSON.stringify({ lakes: lakeJson })),
    receipt: Buffer.from(JSON.stringify({ size: [grid.cols, grid.rows], spacing: grid.spacing, range: [lo, hi] })),
  };
}
