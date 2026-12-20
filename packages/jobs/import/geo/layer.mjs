import { farthestInside, meanLatitude } from './anchor.mjs';
import { splitAtAntimeridian } from './antimeridian.mjs';
import { Refused, inside, selfCrossing, shown, signedArea } from './rings.mjs';

const named = (f) => `feature ${f.index}${f.key === undefined ? '' : ` \`${f.key}\``} of ${f.file}`;

function snapper(snap) {
  const inv = 1 / snap;
  const whole = Math.round(inv);
  const exact = Math.abs(inv - whole) <= 1e-9 * inv;
  return { at: (v) => Math.round(v * inv), value: (q) => (exact ? q / whole : q * snap) };
}

function heldPosition(f, where, i, p) {
  if (!Array.isArray(p) || p.length < 2 || !p.slice(0, 2).every((v) => typeof v === 'number' && Number.isFinite(v))) {
    throw new Refused('geo.position', `${named(f)}: ${where}, position ${i} is ${JSON.stringify(p)}, not [longitude, latitude]`);
  }
  if (p[0] < -180 || p[0] > 180 || p[1] < -90 || p[1] > 90) {
    const which = p[0] < -180 || p[0] > 180 ? `longitude ${p[0]} is outside [−180, 180]` : `latitude ${p[1]} is outside [−90, 90]`;
    throw new Refused('geo.out_of_range', `${named(f)}: ${where}, position ${i} ${shown(p.slice(0, 2))}: its ${which}`);
  }
}

class Vertices {
  constructor(snap) { this.s = snapper(snap); this.ids = new Map(); this.q = []; }
  id(p) {
    const qx = this.s.at(p[0]), qy = this.s.at(p[1]);
    const k = `${qx},${qy}`;
    let id = this.ids.get(k);
    if (id === undefined) { id = this.q.length; this.ids.set(k, id); this.q.push([qx, qy]); }
    return id;
  }
  point(id) { const [qx, qy] = this.q[id]; return [this.s.value(qx), this.s.value(qy)]; }
  before(a, b) { const [p, q] = [this.q[a], this.q[b]]; return p[0] !== q[0] ? p[0] < q[0] : p[1] < q[1]; }
}

function heldRing(f, k, raw) {
  if (!Array.isArray(raw)) throw new Refused('geo.ring', `${named(f)}: ring ${k} is no list of positions`);
  raw.forEach((p, i) => heldPosition(f, `ring ${k}`, i, p));
  if (raw.length < 4) throw new Refused('geo.ring_short', `${named(f)}: ring ${k} has ${raw.length} positions, fewer than four`);
  const first = raw[0], last = raw[raw.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) throw new Refused('geo.ring_open', `${named(f)}: ring ${k} isn't closed: its first position ${shown(first.slice(0, 2))} isn't its last ${shown(last.slice(0, 2))}`);
}

function ringOf(f, k, raw, vertices, hole, counts) {
  heldRing(f, k, raw);
  const ids = [];
  for (const p of raw.slice(0, -1)) {
    const id = vertices.id(p);
    if (ids[ids.length - 1] !== id) ids.push(id);
  }
  while (ids.length > 1 && ids[0] === ids[ids.length - 1]) ids.pop();
  if (ids.length < 3) throw new Refused('geo.ring_short', `${named(f)}: ring ${k} has fewer than four positions once its vertices snap`);
  const points = ids.map((id) => vertices.point(id));
  const crossed = selfCrossing(points);
  if (crossed) {
    const [i, j] = crossed.edges;
    throw new Refused('geo.ring_crosses', `${named(f)}: ring ${k} crosses itself at ${shown(crossed.at)}, where its edge from position ${i} ${shown(points[i])} meets its edge from position ${j} ${shown(points[j])}`);
  }
  const ccw = signedArea(points) > 0;
  if (ccw === hole) { ids.reverse(); counts.turned++; }
  return ids;
}

function rotated(ids, vertices) {
  let start = 0;
  for (let i = 1; i < ids.length; i++) if (vertices.before(ids[i], ids[start])) start = i;
  return [...ids.slice(start), ...ids.slice(0, start)];
}

function canonical(polygons, vertices) {
  const first = (a, b) => (vertices.before(a[0], b[0]) ? -1 : 1);
  return polygons.map((rings) => {
    const held = rings.map((r) => rotated(r, vertices));
    return [held[0], ...held.slice(1).sort(first)];
  }).sort((a, b) => first(a[0], b[0]));
}

function across(a, b, p) {
  const dx1 = b[0] - a[0], dy1 = b[1] - a[1], dx2 = p[0] - a[0], dy2 = p[1] - a[1];
  const l = dx1 * dy2, r = dy1 * dx2;
  if (Math.abs(l) < 2 ** 53 && Math.abs(r) < 2 ** 53) return l - r;
  return Number(BigInt(dx1) * BigInt(dy2) - BigInt(dy1) * BigInt(dx2));
}

function noded(features, vertices) {
  const q = vertices.q;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of q) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const n = Math.max(1, Math.min(2048, Math.ceil(Math.sqrt(q.length))));
  const cw = (x1 - x0) / n || 1, ch = (y1 - y0) / n || 1;
  const cell = (v, lo, w) => Math.min(n - 1, Math.max(0, Math.floor((v - lo) / w)));
  const grid = new Map();
  q.forEach(([x, y], id) => {
    const k = cell(x, x0, cw) * n + cell(y, y0, ch);
    const list = grid.get(k);
    if (list) list.push(id); else grid.set(k, [id]);
  });
  const between = (a, b) => {
    const [p, r] = [q[a], q[b]];
    const [i0, i1] = [cell(Math.min(p[0], r[0]), x0, cw), cell(Math.max(p[0], r[0]), x0, cw)];
    const [j0, j1] = [cell(Math.min(p[1], r[1]), y0, ch), cell(Math.max(p[1], r[1]), y0, ch)];
    const found = [];
    const dx = r[0] - p[0], dy = r[1] - p[1];
    const len = dx * dx + dy * dy;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      for (const id of grid.get(i * n + j) ?? []) {
        if (id === a || id === b) continue;
        const s = q[id];
        if (s[0] < Math.min(p[0], r[0]) || s[0] > Math.max(p[0], r[0]) || s[1] < Math.min(p[1], r[1]) || s[1] > Math.max(p[1], r[1])) continue;
        if (across(p, r, s) !== 0) continue;
        found.push([((s[0] - p[0]) * dx + (s[1] - p[1]) * dy) / len, id]);
      }
    }
    return found.sort((u, v) => u[0] - v[0]).map(([, id]) => id);
  };
  for (const x of features) {
    x.polygons = x.polygons.map((rings) => rings.map((ids) => ids.flatMap((id, i) => [id, ...between(id, ids[(i + 1) % ids.length])])));
  }
}

function polygonsOf(f, vertices, counts) {
  const parts = f.type === 'Polygon' ? [f.coordinates] : f.coordinates;
  if (!Array.isArray(parts)) throw new Refused('geo.geometry', `${named(f)}: its coordinates aren't a list`);
  let k = 0;
  return parts.flatMap((rings) => {
    if (!Array.isArray(rings) || !rings.length) throw new Refused('geo.geometry', `${named(f)}: a polygon has no rings`);
    const first = k;
    rings.forEach((raw) => heldRing(f, k++, raw));
    const pieces = splitAtAntimeridian(rings, (j) => `${named(f)}: ring ${first + j}`, counts);
    const whole = pieces.length === 1 && pieces[0] === rings;
    return pieces.map((piece, n) => piece.map((raw, j) => ringOf(f, whole ? first + j : `${first}, piece ${n + 1} ring ${j}`, raw, vertices, j > 0, counts)));
  });
}

