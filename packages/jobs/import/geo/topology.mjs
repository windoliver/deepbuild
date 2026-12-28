import { SegmentGrid, bounds, crossing, inside } from './rings.mjs';
import { ringPoints } from './shapes.mjs';

export const RADIUS_KM = 6371.0088;
const RAD = Math.PI / 180;

function sinIntegral(a, b) {
  const dl = (b[0] - a[0]) * RAD;
  if (dl === 0) return 0;
  const [pa, pb] = [a[1] * RAD, b[1] * RAD];
  const dp = pb - pa;
  return Math.abs(dp) < 1e-12 ? dl * Math.sin(pa) : (dl * (Math.cos(pa) - Math.cos(pb))) / dp;
}

function ringKm2(ring) {
  let s = 0;
  for (let i = 0; i < ring.length; i++) s -= sinIntegral(ring[i], ring[(i + 1) % ring.length]);
  return s * RADIUS_KM * RADIUS_KM;
}

export function periodsOf(shapes) {
  const starts = [...new Set(shapes.rows.flatMap((r) => [r.from, ...(Number.isFinite(r.to) ? [r.to] : [])]))].sort((a, b) => a - b);
  const alive = (at) => shapes.regions.map((r, g) => [g, r.rows.find((i) => shapes.rows[i].from <= at && (at < shapes.rows[i].to || Number.isNaN(shapes.rows[i].to)))]).filter(([, i]) => i !== undefined);
  return starts.map((at) => ({ at, held: alive(at) })).filter((p) => p.held.length).map((p, n) => {
    const to = p.held.map(([, i]) => shapes.rows[i].to).filter(Number.isFinite);
    return { ...p, n: n + 1, to: to.length ? Math.min(...to) : NaN };
  });
}

export const periodName = (p) => `period ${p.n} (from ${p.at}${Number.isFinite(p.to) ? ` to ${p.to}` : ''})`;

export function regionRings(shapes, g) {
  return shapes.regions[g].polygons.flat().map((ring) => ringPoints(shapes.arcs, ring));
}

function edgesOf(rings, owner) {
  return rings.flatMap((ring) => ring.map((p, i) => ({ a: p, b: ring[(i + 1) % ring.length], owner })));
}

function overlapKm2(A, B) {
  const ba = bounds(A.flat()), bb = bounds(B.flat());
  const lo = Math.max(ba[0], bb[0]), hi = Math.min(ba[2], bb[2]);
  if (!(hi > lo) || Math.max(ba[1], bb[1]) >= Math.min(ba[3], bb[3])) return 0;
  const edges = [...edgesOf(A, 0), ...edgesOf(B, 1)].filter((e) => e.a[0] !== e.b[0] && Math.max(e.a[0], e.b[0]) > lo && Math.min(e.a[0], e.b[0]) < hi);
  const xs = new Set([lo, hi]);
  for (const e of edges) for (const p of [e.a, e.b]) if (p[0] > lo && p[0] < hi) xs.add(p[0]);
  const grid = new SegmentGrid([lo, Math.min(ba[1], bb[1]), hi, Math.max(ba[3], bb[3])], edges.length);
  edges.forEach((e, i) => grid.add(e.a, e.b, i));
  edges.forEach((e, i) => grid.near(e.a, e.b, (j) => {
    if (j <= i || edges[j].owner === e.owner) return;
    const hit = crossing(e.a, e.b, edges[j].a, edges[j].b);
    if (hit?.proper && hit.at[0] > lo && hit.at[0] < hi) xs.add(hit.at[0]);
  }));
  const cuts = [...xs].sort((a, b) => a - b);
  const sorted = edges.map((e) => ({ ...e, x0: Math.min(e.a[0], e.b[0]), x1: Math.max(e.a[0], e.b[0]) })).sort((a, b) => a.x0 - b.x0);
  const yAt = (e, x) => e.a[1] + ((e.b[1] - e.a[1]) * (x - e.a[0])) / (e.b[0] - e.a[0]);
  let active = [], next = 0, km2 = 0;
  for (let k = 0; k + 1 < cuts.length; k++) {
    const [xa, xb] = [cuts[k], cuts[k + 1]];
    while (next < sorted.length && sorted[next].x0 <= xa) active.push(sorted[next++]);
    active = active.filter((e) => e.x1 > xa);
    const xm = (xa + xb) / 2;
    const here = active.filter((e) => e.x0 <= xa && e.x1 >= xb).map((e) => ({ e, ym: yAt(e, xm) })).sort((u, v) => u.ym - v.ym);
    const inn = [false, false];
    for (let i = 0; i + 1 < here.length; i++) {
      inn[here[i].e.owner] = !inn[here[i].e.owner];
      if (inn[0] && inn[1]) {
        const [bot, top] = [here[i].e, here[i + 1].e];
        km2 += sinIntegral([xa, yAt(top, xa)], [xb, yAt(top, xb)]) - sinIntegral([xa, yAt(bot, xa)], [xb, yAt(bot, xb)]);
      }
    }
  }
  return km2 * RADIUS_KM * RADIUS_KM;
}

