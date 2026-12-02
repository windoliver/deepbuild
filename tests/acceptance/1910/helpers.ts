import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll } from 'vitest';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));

export const KIND = 'test.twin';
export const MAC = 'arm64-darwin';
export const LINUX = 'x64-linux';
export const BOTH = [MAC, LINUX];

export type HubPlant = 'job-key-keeps-triple' | 'job-key-no-triple' | 'job-same-bytes-one-triple' | 'job-same-bytes-unchecked' | 'job-rerun-swapped';
export type Mode = 'same' | 'differ' | 'drift';

export type Line = { [key: string]: any };
export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
export const sha256 = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
const parse = (text: string): Line | undefined => { try { const v: unknown = JSON.parse(text); return typeof v === 'object' && v !== null ? (v as Line) : undefined; } catch { return undefined; } };
const show = (v: unknown, n = 600): string => (JSON.stringify(v) ?? String(v)).slice(0, n);

const made: string[] = [];
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1910-'));
  made.push(dir);
  return dir;
}
const owned = new Set<number>();
function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
}
afterAll(async () => {
  for (const pid of owned) try { process.kill(pid, 'SIGTERM'); } catch {}
  const deadline = Date.now() + 3000;
  while ([...owned].some(alive) && Date.now() < deadline) await sleep(50);
  for (const pid of owned) if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch {}
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 30_000);

function childEnv(home: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|GH_|GITHUB_|AI_AGENT)/.test(key) || key === 'NODE_OPTIONS' || key === 'NODE_EXTRA_CA_CERTS') continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), PATH: `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`, LC_ALL: 'C', ...extra };
}
export interface Ran { code: number | null; stdout: string; stderr: string }
export const shown = (r: Ran) => `exit ${r.code}, stdout ${JSON.stringify(r.stdout.slice(-1500))}, stderr ${JSON.stringify(r.stderr.slice(-1500))}`;
export const said = (r: Ran) => `${r.stdout}\n${r.stderr}`;
function run(args: readonly string[], w: World): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(NODE, [CLI, ...args], { cwd: w.project, env: childEnv(w.home, { DEEP_HUB_TEST_CONFIRM: w.confirm }), stdio: ['ignore', 'pipe', 'pipe'] });
    if (child.pid) owned.add(child.pid);
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    const timer = setTimeout(() => child.kill('SIGKILL'), 300_000);
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: null, stdout, stderr: `${stderr}${error.message}` }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
  });
}

const { packageDigest } = await import(new URL('../../../packages/extension-host/src/index.ts', import.meta.url).href) as typeof import('../../../packages/extension-host/src/index.ts');
function unfixture(dir: string): void {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (lstatSync(path).isDirectory()) unfixture(path);
    else if (name.endsWith('.fixture')) renameSync(path, join(dir, name.slice(0, -'.fixture'.length)));
  }
}
function seal(dir: string, edit: (m: Line) => void): string {
  const path = join(dir, 'deepbuild.json');
  const manifest = JSON.parse(readFileSync(path, 'utf8')) as Line;
  edit(manifest);
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
  manifest.digest = packageDigest(dir);
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
  return dir;
}
export function kindPlugin(dir: string): string {
  cpSync(join(FIXTURES, 'kind'), dir, { recursive: true });
  unfixture(dir);
  return seal(dir, () => undefined);
}
export interface Stub { name: string; mode: Mode; triples?: string[] }
export const toolOf = (s: Stub): string => `${s.name}@1.0.0`;
export function stubPlugin(dir: string, s: Stub): string {
  cpSync(join(FIXTURES, 'stub'), dir, { recursive: true });
  unfixture(dir);
  mkdirSync(join(dir, 'tool'));
  writeFileSync(join(dir, 'tool', 'twin.mjs'), readFileSync(join(FIXTURES, 'tool', 'twin.mjs.fixture')));
  writeFileSync(join(dir, 'tool', 'mode.mjs'), `export const MODE = '${s.mode}';\n`);
  writeFileSync(join(dir, 'probe.json'), `${JSON.stringify({ tool: toolOf(s), triples: s.triples ?? BOTH })}\n`);
  return seal(dir, (m) => { m.id = `test/${s.name}`; m.job_tools = [{ kind: KIND, tool: toolOf(s) }]; });
}
export const SAME: Stub = { name: 'twin-same', mode: 'same' };
export const DIFFER: Stub = { name: 'twin-differ', mode: 'differ' };
export const ONE: Stub = { name: 'twin-one', mode: 'same' };
export const DRIFT: Stub = { name: 'twin-drift', mode: 'drift' };
export const toolBuild = (plugin: string): string => packageDigest(join(plugin, 'tool'));

