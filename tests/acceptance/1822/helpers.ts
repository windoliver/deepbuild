import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, expect } from 'vitest';
import { isObject, putEvidence, rowOf, run as runShow, scenarioOf, sha256, verdict, type JsonObject, type JsonValue, type Row } from '../1938/helpers.ts';
import { FPS, SPAN_S, type Clip } from './rig.ts';

export { isObject, sha256 };
type Line = { [key: string]: any };

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const NODE = process.execPath;
export const PLUGIN = join(REPO, 'packages', 'jobs', 'asset-tools');
const PROFILE_PATH = join('mesh', 'humanoid.json');
export const TIMEOUT = 3_600_000;
export const AC = {
  1: 'AC1 #1822.5c293d78',
  2: 'AC2 #1822.bec3b018',
  3: 'AC3 #1822.d695b267',
} as const;
export const LIMITS = 'animation.limits';
export const REQUIRED_CHECK = 'bone_map.required';
const BONE_MAP_PARAMS = { profiles: ['humanoid'], require: [] as string[] };

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const show = (v: unknown, most = 900): string => (JSON.stringify(v) ?? 'undefined').slice(0, most);
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const first = (text: string): string => text.split('\n')[0] ?? '';
const parse = (text: string): Line | undefined => { try { const v: unknown = JSON.parse(text); return isObject(v as JsonValue) ? (v as Line) : undefined; } catch { return undefined; } };

export function none(failures: readonly string[], what: string): void {
  expect(failures, `${what}:\n  ${failures.join('\n  ')}`).toEqual([]);
}
export function failsNaming(failures: readonly string[], names: readonly string[], what: string): void {
  expect(failures.length, `${what} passes this suite's judge, which finds nothing wrong`).toBeGreaterThan(0);
  for (const name of names) expect(failures.some((f) => f.includes(name)), `${what}: a failure names ${name}; the failures were:\n  ${failures.join('\n  ')}`).toBe(true);
}

interface Range { swing: [number, number]; twist: [number, number] }
export interface Profile { key: string; limits: Record<string, Range> }
export function readProfile(root = PLUGIN): Profile {
  const file = join(root, PROFILE_PATH);
  expect(existsSync(file), `the humanoid profile ships as data at packages/jobs/asset-tools/${PROFILE_PATH}`).toBe(true);
  const bytes = readFileSync(file);
  const limits = (JSON.parse(bytes.toString('utf8')) as Line).limits as Line | undefined;
  expect(Array.isArray(limits?.lower_arm_l?.swing), `the profile holds limits.lower_arm_l.swing: ${show(limits, 400)}`).toBe(true);
  return { key: sha256(bytes), limits: limits as Record<string, Range> };
}

