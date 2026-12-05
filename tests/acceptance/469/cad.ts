import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export type Vec3 = [number, number, number];
export type Line = { [key: string]: any };
export interface Body { name: string; min: Vec3; max: Vec3; color?: string; split?: number }
export interface Model { file: string; unit: 'mm' | 'in'; bodies: Body[] }

export const sha256 = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
const CLEAN = fileURLToPath(new URL('../../../crates/deep-canvas-marks/looks/clean.json', import.meta.url));
export const cleanLook = (): Line => JSON.parse(readFileSync(CLEAN, 'utf8')) as Line;
export const FAIL = String(cleanLook().status.fail).toLowerCase();
export const roleOf = (hex: string): string => `cad_${hex.slice(1).toLowerCase()}`;
const TO_M = { mm: 0.001, in: 0.0254 } as const;

export const INCH_CUBE: Model = { file: 'cube-1in.stp', unit: 'in', bodies: [{ name: 'Cube', min: [0, 0, 0], max: [1, 1, 1] }] };
export const FAIL_CUBE: Model = { file: 'cube-fail.stp', unit: 'mm', bodies: [{ name: 'Warning Cap', min: [0, 0, 0], max: [10, 10, 10], color: FAIL }] };
export const SERVO: Model = {
  file: 'servo.stp', unit: 'mm', bodies: [
    { name: 'case', min: [0, 0, 0], max: [40, 20, 26], split: 3 },
    { name: 'flange', min: [-7, 0, 26], max: [47, 20, 28.5] },
    { name: 'cap', min: [0, 0, 28.5], max: [40, 20, 36] },
    { name: 'horn', min: [25, 5, 36], max: [35, 15, 40] },
  ],
};

const CORNERS = (min: Vec3, max: Vec3): Vec3[] => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]]);
const FACES = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
const NORMALS: Vec3[] = [[0, 0, -1], [0, 0, 1], [0, -1, 0], [0, 1, 0], [-1, 0, 0], [1, 0, 0]];
const real = (n: number): string => (Number.isInteger(n) ? `${n}.` : String(n));
const hexRgb = (hex: string): Vec3 => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Vec3;

