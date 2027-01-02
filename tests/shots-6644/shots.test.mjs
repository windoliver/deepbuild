import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const TREE = spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).stdout.trim();
const KEEP = join("/var/tmp/prq/i6644shots", TREE);
const SHOW = join(process.cwd(), "target/debug/deep-show");
const GPU = join(process.cwd(), "target/debug/deep-gpu");
const LOOK_FILE = join(process.cwd(), "tests/acceptance/1162/fixtures/look.json");
const DOC = '01JD6644000000000000000001';
const WORLD = 'lab';
const TOWER = 'tower';
const T = '0.75s';
const FRAME_AT_T = 45;
const SIZE = [320, 180];

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

function block(name, low, high) {
  const hull = [low, high].flatMap((y) => [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].map(([x, z]) => [x, y, z]));
  return { name, cell: 0, hull };
}

const twoBlockFractureAsset = () =>
  Buffer.from(JSON.stringify({ pieces: [block('low', 0, 1), block('high', 1, 2)], bonds: [{ a: 'low', b: 'high' }] }), 'utf8');

function sceneWhoseBreakableNamesItsPiecesBy(sha) {
  const item = (id, order, body) => ({ id, name: id, order, ...body });
  return {
    format: 1, profile: 'scene', title: 'Tower by hash',
    description: 'A two-block tower whose breakable names its fracture asset by hash alone.',
    size: SIZE, seed: 6644, camera: 'cam',
    transport: { frame_rate: [60, 1], span: '1s' },
    requires: { modules: { scene3d: '^1' } },
    items: {
      cam: item('cam', 'a0', { kind: 'camera@1', params: { projection: 'perspective', position: [0, 2, 8], target: [0, 1, 0], fov: 50, near: 0.1, far: 100 } }),
      sun: item('sun', 'a1', { kind: 'light.sun@1', params: { illuminance: 3, shadow: false }, at: { rot: [-35, 30, 0] } }),
      floor: item('floor', 'a2', { kind: 'mark.box@1', params: { size: [6, 0.02, 6], paint: { fill: { role: 'accent' } } }, at: { pos: [0, -0.01, 0] } }),
    },
    worlds: {
      [WORLD]: {
        kind: 'physics.world@1', dimensions: 3, step_rate: 60, gravity: [0, -9.81, 0], seed: 6644,
        mode: 'dynamic', backend: { name: 'rapier3d', version: '=0.36.1' },
        capacity: { bodies: 16, shapes: 16, joints: 0, contacts: 256, particles: 0 },
        contact_materials: {
          ground: { friction: 0.8, restitution: 0, density: 1000 },
          stone: { friction: 0.7, restitution: 0, density: 2000 },
        },
        shapes: { plane: { kind: 'plane', normal: [0, 1, 0] } },
        bodies: { ground: { kind: 'static', shapes: [{ shape: 'plane', contact_material: 'ground' }] } },
        breakables: { [TOWER]: { pieces: sha, at: { pos: [0, 0.5, 0] }, contact_material: 'stone', strength: { per_level: [0.001] } } },
      },
    },
  };
}

function storeHolding(root, assets) {
  mkdirSync(root, { recursive: true });
  for (const bytes of assets) {
    const sha = sha256(bytes);
    mkdirSync(join(root, sha.slice(0, 2)), { recursive: true });
    writeFileSync(join(root, sha.slice(0, 2), sha.slice(2)), bytes);
  }
  return root;
}

function deepShowRun(bin, store, calls) {
  const scenario = {
    evidence: store,
    sessions: { 'sess-alpha': { thread: 'thread-alpha', name: 'Alpha', process: { pid: 4100, start: 1000 } } },
    panels: { main: { rect: [0, 0, 800, 600] } },
    docs: { [DOC]: { panel: 'main' } },
    calls,
  };
  const run = spawnSync(bin, ['run'], { input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 900_000 });
  if (run.status !== 0) throw Error(`${bin} run exits ${run.status} (${run.signal ?? 'no signal'}): ${(run.stderr ?? '').slice(-3000)}`);
  return JSON.parse(run.stdout)['replies'];
}

function picturesIn(value, out = []) {
  if (Array.isArray(value)) value.forEach((v) => picturesIn(v, out));
  else if (value && typeof value === 'object') {
    if (typeof value['sha256'] === 'string' && /^[0-9a-f]{64}$/.test(value['sha256'])) out.push(value['sha256']);
    Object.values(value).forEach((v) => picturesIn(v, out));
  }
  return out;
}