interface Hub { pid: number; socket: string; root: string; child: ChildProcess }
async function startHub(home: string, env: Record<string, string>): Promise<Hub> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(home, env), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  if (child.pid) owned.add(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err = (err + d).slice(-8000)));
  const ready = await new Promise<Line | undefined>((resolve) => {
    const timer = setTimeout(() => resolve(undefined), 120_000);
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      if (out.includes('\n')) { clearTimeout(timer); resolve(parse(out.split('\n')[0]!)); }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(undefined); });
  });
  if (ready?.ready !== true) throw Error(`BLOCKED: the hub didn't start (deep hub run with DEEP_HUB_TEST_TRIPLE=${env.DEEP_HUB_TEST_TRIPLE}${env.DEEP_HUB_PLANT ? `, DEEP_HUB_PLANT=${env.DEEP_HUB_PLANT}` : ''}): ${out.slice(0, 500)} ${err.slice(-1500)}`);
  return { pid: child.pid!, socket: typeof ready.socket === 'string' ? ready.socket : join(home, '.deepbuild', 'hub.sock'), root: join(home, '.deepbuild'), child };
}

export async function control(w: World, method: string, params: Line, timeoutMs = 120_000): Promise<Line> {
  const token = readFileSync(join(w.hub.root, 'control.token'), 'utf8').trim();
  const start = execFileSync('ps', ['-o', 'lstart=', '-p', String(process.pid)], { env: { ...process.env, LC_ALL: 'C' }, encoding: 'utf8' }).trim();
  return new Promise((resolve, reject) => {
    const sock = net.connect(w.hub.socket);
    let buffer = '';
    let step = 0;
    const timer = setTimeout(() => { sock.destroy(); reject(Error(`BLOCKED: the hub gave no answer to ${method} within ${timeoutMs} ms`)); }, timeoutMs);
    sock.setEncoding('utf8');
    sock.on('error', (error) => { clearTimeout(timer); reject(error); });
    sock.on('data', (chunk: string) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const line = parse(buffer.slice(0, i)) ?? {};
        buffer = buffer.slice(i + 1);
        if (step === 0) { step = 1; sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token, peer: { pid: process.pid, start } })}\n`); }
        else if (step === 1) { step = 2; sock.write(`${JSON.stringify({ v: 1, id: 1, method, params })}\n`); }
        else if (line.id === 1) { clearTimeout(timer); sock.destroy(); resolve(line); }
      }
    });
  });
}
export async function must(w: World, method: string, params: Line): Promise<Line> {
  const reply = await control(w, method, params);
  if (reply.error) throw Error(`${reply.error.code === 'unknown_method' ? 'BLOCKED: ' : ''}${method} ${JSON.stringify(params)} was refused on the ${w.triple} hub: ${JSON.stringify(reply.error)}`);
  return reply.result as Line;
}
export async function events(w: World, after = 0): Promise<Line[]> {
  const all: Line[] = [];
  for (let from = after; ;) {
    const page = (await must(w, 'events.read', { after: from, limit: 1000 })).events as Line[];
    all.push(...page);
    if (page.length < 1000) return all;
    from = page[page.length - 1]!.log_pos;
  }
}
export async function lastPos(w: World): Promise<number> {
  const all = await events(w);
  return all.length ? Math.max(...all.map((e) => Number(e.log_pos))) : 0;
}
export async function stored(w: World, sha: string): Promise<Line | undefined> {
  const reply = await control(w, 'evidence.read', { sha });
  return reply.error ? undefined : (reply.result?.evidence as Line | undefined) ?? (reply.result as Line | undefined);
}

export interface Outcome { isError: boolean; value: Line; text: string }
class Mcp {
  private lines: string[] = [];
  private wakers = new Set<() => void>();
  private n = 0;
  constructor(readonly child: ChildProcess) {
    let buffer = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      buffer += d;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) { this.lines.push(buffer.slice(0, i)); buffer = buffer.slice(i + 1); }
      for (const w of [...this.wakers]) w();
    });
    child.stdin!.on('error', () => undefined);
  }
  request(method: string, params: Line, timeoutMs = 300_000): Promise<Line> {
    const id = ++this.n;
    this.child.stdin!.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.wakers.delete(check); reject(Error(`deep mcp gave no reply to ${method} in ${timeoutMs} ms`)); }, timeoutMs);
      const check = () => {
        const found = this.lines.map((l) => parse(l)).find((l) => l?.id === id);
        if (found) { clearTimeout(timer); this.wakers.delete(check); resolve(found); }
        else if (this.child.exitCode !== null) { clearTimeout(timer); this.wakers.delete(check); reject(Error(`deep mcp exited ${this.child.exitCode}`)); }
      };
      this.wakers.add(check);
      check();
    });
  }
  notify(method: string): void { this.child.stdin!.write(`${JSON.stringify({ jsonrpc: '2.0', method, params: {} })}\n`); }
}
async function startMcp(home: string, cwd: string): Promise<Mcp> {
  const child = spawn(NODE, [CLI, 'mcp'], { cwd, env: childEnv(home), stdio: ['pipe', 'pipe', 'ignore'] });
  if (child.pid) owned.add(child.pid);
  const mcp = new Mcp(child);
  const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-1910', version: '0' } });
  if (!init.result) throw Error(`BLOCKED: deep mcp refused initialize: ${JSON.stringify(init)}`);
  mcp.notify('notifications/initialized');
  return mcp;
}
export async function job(w: World, args: Line): Promise<Outcome> {
  const reply = await w.mcp.request('tools/call', { name: 'deep_job', arguments: args });
  if (reply.error) return { isError: true, value: reply.error as Line, text: JSON.stringify(reply.error) };
  const result = (reply.result ?? {}) as Line;
  const text = Array.isArray(result.content) ? String(result.content.find((c: Line) => c?.type === 'text')?.text ?? '') : '';
  const value = (result.structuredContent ?? parse(text) ?? {}) as Line;
  return { isError: result.isError === true, value, text: text || JSON.stringify(value) };
}
export async function toolsOf(w: World): Promise<Line[]> {
  const o = await job(w, { op: 'list' });
  if (o.isError || !Array.isArray(o.value.kinds)) throw Error(`deep_job {op: list} on the ${w.triple} hub gave no kinds: ${o.text.slice(0, 1500)}`);
  return ((o.value.kinds as Line[]).find((k) => k.kind === KIND)?.tools as Line[] | undefined) ?? [];
}
export interface Run { tool: string; text: string; outcome: Outcome; started: number }
export async function runJob(w: World, s: Stub, text: string): Promise<Run> {
  const path = join(w.project, `${s.name}-${text}.txt`);
  writeFileSync(path, text);
  const before = await lastPos(w);
  const outcome = await job(w, { op: 'run', kind: KIND, tool: toolOf(s), params: null, inputs: [{ name: 'text', path }] });
  await sleep(500);
  const started = (await events(w, before)).filter((e) => e.kind === 'process.starting').length;
  return { tool: toolOf(s), text, outcome, started };
}
export const done = (r: Run): boolean => !r.outcome.isError && r.outcome.value.status === 'done';
export const outputsOf = (r: Run): Record<string, string> => Object.fromEntries(Object.entries((r.outcome.value.outputs ?? {}) as Line).map(([n, o]) => [n, String((o as Line)?.sha256)]));
export const receiptOf = (r: Run): Line => (r.outcome.value.receipt ?? {}) as Line;
export const noticesOf = (v: Line): Line[] => (Array.isArray(v.notices) ? (v.notices as Line[]) : []);
export const brief = (r: Run): string => `${r.started} process${r.started === 1 ? '' : 'es'} started; reply ${r.outcome.text.slice(0, 700)}`;
export const seen = (r: Run): Line => ({ tool: r.tool, input: r.text, started: r.started, reply: r.outcome.value });
export const expected = (text: string, note: 0 | 1): Record<string, string> => ({ text: sha256(text.toUpperCase()), note: sha256(`note:${note}`) });

export interface World { tmp: string; home: string; hub: Hub; mcp: Mcp; project: string; confirm: string; triple: string }
export async function openWorld(triple: string, plant?: HubPlant): Promise<World> {
  const tmp = tempDir();
  const home = join(tmp, 'h');
  const project = join(tmp, 'proj');
  mkdirSync(home);
  mkdirSync(project);
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const hub = await startHub(home, { DEEP_HUB_TEST_CONFIRM: confirm, DEEP_HUB_TEST_TRIPLE: triple, ...(plant ? { DEEP_HUB_PLANT: plant } : {}) });
  const mcp = await startMcp(home, project);
  return { tmp, home, hub, mcp, project, confirm, triple };
}
export interface Pair { mac: World; linux: World }
export async function openPair(plant?: HubPlant): Promise<Pair> {
  const mac = await openWorld(MAC, plant);
  const linux = await openWorld(LINUX, plant);
  return { mac, linux };
}
export async function closePair(p: Pair): Promise<void> {
  const pids = [p.mac, p.linux].flatMap((w) => [w.mcp.child.pid, w.hub.pid]).filter((pid): pid is number => typeof pid === 'number');
  for (const pid of pids) try { process.kill(pid, 'SIGTERM'); } catch {}
  const deadline = Date.now() + 5000;
  while (pids.some(alive) && Date.now() < deadline) await sleep(50);
  for (const pid of pids) { if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch {} owned.delete(pid); }
}
export async function withPair<T>(plant: HubPlant | undefined, body: (p: Pair) => Promise<T>): Promise<T> {
  const p = await openPair(plant);
  try { return await body(p); } finally { await closePair(p); }
}
export const install = (w: World, folder: string): Promise<Ran> => run(['install', folder], w);
export async function mustInstall(w: World, folder: string): Promise<Ran> {
  const ran = await install(w, folder);
  const id = (JSON.parse(readFileSync(join(folder, 'deepbuild.json'), 'utf8')) as Line).id;
  if (ran.code !== 0) throw Error(`${/DEEP_TARGET_TRIPLE|exited 3\b/.test(said(ran)) ? 'BLOCKED: the tool got no DEEP_TARGET_TRIPLE in its environment (it exits 3 without one); ' : ''}deep install of ${String(id)} on the ${w.triple} hub didn't load it: ${shown(ran)}`);
  return ran;
}
export async function installKind(w: World): Promise<void> {
  await mustInstall(w, kindPlugin(join(w.tmp, `kind-${Date.now()}`)));
}
export async function installStub(w: World, s: Stub): Promise<string> {
  const dir = stubPlugin(join(w.tmp, `${s.name}-${Date.now()}`), s);
  await mustInstall(w, dir);
  return dir;
}

let exportCount = 0;
export async function exportJobs(w: World): Promise<{ folder: string; ran: Ran }> {
  const folder = join(w.tmp, `export-${++exportCount}`);
  const ran = await run(['job', 'export', folder], w);
  if (ran.code !== 0) throw Error(`BLOCKED: deep job export ${folder} on the ${w.triple} hub failed: ${shown(ran)}`);
  if (!existsSync(join(folder, 'jobs.json'))) throw Error(`BLOCKED: deep job export on the ${w.triple} hub wrote no jobs.json: ${shown(ran)}`);
  return { folder, ran };
}
export async function importJobs(w: World, folder: string): Promise<Ran> {
  const ran = await run(['job', 'import', folder], w);
  if (ran.code !== 0) throw Error(`BLOCKED: deep job import ${folder} on the ${w.triple} hub failed: ${shown(ran)}`);
  return ran;
}
export async function importByRpc(w: World, folder: string): Promise<Line> {
  return must(w, 'job.import', { folder });
}
export function exported(folder: string): Line {
  return JSON.parse(readFileSync(join(folder, 'jobs.json'), 'utf8')) as Line;
}
export function entriesUnder(tree: unknown, key: string): Line[] {
  const found: Line[] = [];
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) { v.forEach(walk); return; }
    if (typeof v !== 'object' || v === null) return;
    const o = v as Line;
    if (o.key === key) found.push(o);
    for (const [k, x] of Object.entries(o)) { if (k === key && typeof x === 'object' && x !== null) found.push({ key, ...(x as Line) }); walk(x); }
  };
  walk(tree);
  return found;
}

