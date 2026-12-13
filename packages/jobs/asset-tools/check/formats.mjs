import { createHash } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';

const ENTITY = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
const unescape = (t) => t.replace(/&(#x[0-9a-f]+|#\d+|lt|gt|amp|quot|apos);/gi, (_m, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTITY[e]));

function parseXml(text) {
  const root = { tag: '#root', attrs: {}, children: [], text: '' };
  const stack = [root];
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<[?!][^>]*>|<\/([^\s>]+)\s*>|<([^\s/>!?]+)([^>]*?)(\/?)>/g;
  let at = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const top = stack.at(-1);
    top.text += unescape(text.slice(at, m.index));
    at = re.lastIndex;
    if (m[1] !== undefined) top.text += m[1];
    else if (m[2] !== undefined) { if (top.tag !== m[2]) throw Error(`</${m[2]}> closes <${top.tag}>`); stack.pop(); }
    else if (m[3] !== undefined) {
      const attrs = {};
      for (const a of m[4].matchAll(/([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) attrs[a[1]] = unescape(a[3] ?? a[4]);
      const node = { tag: m[3], attrs, children: [], text: '' };
      top.children.push(node);
      if (!m[5]) stack.push(node);
    }
  }
  if (stack.length !== 1) throw Error(`<${stack.at(-1).tag}> is never closed`);
  return root.children[0];
}
const local = (tag) => tag.slice(tag.indexOf(':') + 1);
const kids = (n, tag) => (n?.children ?? []).filter((c) => local(c.tag) === tag);
const kid = (n, tag) => kids(n, tag)[0];
const all = (n, tag, out = []) => { for (const c of n?.children ?? []) { if (local(c.tag) === tag) out.push(c); all(c, tag, out); } return out; };
const numbers = (t) => String(t ?? '').trim().split(/\s+/).filter(Boolean).map(Number);

function readZip(bytes) {
  const b = Buffer.from(bytes);
  let end = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (b.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  if (end < 0) throw Error('it isn\'t a zip archive');
  const files = new Map();
  for (let n = 0, at = b.readUInt32LE(end + 16); n < b.readUInt16LE(end + 10); n++) {
    const [method, size, len] = [b.readUInt16LE(at + 10), b.readUInt32LE(at + 20), b.readUInt16LE(at + 28)];
    const offset = b.readUInt32LE(at + 42);
    const path = b.toString('utf8', at + 46, at + 46 + len).replace(/\\/g, '/');
    at += 46 + len + b.readUInt16LE(at + 30) + b.readUInt16LE(at + 32);
    const start = offset + 30 + b.readUInt16LE(offset + 26) + b.readUInt16LE(offset + 28);
    const packed = b.subarray(start, start + size);
    if (!path.endsWith('/')) files.set(path.toLowerCase(), { path, read: () => (method === 8 ? inflateRawSync(packed) : Buffer.from(packed)) });
  }
  return files;
}
const entry = (files, path) => files.get(path.replace(/^\/+/, '').toLowerCase())?.read();
const joinPath = (dir, rel) => {
  const parts = [];
  for (const p of `${dir}/${rel}`.split('/')) if (p === '..') parts.pop(); else if (p && p !== '.') parts.push(p);
  return parts.join('/');
};

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function multiply(a, b) {
  const out = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return out;
}
const apply = (m, [x, y, z]) => [0, 1, 2].map((k) => m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k]);
const UP = { y: (p) => p, z: ([x, y, z]) => [x, z, -y], x: ([x, y, z]) => [-y, x, z], '-y': ([x, y, z]) => [x, -y, -z] };

class Box {
  min = [Infinity, Infinity, Infinity];
  max = [-Infinity, -Infinity, -Infinity];
  add(p) { for (let k = 0; k < 3; k++) { this.min[k] = Math.min(this.min[k], p[k]); this.max[k] = Math.max(this.max[k], p[k]); } }
  get empty() { return !(this.min[0] <= this.max[0]); }
}

function colladaMatrix(node) {
  let m = IDENTITY;
  for (const t of node.children) {
    const v = numbers(t.text);
    const tag = local(t.tag);
    if (tag === 'matrix') m = multiply(m, [v[0], v[4], v[8], v[12], v[1], v[5], v[9], v[13], v[2], v[6], v[10], v[14], v[3], v[7], v[11], v[15]]);
    else if (tag === 'translate') m = multiply(m, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, v[0], v[1], v[2], 1]);
    else if (tag === 'scale') m = multiply(m, [v[0], 0, 0, 0, 0, v[1], 0, 0, 0, 0, v[2], 0, 0, 0, 0, 1]);
    else if (tag === 'rotate') {
      const n = Math.hypot(v[0], v[1], v[2]) || 1;
      const [x, y, z] = [v[0] / n, v[1] / n, v[2] / n];
      const [c, s] = [Math.cos((v[3] * Math.PI) / 180), Math.sin((v[3] * Math.PI) / 180)];
      const t1 = 1 - c;
      m = multiply(m, [t1 * x * x + c, t1 * x * y + s * z, t1 * x * z - s * y, 0, t1 * x * y - s * z, t1 * y * y + c, t1 * y * z + s * x, 0, t1 * x * z + s * y, t1 * y * z - s * x, t1 * z * z + c, 0, 0, 0, 0, 1]);
    }
  }
  return m;
}

function colladaPoints(geometry) {
  const mesh = kid(geometry, 'mesh');
  const sources = new Map(kids(mesh, 'source').map((s) => [s.attrs.id, { data: numbers(kid(s, 'float_array')?.text), stride: Number(kid(kid(s, 'technique_common'), 'accessor')?.attrs.stride ?? 3) }]));
  for (const v of kids(mesh, 'vertices')) {
    const pos = kids(v, 'input').find((i) => i.attrs.semantic === 'POSITION');
    if (pos) sources.set(v.attrs.id, sources.get(pos.attrs.source.replace(/^#/, '')));
  }
  const points = [];
  for (const prim of (mesh?.children ?? []).filter((c) => ['triangles', 'polylist', 'polygons', 'trifans', 'tristrips'].includes(local(c.tag)))) {
    const inputs = kids(prim, 'input');
    const width = Math.max(0, ...inputs.map((i) => Number(i.attrs.offset ?? 0))) + 1;
    const vertex = inputs.find((i) => i.attrs.semantic === 'VERTEX' || i.attrs.semantic === 'POSITION');
    const source = vertex && sources.get(vertex.attrs.source.replace(/^#/, ''));
    if (!source) continue;
    const offset = Number(vertex.attrs.offset ?? 0);
    for (const p of kids(prim, 'p')) {
      const idx = numbers(p.text);
      for (let i = offset; i < idx.length; i += width) points.push(source.data.slice(idx[i] * source.stride, idx[i] * source.stride + 3));
    }
  }
  return points;
}

const NOT_HELD = { library_kinematics_models: 'kinematics_model', library_articulated_systems: 'articulated_system', library_kinematics_scenes: 'kinematics_scene', library_joints: 'joint' };

function collada(text) {
  const root = parseXml(text);
  const asset = kid(root, 'asset');
  const meter = Number(kid(asset, 'unit')?.attrs.meter ?? 1);
  const up = { X_UP: 'x', Y_UP: 'y', Z_UP: 'z' }[(kid(asset, 'up_axis')?.text ?? 'Y_UP').trim()] ?? 'y';
  const geometries = new Map(all(root, 'geometry').map((g) => [g.attrs.id, g]));
  const library = new Map(kids(root, 'library_nodes').flatMap((l) => all(l, 'node')).filter((n) => n.attrs.id).map((n) => [n.attrs.id, n]));
  const sceneId = kid(kid(root, 'scene'), 'instance_visual_scene')?.attrs.url?.replace(/^#/, '');
  const scenes = all(root, 'visual_scene');
  const scene = scenes.find((s) => s.attrs.id === sceneId) ?? scenes[0];
  const box = new Box();
  const visit = (node, parent, depth) => {
    const world = multiply(parent, colladaMatrix(node));
    for (const inst of kids(node, 'instance_geometry')) for (const p of colladaPoints(geometries.get(inst.attrs.url?.replace(/^#/, '')))) box.add(UP[up](apply(world, p).map((v) => v * meter)));
    for (const inst of kids(node, 'instance_node')) { const t = library.get(inst.attrs.url?.replace(/^#/, '')); if (t && depth < 32) visit(t, world, depth + 1); }
    for (const c of kids(node, 'node')) visit(c, world, depth);
  };
  for (const n of kids(scene, 'node')) visit(n, IDENTITY, 0);
  const unheld = Object.entries(NOT_HELD).flatMap(([lib, what]) => kids(root, lib).flatMap((l) => l.children.map((c, i) => ({ what, id: c.attrs.id ?? c.attrs.name ?? c.attrs.sid ?? `${what} ${i}` }))));
  return { box, unheld };
}

function kmz(bytes) {
  const files = readZip(bytes);
  const kml = [...files.keys()].find((k) => k.endsWith('.kml'));
  const href = kml && /<href>\s*([^<]+?\.dae)\s*<\/href>/i.exec(entry(files, kml).toString('utf8'))?.[1];
  const path = href ? joinPath(kml.split('/').slice(0, -1).join('/'), href.replace(/\\/g, '/')) : [...files.keys()].find((k) => k.endsWith('.dae'));
  const dae = path && entry(files, path);
  if (!dae) throw Error('its zip holds no Collada model');
  return collada(dae.toString('utf8'));
}

const UNITS_3MF = { micron: 1e-6, millimeter: 0.001, centimeter: 0.01, inch: 0.0254, foot: 0.3048, meter: 1 };
const srgbToLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

function threeMf(bytes) {
  const files = readZip(bytes);
  const rels = entry(files, '_rels/.rels')?.toString('utf8') ?? '';
  const rel = [...rels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => m[0]).find((r) => /\/3dmodel"/.test(r));
  const target = (rel && /Target="([^"]+)"/.exec(rel)?.[1]) ?? '3D/3dmodel.model';
  const model = parseXml(entry(files, target)?.toString('utf8') ?? '');
  const scale = UNITS_3MF[model.attrs.unit ?? 'millimeter'] ?? 0.001;
  const resources = kid(model, 'resources');
  const objects = new Map(kids(resources, 'object').map((o) => [o.attrs.id, o]));
  const transform = (t) => { if (!t) return IDENTITY; const v = numbers(t); return [v[0], v[1], v[2], 0, v[3], v[4], v[5], 0, v[6], v[7], v[8], 0, v[9], v[10], v[11], 1]; };
  const box = new Box();
  const draw = (o, world, depth) => {
    for (const v of kids(kid(kid(o, 'mesh'), 'vertices'), 'vertex')) box.add(UP.z(apply(world, [Number(v.attrs.x), Number(v.attrs.y), Number(v.attrs.z)]).map((c) => c * scale)));
    for (const c of kids(kid(o, 'components'), 'component')) { const t = objects.get(c.attrs.objectid); if (t && depth < 32) draw(t, multiply(world, transform(c.attrs.transform)), depth + 1); }
  };
  for (const item of kids(kid(model, 'build'), 'item')) { const o = objects.get(item.attrs.objectid); if (o) draw(o, transform(item.attrs.transform), 0); }
  const colours = kids(resources, 'basematerials').flatMap((g) => kids(g, 'base')).map((b, i) => {
    const hex = /^#([0-9a-f]{6})/i.exec(b.attrs.displaycolor ?? '')?.[1];
    return hex && { name: b.attrs.name ?? `material ${i}`, srgb: `#${hex.toUpperCase()}`, linear: [0, 2, 4].map((i) => srgbToLinear(parseInt(hex.slice(i, i + 2), 16) / 255)) };
  }).filter(Boolean);
  const unheld = [...files].filter(([k]) => /^metadata\/.+\.(config|xml|json|ini)$/.test(k)).map(([, f]) => ({ what: 'print setting', id: f.path }));
  return { box, colours, unheld };
}

const LDU = 0.0004;
function ldraw(text, zips, parts) {
  const own = new Map();
  let current;
  let main;
  const loose = [];
  for (const line of text.split(/\r?\n/)) {
    const f = /^\s*0\s+FILE\s+(.+?)\s*$/.exec(line);
    if (f) { current = f[1].replace(/\\/g, '/').toLowerCase(); main ??= current; own.set(current, []); continue; }
    if (/^\s*0\s+NOFILE\b/.test(line)) { current = undefined; continue; }
    (current ? own.get(current) : loose).push(line);
  }
  let lib = new Map();
  if (zips.length) {
    const sha = createHash('sha256').update(zips[0]).digest('hex');
    if (parts !== sha) throw Error(`the parts library given is sha256 ${sha}, and params.parts pins ${parts ?? 'none'}`);
    lib = new Map([...readZip(zips[0])].map(([k, v]) => [k.replace(/^ldraw\//, ''), v.read]));
  }
  const lines = (n) => {
    const k = n.trim().replace(/\\/g, '/').toLowerCase();
    if (own.has(k)) return own.get(k);
    for (const at of [`parts/${k}`, `p/${k}`, `models/${k}`, k]) if (lib.has(at)) return lib.get(at)().toString('utf8').split(/\r?\n/);
    throw Error(`it names the part ${n.trim()}, which neither the file nor the pinned parts library holds`);
  };
  const box = new Box();
  const walk = (body, world, depth) => {
    for (const raw of body) {
      const t = raw.trim().split(/\s+/);
      if (t[0] === '1' && t.length >= 15 && depth < 64) {
        const v = t.slice(2, 14).map(Number);
        walk(lines(t.slice(14).join(' ')), multiply(world, [v[3], v[6], v[9], 0, v[4], v[7], v[10], 0, v[5], v[8], v[11], 0, v[0], v[1], v[2], 1]), depth + 1);
      } else if ((t[0] === '3' && t.length >= 11) || (t[0] === '4' && t.length >= 14)) {
        const v = t.slice(2, 2 + Number(t[0]) * 3).map(Number);
        for (let i = 0; i < v.length; i += 3) box.add(UP['-y'](apply(world, v.slice(i, i + 3)).map((c) => c * LDU)));
      }
    }
  };
  walk(main ? own.get(main) : loose, IDENTITY, 0);
  return { box };
}

export function readSource(params, inputs) {
  const file = Buffer.from(inputs.file ?? []);
  if (params.from === 'dae') return collada(file.toString('utf8'));
  if (params.from === 'kmz') return kmz(file);
  if (params.from === '3mf') return threeMf(file);
  if (params.from === 'ldr' || params.from === 'mpd') return ldraw(file.toString('utf8'), inputs.library ?? [], params.parts);
  return undefined;
}

export function sha256(bytes) {
  return createHash('sha256').update(Buffer.from(bytes ?? [])).digest('hex');
}