export function step(model: Model): Buffer {
  const lines: string[] = [];
  let n = 0;
  const e = (text: string): string => { n += 1; lines.push(`#${n} = ${text};`); return `#${n}`; };
  const mm = e('( LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.) )');
  let length = mm;
  if (model.unit === 'in') {
    const measure = e(`LENGTH_MEASURE_WITH_UNIT(LENGTH_MEASURE(25.4),${mm})`);
    const exponents = e('DIMENSIONAL_EXPONENTS(1.,0.,0.,0.,0.,0.,0.)');
    length = e(`( CONVERSION_BASED_UNIT('INCH',${measure}) LENGTH_UNIT() NAMED_UNIT(${exponents}) )`);
  }
  const angle = e('( NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.) )');
  const solidAngle = e('( NAMED_UNIT(*) SI_UNIT($,.STERADIAN.) SOLID_ANGLE_UNIT() )');
  const uncertainty = e(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-07),${length},'distance_accuracy_value','confusion accuracy')`);
  const context = e(`( GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${uncertainty})) GLOBAL_UNIT_ASSIGNED_CONTEXT((${length},${angle},${solidAngle})) REPRESENTATION_CONTEXT('Context #1','3D Context with UNIT and UNCERTAINTY') )`);
  const app = e("APPLICATION_CONTEXT('core data for automotive mechanical design processes')");
  e(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${app})`);
  const productContext = e(`PRODUCT_CONTEXT('',${app},'mechanical')`);
  const stem = model.file.replace(/\.[a-z]+$/, '');
  const product = e(`PRODUCT('${stem}','${stem}','',(${productContext}))`);
  const formation = e(`PRODUCT_DEFINITION_FORMATION('','',${product})`);
  const definitionContext = e(`PRODUCT_DEFINITION_CONTEXT('part definition',${app},'design')`);
  const definition = e(`PRODUCT_DEFINITION('design','',${formation},${definitionContext})`);
  const shape = e(`PRODUCT_DEFINITION_SHAPE('','',${definition})`);
  const point = (p: Vec3): string => e(`CARTESIAN_POINT('',(${p.map(real).join(',')}))`);
  const direction = (d: Vec3): string => e(`DIRECTION('',(${d.map(real).join(',')}))`);
  const origin = e(`AXIS2_PLACEMENT_3D('',${point([0, 0, 0])},${direction([0, 0, 1])},${direction([1, 0, 0])})`);
  const solids: string[] = [];
  const styled: string[] = [];
  for (const body of model.bodies) {
    const corners = CORNERS(body.min, body.max);
    const vertices = corners.map((c) => e(`VERTEX_POINT('',${point(c)})`));
    const edges = new Map<string, string>();
    const edge = (a: number, b: number): string => {
      const [lo, hi] = a < b ? [a, b] : [b, a];
      const id = `${lo}-${hi}`;
      if (!edges.has(id)) {
        const d = corners[hi]!.map((v, k) => v - corners[lo]![k]!) as Vec3;
        const len = Math.hypot(...d);
        const line = e(`LINE('',${point(corners[lo]!)},${e(`VECTOR('',${direction(d.map((v) => v / len) as Vec3)},${real(len)})`)})`);
        edges.set(id, e(`EDGE_CURVE('',${vertices[lo]},${vertices[hi]},${line},.T.)`));
      }
      return e(`ORIENTED_EDGE('',*,*,${edges.get(id)},${a < b ? '.T.' : '.F.'})`);
    };
    const faces = FACES.map((f, i) => {
      const loop = e(`EDGE_LOOP('',(${f.map((v, k) => edge(v, f[(k + 1) % 4]!)).join(',')}))`);
      const bound = e(`FACE_OUTER_BOUND('',${loop},.T.)`);
      const normal = NORMALS[i]!;
      const ref: Vec3 = normal[0] !== 0 ? [0, 0, 1] : [1, 0, 0];
      const plane = e(`PLANE('',${e(`AXIS2_PLACEMENT_3D('',${point(corners[f[0]!]!)},${direction(normal)},${direction(ref)})`)})`);
      return e(`ADVANCED_FACE('',(${bound}),${plane},.T.)`);
    });
    const solid = e(`MANIFOLD_SOLID_BREP('${body.name}',${e(`CLOSED_SHELL('',(${faces.join(',')}))`)})`);
    solids.push(solid);
    if (body.color) {
      const [r, g, b] = hexRgb(body.color);
      const colour = e(`COLOUR_RGB('',${real(r)},${real(g)},${real(b)})`);
      const fill = e(`FILL_AREA_STYLE('',(${e(`FILL_AREA_STYLE_COLOUR('',${colour})`)}))`);
      const side = e(`SURFACE_SIDE_STYLE('',(${e(`SURFACE_STYLE_FILL_AREA(${fill})`)}))`);
      const usage = e(`SURFACE_STYLE_USAGE(.BOTH.,${side})`);
      styled.push(e(`STYLED_ITEM('color',(${e(`PRESENTATION_STYLE_ASSIGNMENT((${usage}))`)}),${solid})`));
    }
  }
  const representation = e(`ADVANCED_BREP_SHAPE_REPRESENTATION('',(${[origin, ...solids].join(',')}),${context})`);
  e(`SHAPE_DEFINITION_REPRESENTATION(${shape},${representation})`);
  if (styled.length) e(`MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION('',(${styled.join(',')}),${context})`);
  return Buffer.from([
    'ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('An acceptance fixture of issue 469'),'2;1');",
    `FILE_NAME('${model.file}','2026-12-04T00:00:00',(''),(''),'','','');`, "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));", 'ENDSEC;',
    'DATA;', ...lines, 'ENDSEC;', 'END-ISO-10303-21;', '',
  ].join('\n'));
}

