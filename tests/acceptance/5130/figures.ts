import { readLwo, readMdd, readVtk } from './formats.ts';
import { dot, facing, morphedAt, readGlb, shownVec, triangles, weightsAt, type Json, type Triangle, type Vec3 } from './glb.ts';

const flipZ = (v: Vec3): Vec3 => [v[0], v[1], -v[2]];
const near = (a: readonly number[], b: readonly number[], tolerance: number): boolean => a.every((v, k) => Math.abs(v - b[k]!) <= tolerance);

function newell(points: Vec3[]): Vec3 {
  const n: Vec3 = [0, 0, 0];
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length]!;
    n[0] += (a[1] - b[1]) * (a[2] + b[2]);
    n[1] += (a[2] - b[2]) * (a[0] + b[0]);
    n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  });
  return n;
}

function pointsOf(tri: Triangle, points: Vec3[], at: (p: Vec3) => Vec3): number[] | undefined {
  const found = tri.corners.map((c) => points.findIndex((p) => near(at(p), c, 1e-6)));
  return found.every((i) => i >= 0) ? found : undefined;
}

export function lwoFacing(source: Buffer, glb: Buffer): { triangles: number; findings: string[] } {
  const lwo = readLwo(source);
  const tris = triangles(readGlb(glb));
  const findings: string[] = [];
  const want = lwo.layers.reduce((s, l) => s + l.polygons.reduce((t, p) => t + Math.max(0, p.points.length - 2), 0), 0);
  if (tris.length !== want) findings.push(`the .glb holds ${tris.length} triangles, where the source's polygons fan to ${want}`);
  for (const tri of tris) {
    const layer = lwo.layers.find((l) => (l.name || `layer ${l.number}`) === tri.node);
    if (!layer) { findings.push(`the .glb's node ${tri.node} is no layer of the source`); continue; }
    const ids = pointsOf(tri, layer.points, flipZ);
    const polygon = ids && layer.polygons.find((p) => ids.every((i) => p.points.includes(i)));
    if (!polygon) { findings.push(`layer ${layer.number}: triangle ${tri.index} of primitive ${tri.primitive} lies on no polygon of the source once z is negated`); continue; }
    const way = flipZ(newell(polygon.points.map((i) => layer.points[i]!)));
    const got = facing(...tri.corners);
    if (dot(got, way) <= 0) findings.push(`layer ${layer.number} (${layer.name}): triangle ${tri.index} of primitive ${tri.primitive} faces ${shownVec(got)}, and its polygon ${polygon.index} faces ${shownVec(way)} once z is negated`);
  }
  return { triangles: tris.length, findings };
}

export function mddFrames(source: Buffer, glb: Buffer): { frames: number; findings: string[] } {
  const cache = readMdd(source);
  const g = readGlb(glb);
  const clip = ((g.json.animations ?? []) as Json[]).find((a) => a.name === 'mdd');
  if (!clip) return { frames: 0, findings: [`the .glb holds no clip mdd: ${JSON.stringify(((g.json.animations ?? []) as Json[]).map((a) => a.name))}`] };
  const channel = (clip.channels as Json[]).find((c) => c.target.path === 'weights');
  if (!channel) return { frames: 0, findings: ['the clip mdd keys no weights'] };
  const findings: string[] = [];
  cache.times.forEach((t, f) => {
    const moved = morphedAt(g, channel.target.node, weightsAt(g, clip, channel.target.node, t));
    if (moved.length !== cache.frames[f]!.length) { findings.push(`frame ${f} (t=${t} s): the mesh holds ${moved.length} vertices and the frame moves ${cache.frames[f]!.length} points`); return; }
    const i = moved.findIndex((v, k) => !near(v, flipZ(cache.frames[f]![k]!), 1e-5));
    if (i >= 0) findings.push(`frame ${f} (t=${t} s): vertex ${i} is at ${shownVec(moved[i]!)}, not ${shownVec(flipZ(cache.frames[f]![i]!))}`);
  });
  return { frames: cache.times.length, findings };
}

export function vtkFacing(source: Buffer, glb: Buffer): { triangles: number; findings: string[] } {
  const vtk = readVtk(source);
  const tris = triangles(readGlb(glb));
  const cells = vtk.cells.filter((c) => c.section === 'POLYGONS' || c.section === 'TRIANGLE_STRIPS');
  const findings: string[] = [];
  const want = cells.reduce((s, c) => s + Math.max(0, c.points.length - 2), 0);
  if (tris.length !== want) findings.push(`the .glb holds ${tris.length} triangles, where the source's polygons and strips make ${want}`);
  for (const tri of tris) {
    const ids = pointsOf(tri, vtk.points, (p) => p);
    const cell = ids && cells.find((c) => ids.every((i) => c.points.includes(i)));
    if (!cell) { findings.push(`triangle ${tri.index} lies on no polygon or strip of the source`); continue; }
    const at = cell.points.map((i) => vtk.points[i]!);
    const way = cell.section === 'POLYGONS' ? newell(at) : facing(at[0]!, at[1]!, at[2]!);
    const got = facing(...tri.corners);
    if (dot(got, way) <= 0) findings.push(`cell ${cell.cell} (${cell.section} ${cell.index}): triangle ${tri.index} (${ids!.join(',')}) faces ${shownVec(got)}, and its cell faces ${shownVec(way)}`);
  }
  return { triangles: tris.length, findings };
}
