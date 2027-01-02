import { describe, expect, it } from 'vitest';
import {
  apply, fileToMesh, invertAffine, judgeAgreement, judgeFailedFace, judgeFlatten, judgeKeep, judgePlate, judgeTessellation, multiply,
  type Assembly, type Body, type Frame, type Mat4, type Part, type Report, type Vec3,
} from './judge.ts';

const Z_UP_MM: Frame = { scale: 0.001, up: 'z' };
const TO_MESH = fileToMesh(Z_UP_MM);
const OCCT = 'occt@8.0.1';
const USD_BREP = 'usd-brep@1.0.0';

interface Triangles { points: Vec3[]; indices: number[] }
interface GlbNode { name: string; mesh?: number; matrix?: Mat4; translation?: Vec3; rotation?: number[]; children?: number[] }

function outward(points: Vec3[], indices: number[], center: Vec3): number[] {
  const out: number[] = [];
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [indices[t]!, indices[t + 1]!, indices[t + 2]!];
    const [p, q, r] = [points[a]!, points[b]!, points[c]!];
    const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
    const v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
    const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
    const d = [0, 1, 2].map((k) => (p[k]! + q[k]! + r[k]!) / 3 - center[k]!);
    out.push(...(n[0]! * d[0]! + n[1]! * d[1]! + n[2]! * d[2]! >= 0 ? [a, b, c] : [a, c, b]));
  }
  return out;
}

function boxTriangles(min: Vec3, max: Vec3): Triangles {
  const points: Vec3[] = [];
  for (let i = 0; i < 8; i++) points.push([i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]]);
  const indices: number[] = [];
  for (let axis = 0; axis < 3; axis++) for (const side of [0, 1]) {
    const [b, c] = [0, 1, 2].filter((k) => k !== axis).map((k) => 1 << k);
    const base = side << axis;
    const quad = [base, base | b!, base | b! | c!, base | c!];
    indices.push(quad[0]!, quad[1]!, quad[2]!, quad[0]!, quad[2]!, quad[3]!);
  }
  const center = [0, 1, 2].map((k) => (min[k]! + max[k]!) / 2) as Vec3;
  return { points, indices: outward(points, indices, center) };
}

function cylinderTriangles(radius: number, zmin: number, zmax: number, segments: number, leaveOut = -1): Triangles {
  const points: Vec3[] = [];
  for (const z of [zmin, zmax]) for (let i = 0; i < segments; i++) {
    const a = (2 * Math.PI * i) / segments;
    points.push([radius * Math.cos(a), radius * Math.sin(a), z]);
  }
  points.push([0, 0, zmin], [0, 0, zmax]);
  const indices: number[] = [];
  for (let i = 0; i < segments; i++) {
    const j = (i + 1) % segments;
    if (i !== leaveOut) indices.push(i, j, segments + j, i, segments + j, segments + i);
    indices.push(2 * segments, i, j, 2 * segments + 1, segments + i, segments + j);
  }
  return { points, indices: outward(points, indices, [0, 0, (zmin + zmax) / 2]) };
}

function toMesh(t: Triangles, placement: Mat4 = TO_MESH): Triangles {
  return { points: t.points.map((p) => apply(placement, p)), indices: t.indices };
}

