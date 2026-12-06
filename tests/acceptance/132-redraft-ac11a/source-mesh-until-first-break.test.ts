import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  REPO, TIMEOUT, arr, isObject, num, obj, physics, prebuild, rowsOf, show, str, useTemp, world,
  type JsonObject, type JsonValue,
} from '../522/helpers.ts';
import { LOOK, cleanBuilds, forGpu, gpu, sha256 } from '../524/helpers.ts';
import { box, glb } from '../444/fixtures/planted/mesh.mjs';

const ID = '#132.fd5ffd1b';
const PIECES = 300;
const RATE = 120;
const SPAN_STEPS = 60;
const SIZE: [number, number] = [320, 180];
const WALL = 'lab.wall';
const STONE = { name: 'stone', pbrMetallicRoughness: { baseColorFactor: [0.62, 0.56, 0.5, 1], metallicFactor: 0, roughnessFactor: 0.85 } };

prebuild();
cleanBuilds();
const temp = useTemp();

function withMaterial(bytes: Buffer, material: JsonObject): Buffer {
  const jsonLength = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString('utf8')) as { meshes: { primitives: JsonObject[] }[]; materials?: JsonObject[] };
  json.materials = [material];
  for (const m of json.meshes) for (const p of m.primitives) p['material'] = 0;
  let text = Buffer.from(JSON.stringify(json), 'utf8');
  text = Buffer.concat([text, Buffer.alloc(((text.length + 3) & ~3) - text.length, 0x20)]);
  const rest = bytes.subarray(20 + jsonLength);
  const head = Buffer.alloc(20);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(20 + text.length + rest.length, 8);
  head.writeUInt32LE(text.length, 12);
  head.writeUInt32LE(0x4e4f534a, 16);
  return Buffer.concat([head, text, rest]);
}

