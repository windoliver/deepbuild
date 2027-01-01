import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Packs, readPack } from '../../../packages/hub/src/packs.ts';
import { obj, type JsonObject, type JsonValue } from '../138/helpers.ts';
import { ASSET_IDS, MATERIAL, closureScene, imageOfOneMib, sha256Of } from '../1790/fixture.ts';

export const ENTRIES: Readonly<Record<number, number>> = { 1: 16, 2: 19 };
const ADDED_IMAGE = 'img_h';
const ADDED_PACK = 'acme/rug@1.0.0';
const ADDED_SEEDS = { image: 31, map: 32 } as const;

export interface Added { what: string; sha256: string; file: string; bytes: Buffer }
export interface TwoRevisions { first: JsonObject; second: JsonObject; added: Added[] }

function rugPack(folder: string): string {
  const dir = join(folder, 'rug-1.0.0');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'pack.json'), JSON.stringify({
    id: 'acme/rug', name: 'rug', version: '1.0.0', license: 'MIT', description: 'The rug pack revision 2 of closure.scene adds.',
    requires: { core: '>=0.0.0', modules: { marks2d: '>=0.0.0' } }, recipes: { 'rug.runner@1': 'rug.runner@1.json' },
  }));
  writeFileSync(join(dir, 'rug.runner@1.json'), JSON.stringify({
    id: 'rug.runner', version: '1.0', title: 'Runner', license: 'MIT', author: 'the acceptance suite of issue 1790', description: 'Runner: a recipe of the closure.scene fixture.',
    steps: { weave: { op: 'mark', kind: 'rect@1', params: { box: [0, 0, 80, 20], paint: { fill: { role: 'muted' } } } } }, outputs: { parts: ['weave'] },
  }));
  return dir;
}

function withOwner(dir: string, id: string): string {
  const file = join(dir, 'pack.json');
  writeFileSync(file, JSON.stringify({ ...obj(JSON.parse(readFileSync(file, 'utf8')) as JsonValue, 'a pack manifest'), id }));
  return dir;
}

function addedTo(folder: string, what: string, seed: number): Added {
  const bytes = imageOfOneMib(seed);
  const file = join(folder, `added-${seed}.png`);
  writeFileSync(file, bytes);
  return { what, sha256: sha256Of(bytes), file, bytes };
}

export function twoRevisionsIn(hubRoot: string, folder: string): TwoRevisions {
  const scene = closureScene(join(hubRoot, 'evidence'), join(folder, 'packs'));
  const store = new Packs(hubRoot);
  for (const dir of [...scene.packs.map((p) => withOwner(String(p['dir']), String(p['id']))), rugPack(folder)]) {
    const pack = readPack(dir);
    store.stage(pack);
    store.admit(pack);
  }
  const image = addedTo(folder, 'the asset an item names', ADDED_SEEDS.image);
  const map = addedTo(folder, 'the material map', ADDED_SEEDS.map);
  const second = structuredClone(scene.document);
  const assets = obj(second['assets'], 'closure.scene: assets');
  const items = obj(second['items'], 'closure.scene: items');
  const like = ASSET_IDS.images[0]!;
  const item = obj(items[like], 'an image item');
  assets[ADDED_IMAGE] = { ...obj(assets[like], 'an image asset'), sha256: image.sha256 };
  items[ADDED_IMAGE] = { ...item, id: ADDED_IMAGE, name: ADDED_IMAGE, order: 'a900', params: { ...obj(item['params'], 'its params'), asset: image.sha256, box: [8, 80, 64, 64] } };
  obj(obj(obj(items[MATERIAL], 'the material')['params'], 'its params')['maps'], 'its maps')['occlusion'] = map.sha256;
  second['packs'] = [...(second['packs'] as JsonValue[]), ADDED_PACK];
  return { first: scene.document, second, added: [image, map] };
}
