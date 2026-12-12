import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';
import { deepHook } from '../../1915/helpers.ts';
import { startMcp, outcomeOf, type Mcp, type Outcome } from '../../1923/helpers.ts';
import { validatorErrors } from '../../1984/helpers.ts';
import {
  CHECKS, Session, allEvents, answered, childEnv, cleanup, control, draftFor, lastPos, makeWorld, own, settle, startOnItem, workItem,
  type Ev, type Hub, type World as Base,
} from '../../325/helpers.ts';
import { packageDigest } from '../../../../packages/extension-host/src/index.ts';
import { character, unpackGlb, type Json } from './gltf.ts';

export type { Json, Outcome, Ev };
export const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
export const MESHGEN = join(REPO, 'packages', 'jobs', 'meshgen');
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
export const TIMEOUT = 3_600_000;

export const AC = {
  1: 'AC1 #125.5b38f88e', 2: 'AC2 #125.bf1d6abf', 3: 'AC3 #125.c657456d', 4: 'AC4 #125.7ffd03bf', 7: 'AC7 #125.53e58f60',
  8: 'AC8 #125.d0755f1c', 9: 'AC9 #125.709c3cf6', 10: 'AC10 #125.e25103c2', 15: 'AC15 #125.8412907e', 17: 'AC17 #125.19f0b411',
} as const;

export const TOOL = 'gen-hosted@1.0.0';
export const PLUGIN_ID = 'deepbuild/meshgen';
export const SECRET = `acceptance-125-${randomBytes(8).toString('hex')}`;
export const LICENSE = 'LicenseRef-hosted-paid-plan';
export const PRICE: Record<string, number> = { mesh: 0.4, texture: 0.2, rig: 0.1, animate: 0.06, drawing: 0.08 };
export const CREDITS: Record<string, number> = { mesh: 20, texture: 10, rig: 5, animate: 3, drawing: 4 };

export const sha256 = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
export const show = (v: unknown, most = 1200): string => (JSON.stringify(v) ?? 'undefined').slice(0, most);
export const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

afterAll(cleanup, 120_000);

export interface Delivery { files: Record<string, Buffer>; polls?: { retryAfter?: number }[]; status?: 'succeeded' | 'failed' | 'expired'; error?: string }
export type Script = (stage: string, body: Json) => Delivery;
export interface Hit { at: number; method: string; path: string; authorized: boolean }
export interface Submit { at: number; stage: string; body: Json; key: string | null; task: string; authorized: boolean; delivery: Delivery }
export interface Poll { at: number; task: string; status: string }
export interface Download { at: number; done: number; task: string; name: string; status: number }
export interface Provider {
  host: string; hits: Hit[]; submits: Submit[]; polls: Poll[]; downloads: Download[]; signatures: string[];
  script: Script; lapse(): void; close(): Promise<void>;
}

export const defaultScript: Script = (stage) => {
  if (stage === 'animate') return { files: { glb: character({ animation: 'walk_wave' }) } };
  return { files: { glb: character() } };
};

function readBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve) => {
    const parts: Buffer[] = [];
    req.on('data', (d: Buffer) => parts.push(d));
    req.on('end', () => resolve(Buffer.concat(parts)));
  });
}

const providers: Provider[] = [];
afterAll(async () => { for (const p of providers.splice(0)) await p.close(); }, 30_000);

