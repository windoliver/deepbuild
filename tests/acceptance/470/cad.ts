import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export type Vec3 = [number, number, number];
export type Line = { [key: string]: any };
export interface Face { loops: number[][]; normal: Vec3; quads: number[][] }
export interface Body { name: string; vertices: Vec3[]; faces: Face[]; solid: boolean }
export interface Occurrence { name: string; part: string; at: Vec3 }
export interface Model { file: string; bodies: Body[]; occurrences?: Occurrence[] }

export const sha256 = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
export const TO_M = 0.001;
export const ACCURACY = 1e-6;
const CLEAN = fileURLToPath(new URL('../../../crates/deep-canvas-marks/looks/clean.json', import.meta.url));
const generatedLook = (): Buffer => { const look = JSON.parse(readFileSync(CLEAN, 'utf8')) as Line; look.id = 'cad'; return Buffer.from(`${JSON.stringify(look)}\n`); };

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const real = (n: number): string => (Number.isInteger(n) ? `${n}.` : String(n));

const CORNERS = (min: Vec3, max: Vec3): Vec3[] => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]]);
const BOX_FACES = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
const BOX_NORMALS: Vec3[] = [[0, 0, -1], [0, 0, 1], [0, -1, 0], [0, 1, 0], [-1, 0, 0], [1, 0, 0]];

export function box(name: string, min: Vec3, max: Vec3): Body {
  return { name, solid: true, vertices: CORNERS(min, max), faces: BOX_FACES.map((f, i) => ({ loops: [f], normal: BOX_NORMALS[i]!, quads: [f] })) };
}

export function plateWithHole(name: string, size: Vec3, hole: [number, number, number, number]): Body {
  const [w, d, t] = size;
  const [x0, y0, x1, y1] = hole;
  const ring = (z: number, pts: [number, number][]): Vec3[] => pts.map(([x, y]) => [x, y, z]);
  const outer: [number, number][] = [[0, 0], [w, 0], [w, d], [0, d]];
  const inner: [number, number][] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const vertices = [...ring(0, outer), ...ring(t, outer), ...ring(0, inner), ...ring(t, inner)];
  const O = (k: number, top: boolean) => (k % 4) + (top ? 4 : 0);
  const I = (k: number, top: boolean) => 8 + (k % 4) + (top ? 4 : 0);
  const sideNormals: Vec3[] = [[0, -1, 0], [1, 0, 0], [0, 1, 0], [-1, 0, 0]];
  const faces: Face[] = [
    { normal: [0, 0, -1], loops: [[0, 3, 2, 1], [8, 9, 10, 11]], quads: [0, 1, 2, 3].map((k) => [O(k, false), I(k, false), I(k + 1, false), O(k + 1, false)]) },
    { normal: [0, 0, 1], loops: [[4, 5, 6, 7], [12, 15, 14, 13]], quads: [0, 1, 2, 3].map((k) => [O(k, true), O(k + 1, true), I(k + 1, true), I(k, true)]) },
    ...[0, 1, 2, 3].map((k) => ({ normal: sideNormals[k]!, loops: [[O(k, false), O(k + 1, false), O(k + 1, true), O(k, true)]], quads: [[O(k, false), O(k + 1, false), O(k + 1, true), O(k, true)]] })),
    ...[0, 1, 2, 3].map((k) => ({ normal: sideNormals[k]!.map((v) => -v) as Vec3, loops: [[I(k, false), I(k, true), I(k + 1, true), I(k + 1, false)]], quads: [[I(k, false), I(k, true), I(k + 1, true), I(k + 1, false)]] })),
  ];
  return { name, solid: true, vertices, faces };
}

export function sheet(name: string, min: Vec3, max: Vec3): Body {
  const v: Vec3[] = [[min[0], min[1], min[2]], [max[0], min[1], min[2]], [max[0], max[1], min[2]], [min[0], max[1], min[2]]];
  return { name, solid: false, vertices: v, faces: [{ loops: [[0, 1, 2, 3]], normal: [0, 0, 1], quads: [[0, 1, 2, 3]] }] };
}