export const PROOF_DIR = join(tmpdir(), 'deep-1910-proof');
export function proof(name: string, value: unknown): void {
  mkdirSync(PROOF_DIR, { recursive: true });
  writeFileSync(join(PROOF_DIR, name), `${JSON.stringify(value, null, 2)}\n`);
}

async function exchangeRecords(p: Pair, log: Line): Promise<void> {
  const fromLinux = await exportJobs(p.linux);
  log.linuxRecords = { said: fromLinux.ran.stdout.trim(), jobs: exported(fromLinux.folder) };
  log.macTookRecords = (await importJobs(p.mac, fromLinux.folder)).stdout.trim();
  const fromMac = await exportJobs(p.mac);
  log.macRecords = { said: fromMac.ran.stdout.trim(), jobs: exported(fromMac.folder) };
  log.linuxTookRecords = (await importJobs(p.linux, fromMac.folder)).stdout.trim();
}
function sameBytesTool(listed: Line[], s: Stub): Line | undefined {
  return listed.find((t) => t.tool === toolOf(s));
}

export async function judgeReuse(p: Pair): Promise<{ failures: string[]; log: Line }> {
  const failures: string[] = [];
  const log: Line = {};
  for (const w of [p.mac, p.linux]) {
    await installKind(w);
    for (const s of [SAME, DRIFT, DIFFER]) await installStub(w, s);
  }
  await exchangeRecords(p, log);

  const first = await runJob(p.mac, SAME, 'abc');
  log.macSame = seen(first);
  if (!done(first) || first.started !== 1 || receiptOf(first).cache !== 'miss') return { failures: [`reuse: twin-same on "abc" on the ${MAC} hub isn't a miss that starts one process: ${brief(first)}`], log };
  const bytes = outputsOf(first);
  if (show(bytes) !== show(expected('abc', 0))) failures.push(`reuse: twin-same's outputs on ${MAC} by hash are ${show(bytes)}, not ${show(expected('abc', 0))}`);
  const e1 = await exportJobs(p.mac);
  log.export1 = { said: e1.ran.stdout.trim(), jobs: exported(e1.folder) };
  for (const sha of Object.values(bytes)) if (!existsSync(join(e1.folder, 'files', sha))) failures.push(`reuse: deep job export wrote no files/${sha}, an output of twin-same's verified run`);
  const shipped = entriesUnder(log.export1.jobs, String(receiptOf(first).key));
  if (!shipped.some((x) => x.triple === MAC && x.build === receiptOf(first).build)) failures.push(`reuse: deep job export must hold twin-same's output under ${show(receiptOf(first).key)} with the triple ${MAC} and build ${show(receiptOf(first).build)} it ran on; it holds ${show(shipped)}`);
  const took = await importJobs(p.linux, e1.folder);
  log.import1 = took.stdout.trim();
  if (took.stdout.trim().split('\n').length !== 1) failures.push(`reuse: deep job import with nothing differing must say one line, it said ${JSON.stringify(took.stdout)}`);
  const again = await runJob(p.linux, SAME, 'abc');
  log.linuxSame = seen(again);
  const rec = receiptOf(again);
  if (!done(again)) failures.push(`reuse: twin-same's rerun on "abc" on the ${LINUX} hub isn't done: ${brief(again)}`);
  else {
    if (rec.cache !== 'hit' || again.started !== 0) failures.push(`reuse: twin-same's rerun on the ${LINUX} hub must read the ${MAC} hub's bytes by hash, a cache hit starting no process; it read cache ${show(rec.cache)}, ${again.started} processes started, key ${show(rec.key)} (the ${MAC} run's ${show(receiptOf(first).key)}); the key must leave the triple out`);
    if (show(outputsOf(again)) !== show(bytes)) failures.push(`reuse: twin-same's rerun on ${LINUX} gave the outputs ${show(outputsOf(again))}, not the ${MAC} hub's ${show(bytes)}`);
    if (rec.triple !== LINUX) failures.push(`reuse: the ${LINUX} hub's receipt names the triple ${show(rec.triple)}, not ${LINUX}`);
    if (rec.same_bytes !== true) failures.push(`reuse: the ${LINUX} hub's receipt for twin-same reads same_bytes ${show(rec.same_bytes)}, not true`);
    if (again.outcome.value.notices !== undefined) failures.push(`reuse: a hit with equal bytes raises nothing, and its reply carries notices ${show(again.outcome.value.notices)}`);
  }
  for (const [name, sha] of Object.entries(bytes)) if (!(await stored(p.linux, sha))) failures.push(`reuse: the ${LINUX} hub's evidence store holds no ${sha}, twin-same's ${name} it imported`);

  const linuxDrift = await runJob(p.linux, DRIFT, 'drift');
  log.linuxDrift = seen(linuxDrift);
  const macDrift = await runJob(p.mac, DRIFT, 'drift');
  log.macDrift = seen(macDrift);
  const macDiffer = await runJob(p.mac, DIFFER, 'abc');
  log.macDiffer = seen(macDiffer);
  if (!done(linuxDrift) || !done(macDrift) || !done(macDiffer)) return { failures: [...failures, `differs on import: the first runs of twin-drift and twin-differ aren't done: ${brief(linuxDrift)} | ${brief(macDrift)} | ${brief(macDiffer)}`], log };
  const driftKey = String(receiptOf(linuxDrift).key);
  const heldDrift = outputsOf(linuxDrift);
  const rerunDrift = outputsOf(macDrift);
  if (show(heldDrift) !== show(expected('drift', 1)) || show(rerunDrift) !== show(expected('drift', 0))) failures.push(`differs on import: twin-drift's note must differ by one byte between ${LINUX} (${show(heldDrift)}) and ${MAC} (${show(rerunDrift)})`);
  if (receiptOf(macDrift).key !== driftKey) failures.push(`differs on import: qualified twin-drift must have one key on both triples; ${LINUX} keyed ${show(driftKey)}, ${MAC} ${show(receiptOf(macDrift).key)}`);
  const e2 = await exportJobs(p.mac);
  log.export2 = { said: e2.ran.stdout.trim(), jobs: exported(e2.folder) };
  const imported = await importByRpc(p.linux, e2.folder);
  log.import2 = imported;
  const notices = noticesOf(imported).filter((n) => n.code === 'bytes_differ');
  const drifted = notices.filter((n) => n.tool === toolOf(DRIFT));
  if (drifted.length !== 1) failures.push(`differs on import: job.import of an output under a key the ${LINUX} hub holds with other bytes must raise one bytes_differ notice for ${toolOf(DRIFT)}; it raised ${show(imported.notices)}`);
  else {
    const n = drifted[0]!;
    if (n.kind !== KIND || n.key !== driftKey) failures.push(`differs on import: the notice names kind ${show(n.kind)} and key ${show(n.key)}, not ${KIND} and ${driftKey}`);
    if (n.held?.triple !== LINUX || show(n.held?.outputs) !== show(heldDrift)) failures.push(`differs on import: the notice's held must be the ${LINUX} output the cache keeps, ${show({ triple: LINUX, outputs: heldDrift })}; it is ${show(n.held)}`);
    if (n.rerun?.triple !== MAC || show(n.rerun?.outputs) !== show(rerunDrift)) failures.push(`differs on import: the notice's rerun must be the ${MAC} output not swapped in, ${show({ triple: MAC, outputs: rerunDrift })}; it is ${show(n.rerun)}`);
    if (typeof n.held?.build !== 'string' || n.held?.build !== n.rerun?.build) failures.push(`differs on import: the notice names builds ${show(n.held?.build)} and ${show(n.rerun?.build)}, not twin-drift's one build twice`);
  }
  if (notices.length !== drifted.length) failures.push(`differs on import: only twin-drift's output differs, and the import raised ${show(notices)}`);
  const driftAgain = await runJob(p.linux, DRIFT, 'drift');
  log.linuxDriftAgain = seen(driftAgain);
  if (!done(driftAgain) || receiptOf(driftAgain).cache !== 'hit' || driftAgain.started !== 0 || show(outputsOf(driftAgain)) !== show(heldDrift)) failures.push(`differs on import: after the import the ${LINUX} hub's twin-drift on "drift" must still be a hit on its own held bytes ${show(heldDrift)}, never swapped for ${show(rerunDrift)}: ${brief(driftAgain)}`);

  const linuxDiffer = await runJob(p.linux, DIFFER, 'abc');
  log.linuxDiffer = seen(linuxDiffer);
  const differKey = String(receiptOf(linuxDiffer).key);
  if (!done(linuxDiffer) || receiptOf(linuxDiffer).cache !== 'miss' || linuxDiffer.started !== 1) failures.push(`differs in a run: unqualified twin-differ on "abc" on the ${LINUX} hub must miss and run once: ${brief(linuxDiffer)}`);
  else {
    const n = noticesOf(linuxDiffer.outcome.value).filter((x) => x.code === 'bytes_differ' && x.tool === toolOf(DIFFER));
    if (n.length !== 1) failures.push(`differs in a run: the ${LINUX} run of twin-differ wrote other bytes than the ${MAC} output its cache holds for the same kind, tool, params and inputs, and its reply must carry one bytes_differ notice; it carries ${show(linuxDiffer.outcome.value.notices)}`);
    else {
      const x = n[0]!;
      if (x.key !== differKey) failures.push(`differs in a run: the notice's key is ${show(x.key)}, not the run's own ${differKey}`);
      if (x.held?.triple !== MAC || show(x.held?.outputs) !== show(outputsOf(macDiffer))) failures.push(`differs in a run: the notice's held must be the ${MAC} output, ${show({ triple: MAC, outputs: outputsOf(macDiffer) })}; it is ${show(x.held)}`);
      if (x.rerun?.triple !== LINUX || show(x.rerun?.outputs) !== show(outputsOf(linuxDiffer))) failures.push(`differs in a run: the notice's rerun must be the ${LINUX} run's, ${show({ triple: LINUX, outputs: outputsOf(linuxDiffer) })}; it is ${show(x.rerun)}`);
    }
  }
  const e3 = await exportJobs(p.linux);
  const after = exported(e3.folder);
  log.export3 = { said: e3.ran.stdout.trim(), jobs: after };
  const keep = (key: string, mine: Record<string, string>, other: Record<string, string>, label: string, what: string): void => {
    const text = show(entriesUnder(after, key), 100_000);
    if (!Object.values(mine).every((sha) => text.includes(sha)) || Object.values(other).some((sha) => !Object.values(mine).includes(sha) && text.includes(sha))) failures.push(`${label}: the ${LINUX} hub's export must hold ${what} under ${key} as ${show(mine)}, never ${show(other)}; it holds ${text.slice(0, 600)}`);
  };
  keep(driftKey, heldDrift, rerunDrift, 'differs on import', 'its own twin-drift output');
  keep(String(receiptOf(macDiffer).key), outputsOf(macDiffer), outputsOf(linuxDiffer), 'differs in a run', `the ${MAC} twin-differ output`);
  if (done(linuxDiffer)) keep(differKey, outputsOf(linuxDiffer), outputsOf(macDiffer), 'differs in a run', 'its own twin-differ output');
  return { failures, log };
}

