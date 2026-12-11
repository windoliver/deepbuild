import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer as createPlainServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createServer as createTlsServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';
import { encodePng } from '../../1915/fixtures/planted/atlas.mjs';
import { outcomeOf, startMcp, type Mcp, type Outcome } from '../../1923/helpers.ts';
import { allEvents, answered, childEnv, cleanup, control, lastPos, makeWorld, own, run, shown, type Ev, type Hub, type World as Base } from '../../325/helpers.ts';
import { packageDigest } from '../../../../packages/extension-host/src/index.ts';

export type Json = { [key: string]: any };
export type { Ev, Mcp, Outcome };
export { allEvents, answered, lastPos, startMcp };

export const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const NODE = process.execPath;
const MESHGEN = join(REPO, 'packages', 'jobs', 'meshgen');
const SERVED = fileURLToPath(new URL('../../1944/fixtures/served.ts.fixture', import.meta.url));
export const TIMEOUT = 3_600_000;

export const AC = {
  2: 'AC2 #1446.3ae33311', 3: 'AC3 #1446.a201e11e', 4: 'AC4 #1446.f493dc9e', 5: 'AC5 #1446.7e42fa94',
  6: 'AC6 #1446.1c6e523a', 7: 'AC7 #1446.9d9f919d', 8: 'AC8 #1446.5e2d2824',
} as const;

export const SIZE = 256;
export const MAX_BYTES = 100_000;
export const VERSION = '1.0.0';
export const MODEL_ID = 'fixture-image-1';
export const LICENSE = 'LicenseRef-acceptance-1446-images';

export const sha256 = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
export const show = (v: unknown, most = 900): string => (JSON.stringify(v) ?? 'undefined').slice(0, most);
export const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

afterAll(cleanup, 120_000);

function rgbaPicture(width: number, height: number, colour: (x: number, y: number) => [number, number, number]): Buffer {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const [r, g, b] = colour(x, y);
    data.set([r, g, b, 255], (y * width + x) * 4);
  }
  return Buffer.from(encodePng({ width, height, data }));
}
export function pictureFor(prompt: string, seed: number, width: number, height: number): Buffer {
  const d = createHash('sha256').update(`${prompt}\0${seed}\0${width}x${height}`).digest();
  const a: [number, number, number] = [d[0]!, d[1]!, d[2]!];
  const b: [number, number, number] = [255 - d[0]!, 255 - d[1]!, 255 - d[2]!];
  const stripe = 4 + (d[3]! % 16);
  return rgbaPicture(width, height, (x, y) => (Math.floor((x + y) / stripe) % 2 ? a : b));
}
export const flatPicture = (width: number, height: number): Buffer => rgbaPicture(width, height, () => [90, 140, 200]);
export const noisePicture = (width: number, height: number): Buffer => {
  const noise = randomBytes(width * height * 3);
  return rgbaPicture(width, height, (x, y) => { const i = (y * width + x) * 3; return [noise[i]!, noise[i + 1]!, noise[i + 2]!]; });
};
export const askedSize = (body: Json): [number, number] => {
  const m = /^(\d+)x(\d+)$/.exec(String(body.size ?? ''));
  return m ? [Number(m[1]), Number(m[2])] : [SIZE, SIZE];
};
export const answerTo = (body: Json): Reply => ({ picture: pictureFor(String(body.prompt ?? ''), Number(body.seed ?? 0), ...askedSize(body)) });

export interface Tls { ca: string; key: Buffer; cert: Buffer }
async function makeTls(dir: string): Promise<Tls> {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'server.ext'), 'subjectAltName=IP:127.0.0.1,DNS:localhost\nbasicConstraints=CA:FALSE\nkeyUsage=digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n');
  const steps = [
    ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'ca.key', '-out', 'ca.pem', '-days', '2', '-subj', '/CN=acceptance-1446-ca', '-addext', 'basicConstraints=critical,CA:TRUE', '-addext', 'keyUsage=critical,keyCertSign,cRLSign'],
    ['req', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'server.key', '-out', 'server.csr', '-subj', '/CN=127.0.0.1'],
    ['x509', '-req', '-in', 'server.csr', '-CA', 'ca.pem', '-CAkey', 'ca.key', '-set_serial', '1446', '-out', 'server.pem', '-days', '2', '-extfile', 'server.ext'],
  ];
  for (const args of steps) {
    const r = await run('openssl', args, { cwd: dir, timeoutMs: 60_000 });
    if (r.code !== 0) throw Error(`BLOCKED: making the fixture's CA with openssl ${args[0]} failed: ${shown(r)}`);
  }
  return { ca: join(dir, 'ca.pem'), key: readFileSync(join(dir, 'server.key')), cert: readFileSync(join(dir, 'server.pem')) };
}