export const HOLE_WALLS = [6, 7, 8, 9];
export const SIDE_PLUS_X = 3;

export const SERVO: Model = {
  file: 'servo-470.stp', bodies: [
    box('case', [0, 0, 0], [40, 20, 26]), box('flange', [-7, 0, 26], [47, 20, 28.5]),
    box('cap', [0, 0, 28.5], [40, 20, 36]), box('horn', [25, 5, 36], [35, 15, 40]),
  ],
};
export const PLATE: Model = { file: 'plate-470.stp', bodies: [plateWithHole('plate', [60, 40, 5], [25, 15, 35, 25])] };
export const PLATE_AND_SHEET: Model = { file: 'plate-sheet-470.stp', bodies: [plateWithHole('plate', [60, 40, 5], [25, 15, 35, 25]), sheet('label', [0, 0, 10], [20, 10, 10])] };
export const BOLT_AT: Vec3[] = [[5, 5, 4], [55, 5, 4], [55, 35, 4], [5, 35, 4]];
export const ASSEMBLY: Model = {
  file: 'bracket-bolts-470.stp',
  bodies: [box('bracket', [0, 0, 0], [60, 40, 4]), box('bolt', [-2, -2, 0], [2, 2, 12])],
  occurrences: [{ name: 'bracket', part: 'bracket', at: [0, 0, 0] }, ...BOLT_AT.map((at, i) => ({ name: `bolt_${i + 1}`, part: 'bolt', at }))],
};

function polygonArea(pts: Vec3[]): Vec3 {
  let s: Vec3 = [0, 0, 0];
  for (let i = 1; i + 1 < pts.length; i++) s = add(s, cross(sub(pts[i]!, pts[0]!), sub(pts[i + 1]!, pts[0]!)));
  return s.map((v) => v / 2) as Vec3;
}

export function exactOf(b: Body): { volume: number; area: number; centroid: Vec3 } {
  let area = 0;
  let volume = 0;
  let c: Vec3 = [0, 0, 0];
  for (const f of b.faces) for (const q of f.quads) {
    const pts = q.map((i) => b.vertices[i]!);
    area += Math.hypot(...polygonArea(pts));
    for (let i = 1; i + 1 < pts.length; i++) {
      const [p, r, s] = [pts[0]!, pts[i]!, pts[i + 1]!];
      const n = cross(sub(r, p), sub(s, p));
      const oriented = dot(n, f.normal) >= 0 ? 1 : -1;
      const v = (oriented * dot(p, cross(r, s))) / 6;
      volume += v;
      c = add(c, add(add(p, r), s).map((x) => (x * v) / 4) as Vec3);
    }
  }
  const s = TO_M;
  const centroid = b.solid && volume ? (c.map((x) => x / volume) as Vec3) : ([0, 0, 0] as Vec3);
  return { volume: b.solid ? volume * s ** 3 : 0, area: area * s ** 2, centroid: [centroid[0] * s, centroid[2] * s, -centroid[1] * s] };
}

