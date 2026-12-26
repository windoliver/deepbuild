import { afterAll, describe, expect, it } from 'vitest';
import { CAMERA, exportReplies, markBox, receiptOf, sceneOf } from '../../434/export/helpers.ts';
import {
  AC, TIMEOUT, datedSource, deepShow, extensionsOf, fileFor, nodesOf, outputsFor, readWritten, refusesOf, removeTemps, shippedProfiles, sourcesOf,
  tempDir, triangleCapOf, trianglesByMesh, writesGltf, type JsonObject, type Written,
} from './helpers.ts';

const INSTANCING = 'EXT_mesh_gpu_instancing';
const CRATES = 8;
afterAll(removeTemps);

function cratesScene(): JsonObject {
  const pos = Array.from({ length: CRATES }, (_, k) => [1.5 * (k % 4), 0, 1.5 * Math.floor(k / 4)]);
  return sceneOf('crates-436', {
    cam: CAMERA,
    crate: markBox([0.5, 0.5, 0.5], [0, 0.25, -6]),
    crates: { kind: 'instance@1', params: { of: ['crate'], pos }, at: { pos: [0, 0.25, 0] } },
  });
}

function crateNodes(w: Written): JsonObject[] {
  const nodes = nodesOf(w);
  const named = (n: JsonObject): boolean => n['name'] === 'crates' || String(n['name'] ?? '').startsWith('crates#');
  const under = new Set<number>();
  const visit = (i: number): void => {
    if (under.has(i)) return;
    under.add(i);
    for (const c of Array.isArray(nodes[i]?.['children']) ? (nodes[i]!['children'] as number[]) : []) visit(c);
  };
  nodes.forEach((n, i) => { if (named(n)) visit(i); });
  return [...under].map((i) => nodes[i]!).filter((n) => typeof n['mesh'] === 'number');
}

describe(`${AC[5]} no profile gets an extension its importer refuses`, () => {
  it(`${AC[5]} each shipped profile's file of ${CRATES} instanced crates holds no extension its profile refuses, each refusal sourced and dated; where a profile refuses ${INSTANCING}, the crates are ${CRATES} nodes sharing one mesh; a capped profile keeps every mesh at or under its cap`, () => {
    const bin = deepShow();
    const profiles = shippedProfiles(bin).filter(writesGltf);
    const dir = tempDir();
    const [reply] = exportReplies(bin, tempDir(), cratesScene(), [{ out: `${dir}/crates.glb`, gltf: { keep: { ids: 'extras' }, outputs: outputsFor(dir, profiles) } }]);
    receiptOf(reply!, 'the crates exported for every shipped profile');
    const flattening = profiles.filter((p) => refusesOf(p).includes(INSTANCING));
    expect(flattening.map((p) => p.name), `some shipped profile's importer can't read instances as instances, so its refuses lists ${INSTANCING}: ${profiles.map((p) => `${p.name} [${refusesOf(p).join(', ')}]`).join('; ')}`).not.toEqual([]);
    expect(profiles.some((p) => triangleCapOf(p) !== undefined), 'some shipped profile has a triangle cap (geometry.max_triangles)').toBe(true);
    for (const p of profiles) {
      const unsourced = refusesOf(p).length && !sourcesOf(p).some((s) => String(s['value'] ?? '').startsWith('geometry.refuses') && datedSource(s));
      expect(unsourced, `${p.name}'s refuses comes from a source with its page and the date it was read: ${JSON.stringify(p.value['sources']).slice(0, 1500)}`).toBeFalsy();
      const file = readWritten(fileFor(dir, p), `the crates' file for ${p.name}`);
      expect(extensionsOf(file).filter((e) => refusesOf(p).includes(e)), `${p.name}'s file uses no extension its profile refuses`).toEqual([]);
      const cap = triangleCapOf(p);
      if (cap !== undefined) expect(trianglesByMesh(file).filter((n) => n > cap), `every mesh of ${p.name}'s file holds at most ${cap} triangles`).toEqual([]);
      if (!flattening.includes(p)) continue;
      const drawn = crateNodes(file);
      expect(drawn.length, `${p.name} writes the ${CRATES} crates as ${CRATES} nodes`).toBe(CRATES);
      expect(new Set(drawn.map((n) => n['mesh'])).size, `${p.name}'s ${CRATES} crate nodes share one mesh`).toBe(1);
      expect(nodesOf(file).filter((n) => JSON.stringify(n['extensions'] ?? {}).includes(INSTANCING)).length, `no node of ${p.name}'s file carries ${INSTANCING}`).toBe(0);
    }
  }, TIMEOUT);
});