function putInStore(store: string, bytes: Buffer): string {
  const sha = sha256(bytes);
  mkdirSync(join(store, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(store, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
}

interface Asset { id: string; source: string; pieces: number }
function fractureIntoStore(store: string, mesh: Buffer): Asset {
  const params = { method: 'voronoi', sites: PIECES, seed: 132, hulls: { max_points: 16 } };
  const r = spawnSync(process.execPath, [join(REPO, 'packages/jobs/asset-tools/mesh/run-fracture.mjs')], {
    input: JSON.stringify({ params, inputs: { mesh: mesh.toString('base64') } }), encoding: 'utf8', maxBuffer: 1 << 30,
  });
  expect(r.status, `the fracture job exits 0: ${(r.stderr ?? '').slice(-1500)}`).toBe(0);
  const answer = obj(JSON.parse(r.stdout) as JsonValue, 'the fracture job\'s answer');
  const outputs = obj(answer['outputs'], `the fracture job's outputs: ${show(answer)}`);
  const bytesOf = (name: string): Buffer => Buffer.from(str(outputs[name], `the fracture job's ${name} output`), 'base64');
  const fracture = bytesOf('fracture');
  putInStore(store, bytesOf('pieces'));
  const source = putInStore(store, bytesOf('source'));
  const id = putInStore(store, fracture);
  const pieces = arr(obj(JSON.parse(fracture.toString('utf8')) as JsonValue, 'the fracture JSON')['pieces'], 'the fracture JSON\'s pieces').length;
  return { id, source, pieces };
}

const camera: JsonObject = { kind: 'camera@1', params: { projection: 'perspective', position: [0, 1.5, 8], target: [0, 1.5, 0], fov: 50, near: 0.1, far: 100 } };
const sun: JsonObject = { kind: 'light.sun@1', params: { illuminance: 3, shadow: false }, at: { rot: [-50, 30, 0] } };

function scene(title: string, items: Record<string, JsonObject>, worlds?: JsonObject): JsonObject {
  const withIds: JsonObject = {};
  let order = 0;
  for (const [id, item] of Object.entries({ cam: camera, sun, ...items })) withIds[id] = { id, name: id, order: `a${String(order++).padStart(3, '0')}`, ...item };
  return {
    format: 1, profile: 'scene', title, description: `${title}: a #132 acceptance fixture.`, size: SIZE, camera: 'cam',
    transport: { span: `${SPAN_STEPS / RATE}s`, frame_rate: [RATE, 1] }, requires: { modules: { scene3d: '^1' } },
    ...(worlds ? { worlds } : {}), items: withIds,
  };
}

function struckWall(asset: string): JsonObject {
  return world({
    seed: 132, gravity: [0, 0, 0],
    capacity: { bodies: 520, shapes: 520, joints: 64, contacts: 16384, particles: 0 },
    contact_materials: { stone: { friction: 0.6, restitution: 0, density: 2400 }, iron: { friction: 0.5, restitution: 0, density: 7800 } },
    shapes: { ball: { kind: 'sphere', radius: 0.3 } },
    bodies: { ball: { kind: 'dynamic', shapes: [{ shape: 'ball', contact_material: 'iron' }], pose: { pos: [0, 1.5, -2] }, velocity: { linear: [0, 0, 10] }, sleep: false } },
    breakables: { wall: { pieces: asset, load: 'contact', at: { pos: [0, 0, 0] }, contact_material: 'stone', strength: { per_level: [1000] }, max_active: 512 } },
  });
}

interface Drawn { frame: number; pixelHash: string; drawn: string | null; draws: number | null }
function drawnFrames(reply: JsonObject | undefined, what: string): Drawn[] {
  expect(reply?.['code'], `${what} is drawn, not refused: ${show(reply).slice(0, 1200)}`).toBeUndefined();
  return arr(reply!['frames'], `${what}: frames`).map((v, i) => {
    const f = obj(v, `${what}: frames[${i}]`);
    const entry = isObject(f['breakables']) ? f['breakables'][WALL] : undefined;
    const b = isObject(entry) ? entry : null;
    return {
      frame: num(f['frame'], `${what}: frames[${i}].frame`),
      pixelHash: str(f['pixel_hash'], `${what}: frames[${i}].pixel_hash`),
      drawn: b && typeof b['drawn'] === 'string' ? b['drawn'] : null,
      draws: b && typeof b['draws'] === 'number' ? b['draws'] : null,
    };
  });
}

interface Run { firstBreak: number; alone: Drawn; played: Drawn[]; sought: Drawn[] }
let ran: Run | undefined;
function strikeAndDraw(): Run {
  if (ran) return ran;
  const store = temp();
  const out = temp();
  const asset = fractureIntoStore(store, withMaterial(glb([box('wall', [-3, 0, -0.15], [3, 3, 0.15])]), STONE));
  expect(asset.pieces, `the fracture asset holds ${PIECES} pieces`).toBe(PIECES);
  const lab = struckWall(asset.id);
  const struck = scene('A struck wall', {}, { lab });
  const baked = physics([{ call: 'bake', scene: struck, world: 'lab', steps: SPAN_STEPS, evidence: store }])[0];
  const breaks = rowsOf(baked, 'the struck wall\'s bake').filter((r) => r.kind === 'break').map((r) => r.step);
  expect(breaks.length, 'the struck wall\'s bake reports break rows: the ball breaks its bonds').toBeGreaterThan(0);
  const firstBreak = Math.min(...breaks);
  expect(firstBreak > 0 && firstBreak < SPAN_STEPS, `the first break's step ${firstBreak} falls inside the span, after step 0`).toBe(true);
  const wallDoc = join(out, 'struck.json');
  writeFileSync(wallDoc, JSON.stringify(forGpu(struck, 'struck-wall-132')));
  const aloneDoc = join(out, 'alone.json');
  writeFileSync(aloneDoc, JSON.stringify(forGpu(scene('The source mesh alone', { wall: { kind: 'mesh.asset@1', params: { sha256: asset.source, node: 0 } } }), 'source-alone-132')));
  const view = (doc: string, extra: JsonObject): JsonObject =>
    ({ call: 'view3d', look: LOOK, doc, size: SIZE, fps: RATE, from: 0, capture: 'every', targets: ['final'], evidence: store, ...extra });
  const [alone, played, sought] = gpu(out, [
    view(aloneDoc, { frames: 1, assets: { [asset.source]: join(store, asset.source.slice(0, 2), asset.source.slice(2)) } }),
    view(wallDoc, { frames: SPAN_STEPS + 1 }),
    view(wallDoc, { frames: 3, seeks: [{ after: 0, to: firstBreak }, { after: firstBreak, to: firstBreak - 1 }] }),
  ]);
  ran = {
    firstBreak,
    alone: drawnFrames(alone, 'the source mesh drawn alone')[0]!,
    played: drawnFrames(played, 'the struck wall played from 0'),
    sought: drawnFrames(sought, 'the struck wall sought across its first break'),
  };
  return ran;
}

describe(`${ID} a breakable wall draws its source mesh in one draw until its first break and its pieces from then on, and seeking across the break equals playing`, () => {
  it(`${ID} the 300-piece wall struck by a ball draws its source mesh in one draw, by pixel hash the mesh drawn alone, on every step before its first break, and its pieces from that step on`, () => {
    const { firstBreak, alone, played } = strikeAndDraw();
    expect(played.map((f) => f.frame), 'playing draws every step of the span').toEqual(Array.from({ length: SPAN_STEPS + 1 }, (_, i) => i));
    const want = played.map((f) => (f.frame < firstBreak ? `step ${f.frame}: source in 1 draw` : `step ${f.frame}: pieces`));
    const got = played.map((f) => (f.drawn === 'source' ? `step ${f.frame}: source in ${String(f.draws)} draw` : `step ${f.frame}: ${String(f.drawn)}`));
    expect(got, `${WALL} draws its source mesh in one draw before step ${firstBreak}, its first break, and its pieces from it on`).toEqual(want);
    const before = played.filter((f) => f.frame < firstBreak);
    expect(before.filter((f) => f.pixelHash !== alone.pixelHash).map((f) => `step ${f.frame}: ${f.pixelHash}`), `every step before the first break has the pixel hash of the source mesh drawn alone, ${alone.pixelHash}`).toEqual([]);
  }, TIMEOUT);

  it(`${ID} seeking the struck wall to the steps just before and just after its first break gives the pixel hashes playing to them gives`, () => {
    const { firstBreak, played, sought } = strikeAndDraw();
    const playedAt = (n: number): string | undefined => played.find((f) => f.frame === n)?.pixelHash;
    const seekAt = (n: number): string | undefined => sought.find((f) => f.frame === n)?.pixelHash;
    const steps = [firstBreak - 1, firstBreak];
    expect(steps.map((n) => `step ${n}: ${String(seekAt(n))}`), `seeking to steps ${steps.join(' and ')} equals playing to them by pixel hash`).toEqual(steps.map((n) => `step ${n}: ${String(playedAt(n))}`));
  }, TIMEOUT);
});
