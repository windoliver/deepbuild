export class Refused extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

export const shown = (p) => `[${p.join(', ')}]`;

export function signedArea(ring) {
  let twice = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    twice += a[0] * b[1] - b[0] * a[1];
  }
  return twice / 2;
}

function orient(a, b, c) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function onSegment(a, b, p) {
  return Math.min(a[0], b[0]) <= p[0] && p[0] <= Math.max(a[0], b[0]) && Math.min(a[1], b[1]) <= p[1] && p[1] <= Math.max(a[1], b[1]);
}

export function crossing(a, b, c, d) {
  const d1 = orient(c, d, a), d2 = orient(c, d, b), d3 = orient(a, b, c), d4 = orient(a, b, d);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) {
    const t = d1 / (d1 - d2);
    return { at: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], proper: true };
  }
  if (d1 === 0 && d2 === 0 && d3 === 0 && d4 === 0) {
    const along = Math.abs(b[0] - a[0]) >= Math.abs(b[1] - a[1]) ? 0 : 1;
    const [lo1, hi1] = [Math.min(a[along], b[along]), Math.max(a[along], b[along])];
    const [lo2, hi2] = [Math.min(c[along], d[along]), Math.max(c[along], d[along])];
    if (Math.min(hi1, hi2) > Math.max(lo1, lo2)) {
      const p = [a, b, c, d].filter((q) => q[along] === Math.max(lo1, lo2))[0];
      return { at: p, proper: false };
    }
    return null;
  }
  for (const [p, s, e, o] of [[c, a, b, d3], [d, a, b, d4], [a, c, d, d1], [b, c, d, d2]]) {
    if (o === 0 && onSegment(s, e, p) && !sameAs(p, s) && !sameAs(p, e)) return { at: p, proper: false };
  }
  return null;
}

const sameAs = (p, q) => p[0] === q[0] && p[1] === q[1];

export function bounds(points) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of points) {
    if (x < x0) x0 = x;
    if (y < y0) y0 = y;
    if (x > x1) x1 = x;
    if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
}

export class SegmentGrid {
  constructor(box, count) {
    const n = Math.max(1, Math.min(1024, Math.ceil(Math.sqrt(count))));
    this.box = box;
    this.n = n;
    this.cw = (box[2] - box[0]) / n || 1;
    this.ch = (box[3] - box[1]) / n || 1;
    this.cells = new Map();
  }
  span(a, b) {
    const c = (v, lo, w) => Math.min(this.n - 1, Math.max(0, Math.floor((v - lo) / w)));
    return [c(Math.min(a[0], b[0]), this.box[0], this.cw), c(Math.min(a[1], b[1]), this.box[1], this.ch), c(Math.max(a[0], b[0]), this.box[0], this.cw), c(Math.max(a[1], b[1]), this.box[1], this.ch)];
  }
  add(a, b, value) {
    const [i0, j0, i1, j1] = this.span(a, b);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = i * this.n + j;
      let cell = this.cells.get(k);
      if (!cell) this.cells.set(k, (cell = []));
      cell.push(value);
    }
  }
  near(a, b, visit) {
    const [i0, j0, i1, j1] = this.span(a, b);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const cell = this.cells.get(i * this.n + j);
      if (cell) for (const v of cell) visit(v);
    }
  }
}

export function selfCrossing(ring) {
  const n = ring.length;
  if (n < 4) return null;
  const grid = new SegmentGrid(bounds(ring), n);
  for (let i = 0; i < n; i++) grid.add(ring[i], ring[(i + 1) % n], i);
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n];
    let found = null;
    grid.near(a, b, (j) => {
      if (found || j <= i) return;
      const c = ring[j], d = ring[(j + 1) % n];
      const adjacent = j === i + 1 || (i === 0 && j === n - 1);
      const hit = crossing(a, b, c, d);
      if (!hit) return;
      if (adjacent && !hit.proper) {
        const shared = j === i + 1 ? b : a;
        const other = j === i + 1 ? [a, d] : [b, c];
        const back = orient(shared, other[0], other[1]) === 0 && (other[0][0] - shared[0]) * (other[1][0] - shared[0]) + (other[0][1] - shared[1]) * (other[1][1] - shared[1]) > 0;
        if (!back) return;
      }
      found = { edges: [i, j], at: hit.at };
    });
    if (found) return found;
  }
  return null;
}

export function inside(rings, p) {
  let odd = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i], b = ring[j];
      if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd;
    }
  }
  return odd;
}

export function segmentDistance2(p, a, b) {
  let x = a[0], y = a[1];
  let dx = b[0] - x, dy = b[1] - y;
  if (dx !== 0 || dy !== 0) {
    const t = ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy);
    if (t > 1) { x = b[0]; y = b[1]; } else if (t > 0) { x += dx * t; y += dy * t; }
  }
  dx = p[0] - x;
  dy = p[1] - y;
  return dx * dx + dy * dy;
}
