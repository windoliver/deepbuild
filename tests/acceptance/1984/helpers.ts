import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import net from 'node:net';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, expect } from 'vitest';
import { openEvidenceStore } from '../../../packages/evidence/src/index.ts';
import { packageDigest } from '../../../packages/extension-host/src/index.ts';

export type Line = { [key: string]: any };
export interface License { name: string; allows: ('export' | 'report' | 'post')[] }

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const CLI = join(REPO, 'packages/cli/dist/main.js');
export const NODE = process.execPath;
export const TIMEOUT = 3_600_000;
export const ASSET_TOOLS = join(REPO, 'packages', 'jobs', 'asset-tools');
export const AC = { 1: 'AC1 #1984.72736549', 2: 'AC2 #1984.74b0551c' } as const;
export const ITEM = 'asset';

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
export const show = (v: unknown, most = 1500): string => (JSON.stringify(v) ?? 'undefined').slice(0, most);
export const sha256 = (b: Uint8Array | string): string => createHash('sha256').update(b).digest('hex');
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
export const isObject = (v: unknown): v is Line => typeof v === 'object' && v !== null && !Array.isArray(v);
const parse = (text: string): Line | undefined => { try { const v: unknown = JSON.parse(text); return isObject(v) ? v : undefined; } catch { return undefined; } };

const made: string[] = [];
export function tempDir(): string {
  const dir = realpathSync(mkdtempSync('/tmp/dh1984-'));
  made.push(dir);
  return dir;
}
const owned = new Set<number>();
const servers: http.Server[] = [];
function alive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
}
afterAll(async () => {
  for (const s of servers.splice(0)) s.close();
  for (const pid of owned) try { process.kill(pid, 'SIGTERM'); } catch {  }
  const deadline = Date.now() + 5000;
  while ([...owned].some(alive) && Date.now() < deadline) await sleep(50);
  for (const pid of owned) if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch {  }
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 120_000);

function childEnv(home: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|GIT_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|GH_|GITHUB_|AI_AGENT)/.test(key) || key === 'NODE_OPTIONS' || key === 'NODE_EXTRA_CA_CERTS') continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), PATH: `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`, LC_ALL: 'C', ...extra };
}
interface Ran { code: number | null; stdout: string; stderr: string }
const shown = (r: Ran) => `exit ${r.code}, stdout ${JSON.stringify(r.stdout.slice(-1500))}, stderr ${JSON.stringify(r.stderr.slice(-1500))}`;

function runProgram(cmd: string, args: readonly string[], o: { cwd: string; env: NodeJS.ProcessEnv; timeoutMs?: number }): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd: o.cwd, env: o.env, stdio: ['ignore', 'pipe', 'pipe'] });
    if (child.pid) owned.add(child.pid);
    let stdout = '';
    let stderr = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr!.setEncoding('utf8').on('data', (d: string) => (stderr = (stderr + d).slice(-200_000)));
    const timer = setTimeout(() => child.kill('SIGKILL'), o.timeoutMs ?? TIMEOUT);
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: null, stdout, stderr: `${stderr}${error.message}` }); });
    child.on('close', (code) => { clearTimeout(timer); if (child.pid) owned.delete(child.pid); resolve({ code, stdout, stderr }); });
  });
}

