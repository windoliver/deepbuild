import { describe, it } from 'vitest';
import { none, useBuild, useFolders } from '../1938/helpers.ts';
import { useDir, useGpu } from '../423/helpers.ts';
import { accessorValues, material, readGlb, sceneOf, CAMERA } from '../434/export/helpers.ts';
import { admittedMesh, probeOne } from '../435/import/helpers.ts';
import {
  AC, SAMPLES_REPO, TIMEOUT, brief, exportOnce, exportedFile, farthest, readDecoded, rejection, trs, upstreamFile, type JsonObject, type Planted,
} from './helpers.ts';

const show = useBuild();
const gpu = useGpu();
const folder = useFolders();
const dir = useDir();

const SAMPLE = { ...SAMPLES_REPO, path: 'Models/SimpleInstancing/glTF-Binary/SimpleInstancing.glb', sha256: '1c9425627481346a8c226118f7000db7cd7f80198e9f54331f8b664d16726f3f', size: 7356 };
const NEAR = 1e-5;

type Json = { [key: string]: any };
interface Layout { rows: number; attributes: Record<string, string>; t: number[][]; r: number[][]; s: number[][] }
async function sampleLayout(): Promise<Layout> {
  const g = readGlb(await upstreamFile(SAMPLE), 'SimpleInstancing.glb');
  const json = g.json as Json;
  const node = (json['nodes'] as Json[]).find((n) => n['extensions']?.['EXT_mesh_gpu_instancing'])!;
  const at = node['extensions']['EXT_mesh_gpu_instancing']['attributes'] as Record<string, number>;
  const chunks = (index: number, width: number): number[][] => { const v = accessorValues(g, index); return Array.from({ length: v.length / width }, (_, k) => v.slice(k * width, k * width + width)); };
  return {
    rows: json['accessors'][at['TRANSLATION']!]['count'],
    attributes: Object.fromEntries(Object.entries(at).map(([name, i]) => [name, String(json['accessors'][i]['type'])])),
    t: chunks(at['TRANSLATION']!, 3), r: chunks(at['ROTATION']!, 4), s: chunks(at['SCALE']!, 3),
  };
}
const instancingDoc = (l: Layout): JsonObject => sceneOf('instancing-434', {
  cam: CAMERA,
  paint: material({ base_color: [0.6, 0.45, 0.3, 1], roughness: 0.8 }),
  unit: { kind: 'mark.box@1', params: { size: [1, 1, 1] }, at: { pos: [0.5, 0.5, 0.5] }, material: 'paint' },
  cubes: { kind: 'instance@1', params: { of: ['unit'], pos: l.t, rot: l.r, scale: l.s }, at: { pos: [0, 0, 0] } },
});
function exportInstancing(l: Layout, planted?: Planted) {
  const evidence = folder();
  return exportOnce(show(), evidence, instancingDoc(l), {}, planted);
}
function upstreamFailures(file: Buffer, l: Layout): string[] {
  const failures: string[] = [];
  const d = readDecoded(file, 'the exported instancer');
  const instanced = ((d.json['nodes'] ?? []) as Json[]).filter((n) => n['extensions']?.['EXT_mesh_gpu_instancing']);
  if (instanced.length !== 1 || typeof instanced[0]!['mesh'] !== 'number') return [`the export holds ${instanced.length} nodes with EXT_mesh_gpu_instancing, where the sample's layout is one node drawing one mesh`];
  const at = instanced[0]!['extensions']['EXT_mesh_gpu_instancing']['attributes'] as Record<string, number>;
  const shape = Object.fromEntries(Object.entries(at).map(([name, i]) => [name, String(d.json['accessors'][i]['type'])]));
  if (JSON.stringify(Object.entries(shape).sort()) !== JSON.stringify(Object.entries(l.attributes).sort())) failures.push(`the instanced node's attributes are ${brief(shape)}, the sample's ${brief(l.attributes)}`);
  for (const [name, i] of Object.entries(at)) if (d.json['accessors'][i]['count'] !== l.rows) failures.push(`${name} counts ${d.json['accessors'][i]['count']} rows, the sample ${l.rows}`);
  const entries = (admittedMesh(probeOne(gpu(), dir(), file, 'the exported instancer'), 'the exported instancer')['instances'] ?? []) as Json[];
  if (entries.length !== 1 || entries[0]!['rows'] !== l.rows) return [...failures, `the re-import lists instances ${brief(entries.map((e) => ({ node: e['node'], rows: e['rows'] })))}, not one node of ${l.rows} rows`];
  const worlds = (entries[0]!['world'] ?? []) as number[][];
  let worst = 0;
  let worstRow = -1;
  for (let k = 0; k < l.rows; k++) {
    const off = farthest((worlds[k] ?? []).map(Number), trs(l.t[k], l.r[k], l.s[k]));
    if (!(off <= worst)) { worst = off; worstRow = k; }
  }
  if (!(worst <= NEAR)) failures.push(`row ${worstRow} re-imports ${worst} from the sample's T·R·S for it`);
  return failures;
}

describe(`${AC[12]} the SimpleInstancing sample's EXT_mesh_gpu_instancing layout, written by our export of an instancer`, () => {
  it(`${AC[12]} an instancer of SimpleInstancing's 125 rows exports one instanced mesh in the sample's layout whose re-import puts every row where the sample does; a planted instances_as_meshes exporter is rejected, naming the meshes it wrote`, async () => {
    const l = await sampleLayout();
    const file = exportedFile(exportInstancing(l), 'the instancer');
    const failures = upstreamFailures(file, l);
    failures.push(...(await rejection(exportInstancing(l, 'instances_as_meshes'), ['asset.roundtrip'], new RegExp(`"meshes"\\s*:\\s*${l.rows}\\b|${l.rows} meshes`), (f) => upstreamFailures(f, l))));
    none(failures, `${AC[12]}: SimpleInstancing's rows through our export`);
  }, TIMEOUT);
});
