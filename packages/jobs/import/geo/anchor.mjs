import { bounds, segmentDistance2 } from './rings.mjs';

const ROOM = 1e-3;
const FINE = 1e-7;
const PAST_ROOM = 4096;

class Queue {
  constructor() { this.items = []; }
  push(c) {
    const a = this.items;
    a.push(c);
    let i = a.length - 1;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (a[up].max >= c.max) break;
      a[i] = a[up];
      i = up;
    }
    a[i] = c;
  }
  pop() {
    const a = this.items;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = -1, most = last.max;
        if (l < a.length && a[l].max > most) { m = l; most = a[l].max; }
        if (r < a.length && a[r].max > most) m = r;
        if (m < 0) break;
        a[i] = a[m];
        i = m;
      }
      a[i] = last;
    }
    return top;
  }
  get size() { return this.items.length; }
}

export function meanLatitude(rings) {
  let area = 0, moment = 0;
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const cross = a[0] * b[1] - b[0] * a[1];
      area += cross;
      moment += (a[1] + b[1]) * cross;
    }
  }
  if (area !== 0) return moment / (3 * area);
  const all = rings.flat();
  return all.reduce((s, p) => s + p[1], 0) / Math.max(1, all.length);
}

export function farthestInside({ edges, inside, scale }) {
  const pts = edges.flat();
  const [x0, y0, x1, y1] = bounds(pts.map((p) => [p[0] * scale, p[1]]));
  const scaled = edges.map(([a, b]) => [[a[0] * scale, a[1]], [b[0] * scale, b[1]]]);
  const w = x1 - x0, h = y1 - y0;
  const size = Math.max(w, h);
  const room = ROOM * size, fine = FINE * size;
  const distance = (x, y) => {
    let best = Infinity;
    const p = [x, y];
    for (const [a, b] of scaled) {
      const d = segmentDistance2(p, a, b);
      if (d < best) best = d;
    }
    const d = Math.sqrt(best);
    return inside([x / scale, y]) ? d : -d;
  };
  const cell = (x, y, half) => {
    const d = distance(x, y);
    return { x, y, half, d, max: d + half * Math.SQRT2 };
  };
  const step = Math.min(w, h);
  if (!(size > 0)) return { at: [x0 / scale, y0], distance: 0 };
  const queue = new Queue();
  const tile = step > 0 ? step : size;
  for (let x = x0; x < x1 || x === x0; x += tile) for (let y = y0; y < y1 || y === y0; y += tile) queue.push(cell(x + tile / 2, y + tile / 2, tile / 2));
  let best = cell(x0 + w / 2, y0 + h / 2, 0);
  let past = 0;
  while (queue.size) {
    const c = queue.pop();
    if (c.d > best.d) best = c;
    const gain = c.max - best.d;
    if (gain <= fine) continue;
    if (gain <= room && ++past > PAST_ROOM) continue;
    const half = c.half / 2;
    queue.push(cell(c.x - half, c.y - half, half));
    queue.push(cell(c.x + half, c.y - half, half));
    queue.push(cell(c.x - half, c.y + half, half));
    queue.push(cell(c.x + half, c.y + half, half));
  }
  return { at: [best.x / scale, best.y], distance: best.d };
}