const targetDir = (): string => join(REPO, 'target');
let building: Promise<unknown> = Promise.resolve();
function cargo(args: string[]): Promise<string> {
  const key = args.join(' ');
  const run = building.then(() => runProgram(NODE, [join(REPO, 'scripts/throttle.mjs'), 'build', '--wait', '1440', '--', join(REPO, 'scripts/lease'), 'cargo', ...args], {
    cwd: REPO,
    env: { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_') && k !== 'CARGO_TARGET_DIR')), PATH: `/opt/homebrew/opt/rustup/bin:${process.env.PATH ?? '/usr/bin:/bin'}`, CARGO_INCREMENTAL: process.env.CARGO_INCREMENTAL ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env.CARGO_PROFILE_DEV_DEBUG ?? '0', DEEP_LEASE_WAIT: '1440' },
    timeoutMs: 1440 * 60_000,
  })).then((r) => (r.code === 0 ? '' : `BLOCKED: cargo ${key} (through scripts/throttle.mjs build) exits ${String(r.code)}: ${r.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Download/.test(l)).join('\n').slice(-2500)}; this is not a pass`));
  building = run;
  return run;
}

async function deepHook(): Promise<string> {
  for (const bin of ['deep-hook', 'deep-evidence']) {
    if (existsSync(join(targetDir(), 'debug', bin))) continue;
    const error = await cargo(['build', '--locked', '-p', bin]);
    if (error) return error;
  }
  return '';
}

let gpuBuilt: Promise<string> | undefined;
function deepGpu(): Promise<string> {
  gpuBuilt ??= cargo(['build', '--locked', '--bin', 'deep-gpu']).then((error) => {
    if (error) throw Error(error);
    const bin = join(tempDir(), 'deep-gpu');
    copyFileSync(join(targetDir(), 'debug', 'deep-gpu'), bin);
    return bin;
  });
  return gpuBuilt;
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
    try { if (child.pid) process.kill(child.pid, 'SIGKILL'); } catch {  }
    throw Error(`BLOCKED: the hub didn't start (deep hub run): ${out.slice(0, 500)} ${err.slice(-1500)}`);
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

export interface Seed { name: string; bytes: Buffer; license: License }
export interface World { tmp: string; home: string; mcp: Mcp; evidence: string; sha: Record<string, string> }

async function seedYours(home: string, seeds: Seed[]): Promise<Record<string, string>> {
  mkdirSync(join(home, '.deepbuild'), { recursive: true, mode: 0o700 });
  const store = await openEvidenceStore({ root: join(home, '.deepbuild', 'evidence') });
  const writer = store.connect({ role: 'you', via: 'drop' });
  const sha: Record<string, string> = {};
  for (const s of seeds) {
    const put = await writer.put({ bytes: s.bytes, kind: 'file', source: s.name, redaction: 'unknown', license: s.license });
    if (put.status !== 'stored') throw Error(`BLOCKED: the evidence store refused your file ${s.name}: ${put.reason}`);
    sha[s.name] = put.evidence.sha256;
  }
  return sha;
}

export async function openWorld(seeds: Seed[], packages: string[] = [ASSET_TOOLS]): Promise<World> {
  if (!existsSync(CLI)) throw Error(`BLOCKED: ${CLI} is missing; build it with \`npm run build --workspaces\` first; this is not a pass`);
  const hook = await deepHook();
  if (hook) throw Error(hook);
  const tmp = tempDir();
  const home = join(tmp, 'home');
  const project = join(tmp, 'proj');
  mkdirSync(home);
  mkdirSync(project);
  const sha = await seedYours(home, seeds);
  writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
  await startHub(home, { DEEP_HUB_TEST_CONFIRM: join(tmp, 'confirm') });
  const child = spawn(NODE, [CLI, 'mcp'], { cwd: project, env: childEnv(home), stdio: ['pipe', 'pipe', 'ignore'] });
  if (child.pid) owned.add(child.pid);
  const mcp = new Mcp(child);
  const init = await mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-1984', version: '0' } }, 300_000);
  if (!init.result) throw Error(`BLOCKED: deep mcp refused initialize: ${show(init)}`);
  mcp.notify('notifications/initialized');
  const w: World = { tmp, home, mcp, evidence: join(home, '.deepbuild', 'evidence'), sha };
  for (const folder of packages) {
    const ran = await runProgram(NODE, [CLI, 'install', folder], { cwd: project, env: childEnv(home), timeoutMs: 1_800_000 });
    if (ran.code !== 0) throw Error(`BLOCKED: deep install ${folder} didn't load it: ${shown(ran)}`);
  }
  return w;
}

export interface Outcome { isError: boolean; value: Line; text: string }
export async function deepJob(w: World, args: Line): Promise<Outcome> {
  const reply = await w.mcp.request('tools/call', { name: 'deep_job', arguments: args });
  if (reply.error) return { isError: true, value: reply.error as Line, text: JSON.stringify(reply.error) };
  const result = (reply.result ?? {}) as Line;
  const text = Array.isArray(result.content) ? String(result.content.find((c: Line) => c?.type === 'text')?.text ?? '') : '';
  const value = (result.structuredContent ?? parse(text) ?? {}) as Line;
  return { isError: result.isError === true, value, text: text || JSON.stringify(value) };
}

export interface JobRun { value: Line; text: string; status: string; tool: string }
export async function convert(w: World, tool: string, params: Line, inputs: { name: string; file: string }[]): Promise<JobRun> {
  const outcome = await deepJob(w, {
    op: 'run', kind: 'convert', tool, params: JSON.stringify(params),
    inputs: inputs.map((i) => ({ name: i.name, sha256: w.sha[i.file] })),
  });
  return { value: outcome.value, text: outcome.text, status: String(outcome.value.status ?? (outcome.isError ? 'error' : '')), tool };
}
export const brief = (r: JobRun): string => `convert on ${r.tool}: status ${r.status}; reply ${r.text.slice(0, 1500)}`;

export const storedPath = (w: World, sha: string): string => join(w.evidence, sha.slice(0, 2), sha.slice(2));
export function storedOutput(w: World, r: JobRun, name: string): { sha: string; bytes: Buffer; entry: Line } {
  const entry = isObject(r.value.outputs) && isObject(r.value.outputs[name]) ? r.value.outputs[name] as Line : {};
  const sha = String(entry.sha256 ?? '');
  const path = storedPath(w, sha);
  if (!/^[0-9a-f]{64}$/.test(sha) || !existsSync(path)) return expect.fail(`the convert's ${name} (${sha || 'no hash'}) isn't in the hub's evidence store: ${brief(r)}`);
  const bytes = readFileSync(path);
  expect(sha256(bytes), `the stored ${name} hashes to its name`).toBe(sha);
  return { sha, bytes, entry };
}

export async function recordOf(w: World, sha: string): Promise<Line | undefined> {
  const store = await openEvidenceStore({ root: w.evidence, readOnly: true });
  return (await store.get(sha)) as Line | undefined;
}

export type Handler = (body: Line) => Line;
export interface Runner { host: string; url: string; wrote: Record<string, Buffer[]> }
export async function startRunner(capabilities: string[], routes: Record<string, Handler>): Promise<Runner> {
  const wrote: Record<string, Buffer[]> = {};
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (d: Buffer) => chunks.push(d));
    req.on('end', () => {
      res.setHeader('content-type', 'application/json');
      if (req.method === 'GET' && req.url === '/report') { res.end(JSON.stringify({ weights: [], capabilities })); return; }
      const route = routes[req.url ?? ''];
      if (req.method === 'POST' && route) {
        try {
          const answer = route(parse(Buffer.concat(chunks).toString('utf8')) ?? {});
          if (isObject(answer.outputs) && typeof answer.outputs.mesh === 'string') (wrote[req.url!] ??= []).push(Buffer.from(answer.outputs.mesh, 'base64'));
          res.end(JSON.stringify(answer));
        } catch (e) { res.statusCode = 500; res.end(JSON.stringify({ error: message(e) })); }
        return;
      }
      res.statusCode = 404;
      res.end('{}');
    });
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const port = (server.address() as net.AddressInfo).port;
  return { host: `127.0.0.1:${port}`, url: `http://127.0.0.1:${port}`, wrote };
}

const PROBE_INDEX = [
  "import { readFileSync } from 'node:fs';",
  '',
  "const probes = JSON.parse(readFileSync(new URL('./probe.json', import.meta.url), 'utf8'));",
  '',
  'export default async function (deep: any): Promise<void> {',
  '  for (const probe of probes) await deep.registerJobTool(probe.kind, probe.descriptor);',
  '}',
  '',
].join('\n');

export async function joinRunnerTools(w: World, runner: Runner, tools: { tool: string; path: string }[]): Promise<void> {
  const dir = join(w.tmp, 'plugin-runner-stand-in');
  mkdirSync(dir, { recursive: true });
  const probes = tools.map((t) => ({ kind: 'convert', descriptor: { tool: t.tool, params: { type: 'object' }, run: { url: `${runner.url}${t.path}` }, needs: [t.tool], outputs: ['mesh', 'receipt'], qualification: {} } }));
  writeFileSync(join(dir, 'index.ts'), PROBE_INDEX);
  writeFileSync(join(dir, 'probe.json'), `${JSON.stringify(probes, null, 2)}\n`);
  const manifest: Line = { id: 'test/runner-stand-in', version: '1.0.0', digest: `d1:${'0'.repeat(64)}`, requires: { preview: ['deep.registerJobTool'] }, job_tools: tools.map((t) => ({ kind: 'convert', tool: t.tool, host: runner.host })) };
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  manifest.digest = packageDigest(dir);
  writeFileSync(join(dir, 'deepbuild.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  const ran = await runProgram(NODE, [CLI, 'install', dir], { cwd: w.tmp, env: childEnv(w.home), timeoutMs: 1_800_000 });
  expect(ran.code, `the runner stand-in's convert tools join convert at run {url}: ${shown(ran)}`).toBe(0);
}

export const b64 = (b: Buffer | string): string => Buffer.from(b).toString('base64');
export const inputOf = (body: Line, name: string): Buffer => Buffer.from(String(body.inputs?.[name] ?? ''), 'base64');
export const sidesOf = (body: Line): Map<string, Buffer> => {
  const uris = Array.isArray(body.params?.side) ? body.params.side as string[] : [];
  const files = Array.isArray(body.inputs?.side) ? body.inputs.side as string[] : [];
  return new Map(uris.map((u, i) => [u, Buffer.from(String(files[i] ?? ''), 'base64')]));
};

const VALIDATOR = { version: '2.0.0-dev.3.10', integrity: 'sha512-odJ4k0tRkGXiDGn78yDBg+fBbAIvBnXxh3RwAta0emSxGtyagFE8B4xELB1oYe3S5RD8Ci3uZAsZaascH2LAEQ==' };
async function khronosValidator(): Promise<{ validateBytes: (b: Uint8Array, o?: Line) => Promise<Line> }> {
  const dir = join(homedir(), '.cache', 'deepbuild-acceptance', `gltf-validator-${VALIDATOR.version}`);
  if (!existsSync(join(dir, 'package', 'package.json'))) {
    const url = `https://registry.npmjs.org/gltf-validator/-/gltf-validator-${VALIDATOR.version}.tgz`;
    const got = Buffer.from(await (await fetch(url)).arrayBuffer());
    const integrity = `sha512-${createHash('sha512').update(got).digest('base64')}`;
    if (integrity !== VALIDATOR.integrity) throw Error(`BLOCKED: the Khronos glTF Validator ${VALIDATOR.version} fetched from ${url} hashes to ${integrity}, not the pinned ${VALIDATOR.integrity}`);
    const staging = `${dir}.${process.pid}`;
    mkdirSync(staging, { recursive: true });
    writeFileSync(join(staging, 'validator.tgz'), got);
    const tar = spawnSync('tar', ['-xzf', 'validator.tgz'], { cwd: staging, encoding: 'utf8' });
    if (tar.status !== 0) throw Error(`BLOCKED: the validator's tarball didn't unpack: ${tar.stderr}`);
    renameSync(staging, dir);
  }
  return createRequire(join(dir, 'package', 'package.json'))('./') as { validateBytes: (b: Uint8Array, o?: Line) => Promise<Line> };
}

export async function validatorErrors(glb: Buffer): Promise<Line[]> {
  const v = await khronosValidator();
  const report = await v.validateBytes(new Uint8Array(glb), { uri: 'converted.glb', externalResourceFunction: (uri: string) => Promise.reject(Error(`the .glb names the outside file ${uri}`)) });
  return (Array.isArray(report.issues?.messages) ? report.issues.messages as Line[] : []).filter((m) => m.severity === 0);
}

const LOOK = {
  id: 'look-1984', format: 1, basis: 'physical', license: 'Apache-2.0', description: 'The #1984 acceptance look.',
  palette: { night: '#101114', graphite: '#1b1d22', slate: '#8b8f97', stone: '#d9dde3', sand: '#e6d3a3' },
  roles: { ground: 'night', ink: 'graphite', muted: 'slate', stone: 'stone', sand: 'sand' },
  themes: { light: {}, dark: {} },
  fonts: {
    body: { family: 'Inter', file: 'Inter-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
    mono: { family: 'JetBrains Mono', file: 'JetBrainsMono-Regular.ttf', license: 'OFL-1.1', embed: true, single_line: false },
  },
  tone_map: 'none', exposure: -Math.log2(1.2), finish: [], deband: 'none', bloom: 'none', ao: 'none', ground_3d: { kind: 'none' }, filter_taps: 1,
  status: { pass: '#007429', fail: '#bf232b', invalid: '#8645b0', blocked: '#a44700', inconclusive: '#666600', running: '#0063b8', needs_you: '#8a5900', stale: '#326c6f', idle: '#636464' },
  status_treatment: { core_min_px: 4, glyph: { pass: '✓', fail: '✗', invalid: '⊘', blocked: '■', inconclusive: '?', running: '↻', needs_you: '!', stale: '◇', idle: '○' } },
  min_distance: 0.1, attention_treatment: { line: 'dashed', role: 'ink', glyph: '⚠' }, legend: 'auto',
};

function sceneCall(dir: string, glb: Buffer, name: string): Line {
  const sha = sha256(glb);
  const asset = join(dir, `${name}.glb`);
  writeFileSync(asset, glb);
  const items = {
    cam: { id: 'cam', name: 'cam', order: 'a00000', layer: 'main', kind: 'camera@1', params: { projection: 'orthographic', position: [0, 0, 20], target: [0, 0, 0], view_width: 8 } },
    [ITEM]: { id: ITEM, name: ITEM, order: 'a00001', layer: 'main', kind: 'mesh.asset@1', params: { sha256: sha, node: { scene: 0 } }, at: { pos: [0, 0, 0] } },
  };
  const doc = join(dir, `${name}.json`);
  writeFileSync(doc, JSON.stringify({
    format: 1, id: name, profile: 'scene', title: name, description: `${name}: a #1984 acceptance fixture.`, size: [64, 64], camera: 'cam', transport: { span: '2s' },
    requires: { modules: { scene3d: '^1' } }, budget: { class: 'work_product' }, layers: { main: { writer: 'agent:sess-1984', title: 'Main', order: 'a0' } }, items,
  }));
  return { call: 'view3d', frames: 1, capture: [0], doc, look: LOOK, size: [64, 64], targets: [], assets: { [sha]: asset }, imports: true, receipt: true };
}

export async function probed(files: { name: string; glb: Buffer }[]): Promise<Line[]> {
  const bin = await deepGpu();
  const dir = tempDir();
  const out = join(dir, 'out');
  mkdirSync(out);
  const calls = files.map((f) => sceneCall(dir, f.glb, f.name));
  const ran = spawnSync(bin, ['run', '--backend', 'noop'], { cwd: REPO, input: `${JSON.stringify({ out, calls })}\n`, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 1_800_000, killSignal: 'SIGKILL' });
  const answer = parse(String(ran.stdout ?? '').split('\n')[0] ?? '');
  expect(ran.status === 0 && answer?.ok === true && Array.isArray(answer.replies) && answer.replies.length === calls.length, `deep-gpu run --backend noop answers its ${calls.length} calls: exit ${ran.status}, ${String(ran.stdout).slice(0, 1500)} ${String(ran.stderr).slice(-1500)}`).toBe(true);
  return answer!.replies as Line[];
}

export function codesOf(reply: Line): string[] {
  const issues = Array.isArray(reply?.issues) ? reply.issues.map((i: Line) => i?.code) : [];
  return [reply?.code, ...issues].filter((c): c is string => typeof c === 'string');
}

export function refusedFor(reply: Line, extension: string, who: string): void {
  const text = JSON.stringify(reply);
  expect(codesOf(reply), `${who} is refused with extension_required: ${show(reply)}`).toContain('extension_required');
  expect(text, `${who}: the refusal is at items/${ITEM}/params/sha256`).toContain(`items/${ITEM}/params/sha256`);
  expect(text, `${who}: the refusal names ${extension}`).toContain(extension);
  expect(text, `${who}: the refusal names the convert job as the fix`).toMatch(/convert/);
}

export function notRefusedForRequirement(reply: Line, who: string): void {
  expect(codesOf(reply), `${who} is not refused with extension_required: ${show(reply)}`).not.toContain('extension_required');
}

export function readsTheLaneOnly(r: JobRun, what: string): never {
  expect(r.status, `${what}: the convert on ${r.tool}, which no installed runner holds, is BLOCKED: ${brief(r)}`).toBe('BLOCKED');
  expect(typeof r.value.ask, `${what}: the BLOCKED convert carries one job.unblock ask: ${brief(r)}`).toBe('string');
  throw Error(`BLOCKED: ${what} needs the private runner's pinned tool, which isn't installed on this machine (the hub answered BLOCKED with ask ${String(r.value.ask)}); a runner stand-in can't do this conversion honestly in test code, so this criterion's sentence is unproven here, never PASS`);
}

export function boundsMatch(got: { min: number[]; max: number[] }, want: { min: number[]; max: number[] }, who: string): void {
  const diagonal = Math.hypot(...want.max.map((v, k) => v - want.min[k]!));
  const off = [...got.min.map((v, k) => Math.abs(v - want.min[k]!)), ...got.max.map((v, k) => Math.abs(v - want.max[k]!))];
  expect(Math.max(...off) <= 1e-6 * diagonal, `${who}: bounds ${show(got)} equal the source's in metres with +Y up, ${show(want)}, within 1e-6 of the diagonal ${diagonal}`).toBe(true);
}

