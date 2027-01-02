import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export type Vec3 = [number, number, number];
export type Line = { [key: string]: any };
export interface Body { name: string; min: Vec3; max: Vec3 }
export interface Model { file: string; bodies: Body[] }

export const sha256 = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
const MM = 0.001;
const CLEAN = fileURLToPath(new URL('../../../../crates/deep-canvas-marks/looks/clean.json', import.meta.url));

export const BLOCK: Model = { file: 'block.stp', bodies: [{ name: 'Block', min: [0, 0, 0], max: [10, 20, 30] }] };
export const INSIDE_OUT_TRIANGLE = 7;

const CORNERS = (min: Vec3, max: Vec3): Vec3[] => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]]);
const FACES = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
const NORMALS: Vec3[] = [[0, 0, -1], [0, 0, 1], [0, -1, 0], [0, 1, 0], [-1, 0, 0], [1, 0, 0]];
const real = (n: number): string => (Number.isInteger(n) ? `${n}.` : String(n));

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
    solids.push(e(`MANIFOLD_SOLID_BREP('${body.name}',${e(`CLOSED_SHELL('',(${faces.join(',')}))`)})`));
  }
  const representation = e(`ADVANCED_BREP_SHAPE_REPRESENTATION('',(${[origin, ...solids].join(',')}),${context})`);
  e(`SHAPE_DEFINITION_REPRESENTATION(${shape},${representation})`);
  return Buffer.from([
    'ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('An acceptance fixture of issue 470'),'2;1');",
    `FILE_NAME('${model.file}','2027-01-01T00:00:00',(''),(''),'','','');`, "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));", 'ENDSEC;',
    'DATA;', ...lines, 'ENDSEC;', 'END-ISO-10303-21;', '',
  ].join('\n'));
}

const yUp = (p: Vec3): Vec3 => [p[0], p[2], -p[1]];

interface Built { id: string; positions: number[]; normals: number[]; indices: number[] }
export function boxMeshWithNormals(body: Body, insideOut: number | null): Omit<Built, 'id'> {
  const corners = CORNERS(body.min, body.max);
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  FACES.forEach((f, i) => {
    const a = corners[f[0]!]!;
    const u = corners[f[1]!]!.map((v, k) => v - a[k]!);
    const w = corners[f[3]!]!.map((v, k) => v - a[k]!);
    const at = (s: number, t: number): Vec3 => a.map((v, k) => v + s * u[k]! + t * w[k]!) as Vec3;
    for (const triangle of [[at(0, 0), at(1, 0), at(1, 1)], [at(0, 0), at(1, 1), at(0, 1)]]) {
      const inward = indices.length / 3 === insideOut;
      const n = yUp(NORMALS[i]!).map((v) => (inward ? -v : v) + 0);
      for (const p of triangle) { indices.push(positions.length / 3); positions.push(...yUp(p).map((v) => v * MM)); normals.push(...n); }
    }
  });
  return { positions, normals, indices };
}

export function glb(parts: Built[]): Buffer {
  const chunks: Buffer[] = [];
  let offset = 0;
  const views: Line[] = [];
  const accessors: Line[] = [];
  const view = (bytes: Buffer, target: number): number => { views.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target }); chunks.push(bytes); offset += bytes.length; return views.length - 1; };
  const meshes = parts.map((p) => {
    const axis = (k: number): number[] => p.positions.filter((_, i) => i % 3 === k);
    const min = [0, 1, 2].map((k) => Math.fround(Math.min(...axis(k))));
    const max = [0, 1, 2].map((k) => Math.fround(Math.max(...axis(k))));
    accessors.push({ bufferView: view(Buffer.from(new Float32Array(p.positions).buffer), 34962), componentType: 5126, count: p.positions.length / 3, type: 'VEC3', min, max });
    accessors.push({ bufferView: view(Buffer.from(new Float32Array(p.normals).buffer), 34962), componentType: 5126, count: p.normals.length / 3, type: 'VEC3' });
    accessors.push({ bufferView: view(Buffer.from(new Uint32Array(p.indices).buffer), 34963), componentType: 5125, count: p.indices.length, type: 'SCALAR' });
    const n = accessors.length;
    return { name: p.id, primitives: [{ attributes: { POSITION: n - 3, NORMAL: n - 2 }, indices: n - 1, mode: 4 }] };
  });
  const json: Line = {
    asset: { version: '2.0', generator: 'acceptance-470' }, scene: 0, scenes: [{ nodes: parts.map((_, i) => i) }],
    nodes: parts.map((p, i) => ({ name: p.id, mesh: i })), meshes, accessors, bufferViews: views, buffers: [{ byteLength: offset }],
  };
  let text = Buffer.from(JSON.stringify(json));
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const bin = Buffer.concat(chunks);
  const head = (len: number, type: number): Buffer => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(type, 4); return b; };
  const total = 12 + 8 + text.length + 8 + bin.length;
  const header = Buffer.alloc(12); header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(total, 8);
  return Buffer.concat([header, head(text.length, 0x4e4f534a), text, head(bin.length, 0x004e4942), bin]);
}

export const partId = (name: string): string => name.toLowerCase().replace(/[^a-z0-9_]/g, '_');

export interface Answer { outputs: Record<string, string>; hashes: Record<string, string> }
export function answer(model: Model, insideOut: number | null): Answer {
  const built: Built[] = model.bodies.map((b) => ({ id: partId(b.name), ...boxMeshWithNormals(b, insideOut) }));
  const parts = model.bodies.map((b, i) => {
    const [x, y, z] = [0, 1, 2].map((k) => (b.max[k]! - b.min[k]!) * MM) as Vec3;
    const [cx, cy, cz] = yUp([0, 1, 2].map((k) => ((b.min[k]! + b.max[k]!) / 2) * MM) as Vec3);
    const v = x * y * z;
    const [ix, iy, iz] = [(y * y + z * z) * v / 12, (x * x + y * y) * v / 12, (x * x + z * z) * v / 12];
    return {
      id: built[i]!.id, name: b.name, triangles: built[i]!.indices.length / 3, color: null, role: null, solid: true,
      exact: { volume: v, area: 2 * (x * y + y * z + z * x), centroid: [cx, cy, cz], inertia: [[ix, 0, 0], [0, iy, 0], [0, 0, iz]], accuracy: 1e-6 },
      error: { target: 0.001 * Math.hypot(x, y, z), measured: 0 }, faces: { total: 6, failed: 0 }, manifold: true,
    };
  });
  const report = { units: { file: 'mm', to_m: MM }, up: { file: 'z' }, parts, colors: [], heal: null };
  const look = JSON.parse(readFileSync(CLEAN, 'utf8')) as Line;
  look.id = 'cad';
  look.description = 'The clean look for a tessellated file with no CAD colors.';
  const files = { mesh: glb(built), report: Buffer.from(`${JSON.stringify(report)}\n`), look: Buffer.from(`${JSON.stringify(look)}\n`) };
  return {
    outputs: Object.fromEntries(Object.entries(files).map(([n, b]) => [n, b.toString('base64')])),
    hashes: Object.fromEntries(Object.entries(files).map(([n, b]) => [n, sha256(b)])),
  };
}
