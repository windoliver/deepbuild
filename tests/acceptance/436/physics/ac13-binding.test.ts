import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { GlbWriter, axisAngle } from '../../1988/glb.ts';
import {
  AC, BODIES, COLLISION, PROFILE, TIMEOUT, arr, askLane, comparisonIn, documentFixture, exportThrough, folder, importedOf, isObject, laneWorld, num, obj,
  physicsDoc, putEvidence, reasonOf, said, show, verdictOf, writeSuite, type JsonObject, type JsonValue,
} from './helpers.ts';

const PIVOT = 1e-4;
const TWIN = { name: 'material-on-collision-node', comparison: 'collision', planted: 'material_on_collision_node' };

const ofItem = (name: string, id: string): boolean => name === id || new RegExp(`^${id}[#_\\-.]`).test(name);
const triple = (v: JsonValue | undefined, what: string): number[] => arr(v, what).map((x) => num(x, what));
const apart = (a: number[], b: number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

function nodesOf(imported: JsonObject): Map<number, JsonObject> {
  return new Map(arr(imported['nodes'], 'the import\'s nodes').filter(isObject).map((n) => [num(n['node'], 'a node\'s index'), n]));
}
function above(nodes: Map<number, JsonObject>, from: number): number[] {
  const chain: number[] = [];
  for (let at = nodes.get(from)?.['parent']; typeof at === 'number'; at = nodes.get(at)?.['parent']) chain.push(at);
  return chain;
}

it(`${AC[13]} through the ${PROFILE} profile each collision shape imports bound to its render mesh, at its pivot within 1e-4 m and with no material; planted material-on-collision-node fails the collision comparison, naming the node`, () => {
  const w = laneWorld('installed');
  const fixture = documentFixture(w, 'collision-binding', physicsDoc('collision-binding-436'), { export: { profile: PROFILE, gltf: COLLISION }, comparisons: ['collision'], twins: [TWIN] });
  writeSuite(w, [fixture]);
  const [own, twin] = askLane(w, fixture, [null, TWIN]);

  expect(verdictOf(comparisonIn(own!, 'collision')), said(own!)).toBe('PASS');
  const imported = importedOf(own!);
  const nodes = nodesOf(imported);
  const meshes = new Set(arr(imported['meshes'], 'the import\'s mesh nodes').map((m) => num(m, 'a mesh node')));
  const shapes = arr(imported['shapes'], 'the import\'s shapes').filter(isObject);
  for (const [id, body] of Object.entries(BODIES)) {
    const render = [...meshes].find((m) => ofItem(String(nodes.get(m)?.['name'] ?? ''), id));
    expect(render, `${id}'s render mesh imports as a mesh node: ${show(imported['nodes'], 1500)}`).toBeDefined();
    const bound = shapes.filter((s) => {
      const at = num(s['node'], 'a shape\'s node');
      return at === render || above(nodes, render!).includes(at) || above(nodes, at).includes(render!);
    });
    expect(bound.length, `${id}'s collision shape imports bound to its render mesh: ${show(shapes, 1500)}`).toBe(1);
    const shape = bound[0]!;
    expect(shape['kind'], `${id}'s shape kind`).toBe(body.shape['kind']);
    const origin = triple(shape['origin'], `${id}'s shape origin`);
    const pivot = triple(nodes.get(render!)!['origin'], `${id}'s render mesh origin`);
    expect(apart(origin, pivot), `${id}'s collision shape sits at its render mesh's pivot`).toBeLessThanOrEqual(PIVOT);
    expect(apart(origin, body.pos), `${id}'s pivot is its body's pose`).toBeLessThanOrEqual(PIVOT);
    expect(shape['material'] ?? null, `${id}'s collision node carries no material`).toBeNull();
  }

  const wrong = comparisonIn(twin!, 'collision');
  expect(verdictOf(wrong), said(twin!)).toBe('FAIL');
  expect(reasonOf(wrong)).toMatch(/^collision/);
  expect(Object.keys(BODIES).some((id) => new RegExp(`\\b${id}`).test(reasonOf(wrong))), `the failure names the collision node: ${reasonOf(wrong)}`).toBe(true);
}, TIMEOUT);

const TRAVEL = 1e-4;
const KEYS = 8;
function striderRig(): Buffer {
  const w = new GlbWriter();
  const positions = [[-0.1, 0.5, 0], [0.1, 0.5, 0], [0, 1.2, 0], [-0.1, 0, 0], [0.1, 0, 0], [0, 0.6, 0.1]];
  const joints = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [1, 0, 0, 0], [1, 0, 0, 0], [1, 0, 0, 0]];
  const weights = positions.map(() => [1, 0, 0, 0]);
  const attributes = { POSITION: w.accessor(positions, 'VEC3', 5126, true), JOINTS_0: w.accessor(joints, 'VEC4', 5123), WEIGHTS_0: w.accessor(weights, 'VEC4') };
  const indices = w.accessor([[0], [1], [2], [3], [4], [5]], 'SCALAR', 5125);
  const ibm = w.accessor([[1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -1, 0, 1], [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -0.5, 0, 1]], 'MAT4');
  w.json.nodes = [{ name: 'hips', translation: [0, 1, 0], children: [1] }, { name: 'leg', translation: [0, -0.5, 0] }, { name: 'body', mesh: 0, skin: 0 }];
  w.json.scenes = [{ nodes: [0, 2] }];
  w.json.meshes = [{ name: 'body', primitives: [{ attributes, indices, mode: 4 }] }];
  w.json.skins = [{ name: 'body', joints: [0, 1], inverseBindMatrices: ibm, skeleton: 0 }];
  const times = Array.from({ length: KEYS + 1 }, (_, k) => [k / KEYS]);
  const input = w.accessor(times, 'SCALAR', 5126, true);
  const stride = w.accessor(times.map(([t]) => [0, 1, t!]), 'VEC3');
  const swing = w.accessor(times.map(([t], k) => axisAngle('X', 30 * Math.sin(2 * Math.PI * (k === KEYS ? 0 : t!)))), 'VEC4');
  w.json.animations = [{ name: 'walk', samplers: [{ input, output: stride, interpolation: 'LINEAR' }, { input, output: swing, interpolation: 'LINEAR' }], channels: [{ sampler: 0, target: { node: 0, path: 'translation' } }, { sampler: 1, target: { node: 1, path: 'rotation' } }] }];
  w.json.asset = { version: '2.0', generator: 'deepbuild acceptance 436: a rig that strides 1 m forward in its walk' };
  return w.bytes();
}

