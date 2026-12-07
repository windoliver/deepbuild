import { createHash } from 'node:crypto';
import { Refused } from './world.mjs';

const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const CAP = 4096;
export const mm = (v) => Math.sign(v) * Math.floor(Math.abs(v) * 1000 + 0.5);

const FUNCTIONS = {
  max: [2, (a, b) => (Number.isNaN(a) ? b : Number.isNaN(b) ? a : Math.max(a, b))],
  min: [2, (a, b) => (Number.isNaN(a) ? b : Number.isNaN(b) ? a : Math.min(a, b))],
  abs: [1, Math.abs],
  sign: [1, (x) => (Number.isNaN(x) ? NaN : x > 0 ? 1 : x < 0 ? -1 : 0)],
  floor: [1, Math.floor],
  ceil: [1, Math.ceil],
  sqrt: [1, Math.sqrt],
};

export function field(text) {
  const tokens = text.match(/\d+\.?\d*(?:[eE][-+]?\d+)?|\.\d+(?:[eE][-+]?\d+)?|[A-Za-z_][A-Za-z0-9_]*(?:\.[xyz])?|[-+*/(),]|\S/g) ?? [];
  let at = 0;
  const fail = (why) => { throw new Refused(`the plate's height ${JSON.stringify(text)} is no expression the navigate job reads: ${why}`); };
  const take = (t) => (tokens[at] === t ? (at++, true) : false);
  const sum = () => {
    let left = product();
    for (;;) {
      if (take('+')) { const [l, r] = [left, product()]; left = (x, z) => l(x, z) + r(x, z); } else if (take('-')) { const [l, r] = [left, product()]; left = (x, z) => l(x, z) - r(x, z); } else return left;
    }
  };
  const product = () => {
    let left = unary();
    for (;;) {
      if (take('*')) { const [l, r] = [left, unary()]; left = (x, z) => l(x, z) * r(x, z); } else if (take('/')) { const [l, r] = [left, unary()]; left = (x, z) => l(x, z) / r(x, z); } else return left;
    }
  };
  const unary = () => {
    if (take('-')) { const v = unary(); return (x, z) => -v(x, z); }
    if (take('+')) return unary();
    return atom();
  };
  const atom = () => {
    const t = tokens[at++];
    if (t === undefined) fail('it ends early');
    if (t === '(') { const v = sum(); if (!take(')')) fail('a bracket is left open'); return v; }
    if (/^[\d.]/.test(t)) { const v = Number(t); return () => v; }
    if (t === 'position.x') return (x) => x;
    if (t === 'position.z') return (_x, z) => z;
    if (t === 'position.y') return () => 0;
    const f = FUNCTIONS[t];
    if (!f || !take('(')) fail(`it names ${t}`);
    const args = [sum()];
    while (take(',')) args.push(sum());
    if (!take(')') || args.length !== f[0]) fail(`${t} takes ${f[0]} arguments`);
    return args.length === 1 ? (x, z) => f[1](args[0](x, z)) : (x, z) => f[1](args[0](x, z), args[1](x, z));
  };
  const v = sum();
  if (at !== tokens.length) fail(`it runs on at ${tokens[at]}`);
  return v;
}

const sides = (size, spacing) => {
  const n = size / spacing;
  const near = Math.round(n);
  return Math.abs(n - near) <= 1e-9 * Math.max(near, 1) ? Math.max(near, 1) : Math.ceil(n);
};

export function readPlate(doc) {
  const t = doc?.params?.terrain;
  if (!t || typeof t.height !== 'string' && typeof t.height !== 'number') throw new Refused('the plate@1 item has no terrain whose height is a number or an expression over position');
  const size = t.size;
  if (!Array.isArray(size) || size.length !== 2 || !size.every((v) => Number.isFinite(v) && v > 0)) throw new Refused('the plate\'s terrain size is no [x, z] in metres');
  const spacing = t.spacing ?? 1;
  const [nc, nr] = [sides(size[0], spacing), sides(size[1], spacing)];
  if (nc > CAP || nr > CAP) throw new Refused(`the plate's terrain holds over ${CAP} cells a side`);
  const [cols, rows] = [nc + 1, nr + 1];
  const height = typeof t.height === 'number' ? () => t.height : field(t.height);
  const heights = new Float64Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const v = height(size[0] * (c / (cols - 1) - 0.5), size[1] * (r / (rows - 1) - 0.5));
      if (!Number.isFinite(v)) throw new Refused(`the plate's height at sample (${c}, ${r}) is ${v}`);
      heights[r * cols + c] = v;
    }
  }
  return { cols, rows, size, spacing, heights };
}