export function step(model: Model): Buffer {
  const lines: string[] = [];
  let n = 0;
  const e = (text: string): string => { n += 1; lines.push(`#${n} = ${text};`); return `#${n}`; };
  const length = e('( LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.) )');
  const angle = e('( NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.) )');
  const solidAngle = e('( NAMED_UNIT(*) SI_UNIT($,.STERADIAN.) SOLID_ANGLE_UNIT() )');
  const uncertainty = e(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-07),${length},'distance_accuracy_value','confusion accuracy')`);
  const context = e(`( GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${uncertainty})) GLOBAL_UNIT_ASSIGNED_CONTEXT((${length},${angle},${solidAngle})) REPRESENTATION_CONTEXT('Context #1','3D Context with UNIT and UNCERTAINTY') )`);
  const app = e("APPLICATION_CONTEXT('core data for automotive mechanical design processes')");
  e(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${app})`);
  const productContext = e(`PRODUCT_CONTEXT('',${app},'mechanical')`);
  const definitionContext = e(`PRODUCT_DEFINITION_CONTEXT('part definition',${app},'design')`);
  const point = (p: Vec3): string => e(`CARTESIAN_POINT('',(${p.map(real).join(',')}))`);
  const direction = (d: Vec3): string => e(`DIRECTION('',(${d.map(real).join(',')}))`);
  const placement = (at: Vec3): string => e(`AXIS2_PLACEMENT_3D('',${point(at)},${direction([0, 0, 1])},${direction([1, 0, 0])})`);
  const productOf = (name: string): { definition: string; shape: string } => {
    const product = e(`PRODUCT('${name}','${name}','',(${productContext}))`);
    const formation = e(`PRODUCT_DEFINITION_FORMATION('','',${product})`);
    const definition = e(`PRODUCT_DEFINITION('design','',${formation},${definitionContext})`);
    return { definition, shape: e(`PRODUCT_DEFINITION_SHAPE('','',${definition})`) };
  };
  const brepOf = (body: Body): string => {
    const vertices = body.vertices.map((c) => e(`VERTEX_POINT('',${point(c)})`));
    const edges = new Map<string, string>();
    const edge = (a: number, b: number): string => {
      const [lo, hi] = a < b ? [a, b] : [b, a];
      const id = `${lo}-${hi}`;
      if (!edges.has(id)) {
        const d = sub(body.vertices[hi]!, body.vertices[lo]!);
        const len = Math.hypot(...d);
        const line = e(`LINE('',${point(body.vertices[lo]!)},${e(`VECTOR('',${direction(d.map((v) => v / len) as Vec3)},${real(len)})`)})`);
        edges.set(id, e(`EDGE_CURVE('',${vertices[lo]},${vertices[hi]},${line},.T.)`));
      }
      return e(`ORIENTED_EDGE('',*,*,${edges.get(id)},${a < b ? '.T.' : '.F.'})`);
    };
    const faces = body.faces.map((f) => {
      const bounds = f.loops.map((loop, k) => {
        const l = e(`EDGE_LOOP('',(${loop.map((v, i) => edge(v, loop[(i + 1) % loop.length]!)).join(',')}))`);
        return e(`${k === 0 ? 'FACE_OUTER_BOUND' : 'FACE_BOUND'}('',${l},.T.)`);
      });
      const ref: Vec3 = f.normal[0] !== 0 ? [0, 0, 1] : [1, 0, 0];
      const plane = e(`PLANE('',${e(`AXIS2_PLACEMENT_3D('',${point(body.vertices[f.loops[0]![0]!]!)},${direction(f.normal)},${direction(ref)})`)})`);
      return e(`ADVANCED_FACE('',(${bounds.join(',')}),${plane},.T.)`);
    });
    return body.solid
      ? e(`MANIFOLD_SOLID_BREP('${body.name}',${e(`CLOSED_SHELL('',(${faces.join(',')}))`)})`)
      : e(`SHELL_BASED_SURFACE_MODEL('${body.name}',(${e(`OPEN_SHELL('',(${faces.join(',')}))`)}))`);
  };
  const stem = model.file.replace(/\.[a-z]+$/, '');
  const root = productOf(stem);
  const rootOrigin = placement([0, 0, 0]);
  if (!model.occurrences) {
    const representation = e(`ADVANCED_BREP_SHAPE_REPRESENTATION('',(${[rootOrigin, ...model.bodies.map(brepOf)].join(',')}),${context})`);
    e(`SHAPE_DEFINITION_REPRESENTATION(${root.shape},${representation})`);
  } else {
    const rootRep = e(`SHAPE_REPRESENTATION('',(${rootOrigin}),${context})`);
    e(`SHAPE_DEFINITION_REPRESENTATION(${root.shape},${rootRep})`);
    const parts = new Map<string, { definition: string; rep: string; origin: string }>();
    for (const body of model.bodies) {
      const p = productOf(body.name);
      const origin = placement([0, 0, 0]);
      const rep = e(`ADVANCED_BREP_SHAPE_REPRESENTATION('',(${origin},${brepOf(body)}),${context})`);
      e(`SHAPE_DEFINITION_REPRESENTATION(${p.shape},${rep})`);
      parts.set(body.name, { definition: p.definition, rep, origin });
    }
    model.occurrences.forEach((o, i) => {
      const part = parts.get(o.part)!;
      const usage = e(`NEXT_ASSEMBLY_USAGE_OCCURRENCE('${i + 1}','${o.name}','',${root.definition},${part.definition},$)`);
      const transform = e(`ITEM_DEFINED_TRANSFORMATION('','',${part.origin},${placement(o.at)})`);
      const relationship = e(`( REPRESENTATION_RELATIONSHIP('','',${part.rep},${rootRep}) REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION(${transform}) SHAPE_REPRESENTATION_RELATIONSHIP() )`);
      e(`CONTEXT_DEPENDENT_SHAPE_REPRESENTATION(${relationship},${e(`PRODUCT_DEFINITION_SHAPE('','',${usage})`)})`);
    });
  }
  return Buffer.from([
    'ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('An acceptance fixture of issue 470'),'2;1');",
    `FILE_NAME('${model.file}','2027-01-01T00:00:00',(''),(''),'','','');`, "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));", 'ENDSEC;',
    'DATA;', ...lines, 'ENDSEC;', 'END-ISO-10303-21;', '',
  ].join('\n'));
}

