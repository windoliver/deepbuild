import { join } from 'node:path';
import { describe, it } from 'vitest';
import { chestGlb } from '../../1914/fixtures.ts';
import { none, putEvidence, sha256, useBuild, useFolders } from '../../1938/helpers.ts';
import { brief, isObject, nodesOfItem, readGlb, type JsonObject } from '../../434/export/helpers.ts';
import {
  AC, IMPORTER_PROFILES, LICENSE, TIMEOUT, chestGltf, chestScene, exportCall, fieldOf, gridGlb, imageBytes, meshTriangles, outputRow, profileOf, profileOutputs,
  profileRows, receiptOf, sceneOf, showRun, used, writtenOutput,
} from './helpers.ts';

const show = useBuild();
const folder = useFolders();
const INSTANCING = 'EXT_mesh_gpu_instancing';
const CRATES = [[2, 0, 0], [4, 0, 0], [6, 0, 0], [8, 0, 0]];

const refusedBy = (row: JsonObject): string[] => {
  const refuses = fieldOf(row, 'geometry')['refuses'];
  return Array.isArray(refuses) ? refuses.map(String) : [];
};
const dated = (row: JsonObject, value: string): boolean =>
  (Array.isArray(row['sources']) ? row['sources'] : []).some((s) => isObject(s) && (s['value'] === value || s['value'] === 'geometry.refuses') && typeof s['page'] === 'string' && s['page'].trim() !== '' && typeof s['read'] === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s['read']));