export async function openProvider(): Promise<Provider> {
  const tasks = new Map<string, { submit: Submit; polled: number }>();
  const served = new Set<string>();
  let lapsed = false;
  const p: Provider = {
    host: '', hits: [], submits: [], polls: [], downloads: [], signatures: [], script: defaultScript,
    lapse: () => { lapsed = true; },
    close: () => new Promise<void>((resolve) => { server.closeAllConnections(); server.close(() => resolve()); }),
  };
  const json = (res: ServerResponse, code: number, value: unknown, headers: Record<string, string> = {}) => res.writeHead(code, { 'content-type': 'application/json', ...headers }).end(JSON.stringify(value));
  const server = createServer(async (req, res) => {
    const at = performance.now();
    const url = new URL(req.url ?? '/', 'http://provider');
    const authorized = req.headers.authorization === `Bearer ${SECRET}`;
    p.hits.push({ at, method: req.method ?? '', path: url.pathname, authorized });
    const submit = /^\/v1\/(text-to-3d|texture|rig|animate|draw)$/.exec(url.pathname);
    if (req.method === 'POST' && submit) {
      const raw = await readBody(req);
      if (!authorized) { json(res, 401, { error: 'no valid key' }); return; }
      let body: Json = {};
      try { body = JSON.parse(raw.toString('utf8')) as Json; } catch { body = {}; }
      const task = `task-${p.submits.length + 1}`;
      const header = req.headers['idempotency-key'];
      const s: Submit = { at: performance.now(), stage: submit[1]!, body, key: typeof header === 'string' ? header : null, task, authorized, delivery: p.script(submit[1]!, body) };
      p.submits.push(s);
      tasks.set(task, { submit: s, polled: 0 });
      json(res, 200, { task });
      return;
    }
    const polled = /^\/v1\/tasks\/([^/]+)$/.exec(url.pathname);
    if (req.method === 'GET' && polled) {
      const t = tasks.get(polled[1]!);
      if (!authorized || !t) { json(res, authorized ? 404 : 401, { error: 'no such task' }); return; }
      const i = t.polled++;
      const d = t.submit.delivery;
      const early = d.polls?.[i];
      if (early) {
        p.polls.push({ at, task: t.submit.task, status: 'running' });
        json(res, 200, { task: t.submit.task, status: 'running', progress: 50 }, early.retryAfter ? { 'retry-after': String(early.retryAfter) } : {});
        return;
      }
      const status = d.status ?? 'succeeded';
      p.polls.push({ at, task: t.submit.task, status });
      if (status !== 'succeeded') { json(res, 200, { task: t.submit.task, status, progress: 100, error: d.error ?? null }); return; }
      const files: Record<string, string> = {};
      for (const name of Object.keys(d.files)) {
        const sig = randomBytes(12).toString('hex');
        p.signatures.push(sig);
        files[name] = `http://${p.host}/files/${t.submit.task}/${name}?sig=${sig}&expires=3600`;
      }
      json(res, 200, { task: t.submit.task, status, progress: 100, result: { files }, error: null });
      return;
    }
    const file = /^\/files\/([^/]+)\/([^/]+)$/.exec(url.pathname);
    if (req.method === 'GET' && file) {
      const t = tasks.get(file[1]!);
      const bytes = t?.submit.delivery.files[file[2]!];
      const key = `${file[1]} ${file[2]}`;
      const d: Download = { at, done: at, task: file[1]!, name: file[2]!, status: 403 };
      p.downloads.push(d);
      if (!bytes || lapsed || served.has(key)) { res.writeHead(403).end('the signed URL has lapsed'); d.done = performance.now(); return; }
      served.add(key);
      d.status = 200;
      res.on('finish', () => { d.done = performance.now(); });
      res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': String(bytes.length) }).end(bytes);
      return;
    }
    res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  p.host = `127.0.0.1:${(server.address() as net.AddressInfo).port}`;
  providers.push(p);
  return p;
}

export interface Options {
  plant?: string;
  region?: string;
  descriptor?: (d: Json) => void;
  rule?: boolean;
  budget?: { usd: number; item: number };
}
export interface World { base: Base; hub: Hub; mcp: Mcp; provider: Provider; plugin: string; descriptor: Json; session?: { s: Session; job(args: Json): Promise<Outcome>; task: string } }

async function startHub(base: Base, env: Record<string, string | undefined>): Promise<Hub> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(base.home, env), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  own(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err = (err + d).slice(-8000)));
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
  return { pid: Number(ready.pid ?? child.pid), socket: String(ready.socket ?? join(base.root, 'hub.sock')), home: base.home, root: base.root, child, exit, plant: env.DEEP_HUB_PLANT, stderr: () => err };
}

