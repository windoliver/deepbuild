const EPS = 1e-6;
const FORM = { grid: 0, mesh: 1 };
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const STEPS = [...SIDES, [1, 1], [1, -1], [-1, 1], [-1, -1]];

export function walkable(grid, { height, slope, plant }) {
  const cos = Math.cos((slope * Math.PI) / 180);
  const head = Math.ceil(height / grid.h - EPS);
  return grid.columns.map((spans) => spans
    .filter((s, n) => (plant === 'skip_slope' || s[2] >= cos - EPS) && (n + 1 >= spans.length || spans[n + 1][0] - s[1] >= head))
    .map((s) => s[1]));
}

export function standing(grid, floors, { radius, cell, plant }) {
  return plant === 'skip_erosion' ? floors : eroded(floors, grid.width, grid.depth, plant === 'skip_climb' ? Infinity : grid.climb, (radius / cell) ** 2);
}

function eroded(floors, width, depth, climb, reach) {
  const starts = [0];
  for (const list of floors) starts.push(starts[starts.length - 1] + list.length);
  const total = starts[width * depth];
  const column = new Int32Array(total);
  const floor = new Int32Array(total);
  floors.forEach((list, at) => list.forEach((f, n) => { column[starts[at] + n] = at; floor[starts[at] + n] = f; }));
  const near = (at, f) => {
    const out = [];
    for (let s = starts[at]; s < starts[at + 1]; s++) if (Math.abs(floor[s] - f) <= climb) out.push(s);
    return out;
  };
  const across = (s, dx, dz) => {
    const at = column[s];
    const [i, k] = [at % width + dx, Math.floor(at / width) + dz];
    return i < 0 || k < 0 || i >= width || k >= depth ? [] : near(k * width + i, floor[s]);
  };
  const best = new Float64Array(total).fill(Infinity);
  const from = new Int32Array(total).fill(-1);
  const queue = new Heap();
  for (let s = 0; s < total; s++) {
    if (SIDES.some(([dx, dz]) => !across(s, dx, dz).length)) { best[s] = 0; from[s] = column[s]; queue.push(0, s); }
  }
  while (queue.size) {
    const [d, s] = queue.pop();
    if (d > best[s]) continue;
    for (const [dx, dz] of STEPS) {
      for (const t of across(s, dx, dz)) {
        if (dx && dz && (!across(s, dx, 0).some((m) => across(m, 0, dz).includes(t)) || !across(s, 0, dz).some((m) => across(m, dx, 0).includes(t)))) continue;
        const o = from[s];
        const [ex, ez] = [column[t] % width - o % width, Math.floor(column[t] / width) - Math.floor(o / width)];
        const e = ex * ex + ez * ez;
        if (e < best[t] && e < reach) { best[t] = e; from[t] = o; queue.push(e, t); }
      }
    }
  }
  return floors.map((list, at) => list.filter((_, n) => !(best[starts[at] + n] < reach)));
}

class Heap {
  keys = [];
  values = [];
  get size() { return this.keys.length; }
  push(key, value) {
    const { keys, values } = this;
    let n = keys.length;
    keys.push(key);
    values.push(value);
    while (n > 0) {
      const up = (n - 1) >> 1;
      if (keys[up] < key || (keys[up] === key && values[up] <= value)) break;
      [keys[n], values[n]] = [keys[up], values[up]];
      n = up;
    }
    [keys[n], values[n]] = [key, value];
  }
  pop() {
    const { keys, values } = this;
    const top = [keys[0], values[0]];
    const [key, value] = [keys.pop(), values.pop()];
    if (keys.length) {
      let n = 0;
      for (;;) {
        let c = 2 * n + 1;
        if (c >= keys.length) break;
        if (c + 1 < keys.length && (keys[c + 1] < keys[c] || (keys[c + 1] === keys[c] && values[c + 1] < values[c]))) c++;
        if (key < keys[c] || (key === keys[c] && value <= values[c])) break;
        [keys[n], values[n]] = [keys[c], values[c]];
        n = c;
      }
      [keys[n], values[n]] = [key, value];
    }
    return top;
  }
}

export function cells(floors, grid, climb = grid.climb) {
  const nodes = [];
  const index = new Map();
  for (let k = 0; k < grid.depth; k++) {
    for (let i = 0; i < grid.width; i++) {
      for (const f of [...floors[k * grid.width + i]].sort((a, b) => a - b)) {
        index.set(`${i},${k},${f}`, nodes.length);
        nodes.push({ i: i + grid.i0, k: k + grid.k0, floor: f, col: [i, k] });
      }
    }
  }
  const at = (i, k, f) => (i < 0 || k < 0 || i >= grid.width || k >= grid.depth ? [] : floors[k * grid.width + i].filter((g) => Math.abs(g - f) <= climb));
  const linked = new Set();
  const links = [];
  for (let a = 0; a < nodes.length; a++) {
    const { col: [i, k], floor } = nodes[a];
    for (const [dx, dz] of STEPS) {
      for (const g of at(i + dx, k + dz, floor)) {
        if (dx && dz) {
          const side = (x, z, from) => at(x, z, from).filter((m) => Math.abs(m - g) <= climb);
          if (!side(i + dx, k, floor).length || !side(i, k + dz, floor).length) continue;
        }
        const b = index.get(`${i + dx},${k + dz},${g}`);
        const key = `${a},${b}`;
        if (linked.has(key)) continue;
        linked.add(key);
        links.push({ a, b, dx, dz, rise: g - floor });
      }
    }
  }
  links.sort((p, q) => p.a - q.a || p.b - q.b);
  return { nodes, links };
}

