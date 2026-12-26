import { basename } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { decodeLevel0, decodePng, validateGltf, type Image } from '../../1914/images.ts';
import { validate } from '../../434/export/helpers.ts';
import { chestChain, exportChest, jobNamed, type Exported } from './chest.ts';
import {
  AC, TIMEOUT, VALIDATOR_TOOL, askLane, brief, deepShow, errorLines, extensionsOf, fileFor, freeImport, importFixture, importReading, isObject, laneOf,
  ormOf, outputReceipt, parseGltf, picturesOf, readWritten, removeTemps, runnerNamedOrBlocked, sha256, shippedProfiles, storedFile, textureFormatOf,
  triangleCapOf, trianglesByMesh, writesGltf, type JsonObject, type JsonValue, type Profile,
} from './helpers.ts';

const UNREADABLE_TO_THE_VALIDATOR = ['KHR_draco_mesh_compression', 'EXT_meshopt_compression', 'KHR_meshopt_compression', 'KHR_texture_basisu'];

let profiles: Profile[] = [];
let chest: Exported;
beforeAll(async () => {
  const bin = deepShow();
  profiles = shippedProfiles(bin);
  chest = exportChest(bin, await chestChain(), profiles);
}, 7_200_000);
afterAll(removeTemps);

const names = (v: JsonValue | undefined): string[] => (Array.isArray(v) ? v.map((x) => String(isObject(x) ? x['name'] ?? '' : x)) : []);

function sameMap(image: Image, map: Image): boolean {
  if (map.width % image.width !== 0 || map.height % image.height !== 0 || map.width / image.width !== map.height / image.height) return false;
  const f = map.width / image.width;
  return [0, 1, 2].some((channel) => {
    let total = 0;
    for (let y = 0; y < image.height; y++) for (let x = 0; x < image.width; x++) {
      let sum = 0;
      for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) sum += map.rgba[4 * ((y * f + j) * map.width + (x * f + i))]!;
      total += Math.abs(image.rgba[4 * (y * image.width + x) + channel]! - sum / (f * f));
    }
    return total / (image.width * image.height) <= 4;
  });
}
const decoded = async (kind: string, bytes: Buffer): Promise<Image | undefined> => (kind === 'png' ? decodePng(bytes) : kind === 'ktx2' ? decodeLevel0(bytes) : undefined);

