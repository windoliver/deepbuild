import { unpackGlb, type Json } from '../936-redraft-b/gltf.ts';
import { areaOf, cornersOf } from '../6273/measure.ts';

export interface Chart { faces: number; density: number; stretch: number }
interface Face { world: number[][]; uv: number[][]; area: number; covers: number }

function facesOf(mesh: Buffer): Face[] {
  const glb = unpackGlb(mesh);
  return (glb.json.nodes as Json[]).filter((n) => n.mesh !== undefined).flatMap((n) => glb.json.meshes[n.mesh].primitives as Json[]).flatMap((p) => {
    const uvs = cornersOf(glb, p, 'TEXCOORD_1', 2);
    return cornersOf(glb, p).map((world, f) => ({ world, uv: uvs[f]!, area: areaOf(world), covers: areaOf(uvs[f]!.map(([u, v]) => [u!, v!, 0])) }));
  });
}

function chartsIn(faces: Face[]): Face[][] {
  const parent = faces.map((_, f) => f);
  const root = (f: number): number => { let at = f; while (parent[at] !== at) at = parent[at] = parent[parent[at]!]!; return at; };
  const first = new Map<string, number>();
  faces.forEach(({ world, uv }, f) => world.forEach((p, c) => {
    const key = `${p.join()} ${uv[c]!.join()}`;
    if (first.has(key)) parent[root(f)] = root(first.get(key)!);
    else first.set(key, f);
  }));
  const charts = new Map<number, Face[]>();
  faces.forEach((face, f) => charts.set(root(f), [...(charts.get(root(f)) ?? []), face]));
  return [...charts.values()];
}

function stretchAt99(chart: Face[], ratio: number): number {
  const rows = chart.map(({ area, covers }): [number, number] => [covers > 0 ? Math.max(covers / area / ratio, (area * ratio) / covers) - 1 : Infinity, area]).sort((a, b) => a[0] - b[0]);
  const most = 0.99 * rows.reduce((sum, [, area]) => sum + area, 0);
  let seen = 0;
  return rows.find(([, area]) => (seen += area) >= most)?.[0] ?? 0;
}

export function chartsOf(mesh: Buffer, resolution: number): Chart[] {
  return chartsIn(facesOf(mesh).filter(({ area }) => area > 0)).map((chart) => {
    const ratio = chart.reduce((sum, f) => sum + f.covers, 0) / chart.reduce((sum, f) => sum + f.area, 0);
    return { faces: chart.length, density: Math.sqrt(ratio) * resolution, stretch: stretchAt99(chart, ratio) };
  });
}

export const fillOf = (mesh: Buffer): number => facesOf(mesh).reduce((sum, { covers }) => sum + covers, 0);

export function facesInNoChart(mesh: Buffer, receipt: Json): number[] {
  const areas = facesOf(mesh).map(({ area }) => area);
  const total = areas.reduce((sum, area) => sum + area, 0);
  const charted = new Map<number, number>();
  for (const f of (receipt.charts as Json[]).flatMap((c) => c.faces as number[])) charted.set(f, (charted.get(f) ?? 0) + 1);
  return areas.flatMap((area, f) => (area > total * 1e-12 && charted.get(f) !== 1 ? [f] : []));
}
