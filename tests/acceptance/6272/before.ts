import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { BLOCK } from '../927/fixtures.ts';
import { builtShapesCall, type JsonObject } from '../927/helpers.ts';
import { MAX_HULLS, assetOf, hullsScene } from './bodies.ts';
import { hullsIn } from './helpers.ts';

const shippedMesh = (name: string) => assetOf(readFileSync(new URL(`../../../packages/jobs/asset-tools/fixtures/${name}.glb`, import.meta.url)));
export const L_BLOCK = '#927\'s L-block';
const FIXTURES = {
  [L_BLOCK]: { asset: BLOCK, part: 'block', maxHulls: 4, before: '5b63c2e377a97313054d1c9e483645490fbdab8405c3afd9788917be6cfe3ffe' },
  slot: { asset: shippedMesh('slot'), part: 'slot', maxHulls: MAX_HULLS, before: 'ca0e397c498d9d4ef75a9f7de3433dc86c25d4c65f62e988ecebbc693cb7e9f2' },
  block: { asset: shippedMesh('block'), part: 'block', maxHulls: MAX_HULLS, before: '4eca9b60c4ac983dd4b3192b2b9f09ed5ab78133b02a91ad347c99a145650751' },
  'l-shape': { asset: shippedMesh('l-shape'), part: 'l', maxHulls: MAX_HULLS, before: 'cb169c24385eed06374cec092f646734dd9986ac05d0e925327ca1a3a1e6a4e4' },
};
const fixtures = Object.entries(FIXTURES);

export const BEFORE: Record<string, string> = Object.fromEntries(fixtures.map(([name, { before }]) => [name, before]));
export const fixtureCalls = (extra: JsonObject = {}): JsonObject[] => fixtures.map(([, fixture]) => builtShapesCall(hullsScene(fixture.asset, fixture), extra));
export const hashesOf = (replies: JsonObject[]): Record<string, string> =>
  Object.fromEntries(fixtures.map(([name, { maxHulls }], i) => [name, createHash('sha256').update(hullsIn(replies[i], maxHulls).bytes).digest('hex')]));
