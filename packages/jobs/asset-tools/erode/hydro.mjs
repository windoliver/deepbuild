import { encodeGrey16 } from './png16.mjs';
import { KM2, network } from './network.mjs';

const HALVINGS = 30;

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

function carved(grid, net) {
  const { cols, rows, spacing, h } = grid;
  const { curves, surface, wide, freeboard } = net;
  const bed = Float64Array.from(h);
  for (const c of curves) {
    for (const i of c.cells) {
      const w = wide(i);
      const floor = surface[i] - Math.min(freeboard, w / 10);
      const reach = Math.max(w / 2, spacing / 2);
      const steps = Math.floor(reach / spacing);
      const [c0, r0] = [i % cols, (i / cols) | 0];
      for (let r = Math.max(0, r0 - steps); r <= Math.min(rows - 1, r0 + steps); r++) {
        for (let q = Math.max(0, c0 - steps); q <= Math.min(cols - 1, c0 + steps); q++) {
          const j = r * cols + q;
          if (Math.hypot(q - c0, r - r0) * spacing <= reach) bed[j] = Math.min(bed[j], floor);
        }
      }
    }
  }
  return bed;
}

function crossing(f, lo, hi) {
  for (let k = 0; k < HALVINGS; k++) {
    const mid = (lo + hi) / 2;
    if (f(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}

function curvesOf(grid, net, at, bed) {
  const { cols } = grid;
  const { curves, surface, area, lake, lakes, wide } = net;
  const idOf = (i) => `${i % cols},${(i / cols) | 0}`;
  const owner = new Map();
  for (const c of curves) for (const i of c.cells) owner.set(i, c);
  return curves.map((c) => {
    const point = (xz, s, a, w) => ({ x: xz[0], z: xz[1], ground: at.ground(bed, xz[0], xz[1]), surface: s, area: a / KM2, width: w });
    const points = c.cells.map((i) => point(at.xz(i), surface[i], area[i], wide(i)));
    const last = c.cells[c.cells.length - 1];
    const w = wide(last);
    let to = null;
    if (c.into >= 0 && lake[c.into] >= 0) {
      const level = lakes[lake[c.into]].level;
      const [a, b] = [at.xz(last), at.xz(c.into)];
      const along = (k) => [a[0] + k * (b[0] - a[0]), a[1] + k * (b[1] - a[1])];
      const dry = (k) => at.ground(bed, ...along(k)) >= level;
      if (dry(0) && !dry(1)) points.push(point(along(crossing(dry, 0, 1)), level, area[last], w));
    } else if (c.into >= 0) {
      to = idOf(owner.get(c.into).cells.at(-1));
      points.push(point(at.xz(c.into), surface[c.into], area[last], w));
    }
    return { id: idOf(last), to, points, head: c.cells[0] };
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

function ribbons(curves, at, bed, mesh) {
  for (const { points } of curves) {
    if (points.length < 2) continue;
    const base = mesh.count();
    points.forEach((p, k) => {
      const a = points[Math.max(0, k - 1)];
      const b = points[Math.min(points.length - 1, k + 1)];
      const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      const t = [(b.x - a.x) / len, (b.z - a.z) / len];
      for (const side of [-1, 1]) {
        const n = [-t[1] * side, t[0] * side];
        const wet = (d) => at.ground(bed, p.x + n[0] * d, p.z + n[1] * d) <= p.surface;
        const d = wet(p.width / 2) ? p.width / 2 : crossing(wet, 0, p.width / 2);
        mesh.vertex([p.x + n[0] * d, p.surface, p.z + n[1] * d], t);
      }
    });
    for (let k = 0; k + 1 < points.length; k++) {
      const [l0, r0, l1, r1] = [base + 2 * k, base + 2 * k + 1, base + 2 * k + 2, base + 2 * k + 3];
      mesh.tri(l0, r0, l1);
      mesh.tri(r0, r1, l1);
    }
  }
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
  const bed = carved(grid, net);
  const curves = curvesOf(grid, net, at, bed);
  const mesh = meshOf();
  ribbons(curves, at, bed, mesh);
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
