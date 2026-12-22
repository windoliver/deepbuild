import {
  accessor, add, cross, dot, frameOf, length, list, scale, sub, traceable, unit, worlds,
  type Frame, type Gltf, type Hit, type JsonObject, type M34, type Traced, type Tri, type V3,
} from '../428/reference.ts';

function keptPerpendicular(world: M34, normal: readonly number[]): V3 {
  const [x, y, z] = world.map((row) => row.slice(0, 3)) as [V3, V3, V3];
  const inverseTransposed = [cross(y, z), cross(z, x), cross(x, y)];
  const side = Math.sign(dot(x, inverseTransposed[0]!));
  return unit(inverseTransposed.map((row) => side * dot(row, normal as V3)) as V3);
}

const cornerNormals = (g: Gltf): V3[] => [...worlds(g)].flatMap(([node, world]) => {
  const mesh = list(g, 'nodes')[node]!['mesh'];
  if (typeof mesh !== 'number') return [];
  return (list(g, 'meshes')[mesh]!['primitives'] as JsonObject[]).flatMap((primitive) => {
    const normals = accessor(g, (primitive['attributes'] as JsonObject)['NORMAL'] as number).map((n) => keptPerpendicular(world, n));
    return accessor(g, primitive['indices'] as number).map(([i]) => normals[i!]!);
  });
});

export function tracedInWorld(g: Gltf, backdrop: Tri[]): Traced {
  const traced = traceable(g, backdrop);
  const normals = cornerNormals(g);
  traced.tris.slice(backdrop.length).forEach((tri, i) => { tri.n = [normals[3 * i]!, normals[3 * i + 1]!, normals[3 * i + 2]!]; });
  return traced;
}

export const normalAt = (h: Hit, doubleSided: boolean): V3 => (h.front || !doubleSided ? h.n : scale(h.n, -1));

export function tangentFrame(h: Hit, doubleSided: boolean): Frame {
  if (h.tangent) return frameOf(h, doubleSided);
  const n = normalAt(h, doubleSided);
  const [a, b, c] = h.tri.uv[0]!;
  const e1 = sub(h.tri.p[1], h.tri.p[0]); const e2 = sub(h.tri.p[2], h.tri.p[0]);
  const [du1, dv1, du2, dv2] = [b[0] - a[0], b[1] - a[1], c[0] - a[0], c[1] - a[1]];
  const turned = Math.sign(du1 * dv2 - du2 * dv1);
  const right = scale(sub(scale(e1, dv2), scale(e2, dv1)), turned); const down = scale(sub(scale(e2, du1), scale(e1, du2)), turned);
  const t = unit(sub(right, scale(n, dot(n, right)))); const across = cross(n, t);
  return { n, t, b: dot(across, down) > 0 ? scale(across, -1) : across };
}

export function gradientFrame(h: Hit, doubleSided: boolean): Frame {
  const n = normalAt(h, doubleSided);
  const [a, b, c] = h.tri.uv[0]!;
  const p1 = cross(n, sub(h.tri.p[1], h.tri.p[0])); const p2 = cross(sub(h.tri.p[2], h.tri.p[0]), n);
  const right = add(scale(p2, b[0] - a[0]), scale(p1, c[0] - a[0])); const down = add(scale(p2, b[1] - a[1]), scale(p1, c[1] - a[1]));
  const longest = Math.max(length(right), length(down));
  return { n, t: scale(right, 1 / longest), b: scale(down, -1 / longest) };
}