export interface Reply { status?: number; picture?: Buffer; body?: Buffer; location?: string; wait?: Promise<unknown> }
export interface Call { n: number; start: number; end: number; open: number; method: string; path: string; query: string; authorized: boolean; raw: string; body: Json; status: number; sent: string | null }
export interface Fixture {
  endpoint: string; port: number; calls: Call[];
  respond: (body: Json) => Reply | Promise<Reply>;
  until(done: (calls: readonly Call[]) => boolean, ms: number): Promise<boolean>;
  close(): Promise<void>;
}
export const never = (): Promise<void> => new Promise<void>(() => undefined);
const fixtures: Fixture[] = [];
afterAll(async () => { for (const f of fixtures.splice(0)) await f.close(); }, 30_000);

function readBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve) => {
    const parts: Buffer[] = [];
    req.on('data', (d: Buffer) => parts.push(d));
    req.on('end', () => resolve(Buffer.concat(parts)));
    req.on('error', () => resolve(Buffer.concat(parts)));
  });
}

export async function openFixture(o: { tls?: Tls; key?: string } = {}): Promise<Fixture> {
  let open = 0;
  let closed = false;
  let shut = (): void => undefined;
  const closing = new Promise<void>((resolve) => { shut = resolve; });
  const calls: Call[] = [];
  const wakers = new Set<() => void>();
  const handler = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    open += 1;
    const url = new URL(req.url ?? '/', 'http://fixture');
    const call: Call = {
      n: 0, start: Date.now(), end: 0, open, method: req.method ?? '', path: url.pathname, query: url.search,
      authorized: o.key === undefined || req.headers.authorization === `Bearer ${o.key}`, raw: '', body: {}, status: 0, sent: null,
    };
    let ended = false;
    const end = (): void => { if (!ended) { ended = true; call.end = Date.now(); open -= 1; } };
    res.on('finish', end);
    res.on('close', end);
    const raw = await readBody(req);
    call.raw = raw.toString('utf8');
    try { const v: unknown = JSON.parse(call.raw); if (isObject(v)) call.body = v; } catch { call.body = {}; }
    call.n = calls.push(call);
    for (const wake of [...wakers]) wake();
    const json = (status: number, value: unknown, headers: Record<string, string> = {}): void => {
      call.status = status;
      res.writeHead(status, { 'content-type': 'application/json', ...headers }).end(JSON.stringify(value));
    };
    if (!call.authorized) { json(401, { error: 'no valid key' }); return; }
    if (req.method !== 'POST' || url.pathname !== '/v1/images/generations') { json(404, { error: 'no such route' }); return; }
    const reply = await f.respond(call.body);
    if (reply.wait) await Promise.race([reply.wait, closing]);
    if (closed) { res.destroy(); return; }
    if (reply.location) { json(reply.status ?? 307, { error: 'moved' }, { location: reply.location }); return; }
    if (reply.status && reply.status !== 200) { json(reply.status, { error: 'refused by the fixture' }); return; }
    const bytes = reply.picture ?? reply.body ?? Buffer.alloc(0);
    call.sent = sha256(bytes);
    json(200, { created: Math.floor(Date.now() / 1000), data: [{ b64_json: bytes.toString('base64') }] });
  };
  const listener = (req: IncomingMessage, res: ServerResponse): void => { handler(req, res).catch(() => res.destroy()); };
  const server = o.tls ? createTlsServer({ key: o.tls.key, cert: o.tls.cert }, listener) : createPlainServer(listener);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  const f: Fixture = {
    endpoint: `${o.tls ? 'https' : 'http'}://127.0.0.1:${port}/v1`, port, calls, respond: answerTo,
    until(done, ms) {
      if (done(calls)) return Promise.resolve(true);
      let wake = (): void => undefined;
      let bound: ReturnType<typeof setTimeout> | undefined;
      const came = new Promise<boolean>((resolve) => { wake = () => { if (done(calls)) resolve(true); }; wakers.add(wake); });
      // deadline: a call that never comes ends this wait as false instead of holding the test
      const lapsed = new Promise<boolean>((resolve) => { bound = setTimeout(() => resolve(false), ms); });
      return Promise.race([came, lapsed, closing.then(() => false)]).finally(() => { wakers.delete(wake); clearTimeout(bound); });
    },
    close: () => new Promise<void>((resolve) => { if (closed) { resolve(); return; } closed = true; shut(); server.closeAllConnections(); server.close(() => resolve()); }),
  };
  fixtures.push(f);
  return f;
}
export const promptOf = (c: Call): string => String(c.body.prompt ?? '');
export const mostOpen = (calls: readonly Call[]): number => Math.max(0, ...calls.map((c) => c.open));