const onePoint = (a, b) => a[1] === b[1] && (a[0] === b[0] || Math.abs(a[1]) === 90 || (Math.abs(a[0]) === 180 && a[0] === -b[0]));

function linesOf(f) {
  const parts = f.type === 'LineString' ? [f.coordinates] : f.coordinates;
  if (!Array.isArray(parts) || !parts.length) throw new Refused('geo.geometry', `${named(f)}: its coordinates aren't a list of lines`);
  return parts.map((raw, k) => {
    if (!Array.isArray(raw)) throw new Refused('geo.line', `${named(f)}: line ${k} is no list of positions`);
    raw.forEach((p, i) => heldPosition(f, `line ${k}`, i, p));
    if (raw.length < 2) throw new Refused('geo.line_short', `${named(f)}: line ${k} has ${raw.length} position${raw.length === 1 ? '' : 's'}, fewer than two`);
    const i = raw.findIndex((p, j) => j > 0 && onePoint(p, raw[j - 1]));
    if (i > 0) throw new Refused('geo.line_zero_segment', `${named(f)}: line ${k}'s segment from position ${i - 1} to ${i} has no length, both at ${shown(raw[i].slice(0, 2))}`);
    return raw;
  });
}

function snappedLine(f, parts, vertices) {
  return parts.map((raw, k) => {
    const ids = raw.map((p) => vertices.id(p));
    const i = ids.findIndex((id, j) => j > 0 && id === ids[j - 1]);
    if (i > 0) throw new Refused('geo.line_zero_segment', `${named(f)}: line ${k}'s segment from position ${i - 1} ${shown(raw[i - 1].slice(0, 2))} to ${i} ${shown(raw[i].slice(0, 2))} has no length once its positions snap`);
    return ids;
  });
}

