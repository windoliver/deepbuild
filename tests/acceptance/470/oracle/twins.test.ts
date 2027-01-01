import { describe, expect, it } from 'vitest';
import { BOLT, BOLT_PLACES, BRACKET, BRACKET_PLACE, matrixOf } from './assembly.ts';
import {
  AC, agreementFailures, apply, closedFormFailures, failedFaceFailures, flattenFailures, IDENTITY, inMesh, invertRigid, keepFailures, MM, multiply, placedBoxFailures,
  readGlb, servoFailures, surfaceFailures, type Gltf, type Line, type Mat4, type Vec3,
} from './judge.ts';

interface Prim { positions: Vec3[]; indices: number[] }
interface NodeSpec { name: string; mesh: number; matrix?: Mat4 }

function glb(meshes: Prim[][], nodes: NodeSpec[]): Gltf {
  const chunks: Buffer[] = [];
  let offset = 0;
  const views: Line[] = [];
  const accessors: Line[] = [];
  const view = (bytes: Buffer): number => { views.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length }); chunks.push(bytes); offset += bytes.length; return views.length - 1; };
  const gltfMeshes = meshes.map((prims, i) => ({
    name: `m${i}`,
    primitives: prims.map((p) => {
      accessors.push({ bufferView: view(Buffer.from(new Float32Array(p.positions.flat()).buffer)), componentType: 5126, count: p.positions.length, type: 'VEC3' });
      accessors.push({ bufferView: view(Buffer.from(new Uint32Array(p.indices).buffer)), componentType: 5125, count: p.indices.length, type: 'SCALAR' });
      return { attributes: { POSITION: accessors.length - 2 }, indices: accessors.length - 1, mode: 4 };
    }),
  }));
  const json = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }], nodes: nodes.map((n) => ({ name: n.name, mesh: n.mesh, ...(n.matrix ? { matrix: n.matrix } : {}) })), meshes: gltfMeshes, accessors, bufferViews: views, buffers: [{ byteLength: offset }] };
  let text = Buffer.from(JSON.stringify(json));
  text = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const bin = Buffer.concat(chunks);
  const head = (len: number, type: number): Buffer => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(type, 4); return b; };
  const header = Buffer.alloc(12); header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(12 + 8 + text.length + 8 + bin.length, 8);
  return readGlb(Buffer.concat([header, head(text.length, 0x4e4f534a), text, head(bin.length, 0x004e4942), bin]));
}

const FACES = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
const toMesh = (p: Vec3): Vec3 => [p[0] * MM, p[2] * MM, -p[1] * MM];
function box(min: Vec3, max: Vec3, map: (p: Vec3) => Vec3 = toMesh): Prim {
  const positions = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => map([i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]]));
  return { positions, indices: FACES.flatMap(([a, b, c, d]) => [a!, b!, c!, a!, c!, d!]) };
}
function sphere(r: number, nu: number, nv: number): Prim {
  const positions: Vec3[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const t = (Math.PI * j) / nv;
    const f = (2 * Math.PI * i) / nu;
    positions.push(toMesh([r * Math.sin(t) * Math.cos(f), r * Math.sin(t) * Math.sin(f), r * Math.cos(t)]));
  }
  const at = (i: number, j: number): number => j * (nu + 1) + i;
  const indices: number[] = [];
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) indices.push(at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i, j), at(i + 1, j + 1), at(i + 1, j));
  return { positions, indices };
}
const part = (id: string, volume: number, area: number, measured: number, target: number, solid = true): Line => ({ id, solid, exact: { volume, area, accuracy: 1e-6 }, error: { measured, target } });
const BOX_TARGET = 0.001 * Math.hypot(2, 3, 4) * MM;
const boxReport = (): Line => ({ parts: [part('box', 24e-9, 52e-6, 0, BOX_TARGET)] });

describe(`${AC[1]} planted twins of the servo's judgement`, () => {
  it(`${AC[1]} a box body whose mesh holds its exact volume passes, and the planted report with exact.volume 1% high fails the volume bound`, () => {
    const mesh = glb([[box([0, 0, 0], [2, 3, 4])]], [{ name: 'box', mesh: 0 }]);
    expect(servoFailures(mesh, boxReport())).toEqual([]);
    const planted = boxReport();
    planted.parts[0].exact.volume *= 1.01;
    expect(servoFailures(mesh, planted).join('\n')).toMatch(/past the bound/);
  });
});

describe(`${AC[2]} planted twins of BRepMesh_IncrementalMesh_Test's rule`, () => {
  it(`${AC[2]} the exact box passes, and the planted box with one vertex 10 µm off its faces fails the on-surface rule`, () => {
    expect(surfaceFailures('box', glb([[box([0, 0, 0], [2, 3, 4])]], [{ name: 'box', mesh: 0 }]), boxReport())).toEqual([]);
    const b = box([0, 0, 0], [2, 3, 4]);
    b.positions[7] = [b.positions[7]![0] + 1e-5, b.positions[7]![1], b.positions[7]![2]];
    expect(surfaceFailures('box', glb([[b]], [{ name: 'box', mesh: 0 }]), boxReport()).join('\n')).toMatch(/off the exact surface/);
  });

  it(`${AC[2]} a fine sphere passes, and the planted coarse sphere fails on a centroid past the target`, () => {
    const target = 0.001 * Math.hypot(4, 4, 4) * MM;
    const report = { parts: [part('sphere', (4 / 3) * Math.PI * 8e-9, 16 * Math.PI * 1e-6, target, target)] };
    expect(surfaceFailures('sphere', glb([[sphere(2, 96, 48)]], [{ name: 'sphere', mesh: 0 }]), report)).toEqual([]);
    expect(surfaceFailures('sphere', glb([[sphere(2, 8, 4)]], [{ name: 'sphere', mesh: 0 }]), report).join('\n')).toMatch(/past the target/);
  });
});