export interface Twist {
  missing?: string; flatten?: string; failedFace?: [string, number]; flip?: [string, number];
  drop?: [string, number[]]; gap?: [string, number, number, Vec3]; moveOccurrence?: [string, Vec3];
}

export const toY = (p: Vec3): Vec3 => [p[0] * TO_M, p[2] * TO_M, -p[1] * TO_M];

interface Built { id: string; positions: number[]; indices: number[] }
function meshOf(b: Body, t: Twist): Built {
  const positions: number[] = [];
  const indices: number[] = [];
  b.faces.forEach((f, fi) => {
    if (t.failedFace?.[0] === b.name && t.failedFace[1] === fi) return;
    if (t.drop?.[0] === b.name && t.drop[1].includes(fi)) return;
    for (const q of f.quads) {
      const base = positions.length / 3;
      for (const vi of q) {
        let p = b.vertices[vi]!;
        if (t.gap?.[0] === b.name && t.gap[1] === fi && p[2] === t.gap[2]) p = add(p, t.gap[3]);
        if (t.flatten === b.name) p = [p[0], p[1], 0];
        positions.push(...toY(p));
      }
      for (let i = 1; i + 1 < q.length; i++) {
        const [p, r, s] = [b.vertices[q[0]!]!, b.vertices[q[i]!]!, b.vertices[q[i + 1]!]!];
        const outward = dot(cross(sub(r, p), sub(s, p)), f.normal) >= 0;
        const flipped = t.flip?.[0] === b.name && t.flip[1] === fi;
        indices.push(...(outward !== flipped ? [base, base + i, base + i + 1] : [base, base + i + 1, base + i]));
      }
    }
  });
  return { id: b.name, positions, indices };
}

export function glb(json: Line, parts: Built[]): Buffer {
  const chunks: Buffer[] = [];
  let offset = 0;
  const views: Line[] = [];
  const accessors: Line[] = [];
  const view = (bytes: Buffer, target: number): number => { views.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target }); chunks.push(bytes); offset += bytes.length; return views.length - 1; };
  json.meshes = parts.map((p) => {
    const pos = Buffer.from(new Float32Array(p.positions).buffer);
    const idx = Buffer.from(new Uint32Array(p.indices).buffer);
    const axis = (k: number): number[] => p.positions.filter((_, i) => i % 3 === k);
    accessors.push({ bufferView: view(pos, 34962), componentType: 5126, count: p.positions.length / 3, type: 'VEC3', min: [0, 1, 2].map((k) => Math.fround(Math.min(...axis(k)))), max: [0, 1, 2].map((k) => Math.fround(Math.max(...axis(k)))) });
    accessors.push({ bufferView: view(idx, 34963), componentType: 5125, count: p.indices.length, type: 'SCALAR' });
    return { name: p.id, primitives: [{ attributes: { POSITION: accessors.length - 2 }, indices: accessors.length - 1, mode: 4 }] };
  });
  Object.assign(json, { asset: { version: '2.0', generator: 'acceptance-470' }, scene: 0, accessors, bufferViews: views, buffers: [{ byteLength: offset }] });
  let text = Buffer.from(JSON.stringify(json));
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const bin = Buffer.concat(chunks);
  const head = (len: number, type: number): Buffer => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(type, 4); return b; };
  const header = Buffer.alloc(12); header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(12 + 8 + text.length + 8 + bin.length, 8);
  return Buffer.concat([header, head(text.length, 0x4e4f534a), text, head(bin.length, 0x004e4942), bin]);
}

