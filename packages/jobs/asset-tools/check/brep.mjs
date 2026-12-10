const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
const compose = (a, b) => [0, 1, 2].flatMap((r) => [0, 1, 2, 3].map((c) => a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0)));
const apply = (m, p) => [0, 1, 2].map((r) => m[r * 4] * p[0] + m[r * 4 + 1] * p[1] + m[r * 4 + 2] * p[2] + m[r * 4 + 3]);
function invert(m) {
  const r = [m[0], m[4], m[8], m[1], m[5], m[9], m[2], m[6], m[10]];
  const t = [m[3], m[7], m[11]];
  return [0, 1, 2].flatMap((i) => [r[i * 3], r[i * 3 + 1], r[i * 3 + 2], -(r[i * 3] * t[0] + r[i * 3 + 1] * t[1] + r[i * 3 + 2] * t[2])]);
}

function parseArgs(text, at) {
  const items = [];
  let i = at;
  const skip = () => { while (/\s/.test(text[i] ?? '')) i++; };
  for (;;) {
    skip();
    const c = text[i];
    if (c === ')') return [items, i + 1];
    if (c === ',') { i++; continue; }
    if (c === '(') { const [list, next] = parseArgs(text, i + 1); items.push(list); i = next; continue; }
    if (c === "'") {
      let s = '';
      for (i++; i < text.length; i++) {
        if (text[i] === "'" && text[i + 1] === "'") { s += "'"; i++; } else if (text[i] === "'") break; else s += text[i];
      }
      items.push({ text: s });
      i++;
      continue;
    }
    if (c === '#') { const m = /^#(\d+)/.exec(text.slice(i)); items.push({ ref: Number(m[1]) }); i += m[0].length; continue; }
    if (c === '.') { const m = /^\.([A-Z0-9_]*)\./.exec(text.slice(i)); items.push({ enum: m[1] }); i += m[0].length; continue; }
    if (c === '$' || c === '*') { items.push(null); i++; continue; }
    const m = /^[-+0-9.Ee]+/.exec(text.slice(i));
    if (m) { items.push(Number(m[0])); i += m[0].length; continue; }
    const t = /^([A-Z0-9_]+)\s*\(/.exec(text.slice(i));
    if (!t) throw Error(`the STEP file can't be read near ${JSON.stringify(text.slice(i, i + 40))}`);
    const [args, next] = parseArgs(text, i + t[0].length);
    items.push({ type: t[1], args });
    i = next;
  }
}

function records(text) {
  const data = text.replace(/\/\*[\s\S]*?\*\//g, '').split(/\bDATA\s*;/)[1];
  if (data === undefined) throw Error('the file is no STEP file: it has no DATA section');
  const out = new Map();
  for (const m of data.matchAll(/#(\d+)\s*=\s*((?:[^;']|'(?:[^']|'')*')*);/g)) {
    const body = m[2].trim();
    const [parts] = body.startsWith('(') ? parseArgs(body, 1) : parseArgs(`${body})`, 0);
    out.set(Number(m[1]), parts.filter((p) => p && p.type));
  }
  return out;
}

const PREFIX = { EXA: 1e18, PETA: 1e15, TERA: 1e12, GIGA: 1e9, MEGA: 1e6, KILO: 1e3, HECTO: 1e2, DECA: 10, DECI: 0.1, CENTI: 0.01, MILLI: 1e-3, MICRO: 1e-6, NANO: 1e-9, PICO: 1e-12 };

export function readStep(text) {
  if (!/^\s*ISO-10303-21\s*;/.test(text)) throw Error('the file is no STEP file: it doesn\'t start ISO-10303-21;');
  const recs = records(text);
  const part = (id, type) => recs.get(id)?.find((p) => p.type === type);
  const ref = (v) => (v && v.ref !== undefined ? v.ref : undefined);
  function metres(id) {
    const si = part(id, 'SI_UNIT');
    if (si) return si.args[1]?.enum === 'METRE' ? (si.args[0]?.enum ? PREFIX[si.args[0].enum] : 1) : undefined;
    const conv = part(id, 'CONVERSION_BASED_UNIT');
    if (!conv) return undefined;
    const measure = recs.get(ref(conv.args[1]))?.find((p) => p.args.length === 2);
    const value = measure?.args?.[0]?.args?.[0] ?? measure?.args?.[0];
    const base = metres(ref(measure?.args?.[1]));
    return typeof value === 'number' && base ? value * base : undefined;
  }
  const units = new Set();
  for (const parts of recs.values()) {
    const ctx = parts.find((p) => p.type === 'GLOBAL_UNIT_ASSIGNED_CONTEXT');
    if (!ctx) continue;
    for (const u of ctx.args[0] ?? []) if (part(ref(u), 'LENGTH_UNIT')) units.add(metres(ref(u)));
  }
  if (units.size !== 1 || [...units][0] === undefined) throw Error(`the STEP file states ${units.size ? `${units.size} length units` : 'no length unit'} where one is read`);

  function placement(id) {
    const a = part(id, 'AXIS2_PLACEMENT_3D');
    if (!a) return IDENTITY;
    const vec = (r, d) => part(ref(r), 'DIRECTION')?.args[1] ?? d;
    const o = part(ref(a.args[1]), 'CARTESIAN_POINT').args[1];
    const z = norm(vec(a.args[2], [0, 0, 1]));
    const r = vec(a.args[3], [1, 0, 0]);
    const d = r[0] * z[0] + r[1] * z[1] + r[2] * z[2];
    const x = norm([r[0] - d * z[0], r[1] - d * z[1], r[2] - d * z[2]]);
    const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    return [x[0], y[0], z[0], o[0], x[1], y[1], z[1], o[1], x[2], y[2], z[2], o[2]];
  }
  const root = new Map();
  const find = (id) => { while (root.has(id) && root.get(id) !== id) id = root.get(id); return id; };
  const placed = [];
  for (const [, parts] of recs) {
    const rel = parts.find((p) => p.type.endsWith('REPRESENTATION_RELATIONSHIP') && p.args.length === 4);
    if (!rel) continue;
    const [a, b] = [ref(rel.args[2]), ref(rel.args[3])];
    const moved = parts.find((p) => p.type === 'REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION');
    if (moved) {
      const t = part(ref(moved.args[0]), 'ITEM_DEFINED_TRANSFORMATION');
      placed.push({ child: a, parent: b, matrix: compose(placement(ref(t.args[3])), invert(placement(ref(t.args[2])))) });
    } else if (a !== undefined && b !== undefined) root.set(find(a), find(b));
  }
  const edges = placed.map((p) => ({ ...p, child: find(p.child), parent: find(p.parent) }));
  const worlds = new Map();
  const worldOf = (cls, seen = new Set()) => {
    if (worlds.has(cls)) return worlds.get(cls);
    if (seen.has(cls)) throw Error('the STEP file places an assembly inside itself');
    seen.add(cls);
    const up = edges.filter((e) => e.child === cls);
    const out = up.length ? up.flatMap((e) => worldOf(e.parent, seen).map((w) => compose(w, e.matrix))) : [IDENTITY];
    worlds.set(cls, out);
    return out;
  };
  const SOLIDS = ['MANIFOLD_SOLID_BREP', 'BREP_WITH_VOIDS', 'SHELL_BASED_SURFACE_MODEL'];
  const bodies = [];
  for (const [id, parts] of recs) {
    const rep = parts.find((p) => p.type.endsWith('REPRESENTATION') && Array.isArray(p.args[1]));
    if (!rep) continue;
    for (const item of rep.args[1]) {
      const solid = recs.get(ref(item))?.find((p) => SOLIDS.includes(p.type));
      if (!solid) continue;
      const vertices = [];
      const seen = new Set();
      const walk = (n) => {
        if (n === undefined || seen.has(n)) return;
        seen.add(n);
        const v = part(n, 'VERTEX_POINT');
        if (v) { vertices.push(part(ref(v.args[1]), 'CARTESIAN_POINT').args[1]); return; }
        const visit = (x) => (Array.isArray(x) ? x.forEach(visit) : x?.ref !== undefined ? walk(x.ref) : x?.args ? x.args.forEach(visit) : undefined);
        for (const p of recs.get(n) ?? []) p.args.forEach(visit);
      };
      walk(ref(item));
      for (const w of worldOf(find(id))) bodies.push({ name: solid.args[0]?.text ?? '', solid: solid.type !== 'SHELL_BASED_SURFACE_MODEL', vertices: vertices.map((p) => apply(w, p)) });
    }
  }
  return { metres: [...units][0], up: 'z', bodies };
}

function norm(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

export function readOcc(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  if (!lines.some((l) => l.startsWith('CASCADE Topology'))) throw Error('the file is no Open CASCADE .brep file: it has no CASCADE Topology header');
  const at = (name) => lines.findIndex((l) => l.startsWith(`${name} `));
  const locations = [IDENTITY];
  let i = at('Locations') + 1;
  for (let n = Number(lines[i - 1]?.split(/\s+/)[1] ?? 0); n > 0; n--) {
    const kind = lines[i].split(/\s+/);
    if (kind[0] === '1') {
      locations.push(lines.slice(i + 1, i + 4).flatMap((l) => l.split(/\s+/).map(Number)));
      i += 4;
      continue;
    }
    const tokens = kind.slice(1).map(Number);
    while (tokens[tokens.length - 1] !== 0) tokens.push(...lines[++i].split(/\s+/).map(Number));
    let m = IDENTITY;
    for (let k = 0; tokens[k] !== 0; k += 2) {
      const base = locations[tokens[k]];
      const inv = invert(base);
      for (let p = 0; p < Math.abs(tokens[k + 1]); p++) m = compose(tokens[k + 1] < 0 ? inv : base, m);
    }
    locations.push(m);
    i++;
  }
  const start = at('TShapes');
  const count = Number(lines[start].split(/\s+/)[1]);
  const shapes = [];
  for (i = start + 1; shapes.length < count && i < lines.length; i++) {
    const type = lines[i];
    if (!/^(Ve|Ed|Wi|Fa|Sh|So|CS|Co)$/.test(type)) continue;
    const point = type === 'Ve' ? lines[i + 2].split(/\s+/).map(Number) : undefined;
    while (!/^[01]{7,}$/.test(lines[i])) i++;
    const refs = [];
    for (i++; ; i++) {
      const tokens = lines[i].split(/\s+/).filter(Boolean);
      const end = tokens.indexOf('*');
      refs.push(...(end < 0 ? tokens : tokens.slice(0, end)));
      if (end >= 0) break;
    }
    shapes.push({ type, point, refs: Array.from({ length: refs.length / 2 }, (_, k) => ({ shape: Math.abs(Number(refs[2 * k])), location: Number(refs[2 * k + 1]) })) });
  }
  const last = lines.slice(i).find((l) => /^[+\-]\d+\s+\d+$/.test(l));
  if (!last) throw Error('the .brep file names no root shape');
  const byRef = (r) => shapes[count - r];
  const bodies = [];
  const walk = (shape, m, body) => {
    if (shape.type === 'Ve') { body.vertices.push(apply(m, shape.point)); return; }
    if (!body.top && (shape.type === 'So' || shape.type === 'Sh')) {
      const own = { name: '', solid: shape.type === 'So', vertices: [], top: true };
      shape.refs.forEach((r) => walk(byRef(r.shape), compose(m, locations[r.location]), own));
      bodies.push(own);
      return;
    }
    shape.refs.forEach((r) => walk(byRef(r.shape), compose(m, locations[r.location]), body));
  };
  const [root, loc] = last.split(/\s+/).map(Number);
  const loose = { name: '', solid: false, vertices: [] };
  walk(byRef(Math.abs(root)), locations[loc], loose);
  if (!bodies.length) bodies.push(loose);
  return { metres: 0.001, up: 'z', bodies: bodies.map(({ top, ...b }) => b) };
}

export function readUsd(text) {
  if (!text.startsWith('#usda')) throw Error('the usd-brep file isn\'t a text layer (#usda): its units and up axis are read from a .usda layer');
  const metres = Number(/metersPerUnit\s*=\s*([-+0-9.eE]+)/.exec(text)?.[1] ?? 0.01);
  const up = (/upAxis\s*=\s*"([YZ])"/.exec(text)?.[1] ?? 'Y').toLowerCase();
  return { metres, up, bodies: [] };
}
