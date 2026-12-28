import { cross, dot, norm, readGlb, sub, worldTriangles, writeGlb, type MeshIn } from './glb.ts';
import { layerName, newell, readLwo, zNegated, type Vec3 } from './lwo.ts';

export type Winding = 'reversed' | 'kept';

export function convertLwo(file: Uint8Array, winding: Winding): { mesh: Buffer; receipt: Buffer } {
  const lwo = readLwo(file);
  const used = [...new Set(lwo.layers.flatMap((l) => l.polygons.map((p) => p.surface ?? 'Default')))];
  const colour = (name: string): Vec3 => lwo.surfaces.find((s) => s.name === name)?.colour ?? [0.8, 0.8, 0.8];
  const meshes: MeshIn[] = lwo.layers.filter((l) => l.polygons.length).map((l) => ({
    name: layerName(l),
    positions: l.points.map(zNegated),
    primitives: used.map((surface, material) => ({
      material,
      indices: l.polygons.filter((p) => (p.surface ?? 'Default') === surface).flatMap((p) => {
        const order = winding === 'reversed' ? [...p.corners].reverse() : p.corners;
        return order.slice(2).flatMap((c, k) => [order[0]!, order[k + 1]!, c]);
      }),
    })).filter((p) => p.indices.length),
  }));
  const mesh = writeGlb(meshes, used.map((name) => ({ name, colour: colour(name) })));
  const contents = [
    ...meshes.map((m) => ({ path: m.name, kind: 'object', state: 'kept', why: 'a layer of the file, as a mesh with z negated' })),
    ...used.map((name) => ({ path: name, kind: 'material', state: 'kept', why: 'a surface of the file, with its base colour' })),
  ];
  return { mesh, receipt: Buffer.from(`${JSON.stringify({ contents, dropped: [] })}\n`) };
}

export interface Facing { layer: string; polygon: number; triangles: number; area: number; want: number; findings: string[] }

export function facingPerPolygon(file: Uint8Array, glbBytes: Uint8Array): { polygons: Facing[]; stray: string[] } {
  const lwo = readLwo(file);
  const triangles = worldTriangles(readGlb(glbBytes));
  const polygons: Facing[] = [];
  const claimed = new Set<number>();
  for (const l of lwo.layers) {
    const points = l.points.map(zNegated);
    const size = Math.max(1e-9, ...[0, 1, 2].map((k) => Math.max(...points.map((p) => p[k]!)) - Math.min(...points.map((p) => p[k]!))));
    const pointOf = (v: Vec3): number => points.findIndex((p) => norm(sub(p, v)) <= 1e-5 * size);
    for (const p of l.polygons) {
      const n = newell(l.points, p.corners);
      const want = zNegated(n);
      const face: Facing = { layer: layerName(l), polygon: p.index, triangles: 0, area: 0, want: norm(n) / 2, findings: [] };
      triangles.forEach((t, i) => {
        const at = t.corners.map(pointOf);
        if (at.some((k) => k < 0 || !p.corners.includes(k)) || new Set(at).size !== 3) return;
        claimed.add(i);
        face.triangles += 1;
        face.area += norm(cross(sub(t.corners[1], t.corners[0]), sub(t.corners[2], t.corners[0]))) / 2;
        const cos = dot(t.front, want) / (norm(t.front) * norm(want) || 1);
        if (cos < 1 - 1e-6) face.findings.push(`triangle ${i} of ${t.mesh} faces (${t.front.map((v) => v.toFixed(3)).join(', ')}), where the layer ${face.layer}'s polygon ${p.index} faces (${want.map((v) => v.toFixed(3)).join(', ')}) once z is negated`);
      });
      polygons.push(face);
    }
  }
  const stray = triangles.flatMap((t, i) => (claimed.has(i) ? [] : [`triangle ${i} of ${t.mesh} has corners that are no three points of one source polygon with z negated`]));
  return { polygons, stray };
}
