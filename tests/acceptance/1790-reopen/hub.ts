import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { arr, obj, show, start, str, type JsonObject, type JsonValue } from '../138/helpers.ts';
import { t26, type World } from '../1721/helpers.ts';
import { PACK_NAMES } from '../1790/fixture.ts';
import { evidenceOf, sceneAndItsSwap } from '../1790-reply/hub.ts';
import { REPO, Stand, World as WorldFile, childEnv, deepShow, makeHome, own, startHub, threadOf, uuidOf } from '../806/helpers.ts';
import { PACK_FOLDERS, type PackServer } from './server.ts';

const BWRAP = '/usr/bin/bwrap';
const DOOR = fileURLToPath(new URL('./fixtures/door.mjs', import.meta.url));
const WITHOUT_A_NETWORK = ['--dev-bind', '/', '/', '--unshare-user', '--unshare-net', '--die-with-parent', '--'];
const WAIT_MS = 300_000;
const CLOSURE = 'document.closure';
const CLAIM = 'claim:01JB1790C00000000000000007';
const REQUIREMENT = 'req:01JB1790Q00000000000000007';
const PHYSICS_WORLD = 'lab';
const FALLING = 'falling';
const HALFWAY = '0.5s';

export interface Reopened extends World { doc: string; tmp: string; worldFile: string }
export interface KeptBake { key: string; sha256: string; bytes: number }
export interface CanvasProgram { bin: string; network: 'open' | 'denied' }
export interface Evaluated { nodes: JsonObject[]; bake: JsonObject; kept: KeptBake }

export function requireNetworkDenial(): void {
  if (process.platform !== 'linux' || !existsSync(BWRAP)) {
    throw Error(`BLOCKED: this test denies the network with a Linux network namespace made by ${BWRAP}, which this ${process.platform} machine lacks; run it on Linux with bubblewrap`);
  }
}

export const packsRootOf = (world: World): string => join(dirname(world.home), 'packs');

export async function openWorld(): Promise<Reopened> {
  const { tmp, home } = makeHome();
  const work = join(tmp, 'work');
  mkdirSync(work);
  const doc = t26.ulid();
  const session = uuidOf('1790-reopen');
  const worldFile = join(tmp, 'show.json');
  new WorldFile(worldFile, { claims: { [CLAIM]: { session, deliverables: [doc], requirements: [{ id: REQUIREMENT, check: { kind: CLOSURE } }] } } });
  const hub = await startHub(home, { world: worldFile });
  const stand = Stand.start(home, work, 'claude-code', session);
  await stand.establish(hub);
  await t26.initialize(stand);
  return { home, hub, sessions: [{ stand, id: session, writer: `agent:${await threadOf(hub, session)}` }], doc, tmp, worldFile };
}

export async function sceneWithPacksAndPhysics(world: Reopened): Promise<JsonObject> {
  const { document } = await sceneAndItsSwap(world);
  document['packs'] = [PACK_NAMES.study, PACK_NAMES.lamp];
  obj(obj(document['requires'], 'closure.scene: requires')['modules'], 'closure.scene: modules')['physics'] = '^1';
  obj(document['items'], 'closure.scene: items')[FALLING] = {
    id: FALLING, name: FALLING, order: 'b000', kind: 'mark.box@1', params: { size: [0.4, 0.4, 0.4] }, at: { pos: [3, 2, 0] },
  };
  document['worlds'] = {
    [PHYSICS_WORLD]: {
      kind: 'physics.world@1', dimensions: 3, step_rate: 120, substeps: 4, gravity: [0, -9.81, 0], seed: 1790, mode: 'dynamic',
      capacity: { bodies: 4, shapes: 4, joints: 0, contacts: 32, particles: 0 },
      backend: { name: 'rapier3d', version: '=0.36.1' },
      contact_materials: { wood: { friction: 0.9, restitution: 0, density: 500 } },
      shapes: { slab: { kind: 'box', half: [6, 0.5, 1] }, box: { kind: 'box', half: [0.2, 0.2, 0.2] } },
      bodies: {
        floor: { kind: 'static', shapes: [{ shape: 'slab', contact_material: 'wood' }], pose: { pos: [0, -0.5, 0] } },
        [FALLING]: { kind: 'dynamic', shapes: [{ shape: 'box', contact_material: 'wood' }], pose: { pos: [3, 2, 0] } },
      },
      outputs: { [FALLING]: { from: FALLING, read: 'pose', to: `items/${FALLING}/at` } },
    },
  };
  return document;
}

