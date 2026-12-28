import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { type Box, type ShadowScene, type Tri, type V3, type View, lightTravel, orbitEye, scale } from './edge.ts';
import { type JsonObject, type JsonValue, REPO, arr, isObject, num, obj, repoJson, sha256, str, writeJson } from './helpers.ts';

export const SIZE: [number, number] = [1280, 800];
const CASTLE = 'packs/examples/castle.json';
export const CASTLE_LOOK = 'packs/examples/castle.look.json';
export const CASTLE_PACKS = [join(REPO, 'packs', 'composites-1.0.0')];
const ISLAND_RECIPE = 'packs/composites-1.0.0/island@1.json';

const FIXTURE_SUN_ROT: V3 = [-12, 48, 0];
const FIXTURE_CAMERA = { target: [3, 7, -2] as V3, azimuth: 0, elevation: 8, distance: 62, fov: 50 };
const SLAB_HALF = 10.4;
const SLAB_HEIGHT = 0.1;
const PLANE_HALF = 32;

const f32 = (p: V3): V3 => [Math.fround(p[0]), Math.fround(p[1]), Math.fround(p[2])];

interface Mesh { positions: V3[]; triangles: [number, number, number][] }
function boxMesh(min: V3, max: V3): Mesh {
  const positions: V3[] = []; const triangles: [number, number, number][] = [];
  const face = (corners: V3[]): void => {
    const b = positions.length;
    positions.push(...corners.map(f32));
    triangles.push([b, b + 1, b + 2], [b, b + 2, b + 3]);
  };
  const [x0, y0, z0] = min; const [x1, y1, z1] = max;
  face([[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]]);
  face([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]]);
  face([[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]]);
  face([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]);
  face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]);
  face([[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]]);
  return { positions, triangles };
}
function planeMesh(half: number): Mesh {
  return { positions: ([[-half, 0, -half], [-half, 0, half], [half, 0, half], [half, 0, -half]] as V3[]).map(f32), triangles: [[0, 1, 2], [0, 2, 3]] };
}
const trianglesOf = (m: Mesh): Tri[] => m.triangles.map(([a, b, c]) => [m.positions[a]!, m.positions[b]!, m.positions[c]!]);

function gltfOf(m: Mesh): { bytes: Buffer; sha: string } {
  const pos = Buffer.alloc(m.positions.length * 12); const idx = Buffer.alloc(m.triangles.length * 12);
  m.positions.forEach((p, i) => p.forEach((v, k) => pos.writeFloatLE(v, i * 12 + k * 4)));
  m.triangles.forEach((t, i) => t.forEach((v, k) => idx.writeUInt32LE(v, i * 12 + k * 4)));
  const lo = [0, 1, 2].map((k) => Math.min(...m.positions.map((p) => p[k]!)));
  const hi = [0, 1, 2].map((k) => Math.max(...m.positions.map((p) => p[k]!)));
  const doc = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, mode: 4 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: m.positions.length, type: 'VEC3', min: lo, max: hi },
      { bufferView: 1, componentType: 5125, count: m.triangles.length * 3, type: 'SCALAR' },
    ],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: pos.length }, { buffer: 0, byteOffset: pos.length, byteLength: idx.length }],
    buffers: [{ byteLength: pos.length + idx.length, uri: `data:application/octet-stream;base64,${Buffer.concat([pos, idx]).toString('base64')}` }],
  };
  const bytes = Buffer.from(JSON.stringify(doc));
  return { bytes, sha: sha256(bytes) };
}

type Variant = 'casting' | 'noshadow' | 'sunoff';
export const VARIANTS: Variant[] = ['casting', 'noshadow', 'sunoff'];

function castleSun(): { id: string; params: JsonObject; rot: V3 } {
  const items = obj(repoJson(CASTLE)['items'], `${CASTLE}: items`);
  const suns = Object.entries(items).filter(([, v]) => isObject(v) && v['kind'] === 'light.sun@1');
  expect(suns.length, `${CASTLE} holds one light.sun@1`).toBe(1);
  const [id, item] = suns[0]!;
  const sun = obj(item, `${CASTLE}: the sun`);
  const rot = arr(obj(sun['at'], `${CASTLE}: the sun's at`)['rot'], `${CASTLE}: the sun's rot`).map((v, i) => num(v, `${CASTLE}: the sun's rot[${i}]`)) as V3;
  return { id, params: obj(sun['params'], `${CASTLE}: the sun's params`), rot };
}
function castleShadowSettings(): { params: JsonObject; policy: JsonValue | undefined } {
  const { params } = castleSun();
  const kept: JsonObject = {};
  for (const [k, v] of Object.entries(params)) if (!['illuminance', 'color', 'shadow'].includes(k)) kept[k] = v;
  return { params: kept, policy: repoJson(CASTLE)['light_policy'] };
}