export interface World { base: Base; hub: Hub; mcp: Mcp; secrets: string; tls: Tls | undefined; said(): string }

async function startHub(base: Base, env: Record<string, string | undefined>): Promise<{ hub: Hub; said(): string }> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(base.home, env), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => { err += d; });
  const exit = new Promise<void>((resolve) => child.on('exit', () => resolve()));
  let bound: ReturnType<typeof setTimeout> | undefined;
  const ready = await Promise.race([
    new Promise<Json | undefined>((resolve) => child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      if (out.includes('\n')) { try { resolve(JSON.parse(out.split('\n')[0]!) as Json); } catch { resolve(undefined); } }
    })),
    exit.then(() => undefined),
    // deadline: a hub that never prints its ready line makes the world BLOCKED instead of hanging the test
    new Promise<undefined>((resolve) => { bound = setTimeout(() => resolve(undefined), 300_000); }),
  ]);
  clearTimeout(bound);
  if (ready?.ready !== true) throw Error(`BLOCKED: the hub didn't start${env.DEEP_HUB_PLANT ? ` with DEEP_HUB_PLANT=${env.DEEP_HUB_PLANT}` : ''}: ${out.slice(0, 400)} ${err.slice(-1500)}`);
  const hub: Hub = { pid: Number(ready.pid ?? child.pid), socket: String(ready.socket ?? join(base.root, 'hub.sock')), home: base.home, root: base.root, child, exit, plant: env.DEEP_HUB_PLANT, stderr: () => err };
  return { hub, said: () => `${out}\n${err}` };
}

export interface Installed { open: boolean; reason: string; raw: Json }
export async function install(w: World, dir: string): Promise<Installed> {
  let result: Json;
  try { result = await control(w.hub, 'extension.install', { from: dir }, 600_000); } catch (e) { return { open: false, reason: message(e), raw: {} }; }
  const open = result.status === 'installed' && result.not_loaded === undefined;
  return { open, reason: String(result.not_loaded ?? result.reason ?? (open ? '' : show(result))), raw: result };
}

function meshgenCopy(tmp: string): string {
  if (!existsSync(join(MESHGEN, 'deepbuild.json'))) throw Error('BLOCKED: packages/jobs/meshgen holds no deepbuild.json');
  const dir = join(tmp, 'meshgen');
  cpSync(MESHGEN, dir, { recursive: true, filter: (src) => !src.includes('node_modules') });
  const path = join(dir, 'deepbuild.json');
  const manifest = JSON.parse(readFileSync(path, 'utf8')) as Json;
  manifest.digest = packageDigest(dir);
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
  return dir;
}

export async function openWorld(o: { plant?: string; tls?: boolean } = {}): Promise<World> {
  if (!existsSync(CLI)) throw Error(`BLOCKED: ${CLI} is missing; run npm run build --workspaces first`);
  const base = makeWorld();
  const secrets = join(base.tmp, 'secrets.json');
  writeFileSync(secrets, '{}\n', { mode: 0o600 });
  const tls = o.tls ? await makeTls(join(base.tmp, 'tls')) : undefined;
  const { hub, said } = await startHub(base, { DEEP_HUB_TEST_CONFIRM: base.confirm, DEEP_HUB_TEST_SECRETS: secrets, DEEP_HUB_PLANT: o.plant, NODE_EXTRA_CA_CERTS: tls?.ca });
  const mcp = await startMcp(base.home, base.repo);
  const w: World = { base, hub, mcp, secrets, tls, said };
  const meshgen = await install(w, meshgenCopy(base.tmp));
  if (!meshgen.open) throw Error(`BLOCKED: deepbuild/meshgen (packages/jobs/meshgen) didn't install and load: ${meshgen.reason}`);
  return w;
}