function diagonal(b: Body): number {
  const span = [0, 1, 2].map((k) => Math.max(...b.vertices.map((v) => v[k]!)) - Math.min(...b.vertices.map((v) => v[k]!)));
  return Math.hypot(...span) * TO_M;
}

function reportPart(b: Body, built: Built, t: Twist): Line {
  const failed = t.failedFace?.[0] === b.name ? [t.failedFace[1]] : [];
  return {
    id: b.name, name: b.name, triangles: built.indices.length / 3, color: null, role: null, solid: b.solid,
    exact: { ...exactOf(b), inertia: null, accuracy: ACCURACY, tool: null },
    error: { target: 0.001 * diagonal(b), measured: 0 },
    faces: { total: b.faces.length, failed: failed.length },
    manifold: true,
    features: Object.fromEntries(b.faces.map((f, i) => [`f${i + 1}`, {
      surface: 'plane', params: { origin: toY(b.vertices[f.loops[0]![0]!]!), normal: toY(f.normal).map((v) => v / TO_M) }, area: Math.hypot(...polygonArea(f.loops[0]!.map((k) => b.vertices[k]!))) * TO_M ** 2,
      ...(failed.includes(i) ? { failed: true } : {}),
    }])),
  };
}

export const featureOf = (face: number): string => `f${face + 1}`;

export interface Answer { outputs: Record<string, string>; hashes: Record<string, string>; files: Record<string, Buffer> }
export function answer(model: Model, twist: Twist = {}, assembly: 'keep' | 'flatten' = 'keep'): Answer {
  const built = model.bodies.map((b) => meshOf(b, twist));
  const kept = model.bodies.map((b, i) => ({ b, m: built[i]! })).filter(({ b }) => b.name !== twist.missing);
  let json: Line;
  let meshes: Built[];
  if (model.occurrences && assembly === 'keep') {
    meshes = kept.map(({ m }) => m);
    const at = (o: Occurrence): Vec3 => (twist.moveOccurrence?.[0] === o.name ? add(o.at, twist.moveOccurrence[1]) : o.at);
    json = {
      scenes: [{ nodes: [0] }],
      nodes: [
        { name: model.file.replace(/\.[a-z]+$/, '').replace(/\W/g, '_'), children: model.occurrences.map((_, i) => i + 1) },
        ...model.occurrences.map((o) => ({ name: o.name, mesh: meshes.findIndex((m) => m.id === o.part), translation: toY(at(o)) })),
      ],
    };
  } else if (model.occurrences) {
    const placed = model.occurrences.map((o) => {
      const m = built[model.bodies.findIndex((b) => b.name === o.part)]!;
      const shift = toY(o.at);
      return { id: o.name, indices: m.indices, positions: m.positions.map((v, i) => v + shift[i % 3]!) };
    });
    meshes = placed;
    json = { scenes: [{ nodes: [0] }], nodes: [{ name: model.file.replace(/\.[a-z]+$/, '').replace(/\W/g, '_'), mesh: 0 }] };
  } else {
    meshes = kept.map(({ m }) => m);
    json = { scenes: [{ nodes: meshes.map((_, i) => i) }], nodes: meshes.map((m, i) => ({ name: m.id, mesh: i })) };
  }
  let mesh = glb(json, meshes);
  if (model.occurrences && assembly === 'flatten') mesh = flattened(json, meshes);
  const bodies = model.occurrences && assembly === 'flatten'
    ? model.occurrences.map((o) => ({ ...reportPart(model.bodies.find((b) => b.name === o.part)!, built[0]!, twist), id: o.name, name: o.name }))
    : model.bodies.map((b, i) => reportPart(b, built[i]!, twist));
  const report = { units: { file: 'mm', to_m: TO_M }, up: { file: 'z' }, parts: bodies, colors: [], heal: null };
  const files = { mesh, report: Buffer.from(`${JSON.stringify(report)}\n`), look: generatedLook() };
  return {
    files,
    outputs: Object.fromEntries(Object.entries(files).map(([k, b]) => [k, b.toString('base64')])),
    hashes: Object.fromEntries(Object.entries(files).map(([k, b]) => [k, sha256(b)])),
  };
}

