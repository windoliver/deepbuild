import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { none, sub, useBins, useDir } from '../../1729/helpers.ts';
import { FACE_VERTICES, TARGETS, faceGlb } from './fixtures.ts';
import {
  AC, SUN, TIMEOUT, accessorValues, camera, exportScene, failedIssues, meshNodesOf, openGlb, receiptOf, validatorErrors,
  type Gltf, type Planted, type Scene,
} from './helpers.ts';

const bins = useBins();
const dir = useDir();

const character = (): Scene => ({ title: 'A character', items: { cam: camera([0, 1.55, 1], [0, 1.55, 0]), sun: SUN }, meshes: { character: faceGlb() } });
function exported(planted?: Planted) {
  const d = dir();
  return exportScene(bins.show(), sub(d, 'store'), sub(d, 'out'), character(), {}, planted);
}
const bits = (values: number[]): Buffer => Buffer.from(new Float32Array(values).buffer);
const vertexCount = (g: Gltf, mesh: number, prim: number): number => g.json['accessors'][g.json['meshes'][mesh]['primitives'][prim]['attributes']['POSITION']]['count'];

describe(`${AC[7]} a primitive with no targets beside primitives with 52 is written with 52 targets of zeros`, () => {
  it(`${AC[7]} the face exports a file the pinned validator passes, its teeth carrying 52 targets in one accessor with no buffer view and every other primitive's target deltas bit for bit`, async () => {
    const e = exported();
    receiptOf(e, 'the character');
    const bytes = readFileSync(e.out);
    none(await validatorErrors(bytes), 'the pinned Khronos glTF Validator reports no errors on the exported character');
    const file = await openGlb(bytes);
    const source = await openGlb(faceGlb());
    const nodes = meshNodesOf(file, 'character');
    expect(nodes.length, 'the export holds one mesh node named by the item character').toBe(1);
    const mesh = nodes[0]!.mesh;
    const written = file.json['meshes'][mesh]['primitives'] as { targets?: Record<string, number>[] }[];
    const failures: string[] = [];
    (['face', 'brows', 'teeth'] as const).forEach((part, s) => {
      const at = written.findIndex((_, p) => vertexCount(file, mesh, p) === FACE_VERTICES[part]);
      if (at < 0) { failures.push(`${part}: no exported primitive has its ${FACE_VERTICES[part]} vertices`); return; }
      const targets = written[at]!.targets ?? [];
      if (targets.length !== TARGETS) { failures.push(`${part}: written with ${targets.length} targets, not ${TARGETS}`); return; }
      if (part === 'teeth') {
        const read = [...new Set(targets.flatMap((t) => Object.values(t)))];
        if (read.length !== 1) { failures.push(`teeth: the 52 targets read ${read.length} accessors (${read.join(', ')}), not one`); return; }
        const a = file.json['accessors'][read[0]!];
        if (a['bufferView'] !== undefined || a['sparse'] !== undefined) failures.push(`teeth: the targets' accessor ${read[0]} has a buffer view or sparse data, so it adds buffer bytes: ${JSON.stringify(a)}`);
        if (a['count'] !== FACE_VERTICES.teeth) failures.push(`teeth: the targets' accessor counts ${a['count']}, not the teeth's ${FACE_VERTICES.teeth} vertices`);
        return;
      }
      const src = source.json['meshes'][0]['primitives'][s]['targets'] as Record<string, number>[];
      src.forEach((t, k) => {
        for (const [name, i] of Object.entries(t)) {
          const got = targets[k]![name];
          if (typeof got !== 'number') { failures.push(`${part}: target ${k} has no ${name}`); continue; }
          if (!bits(accessorValues(file, got)).equals(bits(accessorValues(source, i)))) failures.push(`${part}: target ${k}'s ${name} deltas differ from the asset's`);
        }
      });
    });
    none(failures, 'the teeth carry 52 targets of zeros, and the face and brows keep their deltas bit for bit');
  }, TIMEOUT);

  it(`${AC[7]} a planted teeth_without_targets exporter fails the pinned validator with MESH_PRIMITIVES_UNEQUAL_TARGETS_COUNT`, () => {
    const issues = failedIssues(exported('teeth_without_targets'), 'asset.validate', 'the character under teeth_without_targets');
    const naming = issues.filter((i) => i.code === 'MESH_PRIMITIVES_UNEQUAL_TARGETS_COUNT' && i.ids.includes('character'));
    expect(naming.length, `an asset.validate issue carries MESH_PRIMITIVES_UNEQUAL_TARGETS_COUNT on the character: ${JSON.stringify(issues.map((i) => i.raw)).slice(0, 3000)}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
