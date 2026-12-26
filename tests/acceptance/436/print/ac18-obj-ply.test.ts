import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { none, useBuild, useFolders } from '../../1938/helpers.ts';
import { convertIn, doneMesh, heldOrBlocked, openWorld } from '../../1986/helpers.ts';
import {
  AC, MESH_TOOL, SUITE_LICENSE, TIMEOUT, attributeHashes, baseColorImages, exportReplies, houseDoc, plyHeader, readGlb, receiptOf, samePixels,
  writtenOutput, type AttributeHashes,
} from './helpers.ts';

const show = useBuild();
const folder = useFolders();

function hashFailures(got: AttributeHashes, want: AttributeHashes, what: string): string[] {
  const failures: string[] = [];
  if (want.normal === 'missing' || want.uv0 === 'missing') failures.push(`the house's own export carries ${want.normal === 'missing' ? 'no normal' : 'no uv0'} on some primitive, so ${what} can't be held to it`);
  for (const key of ['position', 'normal', 'uv0', 'color'] as const) if (got[key] !== want[key]) failures.push(`${what} converted back in has ${key} hash ${got[key]}, the source's ${want[key]} (${got.triangles} triangles, the source ${want.triangles})`);
  return failures;
}

describe(`${AC[18]} OBJ with its MTL and base color map, and binary little-endian PLY with vertex colors, convert back in through #439 to the source's hashes`, () => {
  it(`${AC[18]} the house's OBJ, its MTL and base color map convert back in through mesh-import with position, normal, uv0 and color hashes equal to the source's`, async () => {
    const evidence = folder();
    const out = join(evidence, 'house.glb');
    const objPath = join(evidence, 'house.obj');
    const [reply] = exportReplies(show(), evidence, houseDoc(), [{ out, outputs: { house_obj: { profile: 'obj', file: objPath } } }]);
    const receipt = receiptOf(reply!, 'the house');
    const obj = writtenOutput(receipt, 'house_obj', objPath);
    const mtl = /^mtllib\s+(.+?)\s*$/m.exec(obj.toString('utf8'))?.[1];
    expect(mtl, 'house.obj names its material library with mtllib').toBeDefined();
    expect(existsSync(join(evidence, mtl!)), `the export wrote ${mtl} beside house.obj`).toBe(true);
    const mtlBytes = readFileSync(join(evidence, mtl!));
    const maps = [...new Set([...mtlBytes.toString('utf8').matchAll(/^\s*map_Kd\s+(.+?)\s*$/gm)].map((m) => m[1]!.split(/\s+/).at(-1)!))];
    expect(maps.length, `${mtl} names a base color map with map_Kd`).toBeGreaterThan(0);
    for (const map of maps) expect(existsSync(join(evidence, map)), `the export wrote the base color map ${map} beside ${mtl}`).toBe(true);
    const source = readGlb(readFileSync(out), 'house.glb');
    const failures: string[] = [];
    const sourceImages = baseColorImages(source);
    for (const map of maps) if (!sourceImages.some((img) => samePixels(img, readFileSync(join(evidence, map))))) failures.push(`the base color map ${map} isn't any base color image of the source's, pixel for pixel`);
    none(failures, `${AC[18]}: the house's OBJ files`);

    const sides = [mtl!, ...maps];
    const w = await openWorld([
      { name: 'house.obj', bytes: obj, license: SUITE_LICENSE },
      ...sides.map((name) => ({ name, bytes: readFileSync(join(evidence, name)), license: SUITE_LICENSE })),
    ], 'private');
    heldOrBlocked(w, MESH_TOOL);
    const back = readGlb(doneMesh(w, await convertIn(w, MESH_TOOL, 'obj', 'house.obj', Object.fromEntries(sides.map((n) => [n, n]))), 'house.obj'), 'house.obj converted back in');
    const round = hashFailures(attributeHashes(back), attributeHashes(source), 'house.obj');
    const backImages = baseColorImages(back);
    for (const map of maps) if (!backImages.some((img) => samePixels(img, readFileSync(join(evidence, map))))) round.push(`house.obj converted back in holds no base color map equal to ${map} pixel for pixel`);
    none(round, `${AC[18]}: house.obj converted back in`);
  }, TIMEOUT);

  it(`${AC[18]} the house's binary little-endian PLY with vertex colors converts back in through mesh-import with position, normal, uv0 and color hashes equal to the source's`, async () => {
    const evidence = folder();
    const out = join(evidence, 'house.glb');
    const plyPath = join(evidence, 'house.ply');
    const [reply] = exportReplies(show(), evidence, houseDoc(), [{ out, outputs: { house_ply: { profile: 'ply', file: plyPath } } }]);
    const receipt = receiptOf(reply!, 'the house');
    const ply = writtenOutput(receipt, 'house_ply', plyPath);
    const header = plyHeader(ply);
    expect(header.startsWith('ply\nformat binary_little_endian 1.0\n'), `house.ply is a binary little-endian PLY: ${JSON.stringify(header.slice(0, 120))}`).toBe(true);
    const vertex = /element vertex \d+\n((?:property [^\n]+\n)+)/.exec(header)?.[1] ?? '';
    for (const p of ['red', 'green', 'blue']) expect(new RegExp(`^property \\w+ ${p}$`, 'm').test(vertex), `house.ply's vertices carry ${p}: ${JSON.stringify(vertex)}`).toBe(true);
    const source = readGlb(readFileSync(out), 'house.glb');

    const w = await openWorld([{ name: 'house.ply', bytes: ply, license: SUITE_LICENSE }], 'private');
    heldOrBlocked(w, MESH_TOOL);
    const back = readGlb(doneMesh(w, await convertIn(w, MESH_TOOL, 'ply', 'house.ply', {}), 'house.ply'), 'house.ply converted back in');
    none(hashFailures(attributeHashes(back), attributeHashes(source), 'house.ply'), `${AC[18]}: house.ply converted back in`);
  }, TIMEOUT);
});