interface Drawn { docs: Record<Variant, string>; assets: Record<string, string>; scene: ShadowScene; view: View; toSun: V3; receiverId: string; cascades: number }

export function fixture(dir: string): Drawn {
  const settings = castleShadowSettings();
  const slab = boxMesh([-SLAB_HALF, 0, -SLAB_HALF], [SLAB_HALF, SLAB_HEIGHT, SLAB_HALF]);
  const plane = planeMesh(PLANE_HALF);
  const assets: Record<string, string> = {};
  const items: Record<string, JsonObject> = {
    cam: { kind: 'camera@1', params: { projection: 'perspective', target: FIXTURE_CAMERA.target, orbit: { azimuth: FIXTURE_CAMERA.azimuth, elevation: FIXTURE_CAMERA.elevation, distance: FIXTURE_CAMERA.distance }, fov: FIXTURE_CAMERA.fov, near: 0.5, far: 2000 } },
    sky: { kind: 'sky@1', params: { top: [0, 0, 0, 1], low: [0, 0, 0, 1], ambient_top: [0, 0, 0], ambient_low: [0, 0, 0] } },
    stone: { kind: 'material@1', params: { base_color: [0.5, 0.5, 0.5, 1], roughness: 0.9 } },
    grass: { kind: 'material@1', params: { base_color: [0.3, 0.45, 0.25, 1], roughness: 0.9 } },
  };
  for (const [id, mesh, material] of [['plane', plane, 'stone'], ['slab', slab, 'grass']] as const) {
    const g = gltfOf(mesh);
    const path = join(dir, `${g.sha}.gltf`); writeFileSync(path, g.bytes); assets[g.sha] = path;
    items[id] = { kind: 'mesh.asset@1', params: { sha256: g.sha, node: 0 }, at: { pos: [0, 0, 0] }, material };
  }
  const docs = {} as Record<Variant, string>;
  for (const variant of VARIANTS) {
    const sun: JsonObject = { kind: 'light.sun@1', params: { ...settings.params, illuminance: variant === 'sunoff' ? 0 : 10, color: [1, 1, 1], shadow: variant !== 'noshadow' }, at: { rot: FIXTURE_SUN_ROT } };
    const withIds: JsonObject = {};
    let order = 0;
    for (const [key, item] of Object.entries({ ...items, sun })) withIds[key] = { id: key, name: key, order: `a${String(order++).padStart(3, '0')}`, layer: 'main', ...item };
    const doc: JsonObject = {
      format: 1, id: `slab-${variant}`, profile: 'scene', title: `slab-${variant}`, description: 'A #5936 acceptance fixture: a slab on a plane under a 12° sun.', size: SIZE, camera: 'cam', transport: { span: '10s' },
      requires: { modules: { scene3d: '^1' } }, layers: { main: { writer: 'agent:sess-alpha', title: 'main', order: 'a0' } }, items: withIds,
    };
    if (settings.policy !== undefined) doc['light_policy'] = settings.policy;
    docs[variant] = writeJson(dir, `slab-${variant}`, doc);
  }
  const eye = orbitEye(FIXTURE_CAMERA.target, FIXTURE_CAMERA.azimuth, FIXTURE_CAMERA.elevation, FIXTURE_CAMERA.distance);
  const top = f32([SLAB_HALF, SLAB_HEIGHT, SLAB_HALF]);
  const footprint: V3[] = [];
  for (const x of [-top[0], top[0]]) for (const z of [-top[2], top[2]]) for (const y of [0, top[1]]) footprint.push([x, y, z]);
  const edge = f32([PLANE_HALF, 0, PLANE_HALF])[0];
  const scene: ShadowScene = { receiver: { y: 0, holds: (x, z) => Math.abs(x) <= edge && Math.abs(z) <= edge }, casters: trianglesOf(slab), boxes: [], footprint };
  const cascades = typeof settings.params['cascades'] === 'number' ? settings.params['cascades'] : 3;
  return { docs, assets, scene, view: { eye, target: FIXTURE_CAMERA.target, fov: FIXTURE_CAMERA.fov, size: SIZE }, toSun: scale(lightTravel(FIXTURE_SUN_ROT), -1), receiverId: 'plane', cascades };
}