export const BREP = Buffer.from('\nCASCADE Topology V1, (c) Matra-Datavision\nLocations 0\nCurve2ds 0\nCurves 0\nPolygon3D 0\nPolygonOnTriangulations 0\nSurfaces 0\nTriangulations 0\n\nTShapes 1\nVe\n1e-07\n0 0 0\n0 0\n\n0101101\n*\n\n+1 0 \n');

interface Built { id: string; positions: number[]; indices: number[]; color: Vec3 | null }
function boxMesh(body: Body, map: (p: Vec3) => Vec3): { positions: number[]; indices: number[] } {
  const n = body.split ?? 1;
  const corners = CORNERS(body.min, body.max);
  const positions: number[] = [];
  const indices: number[] = [];
  for (const f of FACES) {
    const a = corners[f[0]!]!;
    const u = corners[f[1]!]!.map((v, k) => v - a[k]!);
    const w = corners[f[3]!]!.map((v, k) => v - a[k]!);
    const base = positions.length / 3;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) positions.push(...map(a.map((v, k) => v + (i / n) * u[k]! + (j / n) * w[k]!) as Vec3));
    const at = (i: number, j: number): number => base + j * (n + 1) + i;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) indices.push(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j), at(i + 1, j + 1), at(i, j + 1));
  }
  return { positions, indices };
}

const linear = (c: number): number => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

export function glb(parts: Built[]): Buffer {
  const chunks: Buffer[] = [];
  let offset = 0;
  const views: Line[] = [];
  const accessors: Line[] = [];
  const view = (bytes: Buffer, target: number): number => { views.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target }); chunks.push(bytes); offset += bytes.length; return views.length - 1; };
  const materials: Line[] = [];
  const meshes = parts.map((p) => {
    const pos = Buffer.from(new Float32Array(p.positions).buffer);
    const idx = Buffer.from(new Uint32Array(p.indices).buffer);
    const axis = (k: number): number[] => p.positions.filter((_, i) => i % 3 === k);
    const min = [0, 1, 2].map((k) => Math.fround(Math.min(...axis(k))));
    const max = [0, 1, 2].map((k) => Math.fround(Math.max(...axis(k))));
    accessors.push({ bufferView: view(pos, 34962), componentType: 5126, count: p.positions.length / 3, type: 'VEC3', min, max });
    accessors.push({ bufferView: view(idx, 34963), componentType: 5125, count: p.indices.length, type: 'SCALAR' });
    const primitive: Line = { attributes: { POSITION: accessors.length - 2 }, indices: accessors.length - 1, mode: 4 };
    if (p.color) { materials.push({ name: p.id, pbrMetallicRoughness: { baseColorFactor: [...p.color, 1], metallicFactor: 0, roughnessFactor: 1 } }); primitive.material = materials.length - 1; }
    return { name: p.id, primitives: [primitive] };
  });
  const json: Line = {
    asset: { version: '2.0', generator: 'acceptance-469' }, scene: 0, scenes: [{ nodes: parts.map((_, i) => i) }],
    nodes: parts.map((p, i) => ({ name: p.id, mesh: i })), meshes, accessors, bufferViews: views, buffers: [{ byteLength: offset }],
    ...(materials.length ? { materials } : {}),
  };
  let text = Buffer.from(JSON.stringify(json));
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const bin = Buffer.concat(chunks);
  const head = (len: number, type: number): Buffer => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(type, 4); return b; };
  const total = 12 + 8 + text.length + 8 + bin.length;
  const header = Buffer.alloc(12); header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(total, 8);
  return Buffer.concat([header, head(text.length, 0x4e4f534a), text, head(bin.length, 0x004e4942), bin]);
}

export interface Twist { scale?: number; keepZ?: boolean; statusRole?: boolean; volumeTimes?: Record<string, number>; reportTriangles?: number }
export interface Answer { outputs: Record<string, string>; hashes: Record<string, string>; files: Record<string, Buffer> }

