import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer, type AddressInfo, type Server } from 'node:net';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { afterEach, expect } from 'vitest';
import { openEvidenceStore } from '../../../packages/evidence/src/index.ts';
import { arr, obj, show, str, type JsonObject, type JsonValue } from '../138/helpers.ts';
import { aboutDoc, events, t26, type World } from '../1721/helpers.ts';
import { MATERIAL, sha256Of } from '../1790/fixture.ts';
import { setOp } from '../1790-listing-name/helpers.ts';
import { CLI, NODE, REPO, Stand, childEnv, cleanup, deepShow, evidenceRoot, hubCall, makeHome, own, threadOf, uuidOf } from '../806/helpers.ts';
import { MAP_FIELD, seedClosureScene, type Seeded } from './fixture.ts';

const HOOK_MS = 900_000;
const CALL_MS = 300_000;
const DAYS_PAST_THE_LAST_WRITE = 31;

export interface Entry { role: string; name: string; sha256: string }
export interface SeededHub { world: World; store: string; seeded: Seeded; fetches: () => number }

const fileOf = (store: string, sha: string): string => join(store, sha.slice(0, 2), sha.slice(2));
export const isKept = (store: string, sha: string): boolean => existsSync(fileOf(store, sha));
export const readsBackWhole = (store: string, sha: string): boolean => isKept(store, sha) && sha256Of(readFileSync(fileOf(store, sha))) === sha;

async function recordEachBlobInTheStore(store: string): Promise<void> {
  const writer = (await openEvidenceStore({ root: store })).connect({ role: 'deepbuild', via: 'job' });
  const folders = readdirSync(store).filter((name) => /^[0-9a-f]{2}$/.test(name));
  for (const sha of folders.flatMap((folder) => readdirSync(join(store, folder)).map((name) => folder + name))) {
    const put = await writer.put({ bytes: readFileSync(fileOf(store, sha)), kind: 'file', source: 'closure.scene', redaction: 'complete', license: { name: 'CC0-1.0', allows: [] } });
    expect(put.status, `the evidence store records the blob ${sha}`).toBe('stored');
  }
}

async function startSteppedHub(tmp: string, home: string): Promise<t26.Hub> {
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const env = childEnv(home, { DEEP_HUB_TEST_CONFIRM: confirm, DEEP_HUB_TEST_CLOCK_STEPS: '1' });
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  let output = '';
  for (const pipe of [child.stdout, child.stderr]) pipe.setEncoding('utf8').on('data', (text: string) => { output += text; });
  const first = await Promise.race([once(createInterface({ input: child.stdout }), 'line').then(([line]) => String(line)), once(child, 'exit').then(() => 'the hub exited')]);
  expect(first, `the hub starts: ${output.slice(-2000)}`).toContain('"ready":true');
  return { pid: child.pid!, home, socket: join(t26.rootOf(home), 'hub.sock'), child, output: () => output };
}

async function installPacks(home: string, packs: readonly JsonObject[]): Promise<void> {
  for (const pack of packs) {
    const ran = await t26.run(NODE, [CLI, 'install', String(pack['dir'])], { env: childEnv(home), timeoutMs: CALL_MS });
    expect(ran.code, `deep install installs ${String(pack['id'])}: ${ran.stdout.slice(-1500)} ${ran.stderr.slice(-1500)}`).toBe(0);
  }
}

async function openSession(home: string, work: string, hub: t26.Hub): Promise<World['sessions'][number]> {
  const id = uuidOf('1790-retention');
  const stand = Stand.start(home, work, 'claude-code', id);
  await stand.establish(hub);
  await t26.initialize(stand);
  return { stand, id, writer: `agent:${await threadOf(hub, id)}` };
}