export interface Ran { code: number | null; out: string }
export function deep(w: { base: Base }, args: string[], timeoutMs = 1_800_000): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(NODE, [CLI, ...args], { cwd: w.base.repo, env: childEnv(w.base.home), stdio: ['ignore', 'pipe', 'pipe'] });
    own(child.pid);
    let out = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => (out += d));
    child.stderr!.setEncoding('utf8').on('data', (d: string) => (out += d));
    // deadline: a CLI call that never exits is stopped by its PID, so its caller gets an answer instead of a hang
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs);
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, out: out.slice(-3000) }); });
  });
}

export function testPlugin(w: World, name: 'second' | 'rival', extra: Record<string, Buffer> = {}): string {
  const dir = join(w.base.tmp, `plugin-${name}`);
  cpSync(join(FIXTURES, name), dir, { recursive: true });
  for (const entry of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith('.fixture')) renameSync(join(entry.parentPath, entry.name), join(entry.parentPath, entry.name.slice(0, -'.fixture'.length)));
  }
  for (const [path, bytes] of Object.entries(extra)) writeFileSync(join(dir, path), bytes);
  const manifestPath = join(dir, 'deepbuild.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Json;
  manifest.digest = packageDigest(dir);
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  return dir;
}

function meshgenCopy(tmp: string, host: string, change?: (d: Json) => void): { dir: string; descriptor: Json } {
  if (!existsSync(join(MESHGEN, 'deepbuild.json'))) throw Error(`packages/jobs/meshgen holds no deepbuild.json: there is no plug-in ${PLUGIN_ID} to install`);
  const dir = join(tmp, 'meshgen');
  cpSync(MESHGEN, dir, { recursive: true, filter: (src) => !src.includes('node_modules') });
  const manifestPath = join(dir, 'deepbuild.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Json;
  const tools = Array.isArray(manifest.job_tools) ? (manifest.job_tools as Json[]) : [];
  if (!tools.some((t) => t.tool === TOOL && typeof t.provider === 'string')) throw Error(`packages/jobs/meshgen/deepbuild.json names no job_tools entry for ${TOOL} with a provider: ${show(tools, 600)}`);
  for (const t of tools) if (typeof t.provider === 'string') t.provider = host;
  const providersPath = join(dir, 'providers.json');
  if (!existsSync(providersPath)) throw Error('packages/jobs/meshgen holds no providers.json, the pinned provider descriptor');
  const all = JSON.parse(readFileSync(providersPath, 'utf8')) as Json;
  const descriptor = all[TOOL] as Json;
  if (!isObject(descriptor)) throw Error(`packages/jobs/meshgen/providers.json pins no descriptor for ${TOOL}: ${show(all, 400)}`);
  change?.(descriptor);
  writeFileSync(providersPath, `${JSON.stringify(all, null, 2)}\n`);
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  manifest.digest = packageDigest(dir);
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  return { dir, descriptor };
}

const BUDGET_TEXT = 'A live price quote is given for a valid token';

export async function openWorld(o: Options = {}): Promise<World> {
  if (!existsSync(CLI)) throw Error(`BLOCKED: ${CLI} is missing; run npm run build --workspaces first`);
  const base = o.budget
    ? makeWorld({
      drafts: [draftFor(o.budget.item, [{ text: BUDGET_TEXT, check: CHECKS.live, on_base: 'passes', paid: 'live call' }])],
      readings: [workItem(o.budget.item, 'Quotes for valid tokens', [BUDGET_TEXT])],
      prices: { prices: { [CHECKS.live.file]: o.budget.usd }, costs: { [CHECKS.live.file]: o.budget.usd } },
    })
    : makeWorld();
  const configPath = join(base.root, 'config.json');
  const config = JSON.parse(readFileSync(configPath, 'utf8')) as Json;
  if (o.region !== undefined) config.region = o.region;
  writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);
  const secrets = join(base.tmp, 'secrets.json');
  writeFileSync(secrets, `${JSON.stringify({ [`deepbuild/${PLUGIN_ID}/hosted_key`]: SECRET })}\n`, { mode: 0o600 });
  const provider = await openProvider();
  const { dir, descriptor } = meshgenCopy(base.tmp, provider.host, o.descriptor);
  if (o.budget) {
    const hook = await deepHook();
    if (typeof hook === 'string') throw Error(hook);
  }
  const hub = await startHub(base, {
    DEEP_HUB_TEST_CONFIRM: base.confirm, DEEP_HUB_TEST_DRAFTS: base.drafts, DEEP_HUB_TEST_WORK: base.work, DEEP_HUB_TEST_PRICES: base.prices,
    DEEP_HUB_TEST_SECRETS: secrets, DEEP_HUB_TEST_STOP_HOLD_MS: '30000', DEEP_HUB_PLANT: o.plant,
  });
  const mcp = await startMcp(base.home, base.repo);
  const w: World = { base, hub, mcp, provider, plugin: dir, descriptor };
  const installed = await deep(w, ['install', dir]);
  if (installed.code !== 0) throw Error(`deep install of ${PLUGIN_ID} (packages/jobs/meshgen, its provider set to ${provider.host}) didn't load it: exit ${installed.code}: ${installed.out}`);
  if (o.rule !== false) await control(hub, 'job.rule', { tool: TOOL, usd: 1 });
  if (o.budget) w.session = await sessionOnItem(w, o.budget.item);
  return w;
}