export function holdSecret(w: World, extension: string, name: string, value: string): void {
  const held = JSON.parse(readFileSync(w.secrets, 'utf8')) as Json;
  held[`deepbuild/${extension}/${name}`] = value;
  writeFileSync(w.secrets, `${JSON.stringify(held)}\n`, { mode: 0o600 });
}
export const newKey = (): string => `k1446-${randomBytes(12).toString('hex')}/+${randomBytes(12).toString('hex')}`;

export interface Model { row: Json; endpoint: string }
export const imageModel = (name: string, endpoint: string, extra: Json = {}): Model => ({
  row: { name, provider: 'images@1', model: MODEL_ID, license: LICENSE, sizes: [[SIZE, SIZE]], timeout: 30, max_bytes: MAX_BYTES, ...extra },
  endpoint,
});
let packages = 0;
export function modelPackage(w: World, id: string, models: Model[]): string {
  const dir = join(w.base.tmp, 'models', String(++packages));
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.ts'), readFileSync(SERVED, 'utf8'));
  writeFileSync(join(dir, 'probe.json'), JSON.stringify({ models: models.map((m) => ({ name: m.row.name, endpoint: m.endpoint })) }));
  const secrets = models.filter((m) => typeof m.row.secret === 'string').map((m) => ({ name: String(m.row.secret), for: `the API key of the image model ${String(m.row.name)}` }));
  const manifest = { id, version: VERSION, access: { words: [] }, models: models.map((m) => m.row), ...(secrets.length ? { secrets } : {}), requires: { preview: ['deep.registerModel'] } };
  const path = join(dir, 'deepbuild.json');
  writeFileSync(path, `${JSON.stringify({ ...manifest, digest: `d1:${'0'.repeat(64)}` }, null, 2)}\n`);
  writeFileSync(path, `${JSON.stringify({ ...manifest, digest: packageDigest(dir) }, null, 2)}\n`);
  return dir;
}

export const toolOf = (name: string): string => `${name}@${VERSION}`;
export const drawing = (name: string, prompt: string, frames = 1): Json => ({
  op: 'run', kind: 'drawing', tool: toolOf(name), params: JSON.stringify({ prompt, frames, size: [SIZE, SIZE] }), inputs: [],
});
export function job(mcp: Mcp, args: Json, timeoutMs = 900_000): Promise<Outcome> {
  return mcp.begin('tools/call', { name: 'deep_job', arguments: args }, timeoutMs).reply.then(outcomeOf);
}
export const statusOf = (o: Outcome): string => String(o.value.status ?? (o.isError ? 'error' : ''));
export const outputOf = (o: Outcome, name: string): Json | undefined => (isObject(o.value.outputs) && isObject(o.value.outputs[name]) ? o.value.outputs[name] as Json : undefined);
export const brief = (o: Outcome): string => o.text.slice(0, 900);

export async function listedTools(w: World, kind: string): Promise<string[]> {
  const l = await job(w.mcp, { op: 'list' });
  const k = (Array.isArray(l.value.kinds) ? l.value.kinds as Json[] : []).find((x) => x.kind === kind);
  return (Array.isArray(k?.tools) ? k.tools as Json[] : []).map((t) => String(t.tool));
}

export function stored(w: World, sha: string | null | undefined): Buffer | null {
  if (!sha || !/^[0-9a-f]{64}$/.test(sha)) return null;
  const path = join(w.base.root, 'evidence', sha.slice(0, 2), sha.slice(2));
  return existsSync(path) ? readFileSync(path) : null;
}
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
export function keptPictures(w: World): Set<string> {
  const root = join(w.base.root, 'evidence');
  const out = new Set<string>();
  if (!existsSync(root)) return out;
  for (const e of readdirSync(root, { recursive: true, withFileTypes: true })) {
    if (!e.isFile()) continue;
    const bytes = readFileSync(join(e.parentPath, e.name));
    if (bytes.subarray(0, 8).equals(PNG_SIGNATURE)) out.add(sha256(bytes));
  }
  return out;
}
export function filesUnder(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name));
}

export const allowOption = (ask: Ev): string => String(((ask.data.options ?? []) as Json[]).find((x) => x.decision === 'allow')?.id ?? 'run');
export async function eventsAfter(w: World, since: number): Promise<Ev[]> {
  return (await allEvents(w.hub)).filter((e) => e.log_pos > since);
}

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], pattern: RegExp, what: string): void {
  expect(failures.some((f) => pattern.test(f)), `${what}: a failure matches ${pattern}; the failures were:\n  ${failures.join('\n  ') || 'none'}`).toBe(true);
}