export async function judgeQualified(p: Pair): Promise<{ failures: string[]; log: Line }> {
  const failures: string[] = [];
  const log: Line = {};
  for (const w of [p.mac, p.linux]) {
    await installKind(w);
    for (const s of [SAME, DIFFER]) await installStub(w, s);
  }
  const records = await exportJobs(p.linux);
  log.linuxRecords = { said: records.ran.stdout.trim(), jobs: exported(records.folder) };
  log.macTookRecords = (await importJobs(p.mac, records.folder)).stdout.trim();
  const plugin = await installStub(p.mac, ONE);
  const builds: Line = { [SAME.name]: undefined, [DIFFER.name]: undefined, [ONE.name]: toolBuild(plugin) };
  const mac: Record<string, Run> = {};
  for (const s of [SAME, DIFFER, ONE]) {
    mac[s.name] = await runJob(p.mac, s, 'abc');
    if (!done(mac[s.name]!) || receiptOf(mac[s.name]!).cache !== 'miss') return { failures: [`${s.name}: its first run on "abc" on the ${MAC} hub isn't a done miss: ${brief(mac[s.name]!)}`], log };
  }
  log.mac = Object.fromEntries(Object.entries(mac).map(([n, r]) => [n, seen(r)]));
  const claims = (r: Run, want: boolean, label: string): void => {
    if (receiptOf(r).same_bytes !== want) failures.push(`${label}: its receipt on the ${String(receiptOf(r).triple ?? '?')} hub reads same_bytes ${show(receiptOf(r).same_bytes)}, not ${want}`);
  };
  claims(mac[SAME.name]!, true, `${SAME.name}`);
  claims(mac[DIFFER.name]!, false, `${DIFFER.name}`);
  claims(mac[ONE.name]!, false, `${ONE.name}`);
  for (const s of [SAME, DIFFER, ONE]) if (receiptOf(mac[s.name]!).triple !== MAC) failures.push(`${s.name}: the ${MAC} hub's receipt names the triple ${show(receiptOf(mac[s.name]!).triple)}`);
  const shipped = await exportJobs(p.mac);
  log.macExport = { said: shipped.ran.stdout.trim(), jobs: exported(shipped.folder) };

  await installStub(p.linux, ONE);
  const listedOne = sameBytesTool(await toolsOf(p.linux), ONE);
  log.linuxListsOne = listedOne;
  if (listedOne?.same_bytes !== false || show(listedOne?.triples) !== show([LINUX])) failures.push(`${ONE.name}: covered by one triple's run alone, deep_job's list on the ${LINUX} hub must read same_bytes false and triples ["${LINUX}"]; it reads ${show(listedOne)}`);
  const one = await runJob(p.linux, ONE, 'abc');
  log.linuxOne = seen(one);
  if (!done(one)) failures.push(`${ONE.name}: its run on the ${LINUX} hub isn't done: ${brief(one)}`);
  else {
    if (receiptOf(one).cache !== 'miss' || one.started !== 1) failures.push(`${ONE.name}: its rerun on the other triple must miss the cache and run once: ${brief(one)}`);
    if (receiptOf(one).key === receiptOf(mac[ONE.name]!).key) failures.push(`${ONE.name}: its key on ${LINUX} equals its key on ${MAC} (${show(receiptOf(one).key)}); unqualified, its key must keep the target triple and the tool's build`);
    if (receiptOf(one).build !== builds[ONE.name]) failures.push(`${ONE.name}: its receipt names the build ${show(receiptOf(one).build)}, not its files' ${builds[ONE.name]}`);
    claims(one, false, ONE.name);
  }

  log.linuxImport = (await importJobs(p.linux, shipped.folder)).stdout.trim();
  const listed = await toolsOf(p.linux);
  log.linuxLists = listed;
  const same = sameBytesTool(listed, SAME);
  if (same?.same_bytes !== true || show(same?.triples) !== show(BOTH)) failures.push(`${SAME.name}: with both triples' records equal, deep_job's list on ${LINUX} must read same_bytes true and triples ${show(BOTH)}; it reads ${show(same)}`);
  const differ = sameBytesTool(listed, DIFFER);
  if (differ?.same_bytes !== false || show(differ?.triples) !== show(BOTH)) failures.push(`${DIFFER.name}: with records differing by one byte, deep_job's list on ${LINUX} must read same_bytes false and triples ${show(BOTH)}; it reads ${show(differ)}`);

  const sameAgain = await runJob(p.linux, SAME, 'abc');
  log.linuxSame = seen(sameAgain);
  if (!done(sameAgain)) failures.push(`${SAME.name}: its rerun on ${LINUX} isn't done: ${brief(sameAgain)}`);
  else {
    if (receiptOf(sameAgain).key !== receiptOf(mac[SAME.name]!).key) failures.push(`${SAME.name}: qualified on both triples, its key must leave the triple out, so be one on both hubs; ${MAC} keyed ${show(receiptOf(mac[SAME.name]!).key)}, ${LINUX} ${show(receiptOf(sameAgain).key)}`);
    if (receiptOf(sameAgain).cache !== 'hit' || sameAgain.started !== 0) failures.push(`${SAME.name}: its rerun on the other triple must be a cache hit starting no process: ${brief(sameAgain)}`);
    if (show(outputsOf(sameAgain)) !== show(outputsOf(mac[SAME.name]!))) failures.push(`${SAME.name}: its rerun's outputs ${show(outputsOf(sameAgain))} aren't the ${MAC} hub's ${show(outputsOf(mac[SAME.name]!))}`);
    claims(sameAgain, true, SAME.name);
  }
  const differAgain = await runJob(p.linux, DIFFER, 'abc');
  log.linuxDiffer = seen(differAgain);
  if (!done(differAgain)) failures.push(`${DIFFER.name}: its rerun on ${LINUX} isn't done: ${brief(differAgain)}`);
  else {
    if (receiptOf(differAgain).key === receiptOf(mac[DIFFER.name]!).key) failures.push(`${DIFFER.name}: its key on ${LINUX} equals its key on ${MAC} (${show(receiptOf(differAgain).key)}); unqualified, its key must keep the target triple and the tool's build`);
    if (receiptOf(differAgain).cache !== 'miss' || differAgain.started !== 1) failures.push(`${DIFFER.name}: its rerun on the other triple must miss the cache and run once, never serve the ${MAC} bytes: ${brief(differAgain)}`);
    if (show(outputsOf(differAgain)) !== show(expected('abc', 1))) failures.push(`${DIFFER.name}: its ${LINUX} outputs are ${show(outputsOf(differAgain))}, not its own ${show(expected('abc', 1))}`);
    claims(differAgain, false, DIFFER.name);
  }
  return { failures, log };
}