export const partId = (name: string): string => name.toLowerCase().replace(/[^a-z0-9_]/g, '_');

export function answer(model: Model, twist: Twist = {}): Answer {
  const s = twist.scale ?? TO_M[model.unit];
  const map = (p: Vec3): Vec3 => (twist.keepZ ? [p[0] * s, p[1] * s, p[2] * s] : [p[0] * s, p[2] * s, -p[1] * s]);
  const colors = [...new Set(model.bodies.flatMap((b) => (b.color ? [b.color] : [])))];
  const role = (hex: string): string => (twist.statusRole ? 'fail' : roleOf(hex));
  const built: Built[] = model.bodies.map((b) => ({ id: partId(b.name), ...boxMesh(b, map), color: b.color ? (hexRgb(b.color).map(linear) as Vec3) : null }));
  const parts = model.bodies.map((b, i) => {
    const [x, y, z] = [0, 1, 2].map((k) => (b.max[k]! - b.min[k]!) * s) as Vec3;
    return {
      id: built[i]!.id, name: b.name, triangles: twist.reportTriangles ?? built[i]!.indices.length / 3, color: b.color ?? null, role: b.color ? role(b.color) : null, solid: true,
      exact: { volume: x * y * z * (twist.volumeTimes?.[b.name] ?? 1), area: 2 * (x * y + y * z + z * x), accuracy: 1e-6 },
    };
  });
  const report = {
    units: { file: model.unit, to_m: TO_M[model.unit] }, up: { file: 'z' }, parts,
    colors: colors.map((c) => ({ color: c, role: role(c), distance: 0 })), heal: null,
  };
  const look = cleanLook();
  look.id = 'cad';
  look.description = 'The clean look with one role for each CAD color of a tessellated file, named by its sRGB value.';
  if (!twist.statusRole) for (const c of colors) { look.palette[roleOf(c)] = c; look.roles[roleOf(c)] = roleOf(c); }
  const files = { mesh: glb(built), report: Buffer.from(`${JSON.stringify(report)}\n`), look: Buffer.from(`${JSON.stringify(look)}\n`) };
  return {
    files,
    outputs: Object.fromEntries(Object.entries(files).map(([n, b]) => [n, b.toString('base64')])),
    hashes: Object.fromEntries(Object.entries(files).map(([n, b]) => [n, sha256(b)])),
  };
}

export function readGlb(bytes: Buffer): { name: string; positions: Vec3[]; triangles: [number, number, number][] }[] {
  const jsonLength = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString('utf8')) as Line;
  const bin = bytes.subarray(20 + jsonLength + 8);
  const read = (a: number): number[] => {
    const acc = json.accessors[a] as Line;
    const v = json.bufferViews[acc.bufferView] as Line;
    const width = acc.type === 'VEC3' ? 3 : 1;
    const at = bin.byteOffset + (v.byteOffset ?? 0) + (acc.byteOffset ?? 0);
    const buf = bin.buffer.slice(at, at + acc.count * width * 4);
    return Array.from(acc.componentType === 5126 ? new Float32Array(buf) : new Uint32Array(buf));
  };
  return (json.nodes as Line[]).filter((n) => n.mesh !== undefined).map((n) => {
    const prim = (json.meshes[n.mesh] as Line).primitives[0] as Line;
    const flat = read(prim.attributes.POSITION);
    const idx = read(prim.indices);
    return {
      name: String(n.name),
      positions: Array.from({ length: flat.length / 3 }, (_, i) => [flat[3 * i]!, flat[3 * i + 1]!, flat[3 * i + 2]!] as Vec3),
      triangles: Array.from({ length: idx.length / 3 }, (_, i) => [idx[3 * i]!, idx[3 * i + 1]!, idx[3 * i + 2]!] as [number, number, number]),
    };
  });
}