export async function installPacks(world: Reopened): Promise<void> {
  const listed = await t26.callTool(world.sessions[0]!.stand, 'deep_kinds', { op: 'list' }, WAIT_MS);
  expect(listed.isError, `deep_kinds lists the kinds: ${show(listed.reply, 1500)}`).toBe(false);
  for (const folder of PACK_FOLDERS) {
    const ran = await t26.run(process.execPath, [t26.CLI, 'install', join(packsRootOf(world), folder)], { env: t26.childEnv(world.home), timeoutMs: WAIT_MS });
    expect(ran.code, `deep install installs the pack ${folder}: ${ran.stdout.slice(-1500)} ${ran.stderr.slice(-1500)}`).toBe(0);
  }
}

export async function showFirstRevision(world: Reopened, document: JsonObject): Promise<void> {
  const { reply } = await deepShow(world.sessions[0]!.stand, { doc: world.doc, document, include: ['issues'] }, 'deep_show of the scene');
  expect(reply['outcome'], `the scene is presented: ${show(reply, 3000)}`).toBe('presented');
  expect(reply['rev'], 'the scene is shown at revision 1').toBe(1);
}

async function onTheCanvas(world: World, call: JsonObject): Promise<JsonObject> {
  const token = readFileSync(join(t26.rootOf(world.home), 'app', 'hub.token'), 'utf8').trim();
  const { conn, answer } = await t26.Conn.open(world.hub.socket, { hello: 'app', token });
  try {
    expect(answer?.role, `the hub takes the app's hello: ${show(answer)}`).toBe('app');
    const reply = await conn.call('canvas.user', { call }, WAIT_MS);
    expect(reply.error, `the hub answers ${String(call['call'])}`).toBeUndefined();
    return obj(reply.result as JsonValue | undefined, `the reply to ${String(call['call'])}`);
  } finally {
    conn.close();
  }
}

const cacheOf = (world: World): string => join(evidenceOf(world), 'cache');

function evaluateKeepingTheBake(world: World, document: JsonObject, { bin, network }: CanvasProgram): KeptBake {
  const call: JsonObject = { call: 'kit', kept: { module: 'physics', document } };
  const scenario: JsonObject = { evidence: evidenceOf(world), calls: [call, call] };
  const ran = network === 'denied' ? start(BWRAP, [...WITHOUT_A_NETWORK, bin, 'run'], [scenario]) : start(bin, ['run'], [scenario]);
  expect(ran.status, `deep-show run evaluates the physics world twice with the network ${network}: ${ran.stdout.slice(0, 1500)} ${ran.stderr.slice(0, 1500)}`).toBe(0);
  const replies = arr(obj(ran.lines[0], 'deep-show run: the answer')['replies'], `deep-show run: replies: ${show(ran.lines[0], 1500)}`);
  const entries = arr(obj(replies[1], 'the second evaluation')['entries'], `the second evaluation's physics.bake entries: ${show(replies, 1500)}`);
  expect(entries.length, 'the scene has one physics.bake entry').toBe(1);
  const entry = obj(entries[0], 'the physics.bake entry');
  expect(entry['read'], `an evaluation reads the physics.bake entry the cache holds: ${show(replies, 1500)}`).toBe(true);
  return { key: str(entry['key'], 'the entry: key'), sha256: str(entry['sha256'], 'the entry: sha256'), bytes: Number(entry['bytes']) };
}

function stepHashesKept(world: World, { key }: KeptBake): JsonValue {
  const record = obj(JSON.parse(readFileSync(join(cacheOf(world), `${key}.json`), 'utf8')) as JsonValue, 'the kept physics.bake record');
  return record['step_hashes'] ?? null;
}