describe(`${AC[4]} the treasure chest exports a file per importer profile, validated, KTX2-checked and imported headless`, () => {
  it(`${AC[4]} the chest, its looks made by the asset jobs, is written once per shipped profile; each file before compression and KTX2 encoding passes the pinned glTF validator with no errors, and every KTX2 image in each file passes ktx validate --gltf-basisu`, async () => {
    for (const p of profiles.filter(writesGltf)) {
      const path = fileFor(chest.dir, p);
      const file = readWritten(path, `the chest's file for ${p.name}`);
      expect((chest.receipt['files'] as JsonObject | undefined)?.[basename(path)], `receipt.files names ${basename(path)} by its SHA-256`).toBe(sha256(file.bytes));
      const v = outputReceipt(chest.receipt, p.name)['validator'];
      expect(isObject(v) ? { tool: v['tool'], errors: v['errors'] } : v, `${p.name}'s output names the pinned validator's run with no errors: ${brief(v)}`).toEqual({ tool: VALIDATOR_TOOL, errors: 0 });
      const plainBytes = storedFile(chest.evidence, isObject(v) ? v['file'] : undefined, `${p.name}'s file before compression and KTX2 encoding`);
      const plain = parseGltf(plainBytes, chest.dir, `${p.name}'s file before compression and KTX2 encoding`);
      expect(extensionsOf(plain).filter((e) => UNREADABLE_TO_THE_VALIDATOR.includes(e)), `${p.name}'s validated file is the one before compression and KTX2 encoding`).toEqual([]);
      expect(picturesOf(plain).filter((pic) => pic.kind === 'ktx2').length, `${p.name}'s validated file holds no KTX2 image`).toBe(0);
      const own = await validate(plainBytes, basename(path));
      expect(own.errors, `the pinned validator reads ${p.name}'s file before compression and KTX2 encoding with no errors: ${brief(own.messages.filter((m) => m['severity'] === 0) as JsonValue, 2000)}`).toBe(0);
      const pictures = picturesOf(file);
      const want = textureFormatOf(p) === 'ktx2' ? 'ktx2' : 'png';
      expect(pictures.filter((pic) => pic.kind === want).length, `the chest's looks reach ${p.name}'s file as ${want} images`).toBeGreaterThan(0);
      for (const pic of pictures.filter((x) => x.kind === 'ktx2')) {
        const ran = await validateGltf(pic.bytes);
        expect(ran.code, `image ${pic.index} of ${p.name}'s file passes ktx validate --gltf-basisu: ${ran.out.slice(0, 1500)}`).toBe(0);
      }
    }
  }, TIMEOUT);

  it(`${AC[4]} each free headless import of the chest's files finds its three LODs, its material and its collision body, with no errors in its log`, () => {
    runnerNamedOrBlocked('#436.304bfece');
    const free = profiles.filter((p) => writesGltf(p) && freeImport(p));
    expect(free.length, `some shipped profile's import check is free and headless: ${profiles.map((p) => p.name).join(', ')}`).toBeGreaterThan(0);
    const fixtures = free.map((p) => importFixture(`436/chest/${p.name}`, fileFor(chest.dir, p), p.name));
    const replies = askLane(laneOf(fixtures), fixtures.map((f) => String(f['name'])));
    free.forEach((p, i) => {
      const reading = importReading(replies[i]!, `${p.name}'s headless import of the chest`);
      const file = readWritten(fileFor(chest.dir, p), `the chest's file for ${p.name}`);
      const levels = [...new Set((Array.isArray(reading['lods']) ? reading['lods'] : []).map((l) => (isObject(l) ? l['level'] : null)))].sort();
      expect(levels, `${p.name}'s import finds the chest's three LODs: ${brief(reading['lods'])}`).toEqual([0, 1, 2]);
      const made = names(reading['materials']);
      expect(names(file.json['materials']).length, `${p.name}'s file holds the chest's material`).toBeGreaterThan(0);
      for (const m of names(file.json['materials'])) expect(made, `${p.name}'s import finds the material ${m}`).toContain(m);
      expect(Array.isArray(reading['bodies']) ? reading['bodies'].length : 0, `${p.name}'s import finds the chest's one collision body: ${brief(reading['bodies'])}`).toBe(1);
      expect(typeof reading['log'], `${p.name}'s import keeps its log`).toBe('string');
      expect(errorLines(reading['log']), `${p.name}'s import log holds no error`).toEqual([]);
    });
  }, TIMEOUT);
});

describe(`${AC[5]} the chest's files keep each profile's triangle cap and texture rule`, () => {
  it(`${AC[5]} a profile that needs separate roughness and metalness maps gets the bake's roughness and metallic maps as two images of their own, and a profile with a triangle cap keeps every mesh of the chest at or under it`, async () => {
    const separate = profiles.filter((p) => writesGltf(p) && ormOf(p) === 'separate');
    expect(separate.length, `some shipped profile needs separate roughness and metalness maps (textures.orm: separate): ${profiles.map((p) => `${p.name} ${ormOf(p)}`).join(', ')}`).toBeGreaterThan(0);
    const bake = jobNamed(chest.chain, 'bake');
    const roughness = decodePng(chest.chain.files[bake.outputs['roughness']!]!);
    const metallic = decodePng(chest.chain.files[bake.outputs['metallic']!]!);
    for (const p of separate) {
      const images: (Image | undefined)[] = [];
      for (const pic of picturesOf(readWritten(fileFor(chest.dir, p), `the chest's file for ${p.name}`))) images.push(await decoded(pic.kind, pic.bytes));
      const r = images.findIndex((im) => im !== undefined && sameMap(im, roughness));
      const m = images.findIndex((im, k) => k !== r && im !== undefined && sameMap(im, metallic));
      expect({ roughness: r >= 0, metallic: m >= 0 }, `${p.name}'s file holds the roughness map and, in another image, the metallic map`).toEqual({ roughness: true, metallic: true });
    }
    for (const p of profiles.filter((x) => writesGltf(x) && triangleCapOf(x) !== undefined)) {
      const cap = triangleCapOf(p)!;
      const over = trianglesByMesh(readWritten(fileFor(chest.dir, p), `the chest's file for ${p.name}`)).filter((n) => n > cap);
      expect(over, `every mesh of the chest's file for ${p.name} holds at most its cap of ${cap} triangles`).toEqual([]);
    }
  }, TIMEOUT);
});