function flattened(json: Line, parts: Built[]): Buffer {
  const one = glb({ ...json }, parts);
  const { json: j, bin } = splitGlb(one);
  j.meshes = [{ name: j.nodes[0].name, primitives: (j.meshes as Line[]).map((m) => ({ ...m.primitives[0], extras: { part: m.name } })) }];
  j.nodes = [{ name: j.nodes[0].name, mesh: 0, extras: { parts: parts.map((p) => p.id) } }];
  return joinGlb(j, bin);
}

function splitGlb(bytes: Buffer): { json: Line; bin: Buffer } {
  const jsonLength = bytes.readUInt32LE(12);
  return { json: JSON.parse(bytes.subarray(20, 20 + jsonLength).toString('utf8')) as Line, bin: bytes.subarray(20 + jsonLength + 8) };
}
function joinGlb(json: Line, bin: Buffer): Buffer {
  let text = Buffer.from(JSON.stringify(json));
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const head = (len: number, type: number): Buffer => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(type, 4); return b; };
  const header = Buffer.alloc(12); header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(12 + 8 + text.length + 8 + bin.length, 8);
  return Buffer.concat([header, head(text.length, 0x4e4f534a), text, head(bin.length, 0x004e4942), bin]);
}

export interface GlbPart { name: string; positions: Vec3[]; triangles: [number, number, number][] }
export interface GlbNode { name: string; mesh?: number; translation?: Vec3; matrix?: number[]; children?: number[] }
export function readGlb(bytes: Buffer): { nodes: GlbNode[]; meshes: { name: string; primitives: GlbPart[] }[]; roots: number[] } {
  const { json, bin } = splitGlb(bytes);
  const read = (a: number): number[] => {
    const acc = json.accessors[a] as Line;
    const v = json.bufferViews[acc.bufferView] as Line;
    const width = acc.type === 'VEC3' ? 3 : 1;
    const at = bin.byteOffset + (v.byteOffset ?? 0) + (acc.byteOffset ?? 0);
    const buf = bin.buffer.slice(at, at + acc.count * width * 4);
    return Array.from(acc.componentType === 5126 ? new Float32Array(buf) : acc.componentType === 5123 ? new Uint16Array(buf) : new Uint32Array(buf));
  };
  const meshes = ((json.meshes ?? []) as Line[]).map((m) => ({
    name: String(m.name ?? ''),
    primitives: (m.primitives as Line[]).map((p) => {
      const flat = read(p.attributes.POSITION);
      const idx = read(p.indices);
      return {
        name: String(p.extras?.part ?? m.name ?? ''),
        positions: Array.from({ length: flat.length / 3 }, (_, i) => [flat[3 * i]!, flat[3 * i + 1]!, flat[3 * i + 2]!] as Vec3),
        triangles: Array.from({ length: idx.length / 3 }, (_, i) => [idx[3 * i]!, idx[3 * i + 1]!, idx[3 * i + 2]!] as [number, number, number]),
      };
    }),
  }));
  return { nodes: (json.nodes ?? []) as GlbNode[], meshes, roots: (json.scenes?.[json.scene ?? 0]?.nodes ?? []) as number[] };
}

export function meshVolume(part: GlbPart): number {
  let v = 0;
  for (const [a, b, c] of part.triangles) v += dot(part.positions[a]!, cross(part.positions[b]!, part.positions[c]!)) / 6;
  return v;
}