function glb(nodes: GlbNode[], meshes: Triangles[][]): Uint8Array {
  const chunks: Uint8Array[] = [];
  const bufferViews: object[] = [];
  const accessors: object[] = [];
  let offset = 0;
  const push = (bytes: Uint8Array): number => {
    chunks.push(bytes);
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.byteLength });
    offset += bytes.byteLength;
    return bufferViews.length - 1;
  };
  const gltfMeshes = meshes.map((primitives) => ({
    primitives: primitives.map((t) => {
      const positions = new Float32Array(t.points.flat());
      const min = [0, 1, 2].map((k) => Math.min(...t.points.map((p) => Math.fround(p[k]!))));
      const max = [0, 1, 2].map((k) => Math.max(...t.points.map((p) => Math.fround(p[k]!))));
      accessors.push({ bufferView: push(new Uint8Array(positions.buffer)), componentType: 5126, count: t.points.length, type: 'VEC3', min, max });
      const position = accessors.length - 1;
      accessors.push({ bufferView: push(new Uint8Array(new Uint32Array(t.indices).buffer)), componentType: 5125, count: t.indices.length, type: 'SCALAR' });
      return { attributes: { POSITION: position }, indices: accessors.length - 1 };
    }),
  }));
  const children = new Set(nodes.flatMap((n) => n.children ?? []));
  const json = {
    asset: { version: '2.0' }, scene: 0,
    scenes: [{ nodes: nodes.map((_, i) => i).filter((i) => !children.has(i)) }],
    nodes, meshes: gltfMeshes, accessors, bufferViews, buffers: [{ byteLength: offset }],
  };
  let text = JSON.stringify(json);
  while (text.length % 4 !== 0) text += ' ';
  const jsonBytes = new TextEncoder().encode(text);
  const total = 12 + 8 + jsonBytes.byteLength + 8 + offset;
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, total, true);
  view.setUint32(12, jsonBytes.byteLength, true);
  view.setUint32(16, 0x4e4f534a, true);
  out.set(jsonBytes, 20);
  let at = 20 + jsonBytes.byteLength;
  view.setUint32(at, offset, true);
  view.setUint32(at + 4, 0x004e4942, true);
  at += 8;
  for (const c of chunks) { out.set(c, at); at += c.byteLength; }
  return out;
}

function part(id: string, exact: { volume: number; area: number }, target: number, measured: number, tool = OCCT, triangles = 0): Part {
  return { id, name: id, triangles, solid: true, exact: { ...exact, accuracy: 1e-6, tool }, error: { target, measured }, faces: { total: 6, failed: 0 } };
}

function report(parts: Part[]): Report {
  return { units: 'mm', up: 'z', parts };
}

const CASE: Body = { name: 'case', shape: { kind: 'box', min: [-10, -5, -20], max: [10, 5, 0] }, solid: true };
const SHAFT: Body = { name: 'shaft', shape: { kind: 'cylinder', radius: 5, zmin: 0, zmax: 20 }, solid: true };
const SERVO = { frame: Z_UP_MM, bodies: [CASE, SHAFT], error: 0.001 };
const CASE_EXACT = { volume: 4e-6, area: 1.6e-3 };
const SHAFT_EXACT = { volume: 500 * Math.PI * 1e-9, area: 250 * Math.PI * 1e-6 };
const SHAFT_TARGET = Math.sqrt(600) * 1e-6;
const chordError = (segments: number): number => 0.005 * (1 - Math.cos(Math.PI / segments));

function servo(segments: number): Uint8Array {
  const shaft = cylinderTriangles(5, -10, 10, segments);
  return glb(
    [{ name: 'case', mesh: 0 }, { name: 'shaft', mesh: 1, translation: apply(TO_MESH, [0, 0, 10]) }],
    [[toMesh(boxTriangles([-10, -5, -20], [10, 5, 0]))], [toMesh(shaft)]],
  );
}

