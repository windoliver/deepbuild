import { isObject, type JsonObject, type JsonValue } from '../945/judges.ts';
import type { Feature, Models } from './judges.ts';

const RIG = 'a'.repeat(64);
const CRATE = 'b'.repeat(64);

const FACE: JsonObject = { primitives: [{ targets: [{}] }], extras: { targetNames: ['smile'] } };
const RIG_MODEL: JsonObject = {
  scenes: [{ nodes: [0, 1] }],
  nodes: [{ name: 'hips', children: [2] }, { name: 'body', mesh: 0, skin: 0 }, { name: 'head' }],
  meshes: [FACE],
  skins: [{ joints: [0, 2] }],
  animations: [{ name: 'walk', channels: [{ target: { node: 0, path: 'rotation' } }] }],
};
const CRATE_MODEL: JsonObject = { scenes: [{ nodes: [0] }], nodes: [{ name: 'lid', mesh: 0 }], meshes: [{ primitives: [{}] }] };

export const plantedModels: Models = (sha) => ({ [RIG]: RIG_MODEL, [CRATE]: CRATE_MODEL })[sha] ?? null;

export const EVERY_FEATURE: JsonObject = {
  assets: { rig: { sha256: RIG }, crate_model: { sha256: CRATE } },
  clips: { walk: { from_asset: { asset: 'rig', animation: 'walk' } } },
  placements: {
    walking: { clip: 'walk', slots: { item: 'walker' }, start: '0s', root: { along: { curve: 'path' } }, plants: { bones: ['hips'] } },
    nodding: { clip: 'walk', slots: { item: 'walker' }, start: '0s', only: ['head'] },
  },
  channels: { turn: { target: 'items/walker#head/at/rot', type: 'vec3', keys: {} } },
  constraints: {
    watch: { owner: 'walker#head', kind: 'look_at', target: 'crate' },
    hold: { owner: 'walker#hips', kind: 'reach2', target: 'crate' },
    stop: { owner: 'walker#head', kind: 'limit' },
  },
  items: {
    walker: { kind: 'mesh.asset@1', params: { sha256: RIG, node: { scene: 0 }, weights: { smile: 0.5 }, pose: { array: 'game.pose', bones: ['head'] } } },
    crate: { kind: 'mesh.asset@1', params: { sha256: CRATE } },
    path: { kind: 'curve@1', params: {} },
    dots: { kind: 'mark.point@1', params: { vertices: { of: 'walker' } } },
    game: { kind: 'logic@1', params: { writes: { pose: { type: 'quat', count: 1 } } } },
  },
};

export function changedAt(document: JsonObject, path: string, value: JsonValue): JsonObject {
  const [key, ...rest] = path.split('/');
  const inner = document[key!];
  return { ...document, [key!]: rest.length === 0 ? value : changedAt(isObject(inner) ? inner : {}, rest.join('/'), value) };
}

export const NEAR_MISSES: readonly { how: string; path: string; value: JsonValue; loses: readonly Feature[] }[] = [
  { how: 'its clip names an animation the asset lacks', path: 'clips/walk/from_asset/animation', value: 'run', loses: ['skin.clip', 'skin.mask', 'skin.root', 'skin.plants'] },
  { how: 'its character is held at its bind pose', path: 'items/walker/params/skin', value: { pose: 'bind' }, loses: ['skin.clip', 'skin.mask', 'skin.root', 'skin.plants'] },
  { how: 'its mask names the mouth and no bone', path: 'placements/nodding/only', value: ['mouth', 'smile'], loses: ['skin.mask'] },
  { how: 'its root stays in place', path: 'placements/walking/root', value: 'in_place', loses: ['skin.root'] },
  { how: 'its footfall list watches no bone', path: 'placements/walking/plants', value: { bones: [] }, loses: ['skin.plants'] },
  { how: 'its channel turns the whole item', path: 'channels/turn/target', value: 'items/walker/at/rot', loses: ['skin.bone_channel'] },
  { how: 'its look_at turns a plain item', path: 'constraints/watch/owner', value: 'crate', loses: ['skin.look_at'] },
  { how: 'its reach2 has no influence', path: 'constraints/hold/influence', value: 0, loses: ['skin.reach2'] },
  { how: 'its limit holds a node of an asset with no skin', path: 'constraints/stop/owner', value: 'crate#lid', loses: ['skin.limit'] },
  { how: 'its pose names an array no logic writes', path: 'items/walker/params/pose/array', value: 'game.score', loses: ['skin.pose'] },
  { how: 'its one weight is 0', path: 'items/walker/params/weights/smile', value: 0, loses: ['skin.weights'] },
  { how: 'its points sit on a mesh with no skin', path: 'items/dots/params/vertices/of', value: 'crate', loses: ['skin.vertices'] },
];
