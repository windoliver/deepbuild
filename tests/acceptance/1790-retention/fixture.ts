import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { obj, type JsonObject, type JsonValue } from '../138/helpers.ts';
import { MATERIAL, PACK_NAMES, closureScene, imageOfOneMib, put, type ClosureScene } from '../1790/fixture.ts';

export const ADDED_PACK = 'acme/vase@1.0.0';
export const MAP_FIELD = 'params/maps/occlusion';

const FIRST_IMAGE = 'img_a';
const ADDED_IMAGE = 'img_h';
const ADDED_IMAGE_BOX = [8, 80, 64, 64];
const SEEDS = { addedImage: 40, addedMap: 41, replacementMap: 42 } as const;
const UNREACHED_ADDRESS = 'https://assets.invalid';

export interface Added { image: string; map: string }
export interface Seeded { scene: ClosureScene; packs: JsonObject[]; added: Added; replacementMap: string }

const readJson = (file: string): JsonObject => obj(JSON.parse(readFileSync(file, 'utf8')) as JsonValue, file);
const writeJson = (file: string, value: JsonObject): void => writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);

function giveIdAndAddress(pack: JsonObject, address: string): void {
  const file = join(String(pack['dir']), 'pack.json');
  writeFileSync(file, readFileSync(file, 'utf8').replaceAll(UNREACHED_ADDRESS, address));
  writeJson(file, { id: pack['id']!, ...readJson(file) });
}

function writeAddedPack(lamp: string, root: string): JsonObject {
  const dir = join(root, 'vase-1.0.0');
  mkdirSync(dir, { recursive: true });
  const { assets: _assets, ...manifest } = readJson(join(lamp, 'pack.json'));
  writeJson(join(dir, 'pack.json'), { ...manifest, name: 'vase', description: 'The vase pack revision 2 adds.', recipes: { 'vase.pot@1': 'vase.pot@1.json' } });
  writeJson(join(dir, 'vase.pot@1.json'), { ...readJson(join(lamp, 'lamp.desk@1.json')), id: 'vase.pot', title: 'Vase' });
  return { id: 'acme/vase', dir };
}

export function seedClosureScene(store: string, packsRoot: string, address: string): Seeded {
  const scene = closureScene(store, packsRoot);
  const lamp = scene.packs.find((pack) => pack['id'] === 'acme/lamp')!;
  const packs = [...scene.packs, writeAddedPack(String(lamp['dir']), packsRoot)];
  for (const pack of packs) giveIdAndAddress(pack, address);
  return {
    scene, packs,
    added: { image: put(store, imageOfOneMib(SEEDS.addedImage)), map: put(store, imageOfOneMib(SEEDS.addedMap)) },
    replacementMap: put(store, imageOfOneMib(SEEDS.replacementMap)),
  };
}

export const withItsPacks = (document: JsonObject): JsonObject => ({ ...document, packs: [PACK_NAMES.study, PACK_NAMES.lamp] });

export function secondRevision(first: JsonObject, added: Added): JsonObject {
  const next = structuredClone(first);
  const assets = obj(next['assets'], 'the document: assets');
  const items = obj(next['items'], 'the document: items');
  const record = obj(assets[FIRST_IMAGE], `the asset record ${FIRST_IMAGE}`);
  const item = obj(items[FIRST_IMAGE], `the item ${FIRST_IMAGE}`);
  assets[ADDED_IMAGE] = { ...record, sha256: added.image };
  items[ADDED_IMAGE] = { ...item, id: ADDED_IMAGE, name: ADDED_IMAGE, order: 'a099', params: { ...obj(item['params'], 'its params'), asset: added.image, box: ADDED_IMAGE_BOX } };
  const material = obj(obj(items[MATERIAL], 'the material')['params'], 'the material: params');
  obj(material['maps'], 'the material: maps')['occlusion'] = added.map;
  next['packs'] = [...(next['packs'] as JsonValue[]), ADDED_PACK];
  return next;
}