function typed(features, counts) {
  const names = [...new Set(features.flatMap((f) => Object.keys(f.properties ?? {})))].sort();
  const columns = [];
  for (const name of names) {
    const values = features.map((f) => f.properties?.[name]).filter((v) => v !== null && v !== undefined);
    const kinds = new Set(values.map((v) => (typeof v === 'number' ? (Number.isSafeInteger(v) ? 'i64' : 'f64') : typeof v)));
    if (kinds.has('i64') && kinds.has('f64')) kinds.delete('i64');
    const [kind] = kinds;
    const missing = values.length < features.length;
    const type = kinds.size !== 1 ? null : kind === 'string' ? 'str' : kind === 'boolean' ? (missing ? null : 'bool') : kind === 'i64' ? (missing ? 'f64' : 'i64') : kind === 'f64' ? 'f64' : null;
    if (!type) { counts.dropped.push(name); continue; }
    const blank = type === 'str' ? '' : NaN;
    columns.push({ name, type, of: (f) => f.properties?.[name] ?? blank });
  }
  return columns;
}

function arcsOf(entries, vertices, plant) {
  const rings = [];
  entries.forEach((e, g) => e.polygons.forEach((p, y) => p.forEach((ring, q) => rings.push({ g, y, q, ids: ring, era: plant ? e.rows[0].period : 0 }))));
  const m = vertices.q.length;
  const users = new Map();
  const edge = (a, b) => (a < b ? a * m + b : b * m + a);
  rings.forEach((r, n) => {
    const ids = r.ids;
    for (let i = 0; i < ids.length; i++) {
      const k = edge(ids[i], ids[(i + 1) % ids.length]);
      const list = users.get(k);
      if (!list) users.set(k, [n]);
      else if (list[list.length - 1] !== n) list.push(n);
    }
  });
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  const arcs = [];
  const found = new Map();
  const used = [];
  for (const r of rings) {
    const ids = r.ids, n = ids.length;
    const side = (i) => users.get(edge(ids[(i + n) % n], ids[(i + n + 1) % n]));
    const cuts = [];
    for (let i = 0; i < n; i++) if (!same(side(i - 1), side(i))) cuts.push(i);
    const chains = cuts.length ? cuts.map((c, k) => {
      const to = cuts[(k + 1) % cuts.length];
      const len = ((to - c + n) % n) || n;
      return Array.from({ length: len + 1 }, (_, i) => ids[(c + i) % n]);
    }) : [[...ids, ids[0]]];
    r.refs = chains.map((chain) => {
      const last = chain.length - 1;
      const closed = chain[0] === chain[last];
      const forward = closed ? vertices.before(chain[1], chain[last - 1]) : vertices.before(chain[0], chain[last]);
      const held = forward ? chain : [...chain].reverse();
      const k = `${r.era}:${held.join(',')}`;
      let a = found.get(k);
      if (a === undefined) { a = arcs.length; found.set(k, a); arcs.push(held); used.push(new Set()); }
      used[a].add(r.g);
      return forward ? a + 1 : -(a + 1);
    });
  }
  entries.forEach((e) => { e.refs = e.polygons.map((p) => p.map(() => null)); });
  for (const r of rings) entries[r.g].refs[r.y][r.q] = r.refs;
  return { arcs: arcs.map((a) => a.map((id) => vertices.point(id))), shared: used.filter((s) => s.size > 1).length };
}

function edgesOf(rings) {
  return rings.flatMap((ring) => ring.map((p, i) => [p, ring[(i + 1) % ring.length]]));
}

function anchorOf(rings, plant) {
  if (plant === 'anchor_centroid') {
    let a = 0, x = 0, y = 0;
    for (const ring of rings) for (let i = 0; i < ring.length; i++) {
      const p = ring[i], q = ring[(i + 1) % ring.length];
      const c = p[0] * q[1] - q[0] * p[1];
      a += c; x += (p[0] + q[0]) * c; y += (p[1] + q[1]) * c;
    }
    return [x / (3 * a), y / (3 * a)];
  }
  const scale = Math.cos((meanLatitude(rings) * Math.PI) / 180);
  return farthestInside({ edges: edgesOf(rings), inside: (p) => inside(rings, p), scale }).at;
}

function unionAnchor(members, plant) {
  if (members.length === 1) return anchorOf(members[0], plant);
  const all = members.flat();
  if (plant === 'anchor_centroid') return anchorOf(all, plant);
  const count = new Map();
  const edges = [];
  for (const ring of all) for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const k = a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]) ? `${a}|${b}` : `${b}|${a}`;
    count.set(k, (count.get(k) ?? 0) + 1);
    edges.push([k, a, b]);
  }
  const outline = edges.filter(([k]) => count.get(k) === 1).map(([, a, b]) => [a, b]);
  const scale = Math.cos((meanLatitude(all) * Math.PI) / 180);
  return farthestInside({ edges: outline, inside: (p) => members.some((rings) => inside(rings, p)), scale }).at;
}

