import { walkDoc } from '../526/gpu/helpers.ts';
import type { Drawn } from './fixtures.ts';
import { sun, writeAsset, writeJson, type JsonObject } from './helpers.ts';
import { armRaiser, frozenGlb, type Rig } from './meshes.ts';

export const ARM_FPS = 20;
export const ARM_TIMES = 20;
export const ARM_SIZE: [number, number] = [480, 360];
const rig: Rig = armRaiser();
const SUN = sun(3, [-60, 30, 0]);
const RAYS: JsonObject = { rays: 'auto', effects: ['shadows'] };

export function raisingArm(out: string, size: [number, number] = ARM_SIZE, items: Record<string, JsonObject> = {}): Drawn {
  const asset = writeAsset(out, rig.glb);
  const doc = { ...walkDoc({ sha: asset.sha, size, animation: 'raise', items: { sun: SUN, ...items } }), id: `arm-475-${size.join('x')}`, light_policy: RAYS, budget: { class: 'showpiece' } };
  return { doc: writeJson(out, `arm-${size.join('x')}`, doc), assets: { [asset.sha]: asset.path } };
}
export function frozenArm(out: string, t: number): Drawn {
  const asset = writeAsset(out, frozenGlb(rig, t));
  const doc = { ...walkDoc({ sha: asset.sha, size: ARM_SIZE, animation: 'raise', items: { sun: SUN }, play: false }), id: `frozen-475-${Math.round(t * 100)}`, light_policy: RAYS, budget: { class: 'showpiece' } };
  return { doc: writeJson(out, `frozen-${t.toFixed(2)}`, doc), assets: { [asset.sha]: asset.path } };
}