interface CastleShape { docs: Record<Variant, string>; view: View; toSun: V3; island: { pos: V3; radius: number }; parts: Record<string, string[]>; boxes: Box[]; cascades: number }

export const LAWN = 'island.grass';
export const ISLAND_BODY = 'island.body';
const NOT_SOLID = /^(camera|light\.|sky|material|puff|arch\.opening)/;
const MARK_BOX = 'mark.box@1';

function markBox(id: string, item: JsonObject): Box {
  const at = obj(item['at'], `${CASTLE}: ${id}'s at`);
  expect(at['rot'] === undefined && item['parent'] === undefined, `${CASTLE}: ${id} is an unturned box placed in the world`).toBe(true);
  const pos = arr(at['pos'], `${CASTLE}: ${id}'s pos`).map((v) => num(v, `${id}'s pos`)) as V3;
  const size = arr(obj(item['params'], `${CASTLE}: ${id}'s params`)['size'], `${CASTLE}: ${id}'s size`).map((v) => num(v, `${id}'s size`)) as V3;
  return { name: id, min: [0, 1, 2].map((k) => pos[k]! - size[k]! / 2) as V3, max: [0, 1, 2].map((k) => pos[k]! + size[k]! / 2) as V3 };
}

function partsOf(id: string, item: JsonObject): string[] {
  const kind = str(item['kind'], `${CASTLE}: ${id}'s kind`);
  const recipe = /^composites\.([a-z_]+)@1$/.exec(kind);
  if (!recipe) return [id];
  const file = `packs/composites-1.0.0/${recipe[1]}@1.json`;
  const params = isObject(item['params']) ? item['params'] : {};
  return Object.entries(obj(repoJson(file)['steps'], `${file}: steps`)).flatMap(([step, s]) => {
    const repeat = isObject(s) ? s['repeat'] : undefined;
    if (!isObject(repeat)) return [`${id}.${step}`];
    const count = repeat['count'];
    const n = typeof count === 'number' ? count : typeof count === 'string' ? params[count] : undefined;
    expect(typeof n, `${file}: step ${step} repeats by ${JSON.stringify(count)}, which ${id}'s params give as a number`).toBe('number');
    return Array.from({ length: n as number }, (_, i) => `${id}.${step}.${i}`);
  });
}

export function castleDocs(dir: string): CastleShape {
  const castle = repoJson(CASTLE);
  const items = obj(castle['items'], `${CASTLE}: items`);
  const sun = castleSun();
  const docs = { casting: join(REPO, CASTLE) } as Record<Variant, string>;
  for (const variant of ['noshadow', 'sunoff'] as const) {
    const copy = JSON.parse(JSON.stringify(castle)) as JsonObject;
    const params = obj(obj(obj(copy['items'], 'items')[sun.id], 'the sun')['params'], "the sun's params");
    if (variant === 'noshadow') params['shadow'] = false; else params['illuminance'] = 0;
    docs[variant] = writeJson(dir, `castle-${variant}`, copy);
  }
  const camId = str(castle['camera'], `${CASTLE}: camera`);
  const cam = obj(obj(items[camId], `${CASTLE}: the camera`)['params'], `${CASTLE}: the camera's params`);
  const target = arr(cam['target'], `${CASTLE}: the camera's target`).map((v, i) => num(v, `target[${i}]`)) as V3;
  const orbit = obj(cam['orbit'], `${CASTLE}: the camera's orbit`);
  let azimuth = num(orbit['azimuth'], 'orbit.azimuth');
  for (const c of Object.values(isObject(castle['channels']) ? castle['channels'] : {})) {
    if (!isObject(c) || c['target'] !== `items/${camId}/params/orbit/azimuth`) continue;
    const first = Object.values(obj(c['keys'], 'the orbit channel keys')).map((k) => obj(k, 'a key')).find((k) => k['t'] === '0s');
    expect(first, `${CASTLE}: the orbit channel has a key at 0s`).toBeDefined();
    azimuth = num(first!['value'], 'the orbit key at 0s');
  }
  const eye = orbitEye(target, azimuth, num(orbit['elevation'], 'orbit.elevation'), num(orbit['distance'], 'orbit.distance'));
  const view: View = { eye, target, fov: num(cam['fov'], `${CASTLE}: the camera's fov`), size: arr(castle['size'], `${CASTLE}: size`).map((v) => num(v, 'size')) as [number, number] };
  const island = obj(items['island'], `${CASTLE}: the island`);
  expect(island['kind'], `${CASTLE}: the lawn's island is a composites.island@1`).toBe('composites.island@1');
  const ip = obj(island['params'], 'the island params');
  const pos = arr(obj(island['at'], 'the island at')['pos'], 'the island pos').map((v) => num(v, 'pos')) as V3;
  const parts: Record<string, string[]> = {};
  const boxes: Box[] = [];
  for (const [id, v] of Object.entries(items)) {
    if (!isObject(v) || NOT_SOLID.test(String(v['kind']))) continue;
    if (v['kind'] === MARK_BOX) { boxes.push(markBox(id, v)); continue; }
    const named = partsOf(id, v).filter((p) => p !== LAWN && p !== ISLAND_BODY);
    if (named.length) parts[id] = named;
  }
  const cascades = typeof sun.params['cascades'] === 'number' ? sun.params['cascades'] : 3;
  return { docs, view, toSun: scale(lightTravel(sun.rot), -1), island: { pos, radius: num(ip['radius'], 'island radius') }, parts, boxes, cascades };
}