export function plateSource({ cols, rows, size, heights }) {
  const b = Buffer.alloc(16 + 4 * heights.length);
  b.writeUInt32LE(cols, 0);
  b.writeUInt32LE(rows, 4);
  b.writeFloatLE(size[0], 8);
  b.writeFloatLE(size[1], 12);
  heights.forEach((h, n) => b.writeInt32LE(mm(h), 16 + 4 * n));
  return createHash('sha256').update(b).digest();
}

export function heightAt({ cols, rows, heights, size }, x, z) {
  const u = (x / size[0] + 0.5) * (cols - 1);
  const v = (z / size[1] + 0.5) * (rows - 1);
  if (u < 0 || v < 0 || u > cols - 1 || v > rows - 1) return null;
  const c = Math.min(Math.floor(u), cols - 2);
  const r = Math.min(Math.floor(v), rows - 2);
  const [fu, fv] = [u - c, v - r];
  const h = (cc, rr) => heights[rr * cols + cc];
  return fu + fv <= 1
    ? h(c, r) + fu * (h(c + 1, r) - h(c, r)) + fv * (h(c, r + 1) - h(c, r))
    : h(c + 1, r + 1) + (1 - fu) * (h(c, r + 1) - h(c + 1, r + 1)) + (1 - fv) * (h(c + 1, r) - h(c + 1, r + 1));
}

export function plateCells(plate, cell) {
  const { size } = plate;
  const [i0, k0] = [Math.ceil(-size[0] / 2 / cell - 1e-9), Math.ceil(-size[1] / 2 / cell - 1e-9)];
  const [i1, k1] = [Math.floor(size[0] / 2 / cell + 1e-9), Math.floor(size[1] / 2 / cell + 1e-9)];
  const [width, depth] = [i1 - i0, k1 - k0];
  if (width <= 0 || depth <= 0) throw new Refused(`the plate's ${size[0]} × ${size[1]} m holds no cell of ${cell} m`);
  const floors = new Int32Array(width * depth);
  for (let k = 0; k < depth; k++) {
    for (let i = 0; i < width; i++) floors[k * width + i] = mm(heightAt(plate, (i0 + i + 0.5) * cell, (k0 + k + 0.5) * cell));
  }
  return { width, depth, i0, k0, floors };
}

export function plateGraph(cells, { cell, slope, climb, depth: [low, high] = [-Infinity, Infinity], water, slopeCost = 0 }) {
  const { width, depth, floors } = cells;
  const steep = mm(cell * Math.tan((slope * Math.PI) / 180));
  const up = mm(climb);
  const level = water ? mm(water.level) : null;
  const at = (i, k) => floors[k * width + i];
  const inside = (i, k) => i >= 0 && k >= 0 && i < width && k < depth;
  const walkable = Array.from(floors, (f, n) => {
    const [i, k] = [n % width, Math.floor(n / width)];
    const wet = level === null ? 0 : level - f;
    if (wet < mm(low) || wet > mm(high)) return false;
    return SIDES.every(([dx, dz]) => !inside(i + dx, k + dz) || Math.abs(at(i + dx, k + dz) - f) <= steep);
  });
  const nodes = [];
  const index = new Int32Array(floors.length).fill(-1);
  for (let n = 0; n < floors.length; n++) {
    if (!walkable[n]) continue;
    index[n] = nodes.length;
    nodes.push({ i: cells.i0 + (n % width), k: cells.k0 + Math.floor(n / width), floor: floors[n] });
  }
  const links = [];
  for (let n = 0; n < floors.length; n++) {
    if (index[n] < 0) continue;
    const [i, k] = [n % width, Math.floor(n / width)];
    for (const [dx, dz] of [[0, -1], [-1, 0], [1, 0], [0, 1]]) {
      if (!inside(i + dx, k + dz)) continue;
      const m = (k + dz) * width + i + dx;
      const rise = floors[m] - floors[n];
      if (index[m] >= 0 && Math.abs(rise) <= up) links.push({ a: index[n], b: index[m], dx, dz, rise, extra: slopeCost * Math.max(0, rise) });
    }
  }
  links.sort((p, q) => p.a - q.a || p.b - q.b);
  return { nodes, links };
}
