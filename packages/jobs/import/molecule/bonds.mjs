import { elementOf } from './elements.mjs';

export const INSTANCES_MAX = 100000;
const SLACK = 0.45;
const PLANTED_CUTOFF = 1.6;

export const cutoffOf = (a, b, plant) => (plant === 'one-cutoff-1.6' ? PLANTED_CUTOFF : elementOf(a).radius + elementOf(b).radius + SLACK);

function packedCells(values, cell) {
  const raw = values.map((v) => Math.floor(v / cell));
  const distinct = [...new Set(raw)].sort((p, q) => p - q);
  const packed = new Map();
  let at = 1;
  distinct.forEach((c, n) => {
    if (n) at += Math.min(c - distinct[n - 1], 2);
    packed.set(c, at);
  });
  return { of: raw.map((c) => packed.get(c)), span: at + 2 };
}

export function radiiBonds(atoms, records, plant) {
  const named = new Set(records.flatMap((r) => [r.a, r.b]));
  const free = [...atoms.keys()].filter((row) => !named.has(row));
  const radius = free.map((row) => elementOf(atoms[row].element).radius);
  const xs = free.map((row) => atoms[row].x);
  const ys = free.map((row) => atoms[row].y);
  const zs = free.map((row) => atoms[row].z);
  const cell = plant === 'one-cutoff-1.6' ? PLANTED_CUTOFF : 2 * radius.reduce((top, r) => Math.max(top, r), 0) + SLACK;
  const [cx, cy, cz] = [xs, ys, zs].map((v) => packedCells(v, cell));
  const key = (i, j, k) => (i * cy.span + j) * cz.span + k;
  const buckets = new Map();
  free.forEach((_, n) => {
    const at = key(cx.of[n], cy.of[n], cz.of[n]);
    if (buckets.has(at)) buckets.get(at).push(n);
    else buckets.set(at, [n]);
  });
  const pairs = [];
  let count = 0;
  for (let n = 0; n < free.length; n += 1) {
    const near = [];
    for (let di = -1; di <= 1; di += 1) {
      for (let dj = -1; dj <= 1; dj += 1) {
        for (let dk = -1; dk <= 1; dk += 1) {
          for (const m of buckets.get(key(cx.of[n] + di, cy.of[n] + dj, cz.of[n] + dk)) ?? []) {
            if (m <= n) continue;
            const reach = plant === 'one-cutoff-1.6' ? PLANTED_CUTOFF : radius[n] + radius[m] + SLACK;
            if (Math.sqrt((xs[m] - xs[n]) ** 2 + (ys[m] - ys[n]) ** 2 + (zs[m] - zs[n]) ** 2) <= reach) near.push(m);
          }
        }
      }
    }
    near.sort((p, q) => p - q);
    for (const m of near) {
      count += 1;
      if (pairs.length <= INSTANCES_MAX) pairs.push({ a: free[n], b: free[m], order: 1 });
    }
  }
  return { pairs, count };
}