describe(AC[5], () => {
  it(`${AC[5]} no importer profile's file uses an extension that profile's dated sources list in refuses, and a profile refusing ${INSTANCING} writes an instancer of four crates as four nodes sharing one mesh`, () => {
    const bin = show();
    const evidence = folder();
    const rows = profileRows(bin, evidence);
    const failures: string[] = [];
    for (const name of IMPORTER_PROFILES) {
      const row = profileOf(rows, name);
      if (!Array.isArray(fieldOf(row, 'geometry')['refuses'])) failures.push(`${name}: geometry.refuses is no list: ${brief(row['geometry'])}`);
      for (const e of refusedBy(row)) if (!dated(row, e)) failures.push(`${name} refuses ${e} with no source naming a page and the date it was read`);
    }
    const refusing = IMPORTER_PROFILES.filter((n) => refusedBy(rows.get(n)!).includes(INSTANCING));
    if (!refusing.length) failures.push(`no importer profile refuses ${INSTANCING}, so no export here shows instances becoming nodes that share one mesh: INCONCLUSIVE, not a pass`);
    const out = folder();
    const { outputs, paths } = profileOutputs(out, 'crates', IMPORTER_PROFILES, rows);
    const doc = sceneOf('crates-436', {
      crate: { kind: 'mark.box@1', params: { size: [1, 1, 1] }, at: { pos: [0, 0.5, 0] } },
      crates: { kind: 'instance@1', params: { of: ['crate'], pos: CRATES }, at: { pos: [0, 0, 0] } },
    });
    const [reply] = showRun(bin, evidence, doc, [exportCall(join(out, 'crates.glb'), { keep: { ids: 'extras' }, outputs })]);
    const receipt = receiptOf(reply, 'the crates for every importer profile');
    for (const name of IMPORTER_PROFILES) {
      const g = readGlb(writtenOutput(receipt, name, paths[name]!), `${name}'s file`);
      const banned = used(g).filter((e) => refusedBy(rows.get(name)!).includes(e));
      if (banned.length) failures.push(`${name}'s file uses ${banned.join(', ')}, which ${name} refuses`);
      if (!refusing.includes(name)) continue;
      const drawn = nodesOfItem(g, 'crates').map((i) => g.json.nodes![i]!).filter((n) => n.mesh !== undefined);
      const meshes = new Set(drawn.map((n) => n.mesh));
      if (drawn.length !== CRATES.length || meshes.size !== 1) failures.push(`${name}: the instancer is ${drawn.length} drawing nodes over ${meshes.size} meshes, not ${CRATES.length} nodes sharing one mesh`);
    }
    none(failures, 'what each importer profile refuses');
  }, TIMEOUT);

  it(`${AC[5]} a profile with a triangle cap keeps every mesh of a grid over its cap at or under it, and a profile that needs separate roughness and metalness maps gets two maps in its file`, () => {
    const bin = show();
    const evidence = folder();
    const rows = profileRows(bin, evidence);
    const failures: string[] = [];
    const capped = [...rows.entries()].filter(([, r]) => typeof fieldOf(r, 'geometry')['max_triangles'] === 'number').map(([n, r]) => ({ name: n, cap: Number(fieldOf(r, 'geometry')['max_triangles']) }));
    const separate = [...rows.entries()].filter(([, r]) => fieldOf(r, 'textures')['orm'] === 'separate').map(([n]) => n);
    if (!capped.length) failures.push(`no profile in ${[...rows.keys()].join(', ')} states a triangle cap (geometry.max_triangles): INCONCLUSIVE, not a pass`);
    if (!separate.length) failures.push(`no profile in ${[...rows.keys()].join(', ')} needs separate roughness and metalness maps (textures.orm: separate): INCONCLUSIVE, not a pass`);
    for (const { name, cap } of capped) {
      if (cap > 4_000_000) { failures.push(`${name}'s cap of ${cap} triangles is past what this suite builds a grid for: INCONCLUSIVE, not a pass`); continue; }
      const grid = gridGlb('slab', cap + 2);
      const sha = putEvidence(evidence, grid);
      const out = folder();
      const { outputs, paths } = profileOutputs(out, 'slab', [name], rows);
      const doc = sceneOf('slab-436', { slab: { kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, at: { pos: [0, 0, 0] } } }, { assets: { slab: { sha256: sha, kind: 'mesh', license: LICENSE } } });
      const [reply] = showRun(bin, evidence, doc, [exportCall(join(out, 'slab.glb'), { keep: { ids: 'extras' }, outputs })]);
      const g = readGlb(writtenOutput(receiptOf(reply, `a grid over ${name}'s cap`), name, paths[name]!), `${name}'s file`);
      const drawn = nodesOfItem(g, 'slab').map((i) => g.json.nodes![i]!).filter((n) => n.mesh !== undefined);
      if (!drawn.length) failures.push(`${name}: the grid is gone from its file`);
      (g.json.meshes ?? []).forEach((_, m) => { const t = meshTriangles(g, m); if (t > cap) failures.push(`${name}: mesh ${m} holds ${t} triangles, over its cap of ${cap}`); });
    }
    if (separate.length) {
      const out = folder();
      const { outputs, paths } = profileOutputs(out, 'chest', separate, rows);
      const sha = putEvidence(evidence, chestGlb());
      const [reply] = showRun(bin, evidence, chestScene(sha), [exportCall(join(out, 'chest.glb'), chestGltf(outputs))]);
      const receipt = receiptOf(reply, 'the chest for the profiles that need separate maps');
      for (const name of separate) {
        const g = readGlb(writtenOutput(receipt, name, paths[name]!), `${name}'s file`);
        const maps = isObject(outputRow(receipt, name)['maps']) ? (outputRow(receipt, name)['maps'] as JsonObject) : {};
        if ('orm' in maps) failures.push(`${name}: its file packs an orm map: ${brief(maps)}`);
        const images = ['roughness', 'metallic'].map((map) => {
          const row = isObject(maps[map]) ? (maps[map] as JsonObject) : null;
          if (!row || typeof row['image'] !== 'number') { failures.push(`${name}: receipt.outputs.${name}.maps has no ${map} image: ${brief(maps)}`); return -1; }
          if (sha256(imageBytes(g, row['image'])) !== row['sha256']) failures.push(`${name}: the file's image ${row['image']} isn't the ${map} map the receipt names`);
          return row['image'];
        });
        if (images[0] !== -1 && images[0] === images[1]) failures.push(`${name}: roughness and metalness are one image (${images[0]}), not two`);
      }
    }
    none(failures, 'triangle caps and separate maps');
  }, TIMEOUT);
});