it(`${AC[13]} through the ${PROFILE} profile a rock's levels of detail import into the importer's level group with the receipt's triangle counts, and a walk exported in_place imports with root travel under 1e-4 m`, () => {
  const rig = striderRig();
  const dir = folder('export');
  const sha = putEvidence(join(dir, 'evidence'), rig);
  const doc = physicsDoc('levels-436', {
    rock: { kind: 'mark.sphere@1', params: { size: [1, 1, 1] }, at: { pos: [0, 0.5, 3] }, material: 'wood', lod: { bands: [{ below_px: 300, show: 'proxy', params: { ratio: 0.5 } }, { below_px: 100, show: 'proxy', params: { ratio: 0.25 } }] } },
    strider: { kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, at: { pos: [3, 0, 3] } },
  }, { assets: { rig: { sha256: sha, kind: 'mesh', license: 'CC0-1.0' } }, clips: { walk: { from_asset: { asset: 'rig', animation: 'walk' } } } });
  const gltf: JsonObject = { lods: { from: 'lod_bands', per: 'item' }, clips: { walk: { from_asset: { asset: 'rig', animation: 'walk' }, root_motion: 'in_place' } } };
  const receipt = exportThrough(dir, doc, gltf);
  const levels = arr(obj(obj(obj(receipt['outputs'], 'receipt.outputs')[PROFILE], `receipt.outputs.${PROFILE}`)['lods'], `receipt.outputs.${PROFILE}.lods`)['rock'], 'the rock\'s levels in the receipt').map((n) => num(n, 'a level\'s triangles'));
  expect(levels.length, 'the receipt counts the rock\'s levels').toBeGreaterThan(0);

  const w = laneWorld('installed');
  const rigFile = join(w.dir, 'strider.glb');
  writeFileSync(rigFile, rig);
  const fixture = documentFixture(w, 'levels', doc, { export: { profile: PROFILE, gltf }, assets: { [sha]: rigFile }, comparisons: ['lods', 'root_motion'], twins: [] });
  writeSuite(w, [fixture]);
  const [own] = askLane(w, fixture, [null]);
  for (const name of ['lods', 'root_motion']) expect(verdictOf(comparisonIn(own!, name)), said(own!)).toBe('PASS');
  const imported = importedOf(own!);
  const nodes = nodesOf(imported);

  const groups = arr(imported['lods'], 'the import\'s level groups').filter(isObject).filter((g) => ofItem(String(nodes.get(num(g['node'], 'a level group\'s node'))?.['name'] ?? ''), 'rock'));
  expect(groups.length, `the rock imports as one level group: ${show(imported['lods'], 1000)}`).toBe(1);
  expect(arr(groups[0]!['triangles'], 'the rock\'s imported levels').map((n) => num(n, 'an imported level\'s triangles')), 'the imported levels hold the receipt\'s triangle counts').toEqual(levels);

  const walk = arr(imported['clips'], 'the import\'s clips').filter(isObject).find((c) => c['name'] === 'walk');
  expect(walk, `the walk imports: ${show(imported['clips'], 600)}`).toBeDefined();
  const times = arr(walk!['times'], 'the walk\'s times');
  expect(times.length, 'the walk imports keys').toBeGreaterThan(1);
  const worlds = Object.entries(obj(walk!['worlds'], 'the walk\'s joint worlds'));
  expect(worlds.length, 'the walk moves the rig\'s joints').toBeGreaterThan(0);
  for (const [joint, samples] of worlds) {
    const at = arr(samples, `joint ${joint}'s worlds`).map((m) => arr(m, 'a world').map((v) => num(v, 'a matrix entry')));
    const [first, last] = [at[0]!, at.at(-1)!];
    expect(Math.hypot(last[12]! - first[12]!, last[14]! - first[14]!), `joint ${joint} travels over the in_place walk`).toBeLessThan(TRAVEL);
  }
}, TIMEOUT);
