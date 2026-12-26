import { accessorBytes, positionsOf, unpackGlb, type Glb, type Json, type V3 } from '../936-redraft-b/gltf.ts';

export interface Defects { noArea: number; sharedByThree: number; euler: number }
export interface Level extends Defects { name: string; triangles: number }

const NO_AREA = 1e-12;

export function cornersOf(glb: Glb, primitive: Json, attribute = 'POSITION', width = 3): number[][][] {
  const flat = positionsOf(glb, primitive.attributes[attribute]);
  const raw = accessorBytes(glb, primitive.indices);
  const whole = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length);
  const order = glb.json.accessors[primitive.indices].componentType === 5125 ? new Uint32Array(whole) : new Uint16Array(whole);
  return Array.from({ length: order.length / 3 }, (_, f) => [0, 1, 2].map((c) => flat.slice(width * order[3 * f + c]!, width * (order[3 * f + c]! + 1))));
}

export function areaOf([a, b, c]: number[][]): number {
  const [u, v] = [b!, c!].map((p) => p.map((x, k) => x - a![k]!)) as [V3, V3];
  return Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
}

export function defects(faces: number[][][]): Defects {
  const points = faces.flat();
  const diagonal = Math.hypot(...[0, 1, 2].map((k) => points.reduce((m, p) => Math.max(m, p[k]!), -Infinity) - points.reduce((m, p) => Math.min(m, p[k]!), Infinity)));
  const along = new Map<string, number>();
  for (const face of faces) face.forEach((p, k) => {
    const edge = [p.join(), face[(k + 1) % 3]!.join()].sort().join(' ');
    along.set(edge, (along.get(edge) ?? 0) + 1);
  });
  return {
    noArea: faces.filter((face) => areaOf(face) <= NO_AREA * diagonal ** 2).length,
    sharedByThree: [...along.values()].filter((n) => n > 2).length,
    euler: new Set(points.map((p) => p.join())).size - along.size + faces.length,
  };
}

export function levelsOf(lods: Buffer): Level[] {
  const glb = unpackGlb(lods);
  return (glb.json.nodes as Json[]).filter((n) => /^lod\d+$/.test(String(n.name))).map((node) => {
    const faces = (glb.json.meshes[node.mesh].primitives as Json[]).flatMap((p) => cornersOf(glb, p));
    return { name: String(node.name), triangles: faces.length, ...defects(faces) };
  });
}