export function useSeededHub(): () => Promise<SeededHub> {
  const servers: Server[] = [];
  afterEach(async () => {
    for (const server of servers.splice(0)) server.close();
    await cleanup();
  }, HOOK_MS);
  return async () => {
    let requests = 0;
    const server = createServer((socket) => { requests += 1; socket.destroy(); });
    servers.push(server);
    await once(server.listen(0, '127.0.0.1'), 'listening');
    const { tmp, home } = makeHome();
    const [store, work] = [evidenceRoot(home), join(tmp, 'work')];
    for (const folder of [store, work]) mkdirSync(folder, { recursive: true });
    const seeded = seedClosureScene(store, join(tmp, 'closure-packs'), `https://127.0.0.1:${(server.address() as AddressInfo).port}`);
    await recordEachBlobInTheStore(store);
    const hub = await startSteppedHub(tmp, home);
    await installPacks(home, seeded.packs);
    return { world: { home, hub, sessions: [await openSession(home, work, hub)] }, store, seeded, fetches: () => requests };
  };
}

export async function showRevision(world: World, doc: string, document: JsonObject, rev: number): Promise<string> {
  const { reply } = await deepShow(world.sessions[0]!.stand, { doc, document, include: ['issues'] }, `revision ${rev}`);
  expect([reply['outcome'], reply['rev']], `the whole document is presented as revision ${rev}: ${show(reply, 3000)}`).toEqual(['presented', rev]);
  return str(reply['closure'], `revision ${rev}: closure`);
}

export async function swapTheMap(world: World, doc: string, base: number, map: string): Promise<string> {
  const patch = t26.ulid();
  const ops = [setOp(MATERIAL, MAP_FIELD, map)];
  const { reply } = await deepShow(world.sessions[0]!.stand, { doc, patch: { patch, doc, base, reason: 'another occlusion map', ops } }, 'the third patch');
  expect([reply['outcome'], reply['rev']], `the third patch is applied: ${show(reply, 3000)}`).toEqual(['applied', base + 1]);
  return patch;
}

export function entriesListed(store: string, listing: string): Entry[] {
  const read = obj(JSON.parse(readFileSync(fileOf(store, listing), 'utf8')) as JsonValue, 'the listing');
  return arr(read['entries'], 'the listing: entries').map((value, k) => {
    const entry = obj(value, `entries[${k}]`);
    const text = (field: string): string => str(entry[field], `entries[${k}].${field}`);
    return { role: text('role'), name: text('name'), sha256: text('sha256') };
  });
}

export async function runRetention31DaysOn(world: World): Promise<void> {
  await hubCall(world.hub, 'test.clock', { advance_ms: DAYS_PAST_THE_LAST_WRITE * t26.DAY });
  await hubCall(world.hub, 'hub.maintain');
}

export async function recordedHash(world: World, doc: string, rev: number): Promise<string> {
  const event = aboutDoc(await events(world.hub), doc).find((e) => e.kind === 'doc.patched' && e.data['rev'] === rev);
  expect(event, `the record holds a doc.patched event for revision ${rev}`).toBeDefined();
  return String(event!.data['hash']);
}

export async function undoPatch(world: World, doc: string, of: string): Promise<JsonObject> {
  const token = readFileSync(join(t26.rootOf(world.home), 'app', 'hub.token'), 'utf8').trim();
  const { conn } = await t26.Conn.open(world.hub.socket, { hello: 'app', token });
  try {
    const call = { call: 'deep_show', session: world.sessions[0]!.id, doc, undo: { patch: t26.ulid(), of } };
    const reply = await conn.call('canvas.user', { call }, CALL_MS);
    return obj((reply['result'] ?? reply) as JsonValue, 'the undo\'s reply');
  } finally {
    conn.close();
  }
}

export async function currentHash(world: World, doc: string): Promise<string> {
  const { revisions } = await hubCall(world.hub, 'canvas.revisions', { doc });
  const rows = arr(revisions as JsonValue, 'canvas.revisions: revisions').map((row) => obj(row, 'a revision'));
  return String(rows.find((row) => row['state'] === 'current')?.['hash']);
}