function linesIn(lineFeatures, periods, vertices, order) {
  const byKey = new Map();
  for (const x of lineFeatures) {
    const parts = snappedLine(x.f, x.parts, vertices);
    const sig = JSON.stringify(parts);
    const list = byKey.get(x.f.key) ?? [];
    byKey.set(x.f.key, list);
    let e = list.find((l) => l.sig === sig);
    if (!e) list.push((e = { key: x.f.key, sig, parts, rows: [] }));
    const p = periods[x.period];
    e.rows.push({ period: x.period, from: p.from, to: p.to, f: x.f });
  }
  for (const list of byKey.values()) for (const e of list) e.rows.sort((a, b) => a.from - b.from);
  return [...byKey.keys()].sort(order).flatMap((k) => byKey.get(k).sort((a, b) => a.rows[0].from - b.rows[0].from));
}

export function buildLayer({ periods, key, snap, groupBy, plant }) {
  const vertices = new Vertices(snap);
  const counts = { turned: 0, dropped: [] };
  const features = [];
  const lineFeatures = [];
  periods.forEach((period, pi) => {
    const seen = { region: new Map(), line: new Map() };
    for (const f of period.features) {
      const kind = f.type === 'Polygon' || f.type === 'MultiPolygon' ? 'region' : f.type === 'LineString' || f.type === 'MultiLineString' ? 'line' : null;
      if (!kind) continue;
      const value = f.properties?.[key];
      if (value === undefined || value === null || value === '') throw new Refused('geo.key_missing', `${named(f)} has no \`${key}\` in period ${period.from}–${period.to}`);
      f.key = String(value);
      const held = seen[kind];
      if (held.has(f.key)) throw new Refused('geo.key_duplicate', `${named(f)}: the key \`${f.key}\` is also ${named(held.get(f.key))} in period ${period.from}–${period.to}`);
      held.set(f.key, f);
      if (kind === 'line') lineFeatures.push({ f, period: pi, parts: linesOf(f) });
      else features.push({ f, period: pi, polygons: polygonsOf(f, vertices, counts) });
    }
  });
  noded(features, vertices);
  for (const x of features) x.polygons = canonical(x.polygons, vertices);
  const columns = typed([...features, ...lineFeatures].map((x) => x.f), counts);
  const byKey = new Map();
  for (const x of features) {
    const sig = plant === 'arcs_per_period' ? `${x.period}` : JSON.stringify(x.polygons);
    const list = byKey.get(x.f.key) ?? [];
    byKey.set(x.f.key, list);
    let e = list.find((l) => l.sig === sig);
    if (!e) list.push((e = { key: x.f.key, sig, polygons: x.polygons, rows: [] }));
    const p = periods[x.period];
    e.rows.push({ period: x.period, from: p.from, to: p.to, f: x.f });
  }
  const order = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const entries = [...byKey.keys()].sort(order).flatMap((k) => byKey.get(k).sort((a, b) => a.rows[0].from - b.rows[0].from));
  for (const e of entries) e.rows.sort((a, b) => a.from - b.from);
  const { arcs, shared } = arcsOf(entries, vertices, plant === 'arcs_per_period');
  const lines = linesIn(lineFeatures, periods, vertices, order);
  for (const line of lines) line.refs = line.parts.map((ids) => arcs.push(ids.map((id) => vertices.point(id))));
  const ringsOf = (e) => e.polygons.flat().map((ring) => ring.map((id) => vertices.point(id)));
  const anchors = entries.map((e) => anchorOf(ringsOf(e), plant));
  const groups = [];
  for (const column of groupBy) {
    const c = columns.find((col) => col.name === column);
    if (!c) throw new Refused('geo.group_by', `group_by names \`${column}\`, which no feature's properties hold`);
    periods.forEach((period, pi) => {
      const values = new Map();
      entries.forEach((e, g) => e.rows.filter((r) => r.period === pi).forEach((r) => {
        const v = String(c.of(r.f));
        values.set(v, [...(values.get(v) ?? []), g]);
      }));
      for (const [value, members] of [...values].sort((a, b) => order(a[0], b[0]))) {
        groups.push({ column, value, period: pi, from: period.from, to: period.to, members, at: unionAnchor(members.map((g) => ringsOf(entries[g])), plant) });
      }
    });
  }
  return { entries, lines, arcs, columns, anchors, groups, receipt: { regions: entries.length, arcs: arcs.length, shared_arcs: shared, turned_rings: counts.turned, anchors: anchors.length + groups.length, dropped_properties: counts.dropped } };
}