describe('AC1 #470.9198a8e2 every servo body within its error target and the volume bound, each one named part', () => {
  it('AC1 #470.9198a8e2 the servo meshed at 48 segments passes; the planted 8-segment shaft and the planted single merged part fail', () => {
    const right = report([part('case', CASE_EXACT, 3e-5, 0), part('shaft', SHAFT_EXACT, SHAFT_TARGET, chordError(48))]);
    expect(judgeTessellation(SERVO, servo(48), right)).toEqual([]);

    const coarse = report([part('case', CASE_EXACT, 3e-5, 0), part('shaft', SHAFT_EXACT, SHAFT_TARGET, chordError(8))]);
    expect(judgeTessellation(SERVO, servo(8), coarse).join('\n')).toMatch(/shaft: the mesh's error .* is past its target/);

    const merged = glb([{ name: 'servo', mesh: 0 }], [[toMesh(boxTriangles([-10, -5, -20], [10, 5, 0])), toMesh(cylinderTriangles(5, 0, 20, 48))]]);
    const one = report([{ ...part('servo', { volume: CASE_EXACT.volume + SHAFT_EXACT.volume, area: CASE_EXACT.area + SHAFT_EXACT.area }, 3e-5, chordError(48)) }]);
    const failures = judgeTessellation(SERVO, merged, one).join('\n');
    expect(failures).toMatch(/2 bodies but the report has 1 parts/);
    expect(failures).toMatch(/case: 0 parts carry the body's name/);
  });
});

const BOX: Body = { name: 'box', shape: { kind: 'box', min: [0, 0, 0], max: [2, 3, 4] }, solid: true };
const BOX_EXACT = { volume: 2.4e-8, area: 5.2e-5 };
const BOX_TARGET = Math.sqrt(29) * 1e-6;
const CYLINDER: Body = { name: 'cylinder', shape: { kind: 'cylinder', radius: 5, zmin: 0, zmax: 20 }, solid: true };

describe('AC2 #470.d36f8a60 usd-brep fixtures within the error and the volume bound, judged by measures', () => {
  it('AC2 #470.d36f8a60 the exact box passes, and the planted box with one vertex 10 µm off its faces fails the on-surface rule', () => {
    const file = { frame: Z_UP_MM, bodies: [BOX], error: 0.001 };
    const exact = boxTriangles([0, 0, 0], [2, 3, 4]);
    const boxReport = report([part('box', BOX_EXACT, BOX_TARGET, 0)]);
    expect(judgeTessellation(file, glb([{ name: 'box', mesh: 0 }], [[toMesh(exact)]]), boxReport)).toEqual([]);

    const moved: Triangles = { points: exact.points.map((p, i) => (i === 7 ? [2.01, 3, 4] : p)), indices: exact.indices };
    expect(judgeTessellation(file, glb([{ name: 'box', mesh: 0 }], [[toMesh(moved)]]), boxReport).join('\n')).toMatch(/box: mesh vertex 7 lies .* m off the exact surface/);
  });

  it('AC2 #470.d36f8a60 the cylinder closed across its seam passes, and the planted one missing its seam column fails the volume bound', () => {
    const file = { frame: Z_UP_MM, bodies: [CYLINDER], error: 0.001 };
    const cylReport = report([part('cylinder', SHAFT_EXACT, SHAFT_TARGET, chordError(48), USD_BREP)]);
    expect(judgeTessellation(file, glb([{ name: 'cylinder', mesh: 0 }], [[toMesh(cylinderTriangles(5, 0, 20, 48))]]), cylReport)).toEqual([]);
    const open = glb([{ name: 'cylinder', mesh: 0 }], [[toMesh(cylinderTriangles(5, 0, 20, 48, 47))]]);
    expect(judgeTessellation(file, open, cylReport).join('\n')).toMatch(/cylinder: the mesh volume .* past the bound/);
  });
});

describe('AC3 #470.fc00aa48 a face the tool cannot tessellate fails the job, naming body and face, with no mesh', () => {
  it('AC3 #470.fc00aa48 the failed job naming case and f3 passes; the planted partial mesh and the planted reason without the face fail', () => {
    expect(judgeFailedFace({ status: 'failed', check: 'tessellate', reason: 'case: face f3 could not be tessellated', outputs: {} }, 'case', 'f3')).toEqual([]);

    const partial = report([{ ...part('case', CASE_EXACT, 3e-5, 0), faces: { total: 6, failed: 1 } }]);
    const kept = judgeFailedFace({ status: 'succeeded', outputs: { mesh: servo(48), report: partial } }, 'case', 'f3').join('\n');
    expect(kept).toMatch(/the job succeeded/);
    expect(kept).toMatch(/a mesh asset was written/);
    expect(judgeTessellation({ ...SERVO, bodies: [CASE] }, servo(48), partial).join('\n')).toMatch(/case: 1 faces failed, yet a mesh was written/);

    expect(judgeFailedFace({ status: 'failed', reason: 'case failed to tessellate', outputs: {} }, 'case', 'f3').join('\n')).toMatch(/doesn't name the face f3/);
  });
});

describe('AC7 #470.d1b8d15f the plate with a hole reports exact area and volume from its dimensions through each tool', () => {
  const plate = { width: 6, height: 4, hole: 1 };
  const sheet = (tool: string, area: number, accuracy = 1e-6): Part => ({ ...part('plate_with_hole', { volume: 0, area }, 0, 0, tool), solid: false, exact: { volume: 0, area, accuracy, tool } });

  it('AC7 #470.d1b8d15f both tools at 24 − π mm² pass; the planted default accuracy of 1e-3 and the planted area taken from a 32-gon hole fail', () => {
    for (const tool of [OCCT, USD_BREP]) expect(judgePlate(sheet(tool, (24 - Math.PI) * 1e-6), plate, 0.001)).toEqual([]);

    const loose = judgePlate(sheet(USD_BREP, (24 - Math.PI) * 1.014e-6, 1e-3), plate, 0.001).join('\n');
    expect(loose).toMatch(/exact.accuracy 0.001 is not within 0.000001|exact.accuracy 0.001 is not within 1e-6/);
    expect(loose).toMatch(/exact.area .* is not/);

    const polygon = judgePlate(sheet(OCCT, (24 - 16 * Math.sin(Math.PI / 16)) * 1e-6), plate, 0.001).join('\n');
    expect(polygon).toMatch(/occt@8.0.1: exact.area .* is not .* within 0.000001|occt@8.0.1: exact.area .* is not .* within 1e-6/);
  });
});

describe('AC8 #470.44476422 the two tools agree on exact measures and mesh volumes', () => {
  it('AC8 #470.44476422 occt at 48 segments and usd-brep at 64 agree; the planted usd-brep volume 0.5% off at a claimed 1e-6 disagrees', () => {
    const occt = { glb: glb([{ name: 'cylinder', mesh: 0 }], [[toMesh(cylinderTriangles(5, 0, 20, 48))]]), report: report([part('cylinder', SHAFT_EXACT, SHAFT_TARGET, chordError(48), OCCT)]) };
    const usd = { glb: glb([{ name: 'cylinder', mesh: 0 }], [[toMesh(cylinderTriangles(5, 0, 20, 64))]]), report: report([part('cylinder', SHAFT_EXACT, SHAFT_TARGET, chordError(64), USD_BREP)]) };
    expect(judgeAgreement(occt, usd, 'cylinder')).toEqual([]);

    const off = { ...usd, report: report([part('cylinder', { ...SHAFT_EXACT, volume: SHAFT_EXACT.volume * 1.005 }, SHAFT_TARGET, chordError(64), USD_BREP)]) };
    expect(judgeAgreement(occt, off, 'cylinder').join('\n')).toMatch(/cylinder: exact.volume .* disagree/);
  });
});

const BRACKET_MIN: Vec3 = [-30, -15, -5];
const BRACKET_MAX: Vec3 = [30, 15, 0];
const BOLT_MIN: Vec3 = [-1, -2, 0];
const BOLT_MAX: Vec3 = [1, 2, 10];
const corners = (min: Vec3, max: Vec3): Vec3[] => boxTriangles(min, max).points;
const translate = (t: Vec3): Mat4 => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, t[0], t[1], t[2], 1];
const turnedZ = (t: Vec3): Mat4 => [0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, t[0], t[1], t[2], 1];
const BOLT_PLACES: Mat4[] = [translate([20, 10, 0]), translate([-20, 10, 0]), translate([-20, -10, 0]), turnedZ([20, -10, 0])];
const ASSEMBLY: Assembly = {
  frame: Z_UP_MM,
  products: { bracket: corners(BRACKET_MIN, BRACKET_MAX), bolt: corners(BOLT_MIN, BOLT_MAX) },
  occurrences: [{ product: 'bracket', placement: translate([0, 0, 0]) }, ...BOLT_PLACES.map((placement) => ({ product: 'bolt', placement }))],
};
const inMesh = (f: Mat4): Mat4 => multiply(TO_MESH, multiply(f, invertAffine(TO_MESH)));
const bracketMesh = toMesh(boxTriangles(BRACKET_MIN, BRACKET_MAX));
const boltMesh = toMesh(boxTriangles(BOLT_MIN, BOLT_MAX));

function keep(boltMeshes: number[], fourth: GlbNode): Uint8Array {
  const nodes: GlbNode[] = [
    { name: 'assembly', children: [1, 2, 3, 4, 5] },
    { name: 'bracket', mesh: 0 },
    { name: 'bolt', mesh: boltMeshes[0], translation: apply(TO_MESH, [20, 10, 0]) },
    { name: 'bolt_2', mesh: boltMeshes[1], matrix: inMesh(BOLT_PLACES[1]!) },
    { name: 'bolt_3', mesh: boltMeshes[2], translation: apply(TO_MESH, [-20, -10, 0]) },
    { ...fourth, name: 'bolt_4', mesh: boltMeshes[3] },
  ];
  const meshCount = Math.max(...boltMeshes);
  return glb(nodes, [[bracketMesh], ...Array.from({ length: meshCount }, () => [boltMesh])]);
}

describe('AC9 #470.16f44991 assembly keep places five part nodes sharing one bolt mesh, and flatten gives one node of five parts', () => {
  const turned: GlbNode = { name: 'bolt_4', translation: apply(TO_MESH, [20, -10, 0]), rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2] };

  it('AC9 #470.16f44991 keep with one shared bolt mesh at the file\'s placements passes; the planted four meshes, and the planted fourth bolt left unturned, fail', () => {
    expect(judgeKeep(keep([1, 1, 1, 1], turned), ASSEMBLY)).toEqual([]);
    expect(judgeKeep(keep([1, 2, 3, 4], turned), ASSEMBLY).join('\n')).toMatch(/bolt's 4 occurrences use 4 meshes, not one shared mesh/);
    const unturned: GlbNode = { name: 'bolt_4', translation: apply(TO_MESH, [20, -10, 0]) };
    expect(judgeKeep(keep([1, 1, 1, 1], unturned), ASSEMBLY).join('\n')).toMatch(/1 bolt placements from the file aren't in the mesh within 1e-9 m/);
  });

  it('AC9 #470.16f44991 flatten with one node of five named parts passes; the planted keep-shaped output under flatten fails', () => {
    const placed = ASSEMBLY.occurrences.map((o) => toMesh(boxTriangles(o.product === 'bracket' ? BRACKET_MIN : BOLT_MIN, o.product === 'bracket' ? BRACKET_MAX : BOLT_MAX), multiply(TO_MESH, o.placement)));
    const names = ['bracket', 'bolt', 'bolt_2', 'bolt_3', 'bolt_4'];
    const flatReport = report(names.map((n) => part(n, { volume: 0, area: 0 }, 0, 0)));
    expect(judgeFlatten(glb([{ name: 'assembly', mesh: 0 }], [placed]), flatReport, ASSEMBLY)).toEqual([]);
    expect(judgeFlatten(keep([1, 1, 1, 1], turned), flatReport, ASSEMBLY).join('\n')).toMatch(/flatten: 5 mesh nodes, not one/);
  });
});