const PNG_MAGIC = '89504e470d0a1a0a';

function keepStoredPictures(store, reply, name) {
  const kept = [];
  for (const sha of [...new Set(picturesIn(reply))]) {
    const file = join(store, sha.slice(0, 2), sha.slice(2));
    if (!existsSync(file) || readFileSync(file).subarray(0, 8).toString('hex') !== PNG_MAGIC) continue;
    const to = join(KEEP, `${name}-${kept.length}.png`);
    copyFileSync(file, to);
    kept.push(to);
  }
  return kept;
}

function keepJson(name, value) {
  writeFileSync(join(KEEP, `${name}.json`), `${JSON.stringify(value, null, 2)}\n`);
}

function breaksBetween(reply, a, b) {
  const rows = Array.isArray(reply?.['occurrences']) ? reply['occurrences'] : [];
  return rows.filter((r) => r?.['kind'] === 'break' && ((r['a'] === a && r['b'] === b) || (r['a'] === b && r['b'] === a))).length;
}

function shownBy(label, bin, scene, asset) {
  const store = storeHolding(join(KEEP, 'work', `${label}-store`), [asset]);
  const [shown, world] = deepShowRun(bin, store, [
    { call: 'deep_show', session: 'sess-alpha', doc: DOC, document: scene, include: ['pixels'], t: T },
    { call: 'world', doc: DOC, world: WORLD },
  ]);
  keepJson(`${label}-deep-show-reply`, shown);
  keepJson(`${label}-world-reply`, world);
  const pictures = keepStoredPictures(store, shown, `${label}-deep-show`);
  const breaks = breaksBetween(world, `${TOWER}#low`, `${TOWER}#high`);
  return `${label}: outcome ${String(shown?.['outcome'])} code ${String(shown?.['code'] ?? '-')} pictures ${pictures.length} world ok ${String(world?.['ok'])} low-high breaks ${breaks}`;
}

function gpuFrame(scene, asset) {
  const out = join(KEEP, 'work', 'gpu');
  mkdirSync(out, { recursive: true });
  const store = storeHolding(join(KEEP, 'work', 'gpu-store'), [asset]);
  const items = Object.fromEntries(Object.entries(scene.items).map(([k, v]) => [k, { ...v, layer: 'main' }]));
  const doc = join(out, 'tower.json');
  writeFileSync(doc, JSON.stringify({ ...scene, id: 'tower-6644', layers: { main: { writer: 'agent:sess-6644', title: 'main', order: 'a0' } }, items }));
  const look = JSON.parse(readFileSync(LOOK_FILE, 'utf8'));
  const call = { call: 'view3d', look, doc, size: SIZE, fps: 60, from: FRAME_AT_T, frames: 1, capture: 'every', targets: ['final'], evidence: store };
  const run = spawnSync(GPU, ['run'], { input: `${JSON.stringify({ out, calls: [call] })}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 900_000 });
  if (run.status !== 0) throw Error(`deep-gpu run exits ${run.status} (${run.signal ?? 'no signal'}): ${(run.stderr ?? '').slice(-3000)}`);
  const answer = JSON.parse(run.stdout.split('\n').find((l) => l !== ''));
  const reply = answer['replies']?.[0];
  keepJson('gpu-view3d-reply', reply ?? answer);
  const final = reply?.['frames']?.[0]?.['final'];
  if (typeof final !== 'string') return `gpu: no final frame (${JSON.stringify(reply ?? answer).slice(0, 400)})`;
  copyFileSync(join(out, `${final}.png`), join(KEEP, 'gpu-world-frame.png'));
  return `gpu: final ${final} drawn: ${JSON.stringify(reply['frames'][0]['breakables'] ?? null)}`;
}

test("draws the tower named by hash in this tree, for PR 6649", () => {
  mkdirSync(join(KEEP, "work"), { recursive: true });
  const asset = twoBlockFractureAsset();
  const scene = sceneWhoseBreakableNamesItsPiecesBy(sha256(asset));
  keepJson("scene", scene);
  const tried = (label, draw) => { try { return draw(); } catch (e) { return `${label}: not drawn: ${String(e?.message ?? e).slice(0, 1500)}`; } };
  const lines = [tried("show", () => shownBy("show", SHOW, scene, asset)), tried("gpu", () => gpuFrame(scene, asset))];
  writeFileSync(join(KEEP, "lines.txt"), `${lines.join("\n")}\n`);
  console.log(`SHOTS ${TREE.slice(0, 10)} ${lines.join("; ")}`);
});