const made: string[] = [];
function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1822-'));
  made.push(dir);
  return dir;
}
const owned = new Set<number>();
function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
}
afterAll(async () => {
  for (const pid of owned) try { process.kill(pid, 'SIGTERM'); } catch { }
  const deadline = Date.now() + 5000;
  while ([...owned].some(alive) && Date.now() < deadline) await sleep(50);
  for (const pid of owned) if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch { }
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 60_000);

const targetDir = (): string => process.env.CARGO_TARGET_DIR ?? join(REPO, 'target');
function built(name: string): string {
  const path = join(targetDir(), 'debug', name);
  if (!existsSync(path)) expect.fail(`BLOCKED: ${path} is missing; build it with \`CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 sh scripts/lease cargo build --locked -p ${name}\` (README: Run them); this is not a pass`);
  return path;
}

interface Registered { jobs: Map<string, Line>; tools: Map<string, Line> }
let registering: Promise<Registered> | undefined;
function registered(): Promise<Registered> {
  registering ??= (async () => {
    const jobs = new Map<string, Line>();
    const tools = new Map<string, Line>();
    const deep = new Proxy({}, {
      get: (_target, name) => {
        if (name === 'then') return undefined;
        if (name === 'registerJob') return async (kind: unknown, d: unknown) => { jobs.set(String(kind), d as Line); };
        if (name === 'registerJobTool') return async (kind: unknown, d: unknown) => { if (!tools.has(String(kind))) tools.set(String(kind), d as Line); };
        return async () => undefined;
      },
    });
    const plugin = await import(pathToFileURL(join(PLUGIN, 'index.ts')).href) as { default: (deep: unknown) => Promise<void> };
    await plugin.default(deep);
    return { jobs, tools };
  })();
  return registering;
}

async function toolRun(root: string, kind: string, params: JsonValue, inputs: Record<string, string | string[]>): Promise<Record<string, Buffer>> {
  const tool = (await registered()).tools.get(kind);
  expect(isObject(tool?.run) && typeof tool.run.dir === 'string', `packages/jobs/asset-tools registers a tool of ${kind} that runs as its own files: ${show(tool, 300)}`).toBe(true);
  const dir = realpathSync(join(root, String(tool!.run.dir)));
  const out = tempDir();
  const r = spawnSync(NODE, [join(dir, String(tool!.run.entry))], { cwd: dir, input: JSON.stringify({ params, inputs, out }), encoding: 'utf8', env: { PATH: '/usr/bin:/bin', HOME: dir }, maxBuffer: 512 * 1024 * 1024, timeout: 600_000 });
  const answer = parse((r.stdout ?? '').trim());
  expect(r.status === 0 && isObject(answer?.outputs), `${tool!.tool} on its own files answers {outputs}: exit ${String(r.status)}, ${(r.stdout ?? '').slice(0, 600)} ${(r.stderr ?? '').slice(-1500)}`).toBe(true);
  return Object.fromEntries(Object.entries(answer!.outputs as Record<string, string>).map(([n, b]) => [n, Buffer.from(b, 'base64')]));
}

export async function boneMapByTool(glb: Buffer): Promise<Buffer> {
  const out = await toolRun(PLUGIN, 'bone_map', BONE_MAP_PARAMS, { mesh: glb.toString('base64') });
  expect(out.bone_map, 'the bone_map tool writes bone_map').toBeDefined();
  return out.bone_map!;
}

const DOC = '01JB1822D00000000000000001';
const CLAIM = 'claim:01JB1822C00000000000000001';
const reqId = (n: number): string => `req:01JB1822Q${String(n).padStart(17, '0')}`;
const LAYER = { id: 'alpha-main', writer: 'agent:thread-alpha' };
const ASSET = 'rig';
const LICENSE = { id: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/legalcode', shareable: true, credit: 'Made by this suite' };

interface Placed { item: string; clip: Clip; from: string }

export function judgeLimits(evidence: string, sha: string, placed: Placed[], planted?: string): { rows: Map<string, Row> } {
  const items: JsonObject = { cam: { kind: 'camera@1', params: { projection: 'perspective', position: [3, 1.5, 4], target: [0, 1, 0], fov: 40, near: 0.05, far: 100 } } };
  const clips: JsonObject = {};
  const placements: JsonObject = {};
  placed.forEach((p, i) => {
    items[p.item] = { kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, at: { pos: [2 * i, 0, 0] } };
    clips[p.clip] = { from_asset: { asset: ASSET, animation: p.clip } };
    placements[`${p.item}-${p.clip}`] = { clip: p.clip, slots: { item: p.item }, start: '0s', order: 'a0' };
  });
  let n = 0;
  const ordered = Object.fromEntries(Object.entries(items).map(([id, item]) => [id, { id, name: id, order: `a${String(n++).padStart(3, '0')}`, layer: LAYER.id, ...(item as JsonObject) }]));
  const doc: JsonObject = {
    format: 1, profile: 'scene', title: 'Humanoid walks', description: 'Humanoid walks: a #1822 acceptance fixture.', size: [320, 240], camera: 'cam',
    transport: { span: `${SPAN_S}s`, frame_rate: [FPS, 1] }, requires: { modules: { scene3d: '^1' } },
    layers: { [LAYER.id]: { writer: LAYER.writer, title: 'Main', order: 'a0' } },
    assets: { [ASSET]: { sha256: sha, kind: 'mesh', license: LICENSE } },
    clips, placements, items: ordered,
  };
  const reqs = new Map(placed.map((p, i) => [p.item, reqId(i + 1)]));
  const requirements = placed.map((p) => ({ id: reqs.get(p.item)!, check: { kind: LIMITS, item: p.item, from: p.from } }));
  const claims = { [CLAIM]: { session: 'sess-alpha', deliverables: [DOC], requirements } };
  const [v] = runShow(built('deep-show'), scenarioOf(evidence, { [DOC]: doc }, claims, [verdict(CLAIM)], planted ? { planted } : {}));
  const rows = new Map(placed.map((p) => [p.item, rowOf(v!, reqs.get(p.item)!, `${LIMITS} on ${p.item} (${p.clip})`)]));
  return { rows };
}

function deepFind(v: JsonValue | undefined, hit: (o: JsonObject) => boolean): JsonObject | null {
  if (Array.isArray(v)) { for (const x of v) { const f = deepFind(x, hit); if (f) return f; } return null; }
  if (!isObject(v)) return null;
  if (hit(v)) return v;
  for (const x of Object.values(v)) { const f = deepFind(x, hit); if (f) return f; }
  return null;
}
export const limitsIssues = (row: Row): JsonObject[] => row.issues.filter((i) => i.code === LIMITS && i.severity === 'error').map((i) => (isObject(i.raw['actual']) ? i.raw['actual'] : {}));
export const readingOf = (row: Row, item: string): JsonObject | null => deepFind(row.raw, (o) => o['item'] === item && isObject(o['profile']));
export const near = (a: JsonValue | undefined, b: number, tolerance: number): boolean => typeof a === 'number' && Math.abs(a - b) <= tolerance;

function childEnv(home: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|GH_|GITHUB_|AI_AGENT|GIT_)/.test(key) || key === 'NODE_OPTIONS' || key === 'NODE_EXTRA_CA_CERTS') continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), PATH: `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`, LC_ALL: 'C', ...extra };
}
interface Ran { code: number | null; stdout: string; stderr: string }
const shownRun = (r: Ran) => `exit ${r.code}, stdout ${JSON.stringify(r.stdout.slice(-1500))}, stderr ${JSON.stringify(r.stderr.slice(-1500))}`;

