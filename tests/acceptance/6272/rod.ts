import { assetScene, staticWorld } from '../927/fixtures.ts';
import type { Part } from '../927/gltf.ts';
import { checkCall, type JsonObject } from '../927/helpers.ts';
import { WORLD, bodyAsset, hullsScene, metreBar } from './bodies.ts';

export const SHAPE = 'aerial';
export const HULL = `${SHAPE}#0`;
export const ROD = metreBar(0.0005);
export const BAR = metreBar(0.05);
export const decomposed = (part: Part): JsonObject => checkCall(hullsScene(bodyAsset(part), { shape: SHAPE }));
export const typedByHand = ({ positions }: Part): JsonObject => checkCall(assetScene([], { [WORLD]: staticWorld({ [SHAPE]: { kind: 'convex', points: positions } }) }));