async function sessionOnItem(w: World, item: number): Promise<NonNullable<World['session']>> {
  const keep = Map.prototype.set;
  let agent: { mcp(cwd: string, line: Json, timeoutMs: number): Promise<Json | null> } | undefined;
  Map.prototype.set = function (this: Map<unknown, unknown>, k: unknown, v: unknown) {
    if (isObject(v) && typeof (v as Json).mcp === 'function' && typeof (v as Json).run === 'function') agent = v as typeof agent;
    return keep.call(this, k, v) as Map<unknown, unknown>;
  };
  let s: Session;
  try { s = new Session(w.base); } finally { Map.prototype.set = keep; }
  if (!agent) throw Error('BLOCKED: the session\'s agent process could not be reached for its deep mcp');
  const task = await startOnItem(w.hub, s, item, AC[2]);
  const events = await settle(w.hub, (all) => all.some((e) => e.kind === 'ask.created' && e.data?.action?.kind === 'budget.issue'), 60_000);
  const ask = events.find((e) => e.kind === 'ask.created' && e.data?.action?.kind === 'budget.issue');
  if (!ask) throw Error(`BLOCKED: no budget.issue ask was raised for ${task} once its definition locked with a paid check`);
  const since = await lastPos(w.hub);
  await answered(w.base, ask, 'approve', AC[2]);
  const approved = await settle(w.hub, (all) => all.some((e) => e.kind === 'spend.approved' && e.log_pos > since), 60_000);
  if (!approved.some((e) => e.kind === 'spend.approved' && e.log_pos > since)) throw Error(`BLOCKED: your yes to the issue's budget ask for ${task} made no spend.approved`);
  const a = agent;
  const init = await a.mcp(s.cwd, { jsonrpc: '2.0', id: 'init-125', method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-125', version: '0' } } }, 60_000);
  if (!init?.result) throw Error(`BLOCKED: the session's deep mcp refused initialize: ${show(init)}`);
  await a.mcp(s.cwd, { jsonrpc: '2.0', method: 'notifications/initialized', params: {} }, 5_000);
  let n = 0;
  const job = async (args: Json): Promise<Outcome> => {
    let reply: Json | null = null;
    const r = await s.call('mcp__deep__deep_job', args, {
      effect: async () => {
        reply = await a.mcp(s.cwd, { jsonrpc: '2.0', id: `job-125-${++n}`, method: 'tools/call', params: { name: 'deep_job', arguments: args } }, 900_000);
        return (reply?.result ?? {}) as Json;
      },
    });
    if (!r.allowed) throw Error(`BLOCKED: the session's deep_job call was denied before it ran: ${r.before.stdout.slice(0, 600)}`);
    return outcomeOf(reply ?? undefined);
  };
  return { s, job, task };
}

export function job(w: World, args: Json, timeoutMs = 900_000): Promise<Outcome> {
  return w.mcp.begin('tools/call', { name: 'deep_job', arguments: args }, timeoutMs).reply.then(outcomeOf);
}
export const meshArgs = (prompt: string, extra: Json = {}): Json => ({ op: 'run', kind: 'mesh', tool: TOOL, params: JSON.stringify({ prompt, ...extra }), inputs: [] });
export const onMesh = (kind: string, params: Json, mesh: { sha256: string } | { path: string }): Json => ({
  op: 'run', kind, tool: TOOL, params: JSON.stringify(params), inputs: [{ name: 'mesh', ...mesh }],
});
export const statusOf = (o: Outcome): string => String(o.value.status ?? (o.isError ? 'error' : ''));
export const outputOf = (o: Outcome, name: string): Json | undefined => (isObject(o.value.outputs) && isObject(o.value.outputs[name]) ? o.value.outputs[name] as Json : undefined);
export const shaOf = (o: Outcome, name: string): string => String(outputOf(o, name)?.sha256 ?? '');

export function stored(w: World, sha: string): Buffer | null {
  if (!/^[0-9a-f]{64}$/.test(sha)) return null;
  const path = join(w.base.root, 'evidence', sha.slice(0, 2), sha.slice(2));
  return existsSync(path) ? readFileSync(path) : null;
}
export function file(w: World, name: string, bytes: Buffer): string {
  const path = join(w.base.repo, name);
  writeFileSync(path, bytes);
  return path;
}
export const eventsAfter = async (w: World, since: number): Promise<Ev[]> => (await allEvents(w.hub)).filter((e) => e.log_pos > since);
export { allEvents, lastPos, answered };

export function madeByFailures(o: Outcome, name: string, w: World, expect: { prompt?: string; kind: string; stages: string[] }): string[] {
  const out: string[] = [];
  const entry = outputOf(o, name);
  const m = isObject(entry?.made_by) ? entry!.made_by as Json : {};
  if (m.tool !== 'gen-hosted' || m.version !== '1.0.0') out.push(`${name}'s made_by names the tool ${show(m.tool)} ${show(m.version)}, not gen-hosted 1.0.0`);
  if (m.model !== w.descriptor.model) out.push(`${name}'s made_by names the model ${show(m.model)}, not the pinned descriptor's ${show(w.descriptor.model)}`);
  if (expect.prompt !== undefined && m.prompt !== expect.prompt) out.push(`${name}'s made_by names the prompt ${show(m.prompt)}, not ${show(expect.prompt)}`);
  if (m.synthetic !== true) out.push(`${name}'s made_by isn't synthetic: true`);
  const cost = isObject(m.cost) ? m.cost as Json : {};
  if (cost.credits !== CREDITS[expect.kind] || Math.abs(Number(cost.usd) - PRICE[expect.kind]!) > 1e-9) out.push(`${name}'s made_by costs ${show(m.cost)}, not ${CREDITS[expect.kind]} credits at $${PRICE[expect.kind]}`);
  const tasks = Array.isArray(m.tasks) ? (m.tasks as Json[]) : [];
  for (const stage of expect.stages) {
    const sent = w.provider.submits.filter((s) => s.stage === stage).map((s) => s.task);
    if (!tasks.some((t) => t.stage === stage && sent.includes(String(t.task)))) out.push(`${name}'s made_by records no task of the stage ${stage} that the provider answered (${sent.join(', ') || 'none'}): ${show(m.tasks)}`);
  }
  const license = isObject(entry?.license) ? entry!.license as Json : {};
  if (license.name !== LICENSE) out.push(`${name}'s license is ${show(license)}, not the provider's paid-plan license ${LICENSE}`);
  return out;
}

export async function judgeCharacter(plant?: string): Promise<string[]> {
  const out: string[] = [];
  let w: World;
  try { w = await openWorld(plant ? { plant } : {}); } catch (e) { return [message(e)]; }
  const good = character();
  const bad = character({ badBounds: true });
  w.provider.script = (stage, body) => ({ files: { glb: String(body.prompt ?? '').includes('broken') ? bad : good } });
  const prompt = 'a knight in plate armour, standing';
  const r = await job(w, meshArgs(prompt));
  if (statusOf(r) !== 'done') return [...out, `the mesh run for a character isn't done: ${r.text.slice(0, 1500)}`];
  for (const name of ['mesh', 'delivered', 'record']) {
    const bytes = stored(w, shaOf(r, name));
    if (!bytes || sha256(bytes) !== shaOf(r, name)) out.push(`the evidence store holds no ${name} under ${shaOf(r, name) || 'no hash'}`);
  }
  if (shaOf(r, 'delivered') !== sha256(good)) out.push(`delivered is ${shaOf(r, 'delivered')}, not the .glb exactly as the provider delivered it (${sha256(good)})`);
  out.push(...madeByFailures(r, 'mesh', w, { prompt, kind: 'mesh', stages: ['text-to-3d'] }));
  const mesh = stored(w, shaOf(r, 'mesh'));
  if (mesh) {
    const errors = await validatorErrors(mesh);
    if (errors.length) out.push(`the kept mesh ${shaOf(r, 'mesh')} fails the Khronos glTF Validator: ${errors.map((e) => `${e.code} ${e.pointer ?? ''}`).join(', ')}`);
  }
  const record = stored(w, shaOf(r, 'record'));
  let recorded: Json = {};
  try { recorded = JSON.parse(String(record ?? '')) as Json; } catch { recorded = {}; }
  if (!isObject(recorded.made_by) || recorded.made_by.model !== w.descriptor.model || recorded.made_by.prompt !== prompt) out.push(`the record output isn't {made_by: {...}} naming the model and the prompt: ${String(record ?? '').slice(0, 600)}`);
  const broken = await job(w, meshArgs('a knight, broken file'));
  const kept = ['mesh', 'delivered', 'record'].map((n) => shaOf(broken, n)).filter((s) => s && stored(w, s));
  if (statusOf(broken) === 'done' || kept.length || stored(w, sha256(bad))) {
    out.push(`a mesh that the Khronos glTF Validator fails (ACCESSOR_MAX_MISMATCH at /accessors/0/max/1) was kept where an item could name it: ${broken.text.slice(0, 800)}`);
  } else {
    if (broken.value.check !== 'asset.validate') out.push(`the invalid mesh's run doesn't fail naming the check asset.validate: ${broken.text.slice(0, 800)}`);
    if (!/ACCESSOR_MAX_MISMATCH/.test(broken.text) || !broken.text.includes('/accessors/0/max/1')) out.push(`the invalid mesh's failure doesn't name the validator's code ACCESSOR_MAX_MISMATCH and its pointer /accessors/0/max/1: ${broken.text.slice(0, 800)}`);
  }
  return out;
}

export const allowOption = (ask: Ev): string => String(((ask.data.options ?? []) as Json[]).find((x) => x.decision === 'allow')?.id ?? 'run');

export async function judgeHeld(plant?: string): Promise<string[]> {
  const out: string[] = [];
  let w: World;
  try { w = await openWorld({ rule: false, ...(plant ? { plant } : {}) }); } catch (e) { return [message(e)]; }
  const args = meshArgs('a lighthouse keeper with a lamp');
  const held = await job(w, args);
  const early = w.provider.hits.slice(0);
  if (statusOf(held) !== 'held' || !/^ask:/.test(String(held.value.ask ?? ''))) out.push(`a paid mesh run with no standing rule and no answered ask isn't held on an ask: ${held.text.slice(0, 800)}`);
  if (early.length) out.push(`a paid call left the machine while its run was held on ${String(held.value.ask)}: the provider got ${early.map((h) => `${h.method} ${h.path}`).join(', ')}`);
  const ask = (await allEvents(w.hub)).find((e) => e.kind === 'ask.created' && `ask:${e.id}` === held.value.ask);
  if (!ask) return [...out, `the record holds no ask ${String(held.value.ask)}`];
  const answeredAt = performance.now();
  await answered(w.base, ask, allowOption(ask), AC[2]);
  const ran = await job(w, args);
  if (statusOf(ran) !== 'done') out.push(`after your yes to ${String(held.value.ask)} the run isn't done: ${ran.text.slice(0, 800)}`);
  const before = w.provider.submits.filter((s) => s.at < answeredAt);
  if (before.length) out.push(`a paid call left the machine while its run was held on ${String(held.value.ask)}: ${before.length} submit${before.length === 1 ? '' : 's'} reached the provider before your answer`);
  const receipt = isObject(ran.value.receipt) ? ran.value.receipt as Json : {};
  const ownCalls = ['done', 'failed'].includes(statusOf(ran)) && receipt.cache !== 'hit' && receipt.joined !== true ? 1 : 0;
  const submits = w.provider.submits.length;
  if (submits > ownCalls) out.push(`a paid call left the machine while its run was held on ${String(held.value.ask)}: the provider got ${submits} submit${submits === 1 ? '' : 's'}, and the run after your yes made ${ownCalls} of them (${statusOf(ran)}, receipt ${show({ cache: receipt.cache ?? null, joined: receipt.joined ?? null })})`);
  return out;
}

export async function judgeIssueBudget(plant?: string): Promise<string[]> {
  const out: string[] = [];
  let w: World;
  try { w = await openWorld({ budget: { usd: 0.3, item: 125 }, ...(plant ? { plant } : {}) }); } catch (e) { return [message(e)]; }
  const from = w.provider.hits.length;
  const r = await w.session!.job(meshArgs('a scout in a green cloak'));
  const hits = w.provider.hits.slice(from);
  if (statusOf(r) !== 'BLOCKED' || r.value.budget === undefined || r.value.budget === null || !/^ask:/.test(String(r.value.ask ?? ''))) out.push(`a $0.40 mesh run over ${w.session!.task}'s issue budget of $0.30 isn't BLOCKED naming its budget and ask: ${r.text.slice(0, 800)}`);
  if (hits.length) out.push(`a $0.40 mesh run over ${w.session!.task}'s issue budget of $0.30 reached the provider: ${hits.map((h) => `${h.method} ${h.path}`).join(', ')}`);
  return out;
}

export function signedUrlsIn(w: World, text: string): string[] {
  return w.provider.signatures.filter((sig) => text.includes(sig)).map((sig) => `sig=${sig}`);
}

export async function judgeUrls(plant?: string): Promise<string[]> {
  const out: string[] = [];
  let w: World;
  try { w = await openWorld(plant ? { plant } : {}); } catch (e) { return [message(e)]; }
  const since = await lastPos(w.hub);
  const args = meshArgs('a lantern bearer in a long coat');
  const first = await job(w, args);
  if (statusOf(first) !== 'done') return [`the mesh run isn't done: ${first.text.slice(0, 1200)}`];
  const task = w.provider.submits[0]?.task;
  const byName = new Map<string, number>();
  for (const d of w.provider.downloads.filter((x) => x.task === task)) byName.set(d.name, (byName.get(d.name) ?? 0) + 1);
  for (const [name, n] of byName) if (n !== 1) out.push(`the provider's ${name} of ${task} was downloaded ${n} times, not once`);
  if (!byName.size) out.push(`nothing of ${task} was downloaded from the provider`);
  const places: [string, string][] = [['the reply', first.text]];
  for (const name of ['mesh', 'delivered', 'record']) {
    const bytes = stored(w, shaOf(first, name));
    if (!bytes) continue;
    let text = bytes.toString('latin1');
    try { if (name !== 'record') text = JSON.stringify(unpackGlb(bytes).json); } catch { text = bytes.toString('latin1'); }
    places.push([`the kept ${name} ${shaOf(first, name)}`, text]);
  }
  places.push(['the record', JSON.stringify(await eventsAfter(w, since))]);
  for (const [where, text] of places) {
    const found = signedUrlsIn(w, text);
    if (found.length) out.push(`${where} holds the provider's signed URL (${found.join(', ')}), where no document keeps a provider URL`);
  }
  w.provider.lapse();
  const from = w.provider.hits.length;
  const again = await job(w, args);
  const hits = w.provider.hits.slice(from);
  if (statusOf(again) !== 'done' || again.value.receipt?.cache !== 'hit') out.push(`the rerun with the same key after the provider's URLs lapsed isn't a done cache hit: ${again.text.slice(0, 800)}`);
  for (const name of ['mesh', 'delivered', 'record']) if (shaOf(again, name) !== shaOf(first, name)) out.push(`the rerun's ${name} is ${shaOf(again, name)}, not ${shaOf(first, name)}`);
  if (hits.length) out.push(`the rerun with the same key went to the provider again (downloaded again): ${hits.map((h) => `${h.method} ${h.path}`).join(', ')}`);
  const kept = stored(w, shaOf(first, 'mesh'));
  if (!kept || sha256(kept) !== shaOf(first, 'mesh')) out.push(`once the provider's URLs lapsed the evidence store no longer gives the mesh ${shaOf(first, 'mesh')} by its hash`);
  return out;
}

export const REGION_CLAUSE = 'The licence granted here does not apply in the European Union, the United Kingdom or South Korea.';
export const USE_CLAUSE = 'This software may be used for research or evaluation purposes only.';

export async function judgeRegion(plant?: string): Promise<string[]> {
  const out: string[] = [];
  let w: World;
  try {
    w = await openWorld({ region: 'DE', descriptor: (d) => { d.terms = { regions: { excluded: ['EU', 'GB', 'KR'], clause: REGION_CLAUSE }, use: null }; }, ...(plant ? { plant } : {}) });
  } catch (e) { return [message(e)]; }
  const since = await lastPos(w.hub);
  const r = await job(w, meshArgs('a market trader with a cart'));
  const hits = w.provider.hits.slice(0);
  const terms = isObject(r.value.terms) ? r.value.terms as Json : {};
  if (statusOf(r) !== 'refused' || !String(r.value.reason ?? '').includes(REGION_CLAUSE) || terms.clause !== REGION_CLAUSE || terms.region !== 'DE') out.push(`a provider whose terms exclude the EU wasn't refused for your region DE with its clause named ("${REGION_CLAUSE}"): ${r.text.slice(0, 800)}`);
  if (hits.length) out.push(`the run under terms that exclude your region DE reached the provider: ${hits.map((h) => `${h.method} ${h.path}`).join(', ')}`);
  const asked = (await eventsAfter(w, since)).filter((e) => e.kind === 'ask.created');
  if (asked.length) out.push(`the run under terms that exclude your region raised an ask before its refusal: ${asked.map((e) => `ask:${e.id}`).join(', ')}`);
  return out;
}

export async function judgeUse(plant?: string): Promise<string[]> {
  const out: string[] = [];
  let w: World;
  try {
    w = await openWorld({ region: 'US', descriptor: (d) => { d.terms = { regions: null, use: { only: ['research', 'evaluation'], clause: USE_CLAUSE } }; }, ...(plant ? { plant } : {}) });
  } catch (e) { return [message(e)]; }
  const r = await job(w, meshArgs('a beekeeper in a veil'));
  const hits = w.provider.hits.slice(0);
  const terms = isObject(r.value.terms) ? r.value.terms as Json : {};
  if (statusOf(r) !== 'refused' || !String(r.value.reason ?? '').includes(USE_CLAUSE) || terms.clause !== USE_CLAUSE || terms.use !== 'ship') out.push(`a provider whose terms allow research or evaluation only wasn't refused for use ship with its clause named ("${USE_CLAUSE}"): ${r.text.slice(0, 800)}`);
  if (hits.length) out.push(`the run for use ship under terms that allow research or evaluation only reached the provider: ${hits.map((h) => `${h.method} ${h.path}`).join(', ')}`);
  const research = await job(w, meshArgs('a beekeeper in a veil', { use: 'research' }));
  if (statusOf(research) !== 'done') out.push(`the same run for use research, which the terms allow, isn't done: ${research.text.slice(0, 800)}`);
  return out;
}

export const decoded = (value: unknown): Buffer => Buffer.from(String(value ?? ''), 'base64');

export const PROOF_DIR = join(tmpdir(), 'deep-125-jobs-proof');
export function proof(name: string, value: unknown): void {
  mkdirSync(PROOF_DIR, { recursive: true });
  writeFileSync(join(PROOF_DIR, name), `${JSON.stringify(value, null, 2)}\n`);
}

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], pattern: RegExp, what: string): void {
  expect(failures.some((f) => pattern.test(f)), `${what}: a failure matches ${pattern}; the failures were:\n  ${failures.join('\n  ') || 'none'}`).toBe(true);
}