describe(`${AC[3]} planted twins of the failed-face judgement`, () => {
  it(`${AC[3]} a failure naming the body and its face with no mesh passes, and the planted done, a failure naming no face, and a failure that wrote a mesh fail`, () => {
    expect(failedFaceFailures({ status: 'failed', check: 'tessellate.faces', reason: 'the body body_0\'s face body_0#f3 has no triangulation' }, 0, 0)).toEqual([]);
    expect(failedFaceFailures({ status: 'done', outputs: { mesh: { sha256: 'a'.repeat(64) } } }, 0, 1).length).toBeGreaterThan(0);
    expect(failedFaceFailures({ status: 'failed', reason: 'the body body_0 failed' }, 0, 0).join('\n')).toMatch(/face/);
    expect(failedFaceFailures({ status: 'failed', reason: 'the body body_0\'s face f3 failed' }, 0, 1).join('\n')).toMatch(/mesh assets were written/);
  });
});

describe(`${AC[7]} planted twins of the plate's closed form`, () => {
  it(`${AC[7]} exact.area (24 − π) mm² and volume 0 pass, and the planted area 1e-3 high, as at usd-brep's default accuracy, fails`, () => {
    const right = part('plate', 0, (24 - Math.PI) * 1e-6, 0, 0, false);
    expect(closedFormFailures('plate_with_hole', right)).toEqual([]);
    const planted = part('plate', 0, (24 - Math.PI) * 1e-6 * (1 + 1e-3), 0, 0, false);
    expect(closedFormFailures('plate_with_hole', planted).join('\n')).toMatch(/exact\.area/);
  });
});

describe(`${AC[8]} planted twins of the tools' agreement`, () => {
  it(`${AC[8]} two equal runs of the box agree, and the planted second tool with exact.area 1.4% high disagrees`, () => {
    const mesh = glb([[box([0, 0, 0], [2, 3, 4])]], [{ name: 'box', mesh: 0 }]);
    const a = { tool: 'occt@8.0.1', mesh, report: boxReport() };
    expect(agreementFailures('box.brep', a, { tool: 'usd-brep@1.0.0', mesh, report: boxReport() })).toEqual([]);
    const planted = boxReport();
    planted.parts[0].exact.area *= 1.014;
    expect(agreementFailures('box.brep', a, { tool: 'usd-brep@1.0.0', mesh, report: planted }).join('\n')).toMatch(/exact\.area/);
  });
});

describe(`${AC[9]} planted twins of the assembly judgement`, () => {
  const places = BOLT_PLACES.map(matrixOf);
  const occurrences = [{ part: 'bracket' as const, place: matrixOf(BRACKET_PLACE) }, ...places.map((place) => ({ part: 'bolt' as const, place }))];
  const localBolt = box(BOLT.min, BOLT.max);
  const nodeMatrix = (place: Mat4): Mat4 => multiply(inMesh(place), invertRigid(inMesh(IDENTITY)));
  const placedPoint = (place: Mat4) => (q: Vec3): Vec3 => apply(inMesh(place), [q[0] * MM, q[1] * MM, q[2] * MM]);
  const keep = (boltMatrices: Mat4[], shared: boolean): Gltf => glb(
    [[box(BRACKET.min, BRACKET.max)], ...(shared ? [[localBolt]] : boltMatrices.map(() => [localBolt]))],
    [{ name: 'bracket', mesh: 0 }, ...boltMatrices.map((m, i) => ({ name: `bolt_${i + 1}`, mesh: shared ? 1 : 1 + i, matrix: m }))],
  );
  const right = places.map(nodeMatrix);

  it(`${AC[9]} keep with one shared bolt mesh at the file's placements passes; the planted four meshes, and the planted fourth bolt left unturned, fail`, () => {
    const mesh = keep(right, true);
    expect([...keepFailures(mesh, occurrences), ...placedBoxFailures(mesh, /bolt/i, BOLT.min, BOLT.max, places)]).toEqual([]);
    expect(keepFailures(keep(right, false), occurrences).join('\n')).toMatch(/not one shared mesh/);
    const unturned = [...right.slice(0, 3), nodeMatrix(matrixOf({ at: BOLT_PLACES[3]!.at, turnDeg: 0 }))];
    expect(keepFailures(keep(unturned, true), occurrences).join('\n')).toMatch(/placements/);
  });

  it(`${AC[9]} flatten as one node of five primitives passes, and the planted five nodes fail`, () => {
    const prims = [box(BRACKET.min, BRACKET.max), ...places.map((p) => box(BOLT.min, BOLT.max, placedPoint(p)))];
    const report = { parts: ['bracket', 'bolt', 'bolt_1', 'bolt_2', 'bolt_3'].map((id) => ({ id })) };
    expect(flattenFailures(glb([prims], [{ name: 'bracket_assembly', mesh: 0 }]), report)).toEqual([]);
    expect(flattenFailures(glb(prims.map((p) => [p]), prims.map((_, i) => ({ name: `p${i}`, mesh: i }))), report).join('\n')).toMatch(/not one/);
  });
});
