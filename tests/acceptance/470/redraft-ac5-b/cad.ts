import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export type Vec3 = [number, number, number];
export type Line = { [key: string]: any };

export const sha256 = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
const CLEAN = fileURLToPath(new URL('../../../../crates/deep-canvas-marks/looks/clean.json', import.meta.url));

export const CUBE = { file: 'cube-10mm.stp', name: 'Cube', id: 'cube', side: 10 } as const;
export const FLIPPED = 7;

const MM = 0.001;
const CORNERS = (a: number): Vec3[] => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i & 1 ? a : 0, i & 2 ? a : 0, i & 4 ? a : 0]);
const FACES = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
const NORMALS: Vec3[] = [[0, 0, -1], [0, 0, 1], [0, -1, 0], [0, 1, 0], [-1, 0, 0], [1, 0, 0]];
const real = (n: number): string => (Number.isInteger(n) ? `${n}.` : String(n));
const toYUp = (p: Vec3): Vec3 => [p[0], p[2], -p[1]];

export function step(): Buffer {
  const lines: string[] = [];
  let n = 0;
  const e = (text: string): string => { n += 1; lines.push(`#${n} = ${text};`); return `#${n}`; };
  const mm = e('( LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.) )');
  const angle = e('( NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.) )');
  const solidAngle = e('( NAMED_UNIT(*) SI_UNIT($,.STERADIAN.) SOLID_ANGLE_UNIT() )');
  const uncertainty = e(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-07),${mm},'distance_accuracy_value','confusion accuracy')`);
  const context = e(`( GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${uncertainty})) GLOBAL_UNIT_ASSIGNED_CONTEXT((${mm},${angle},${solidAngle})) REPRESENTATION_CONTEXT('Context #1','3D Context with UNIT and UNCERTAINTY') )`);
  const app = e("APPLICATION_CONTEXT('core data for automotive mechanical design processes')");
  e(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${app})`);
  const productContext = e(`PRODUCT_CONTEXT('',${app},'mechanical')`);
  const product = e(`PRODUCT('cube-10mm','cube-10mm','',(${productContext}))`);
  const formation = e(`PRODUCT_DEFINITION_FORMATION('','',${product})`);
  const definitionContext = e(`PRODUCT_DEFINITION_CONTEXT('part definition',${app},'design')`);
  const definition = e(`PRODUCT_DEFINITION('design','',${formation},${definitionContext})`);
  const shape = e(`PRODUCT_DEFINITION_SHAPE('','',${definition})`);
  const point = (p: Vec3): string => e(`CARTESIAN_POINT('',(${p.map(real).join(',')}))`);
  const direction = (d: Vec3): string => e(`DIRECTION('',(${d.map(real).join(',')}))`);
  const origin = e(`AXIS2_PLACEMENT_3D('',${point([0, 0, 0])},${direction([0, 0, 1])},${direction([1, 0, 0])})`);
  const corners = CORNERS(CUBE.side);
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
  const solid = e(`MANIFOLD_SOLID_BREP('${CUBE.name}',${e(`CLOSED_SHELL('',(${faces.join(',')}))`)})`);
  const representation = e(`ADVANCED_BREP_SHAPE_REPRESENTATION('',(${origin},${solid}),${context})`);
  e(`SHAPE_DEFINITION_REPRESENTATION(${shape},${representation})`);
  return Buffer.from([
    'ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('An acceptance fixture of issue 470'),'2;1');",
    `FILE_NAME('${CUBE.file}','2027-01-01T00:00:00',(''),(''),'','','');`, "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));", 'ENDSEC;',
    'DATA;', ...lines, 'ENDSEC;', 'END-ISO-10303-21;', '',
  ].join('\n'));
}

export interface Mesh { positions: number[]; normals: number[]; indices: number[] }

export function cubeMesh(insideOut?: number): Mesh {
  const corners = CORNERS(CUBE.side).map((c) => toYUp(c.map((v) => v * MM) as Vec3));
  const mesh: Mesh = { positions: [], normals: [], indices: [] };
  FACES.forEach((f, i) => {
    const normal = toYUp(NORMALS[i]!);
    for (const tri of [[f[0]!, f[1]!, f[2]!], [f[0]!, f[2]!, f[3]!]]) {
      const t = mesh.indices.length / 3;
      const n = t === insideOut ? normal.map((v) => -v) : normal;
      for (const c of tri) {
        mesh.indices.push(mesh.positions.length / 3);
        mesh.positions.push(...corners[c]!);
        mesh.normals.push(...n);
      }
    }
  });
  return mesh;
}

export function glb(id: string, mesh: Mesh): Buffer {
  const chunks: Buffer[] = [];
  let offset = 0;
  const views: Line[] = [];
  const view = (bytes: Buffer, target: number): number => { views.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target }); chunks.push(bytes); offset += bytes.length; return views.length - 1; };
  const axis = (k: number): number[] => mesh.positions.filter((_, i) => i % 3 === k);
  const accessors: Line[] = [
    { bufferView: view(Buffer.from(new Float32Array(mesh.positions).buffer), 34962), componentType: 5126, count: mesh.positions.length / 3, type: 'VEC3', min: [0, 1, 2].map((k) => Math.fround(Math.min(...axis(k)))), max: [0, 1, 2].map((k) => Math.fround(Math.max(...axis(k)))) },
    { bufferView: view(Buffer.from(new Float32Array(mesh.normals).buffer), 34962), componentType: 5126, count: mesh.normals.length / 3, type: 'VEC3' },
    { bufferView: view(Buffer.from(new Uint32Array(mesh.indices).buffer), 34963), componentType: 5125, count: mesh.indices.length, type: 'SCALAR' },
  ];
  const json: Line = {
    asset: { version: '2.0', generator: 'acceptance-470' }, scene: 0, scenes: [{ nodes: [0] }],
    nodes: [{ name: id, mesh: 0 }], meshes: [{ name: id, primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, mode: 4 }] }],
    accessors, bufferViews: views, buffers: [{ byteLength: offset }],
  };
  let text = Buffer.from(JSON.stringify(json));
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const bin = Buffer.concat(chunks);
  const head = (len: number, type: number): Buffer => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(type, 4); return b; };
  const header = Buffer.alloc(12); header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(12 + 8 + text.length + 8 + bin.length, 8);
  return Buffer.concat([header, head(text.length, 0x4e4f534a), text, head(bin.length, 0x004e4942), bin]);
}

export function outputs(tool: string, insideOut?: number): Record<string, string> {
  const a = CUBE.side * MM;
  const half = a / 2;
  const inertia = (a ** 5) / 6;
  const report = {
    units: { file: 'mm', to_m: MM }, up: { file: 'z' }, colors: [], heal: null,
    parts: [{
      id: CUBE.id, name: CUBE.name, triangles: 12, color: null, role: null, solid: true,
      exact: { volume: a ** 3, area: 6 * a * a, centroid: toYUp([half, half, half]), inertia: [[inertia, 0, 0], [0, inertia, 0], [0, 0, inertia]], accuracy: 1e-6, tool },
      error: { target: 0.001 * a * Math.sqrt(3), measured: 0 }, faces: { total: 6, failed: 0 }, manifold: true,
    }],
  };
  const look = JSON.parse(readFileSync(CLEAN, 'utf8')) as Line;
  look.id = 'cad';
  const files = { mesh: glb(CUBE.id, cubeMesh(insideOut)), report: Buffer.from(`${JSON.stringify(report)}\n`), look: Buffer.from(`${JSON.stringify(look)}\n`) };
  return Object.fromEntries(Object.entries(files).map(([n, b]) => [n, b.toString('base64')]));
}