function runProgram(cmd: string, args: readonly string[], o: { cwd: string; env: NodeJS.ProcessEnv; timeoutMs: number }): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd: o.cwd, env: o.env, stdio: ['ignore', 'pipe', 'pipe'] });
    if (child.pid) owned.add(child.pid);
    let stdout = '';
    let stderr = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr!.setEncoding('utf8').on('data', (d: string) => (stderr = (stderr + d).slice(-200_000)));
    const timer = setTimeout(() => child.kill('SIGKILL'), o.timeoutMs);
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: null, stdout, stderr: `${stderr}${error.message}` }); });
    child.on('close', (code) => { clearTimeout(timer); if (child.pid) owned.delete(child.pid); resolve({ code, stdout, stderr }); });
  });
}

interface HubProcess { pid: number; socket: string; root: string; child: ChildProcess }
async function startHub(home: string, env: Record<string, string>): Promise<HubProcess> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(home, env), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  if (child.pid) owned.add(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err = (err + d).slice(-8000)));
  const ready = await new Promise<Line | undefined>((resolve) => {
    const timer = setTimeout(() => resolve(undefined), 300_000);
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      if (out.includes('\n')) { clearTimeout(timer); resolve(parse(out.split('\n')[0]!)); }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(undefined); });
  });
  if (ready?.ready !== true) {
    try { if (child.pid) process.kill(child.pid, 'SIGKILL'); } catch { }
    throw Error(`the hub didn't start (deep hub run${env.DEEP_HUB_PLANT ? ` with DEEP_HUB_PLANT=${env.DEEP_HUB_PLANT}` : ''}): ${out.slice(0, 500)} ${err.slice(-1500)}`);
  }
  return { pid: child.pid!, socket: typeof ready.socket === 'string' ? ready.socket : join(home, '.deepbuild', 'hub.sock'), root: join(home, '.deepbuild'), child };
}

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
  request(method: string, params: Line, timeoutMs = TIMEOUT): Promise<Line> {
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
  const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-1822', version: '0' } }, 300_000);
  if (!init.result) throw Error(`deep mcp refused initialize: ${show(init)}`);
  mcp.notify('notifications/initialized');
  return mcp;
}