class Bytes {
  parts = [];
  u32(v) { const b = Buffer.alloc(4); b.writeUInt32LE(v >>> 0); this.parts.push(b); }
  i32(v) { const b = Buffer.alloc(4); b.writeInt32LE(v); this.parts.push(b); }
  f32(v) { const b = Buffer.alloc(4); b.writeFloatLE(v); this.parts.push(b); }
}

class Typed extends Bytes {
  u8s(...v) { this.parts.push(Buffer.from(v)); }
}

function header(out, form, p, source, nodes, links, version, names) {
  out.parts.push(Buffer.from('NAVG', 'latin1'));
  out.u32(version);
  out.u32(FORM[form]);
  for (const v of [p.capsule.radius, p.capsule.height, p.climb, p.slope, p.cell]) out.f32(v);
  out.parts.push(Buffer.from(source));
  out.u32(nodes);
  out.u32(links);
  if (version < 2) return;
  out.u32(names.length);
  for (const name of names) { const b = Buffer.alloc(32); b.write(name, 'utf8'); out.parts.push(b); }
}

function typed(out, l, version) {
  if (version < 2) return;
  out.u8s(l.kind ?? 0, l.face ?? 0, version > 2 ? l.presses ?? 0 : 0, 0);
  out.u32(l.shape ?? 0);
}

export const linkCost = (l, cell, h) => Math.sqrt((l.dx * cell) ** 2 + (l.dz * cell) ** 2 + (l.rise * h) ** 2) + (l.extra ?? 0) * h;

export function gridBytes(g, p, source, h, version = 1, names = []) {
  const out = new Typed();
  header(out, 'grid', p, source, g.nodes.length, g.links.length, version, names);
  for (const n of g.nodes) { out.f32(n.floor * h); out.i32(n.i); out.i32(n.k); if (version > 1) out.u32(n.tags ?? 0); }
  for (const l of g.links) {
    out.u32(l.a);
    out.u32(l.b);
    out.f32(linkCost(l, p.cell, h));
    out.f32(l.rise * h);
    typed(out, l, version);
  }
  return Buffer.concat(out.parts);
}

export function rectangles(g) {
  const at = new Map(g.nodes.map((n, idx) => [`${n.i},${n.k},${n.floor}`, idx]));
  const owner = new Array(g.nodes.length).fill(-1);
  const polys = [];
  for (let a = 0; a < g.nodes.length; a++) {
    if (owner[a] >= 0) continue;
    const { i, k, floor } = g.nodes[a];
    const free = (x, z) => { const n = at.get(`${x},${z},${floor}`); return n !== undefined && owner[n] < 0 && g.nodes[n].tags === g.nodes[a].tags ? n : -1; };
    let i1 = i;
    while (free(i1 + 1, k) >= 0) i1++;
    let k1 = k;
    for (;;) {
      let row = true;
      for (let x = i; x <= i1 && row; x++) row = free(x, k1 + 1) >= 0;
      if (!row) break;
      k1++;
    }
    for (let z = k; z <= k1; z++) for (let x = i; x <= i1; x++) owner[free(x, z)] = polys.length;
    polys.push({ i0: i, i1, k0: k, k1, floor });
  }
  const pairs = new Map();
  for (const l of g.links.filter((x) => !x.dx || !x.dz)) {
    const [pa, pb] = [owner[l.a], owner[l.b]];
    if (pa !== pb && !pairs.has(`${pa},${pb}`)) pairs.set(`${pa},${pb}`, { a: pa, b: pb });
  }
  return { polys, links: [...pairs.values()].sort((p, q) => p.a - q.a || p.b - q.b), owner };
}

export function meshBytes(m, p, source, h, version = 1, names = []) {
  const out = new Typed();
  header(out, 'mesh', p, source, m.polys.length, m.links.length, version, names);
  const corners = (r) => {
    const [x0, x1, z0, z1, y] = [r.i0 * p.cell, (r.i1 + 1) * p.cell, r.k0 * p.cell, (r.k1 + 1) * p.cell, r.floor * h];
    return [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]];
  };
  const centre = (r) => [((r.i0 + r.i1 + 1) * p.cell) / 2, r.floor * h, ((r.k0 + r.k1 + 1) * p.cell) / 2];
  for (const r of m.polys) {
    out.f32(r.floor * h);
    out.u32(4);
    for (const v of corners(r)) for (const c of v) out.f32(c);
    if (version > 1) out.u32(r.tags ?? 0);
  }
  for (const l of m.links) {
    const [a, b] = [centre(m.polys[l.a]), centre(m.polys[l.b])];
    out.u32(l.a);
    out.u32(l.b);
    out.f32(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
    out.f32(b[1] - a[1]);
    typed(out, l, version);
  }
  return Buffer.concat(out.parts);
}
