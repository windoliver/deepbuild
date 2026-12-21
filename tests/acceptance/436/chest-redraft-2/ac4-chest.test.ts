import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { none, useBuild } from '../../1938/helpers.ts';
import { validateGltf } from '../../1914/images.ts';
import { storedBytes, validate } from '../../434/export/helpers.ts';
import { CHEST_EXPORT, CHEST_LODS, CHEST_MATERIAL, HULL_SIZE, chestDoc } from './documents.ts';
import { AC, TIMEOUT, brief, errorLines, exportFor, freeImports, gltfOf, imagesOf, importerProfiles, lodFailures, obj, offBy, useKeptFolder, type Exported, type Profile } from './helpers.ts';
import { importHeadless, importThroughPrivateRunner, type Imported } from './importers.ts';

const show = useBuild();
const folder = useKeptFolder();
let made: { profiles: Profile[]; exported: Exported; evidence: string } | undefined;
let refused: unknown;

beforeAll(() => {
  try {
    const evidence = folder();
    const profiles = importerProfiles(show(), evidence);
    const exported = exportFor(show(), evidence, chestDoc(evidence), profiles, CHEST_EXPORT, { gltf: { textures: 'ktx2', compress: 'meshopt' } });
    made = { profiles, exported, evidence };
  } catch (error) { refused = error; }
}, TIMEOUT);
function chest(): { profiles: Profile[]; exported: Exported; evidence: string } {
  if (!made) throw refused;
  return made;
}

function importFailures(found: Imported, where: string): string[] {
  const failures = lodFailures(found.levels, CHEST_LODS, where);
  if (!found.materials.includes(CHEST_MATERIAL)) failures.push(`${where} finds no textured material ${CHEST_MATERIAL}, among ${brief(found.materials)}`);
  if (!found.shapes.some((s) => s.size.length === 3 && offBy(s.size, HULL_SIZE) <= 1e-3)) failures.push(`${where} finds no collision body of ${HULL_SIZE.join(' × ')} m: ${JSON.stringify(found.shapes)}`);
  return [...failures, ...errorLines(found.log).map((l) => `${where}'s log holds an error: ${l}`)];
}

describe(`AC4 ${AC[4]} the treasure chest exports a file per importer profile that validates and imports`, () => {
  it(`AC4 ${AC[4]} every profile's file passes the pinned glTF validator with no errors before compression and KTX2 encoding, and every KTX2 image it holds passes ktx validate --gltf-basisu`, async () => {
    const { profiles, exported, evidence } = chest();
    const failures: string[] = [];
    let encoded = 0;
    for (const p of profiles) {
      const w = exported.outputs.get(p.name)!;
      const validator = obj(w.row['validator'], `receipt.outputs.${p.name}.validator`);
      if (validator['errors'] !== 0) failures.push(`${p.name}: the receipt's validator reads ${brief(validator['errors'])} errors`);
      const plain = storedBytes(evidence, validator['file'], `${p.name}'s file before compression and KTX2 encoding`);
      const own = await validate(plain, `${p.name}.glb`);
      if (own.errors !== 0) failures.push(`${p.name}: the pinned validator reads ${own.errors} errors: ${brief(own.messages.filter((m) => m['severity'] === 0), 1500)}`);
      if (own.info['hasTextures'] !== true) failures.push(`${p.name}: the validated file has no textures, so the chest's baked look isn't in it`);
      const images = imagesOf(gltfOf(w), w.dir);
      if (p.name === 'gltf' && !(images.length > 0 && images.every((im) => im.mime === 'image/ktx2'))) failures.push(`gltf: textures ktx2 was asked, and its images are ${brief(images.map((im) => im.mime))}`);
      for (const [i, im] of images.entries()) {
        if (im.mime !== 'image/ktx2') continue;
        encoded += 1;
        const ran = await validateGltf(im.bytes);
        if (ran.code !== 0) failures.push(`${p.name}: image ${i} fails ktx validate --gltf-basisu: ${ran.out.slice(0, 800)}`);
      }
    }
    expect(encoded, 'KTX2 images validated').toBeGreaterThan(0);
    none(failures, `AC4 ${AC[4]}: the chest's files`);
  }, TIMEOUT);

  it(`AC4 ${AC[4]} the free headless importer finds the chest's three LODs, its material and its collision body in its profile's file, with no errors in its log`, () => {
    const { profiles, exported, evidence } = chest();
    expect(freeImports(profiles), 'the shipped profiles whose import check is free and needs no decision').toEqual(['blender', 'godot']);
    none(importFailures(importHeadless(exported.outputs.get('godot')!, join(evidence, 'import')), 'the free headless importer'), `AC4 ${AC[4]}`);
  }, TIMEOUT);

  it(`AC4 ${AC[4]} the blender profile's headless import, through the private runner the manifest names, finds the chest's three LODs, its material and its collision body, with no errors in its log`, async () => {
    const { exported } = chest();
    none(importFailures(await importThroughPrivateRunner(exported.outputs.get('blender')!, AC[4]), 'the blender import'), `AC4 ${AC[4]}`);
  }, TIMEOUT);
});