export interface World { tmp: string; home: string; project: string; evidence: string; mcp: Mcp }

export async function openWorld(plant?: string): Promise<World> {
  if (!existsSync(CLI)) expect.fail(`BLOCKED: ${CLI} is missing; build it with \`npm run build --workspaces --if-present\` first; this is not a pass`);
  for (const bin of ['deep-hook', 'deep-show', 'deep-evidence']) built(bin);
  const tmp = tempDir();
  const home = join(tmp, 'home');
  const project = join(tmp, 'proj');
  mkdirSync(home);
  mkdirSync(project);
  writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
  await startHub(home, { DEEP_HUB_TEST_CONFIRM: join(tmp, 'confirm'), ...(plant ? { DEEP_HUB_PLANT: plant } : {}) });
  const mcp = await startMcp(home, project);
  return { tmp, home, project, evidence: join(home, '.deepbuild', 'evidence'), mcp };
}

export async function install(w: World, folder: string): Promise<string> {
  const ran = await runProgram(NODE, [CLI, 'install', folder], { cwd: w.project, env: childEnv(w.home), timeoutMs: 1_800_000 });
  return ran.code === 0 ? '' : `deep install ${folder} exits ${String(ran.code)}: ${shownRun(ran)}`;
}

interface Outcome { isError: boolean; value: Line; text: string }
async function call(w: World, name: string, args: Line): Promise<Outcome> {
  let reply: Line;
  try { reply = await w.mcp.request('tools/call', { name, arguments: args }); } catch (e) { return { isError: true, value: {}, text: `${name} gave no reply: ${first(message(e))}` }; }
  if (reply.error) return { isError: true, value: reply.error as Line, text: JSON.stringify(reply.error) };
  const result = (reply.result ?? {}) as Line;
  const text = Array.isArray(result.content) ? String(result.content.find((c: Line) => c?.type === 'text')?.text ?? '') : '';
  const value = (result.structuredContent ?? parse(text) ?? {}) as Line;
  return { isError: result.isError === true, value, text: text || JSON.stringify(value) };
}

export async function boneMapTool(w: World): Promise<string> {
  const listed = await call(w, 'deep_job', { op: 'list' });
  const kind = (Array.isArray(listed.value.kinds) ? (listed.value.kinds as Line[]) : []).find((k) => k.kind === 'bone_map');
  const tool = Array.isArray(kind?.tools) ? String(kind.tools[0]?.tool ?? '') : '';
  expect(tool, `deep_job lists the kind bone_map with a tool: ${listed.text.slice(0, 600)}`).not.toBe('');
  return tool;
}

export interface Job { status: string; check: string; reason: string; outputs: Record<string, string>; key: string; cache: string; text: string }
export async function boneMapJob(w: World, tool: string, glbPath: string): Promise<Job> {
  const o = await call(w, 'deep_job', { op: 'run', kind: 'bone_map', tool, params: JSON.stringify(BONE_MAP_PARAMS), inputs: [{ name: 'mesh', sha256: null, path: glbPath }] });
  const outputs = isObject(o.value.outputs) ? Object.fromEntries(Object.entries(o.value.outputs as Line).map(([n, v]) => [n, isObject(v) ? String(v.sha256 ?? '') : ''])) : {};
  const receipt = isObject(o.value.receipt) ? (o.value.receipt as Line) : {};
  return { status: String(o.value.status ?? (o.isError ? 'error' : '')), check: String(o.value.check ?? ''), reason: String(o.value.reason ?? ''), outputs, key: String(receipt.key ?? ''), cache: String(receipt.cache ?? ''), text: o.text.slice(0, 1500) };
}

