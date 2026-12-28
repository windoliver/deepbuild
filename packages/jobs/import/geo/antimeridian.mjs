import { Refused, signedArea } from './rings.mjs';

const wraps = (ring) => ring.some((p, i) => i > 0 && Math.abs(p[0] - ring[i - 1][0]) > 180 && Math.abs(p[0] - ring[i - 1][0]) < 360);

function unwrapped(ring) {
  const out = [[ring[0][0], ring[0][1], ring[0][0]]];
  let turn = 0;
  for (let i = 1; i < ring.length; i++) {
    const d = ring[i][0] - ring[i - 1][0];
    if (d > 180) turn--;
    else if (d < -180) turn++;
    out.push([ring[i][0] + 360 * turn, ring[i][1], ring[i][0]]);
  }
  return out;
}

function spanOf(ring) {
  let lo = Infinity, hi = -Infinity;
  for (const [x] of ring) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
  return [lo, hi];
}

function closedOver(ring, hole) {
  const turns = Math.round((ring[ring.length - 1][0] - ring[0][0]) / 360);
  const open = ring.slice(0, -1);
  if (turns === 0) return open;
  const pole = (turns > 0) !== hole ? 90 : -90;
  return [...open, ring[ring.length - 1], [ring[ring.length - 1][0], pole], [ring[0][0], pole]];
}

function cut(polygon, c) {
  const sides = [];
  for (const left of [true, false]) {
    const on = (p) => (p[0] < c) === left;
    const chains = [], whole = [];
    for (const ring of polygon) {
      const n = ring.length;
      const at = (i) => ring[(i + n) % n];
      const cross = [];
      for (let i = 0; i < n; i++) if ((at(i)[0] < c) !== (at(i + 1)[0] < c)) cross.push(i);
      if (!cross.length) { if (on(ring[0])) whole.push(ring); continue; }
      const point = (i) => {
        const a = at(i), b = at(i + 1);
        if (a[0] === c) return [c, a[1]];
        if (b[0] === c) return [c, b[1]];
        return [c, a[1] + ((b[1] - a[1]) * (c - a[0])) / (b[0] - a[0])];
      };
      for (let k = 0; k < cross.length; k++) {
        const i = cross[k];
        if (!on(at(i + 1))) continue;
        const to = cross[(k + 1) % cross.length];
        const chain = [point(i)];
        for (let j = i + 1; ; j++) { chain.push(at(j)); if ((j - to) % n === 0) break; }
        chain.push(point(to));
        chains.push(chain);
      }
    }
    const rings = [];
    const free = new Set(chains);
    for (const start of chains) {
      if (!free.has(start)) continue;
      const ring = [];
      for (let chain = start; chain && free.has(chain);) {
        free.delete(chain);
        ring.push(...chain);
        const y = chain[chain.length - 1][1];
        let next = null;
        for (const c2 of free.size ? [...free, start] : [start]) {
          const d = left ? c2[0][1] - y : y - c2[0][1];
          if (d >= 0 && (!next || d < next.d)) next = { c2, d };
        }
        chain = next?.c2;
      }
      rings.push(ring);
    }
    const outers = [...rings, ...whole.filter((r) => signedArea(r) > 0)];
    const pieces = outers.map((r) => [r]);
    for (const hole of whole.filter((r) => signedArea(r) <= 0)) {
      const home = pieces.find((p) => inRing(p[0], hole[0])) ?? pieces[0];
      home?.push(hole);
    }
    sides.push(...pieces);
  }
  return sides;
}

function inRing(ring, p) {
  let odd = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd;
  }
  return odd;
}

export function splitAtAntimeridian(rings, name, counts) {
  if (!rings.some(wraps)) return [rings];
  const flat = rings.map((ring, k) => {
    const u = unwrapped(ring);
    const [lo, hi] = spanOf(u);
    if (hi - lo > 360) throw new Refused('geo.ring_wraps', `${name(k)} spans ${hi - lo}° of longitude unwrapped, more than 360°`);
    const open = closedOver(u, k > 0);
    if (signedArea(open) > 0 === (k === 0)) return open;
    counts.turned++;
    return open.reverse();
  });
  const [lo, hi] = spanOf(flat[0]);
  const mid = (lo + hi) / 2;
  const polygon = [flat[0], ...flat.slice(1).map((h) => {
    const [a, b] = spanOf(h);
    const shift = 360 * Math.round((mid - (a + b) / 2) / 360);
    return h.map(([x, y, given]) => [x + shift, y, given]);
  })];
  let pieces = [polygon];
  for (let c = 180 + 360 * Math.ceil((lo - 180) / 360); c < hi; c += 360) if (c > lo) pieces = pieces.flatMap((p) => cut(p, c));
  return pieces.map((p) => {
    const [a, b] = spanOf(p[0]);
    const shift = -360 * Math.floor(((a + b) / 2 + 180) / 360);
    const held = ([x, y, given]) => [given !== undefined && Math.abs(given - (x + shift)) < 1e-9 ? given : x + shift, y];
    return p.map((ring) => [...ring.map(held), held(ring[0])]);
  });
}