export function islandRecipeProblems(): string[] {
  const recipe = repoJson(ISLAND_RECIPE);
  const steps = obj(recipe['steps'], `${ISLAND_RECIPE}: steps`);
  const want: [string, JsonValue | undefined, JsonValue][] = [
    ['grass kind', obj(steps['grass'], 'grass')['kind'], 'plate@1'],
    ['grass size', obj(obj(steps['grass'], 'grass')['params'], 'grass params')['size'], ['radius * 1.3', 'radius * 1.3']],
    ['grass at', obj(obj(steps['grass'], 'grass')['at'], 'grass at')['pos'], [0, 0.02, 0]],
    ['body kind', obj(steps['body'], 'body')['kind'], 'lathe@1'],
    ['body outline top', arr(obj(obj(steps['body'], 'body')['params'], 'body params')['outline'], 'outline')[0], ['radius', 0, false]],
    ['body segments', obj(obj(steps['body'], 'body')['params'], 'body params')['segments'], 9],
  ];
  return want.filter(([, got, w]) => JSON.stringify(got) !== JSON.stringify(w)).map(([what, got, w]) => `${ISLAND_RECIPE}: the ${what} is ${JSON.stringify(got)}, not ${JSON.stringify(w)} as the lawn this test models`);
}

const OTHER_MARGIN = 0.5;
export function castleScene(shape: CastleShape, world: Record<string, V3[]>): ShadowScene {
  const { pos, radius } = shape.island;
  const half = radius * 1.3 / 2;
  const y = pos[1] + 0.02;
  const lawn: Tri[] = [
    [[pos[0] - half, y, pos[2] - half], [pos[0] - half, y, pos[2] + half], [pos[0] + half, y, pos[2] + half]],
    [[pos[0] - half, y, pos[2] - half], [pos[0] + half, y, pos[2] + half], [pos[0] + half, y, pos[2] - half]],
  ];
  const placed: Box[] = Object.entries(world).map(([name, vs]) => ({
    name,
    min: [0, 1, 2].map((k) => Math.min(...vs.map((v) => v[k]!))) as V3,
    max: [0, 1, 2].map((k) => Math.max(...vs.map((v) => v[k]!))) as V3,
  }));
  const boxes = [...placed, ...shape.boxes].map((b) => ({ name: b.name, min: b.min.map((v) => v - OTHER_MARGIN) as V3, max: b.max.map((v) => v + OTHER_MARGIN) as V3 }));
  const footprint: V3[] = [];
  for (const x of [-half, half]) for (const z of [-half, half]) footprint.push([pos[0] + x, pos[1], pos[2] + z], [pos[0] + x, y, pos[2] + z]);
  const inside = radius * 0.92;
  return { receiver: { y: pos[1], holds: (x, z) => Math.hypot(x - pos[0], z - pos[2]) <= inside }, casters: lawn, boxes, footprint };
}