export function stored(w: World, sha: string): Buffer | null {
  if (!/^[0-9a-f]{64}$/.test(sha)) return null;
  const path = join(w.evidence, sha.slice(0, 2), sha.slice(2));
  return existsSync(path) ? readFileSync(path) : null;
}

export async function listedData(w: World, kind: string, name: string): Promise<Line | null> {
  let cursor: string | null = null;
  for (let page = 0; page < 20; page++) {
    const o = await call(w, 'deep_kinds', { op: 'list', registry: 'job.kind@1', cursor });
    const fill = deepFind(o.value as JsonValue, (x) => x['name'] === kind && isObject(x['data']));
    if (fill) return isObject((fill['data'] as JsonObject)[name]) ? ((fill['data'] as JsonObject)[name] as Line) : null;
    cursor = typeof o.value.next === 'string' ? o.value.next : null;
    if (!cursor) return null;
  }
  return null;
}

export async function reprofiled(root: string, bone: string, swing: [number, number]): Promise<string> {
  const copy = join(root, 'asset-tools');
  cpSync(PLUGIN, copy, { recursive: true });
  const file = join(copy, PROFILE_PATH);
  const profile = JSON.parse(readFileSync(file, 'utf8')) as Line;
  profile.limits[bone].swing = swing;
  writeFileSync(file, `${JSON.stringify(profile, null, 2)}\n`);
  await requalify(copy);
  const { packageDigest } = await import(new URL('../../../packages/extension-host/src/index.ts', import.meta.url).href) as { packageDigest: (dir: string) => string };
  const manifest = JSON.parse(readFileSync(join(copy, 'deepbuild.json'), 'utf8')) as Line;
  manifest.digest = packageDigest(copy);
  writeFileSync(join(copy, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return copy;
}

async function requalify(copy: string): Promise<void> {
  const { jobs } = await registered();
  const host = await import(new URL('../../../packages/extension-host/src/index.ts', import.meta.url).href) as {
    paramsOf: (schema: unknown, value: unknown) => JsonValue; fixtureInputs: (inputs: unknown, given: unknown) => unknown; encodedInputs: (bytes: unknown) => Record<string, string | string[]>;
  };
  const dir = join(copy, 'fixtures');
  const before = new Map(readdirSync(dir).filter((f) => statSync(join(dir, f)).isFile()).map((f) => [f, readFileSync(join(dir, f))]));
  const fresh = new Map<string, string>();
  const rewrite = (old: string, now: string): void => {
    for (const [f, b] of before) if (b.toString('utf8') === old) writeFileSync(join(dir, f), now);
    fresh.set(old, now);
  };
  const boneMap = jobs.get('bone_map')!;
  const mapParams = host.paramsOf(boneMap.schema.params, boneMap.qualification.fixtures[0].params);
  for (const [f, b] of before) {
    const glb = f.replace(/\.bone_map\.json$/, '.glb');
    if (glb === f || !before.has(glb)) continue;
    const out = await toolRun(copy, 'bone_map', mapParams, { mesh: before.get(glb)!.toString('base64') });
    rewrite(b.toString('utf8'), out.bone_map!.toString('utf8'));
  }
  for (const kind of ['bone_map', 'retarget']) {
    const k = jobs.get(kind)!;
    for (const f of k.qualification.fixtures as Line[]) {
      const given = Object.fromEntries(Object.entries(f.inputs as Line).map(([n, v]) => [n, typeof v === 'string' ? fresh.get(v) ?? v : v]));
      const out = await toolRun(copy, kind, host.paramsOf(k.schema.params, f.params), host.encodedInputs(host.fixtureInputs(k.schema.inputs, given)));
      for (const [name, want] of Object.entries(f.expect as Line)) if (typeof want === 'string' && out[name]) rewrite(want, out[name]!.toString('utf8'));
    }
  }
}

export function evidenceWith(...files: Buffer[]): string {
  const dir = tempDir();
  for (const f of files) putEvidence(dir, f);
  return dir;
}