export async function evaluate(world: Reopened, document: JsonObject, program: CanvasProgram): Promise<Evaluated> {
  const frame = await onTheCanvas(world, { call: 'eval', doc: world.doc, t: HALFWAY });
  expect(frame['outcome'], `the document is evaluated: ${show(frame, 2000)}`).toBe('evaluated');
  const nodes = arr(frame['nodes'], 'the evaluated nodes').map((value) => {
    const node = obj(value, 'an evaluated node');
    return Object.fromEntries(['operator', 'module', 'phase', 'item', 'key', 'result'].map((name) => [name, node[name] ?? null]));
  });
  expect(nodes.length, 'the document evaluates at least one output').toBeGreaterThan(0);
  const baked = await onTheCanvas(world, { call: 'physics_bake', doc: world.doc, world: PHYSICS_WORLD });
  expect(baked['ok'], `the physics world is baked: ${show(baked, 2000)}`).toBe(true);
  const bake: JsonObject = { key: baked['key'] ?? null, step_hashes: baked['step_hashes'] ?? null };
  const kept = evaluateKeepingTheBake(world, document, program);
  expect({ key: kept.key, step_hashes: stepHashesKept(world, kept) }, 'the physics.bake entry in the cache is the bake the hub evaluates').toEqual(bake);
  return { nodes, bake, kept };
}

export async function closureRow(world: World): Promise<JsonObject> {
  const verdict = await onTheCanvas(world, { call: 'verdict', claim: CLAIM });
  const rows = arr(verdict['requirements'], `the verdict's requirements: ${show(verdict)}`).map((row) => obj(row, 'a requirement row'));
  const row = rows.find((r) => r['id'] === REQUIREMENT);
  expect(row, `the verdict judges ${CLOSURE}: ${show(verdict)}`).toBeDefined();
  return row!;
}

export async function stopHub(world: World): Promise<void> {
  const { pid } = world.hub;
  process.kill(pid, 'SIGTERM');
  for (const until = Date.now() + 120_000; t26.alive(pid) && Date.now() < until;) await sleep(50);
  expect(t26.alive(pid), `the first hub, the test's own process ${pid}, stops within 120 s of SIGTERM`).toBe(false);
}

export function removeKeptBake(world: World, { key }: KeptBake): void {
  const files = readdirSync(cacheOf(world));
  expect(files.filter((name) => name.endsWith('.json')), 'the physics.bake entry is the one entry the cache holds').toEqual([`${key}.json`]);
  for (const name of files.filter((file) => file.startsWith(key))) rmSync(join(cacheOf(world), name));
}

export async function startHubReachingOnly(world: Reopened, server: PackServer, authority: string): Promise<void> {
  const pidFile = join(world.tmp, 'hub.pid');
  const hubCommand = [process.execPath, t26.CLI, 'hub', 'run'];
  const behindTheDoor = [process.execPath, DOOR, String(server.port), server.socket, pidFile, ...hubCommand];
  const env = childEnv(world.home, { DEEP_HUB_TEST_CONFIRM: join(world.tmp, 'confirm'), DEEP_HUB_TEST_SHOW: world.worldFile, NODE_EXTRA_CA_CERTS: authority });
  const child = spawn(BWRAP, [...WITHOUT_A_NETWORK, ...behindTheDoor], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  let output = '';
  child.stderr.setEncoding('utf8').on('data', (text: string) => { output += text; });
  const ready = await new Promise<boolean>((resolve) => {
    let said = '';
    const timer = setTimeout(() => resolve(false), 120_000);
    const settle = (value: boolean): void => { clearTimeout(timer); resolve(value); };
    child.stdout.setEncoding('utf8').on('data', (text: string) => {
      output += text;
      said += text;
      if (said.includes('\n')) settle(said.split('\n')[0]!.includes('"ready":true'));
    });
    child.on('error', (error) => { output += error.message; settle(false); });
    child.on('exit', () => settle(false));
  });
  const pid = existsSync(pidFile) ? Number(readFileSync(pidFile, 'utf8')) : undefined;
  own(pid);
  if (!ready || !pid) throw Error(`BLOCKED: the hub didn't start in a network namespace of its own: ${output.slice(0, 2000)}`);
  world.hub = { pid, home: world.home, socket: world.hub.socket, child, output: () => output };
}