function samePlace(a, b) { return a[0] === b[0] && a[1] === b[1]; }
const edgeKey = (a, b) => (a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]) ? `${a}|${b}` : `${b}|${a}`);

function overlapping(shapes, held) {
  const rings = new Map(held.map(([g]) => [g, regionRings(shapes, g)]));
  const box = new Map([...rings].map(([g, r]) => [g, bounds(r.flat())]));
  const pairs = new Set();
  const pair = (g, h) => pairs.add(g < h ? `${g},${h}` : `${h},${g}`);
  const edges = [...rings].flatMap(([g, r]) => edgesOf(r, g));
  const all = bounds(edges.flatMap((e) => [e.a, e.b]));
  const grid = new SegmentGrid(all, edges.length);
  edges.forEach((e, i) => grid.add(e.a, e.b, i));
  const used = new Map();
  edges.forEach((e, i) => {
    const k = edgeKey(e.a, e.b);
    const forward = k.startsWith(`${e.a}|`);
    for (const [h, dir] of used.get(k) ?? []) if (h !== e.owner && dir === forward) pair(e.owner, h);
    used.set(k, [...(used.get(k) ?? []), [e.owner, forward]]);
    grid.near(e.a, e.b, (j) => {
      if (j <= i || edges[j].owner === e.owner) return;
      if (crossing(e.a, e.b, edges[j].a, edges[j].b)?.proper) pair(e.owner, edges[j].owner);
    });
  });
  const meets = (p, q) => p[0] <= q[2] && q[0] <= p[2] && p[1] <= q[3] && q[1] <= p[3];
  const gs = [...rings.keys()];
  for (const g of gs) for (const h of gs) {
    if (g === h || !meets(box.get(g), box.get(h))) continue;
    const theirs = new Set(edgesOf(rings.get(h), h).map((e) => edgeKey(e.a, e.b)));
    for (const ring of rings.get(g)) {
      const i = ring.findIndex((p, k) => !theirs.has(edgeKey(p, ring[(k + 1) % ring.length])));
      if (i < 0) continue;
      const [a, b] = [ring[i], ring[(i + 1) % ring.length]];
      if (inside(rings.get(h), [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])) { pair(g, h); break; }
    }
  }
  return [...pairs].map((s) => s.split(',').map(Number)).map(([g, h]) => ({ g, h, km2: overlapKm2(rings.get(g), rings.get(h)) }));
}

function holes(shapes, held) {
  const count = new Map();
  const directed = [];
  for (const [g] of held) for (const ring of regionRings(shapes, g)) ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const k = edgeKey(a, b);
    count.set(k, (count.get(k) ?? 0) + 1);
    directed.push({ a, b, k, g });
  });
  const once = directed.filter((e) => count.get(e.k) === 1);
  const from = new Map();
  once.forEach((e) => from.set(`${e.a}`, [...(from.get(`${e.a}`) ?? []), e]));
  const taken = new Set();
  const found = [];
  for (const start of once) {
    if (taken.has(start)) continue;
    const ring = [], around = new Set();
    let e = start, closed = false;
    while (e) {
      taken.add(e);
      ring.push(e.a);
      around.add(e.g);
      if (samePlace(e.b, start.a)) { closed = true; break; }
      e = (from.get(`${e.b}`) ?? []).find((n) => !taken.has(n));
    }
    const km2 = closed ? ringKm2(ring) : 0;
    if (km2 < 0) found.push({ km2: -km2, around: [...around] });
  }
  return found;
}

const km2Shown = (v) => `${Number(v.toPrecision(6))} km²`;

export const sampled = (held, plant) => (plant === 'check_samples_regions' ? held.filter((_, i) => i % 2 === 0) : held);

export function topologyFindings(shapes, { tiles = false, area = 0.01 } = {}, plant) {
  const out = [];
  const keys = (gs) => gs.map((g) => `\`${shapes.regions[g].key}\``);
  for (const p of periodsOf(shapes)) {
    const held = sampled(p.held, plant);
    for (const { g, h, km2 } of overlapping(shapes, held)) {
      if (km2 > area) out.push(`regions ${keys([g, h]).join(' and ')} overlap by ${km2Shown(km2)} in ${periodName(p)}, past ${km2Shown(area)}`);
    }
    if (tiles) for (const hole of holes(shapes, held)) {
      if (hole.km2 > area) out.push(`a hole of ${km2Shown(hole.km2)} inside the layer's union in ${periodName(p)}, past ${km2Shown(area)}, among regions ${keys(hole.around.sort((a, b) => a - b)).join(', ')}`);
    }
  }
  return out;
}
