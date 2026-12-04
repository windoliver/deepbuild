import { execFile, execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll } from 'vitest';
import { events as recordEvents, must as cliMust, type World as ShelfWorld } from '../1731/helpers.ts';
import { MODEL, MODEL_FILE_HASHES, openLibrary, type Library } from './library.ts';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const NODE = process.execPath;
const SHELF = fileURLToPath(new URL('../1731/fixtures/shelf/', import.meta.url));
const PLANTED_MCP = fileURLToPath(new URL('./planted/fetching-mcp.mjs', import.meta.url));
export const LIB = 'ext.shelf.library';
const DOC = '01JB3525D00000000000000001';

export type Line = { [key: string]: any };
const parse = (text: string): Line | undefined => { try { const v: unknown = JSON.parse(text); return typeof v === 'object' && v !== null ? (v as Line) : undefined; } catch { return undefined; } };
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)); // deadline: each caller bounds its own loop by a clock limit; this only spaces its looks.

const made: string[] = [];
const owned = new Set<number>();
const closers: (() => Promise<void>)[] = [];
const alive = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; } };
afterAll(async () => {
  for (const close of closers.splice(0)) await close().catch(() => undefined);
  for (const pid of owned) try { process.kill(pid, 'SIGTERM'); } catch { void pid; }
  const until = Date.now() + 3000;
  while ([...owned].some(alive) && Date.now() < until) await pause(50); // deadline: own processes get 3 s to stop before SIGKILL.
  for (const pid of owned) if (alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch { void pid; }
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
}, 30_000); // deadline: stopping this file's own processes and folders ends in seconds; 30 s bound a busy machine.

export function tempDir(prefix = '/tmp/dh3525-'): string {
  const dir = realpathSync(mkdtempSync(prefix));
  made.push(dir);
  return dir;
}

function childEnv(home: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(DEEP_|XDG_|CLAUDE|CODEX|ANTHROPIC_|OPENAI_|GH_|GITHUB_|AI_AGENT|PLANT_)/.test(key) || key === 'NODE_OPTIONS' || key === 'NODE_EXTRA_CA_CERTS') continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), PATH: `${dirname(NODE)}:${process.env.PATH ?? '/usr/bin:/bin'}`, LC_ALL: 'C', ...extra };
}

interface Ran { code: number | null; out: string }
function runCli(args: readonly string[], home: string, cwd: string): Promise<Ran> {
  return new Promise((resolve) => {
    const child = spawn(NODE, [CLI, ...args], { cwd, env: childEnv(home), stdio: ['ignore', 'pipe', 'pipe'] });
    if (child.pid) owned.add(child.pid);
    let out = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => (out += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (out += d));
    const timer = setTimeout(() => child.kill('SIGKILL'), 300_000); // deadline: a CLI command that hangs is stopped; nothing waits for this time.
    child.on('error', (error) => { clearTimeout(timer); resolve({ code: null, out: `${out}${error.message}` }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, out }); });
  });
}

function certs(dir: string): { key: string; cert: string; ca: string } {
  const at = (f: string) => join(dir, f);
  writeFileSync(at('ca.cnf'), '[req]\ndistinguished_name = dn\n[dn]\n[v3_ca]\nbasicConstraints = critical,CA:TRUE\nkeyUsage = critical,keyCertSign,cRLSign\nsubjectKeyIdentifier = hash\n');
  writeFileSync(at('leaf.cnf'), '[req]\ndistinguished_name = dn\n[dn]\n[v3_leaf]\nbasicConstraints = CA:FALSE\nkeyUsage = critical,digitalSignature,keyEncipherment\nextendedKeyUsage = serverAuth\nsubjectAltName = IP:127.0.0.1\n');
  const ssl = (...args: string[]) => execFileSync('openssl', args, { cwd: dir, stdio: ['ignore', 'ignore', 'pipe'] });
  try {
    ssl('req', '-x509', '-new', '-nodes', '-newkey', 'rsa:2048', '-keyout', 'ca.key', '-out', 'ca.pem', '-days', '2', '-subj', '/CN=dh3525 test CA', '-config', 'ca.cnf', '-extensions', 'v3_ca');
    ssl('req', '-new', '-nodes', '-newkey', 'rsa:2048', '-keyout', 'leaf.key', '-out', 'leaf.csr', '-subj', '/CN=127.0.0.1', '-config', 'leaf.cnf');
    ssl('x509', '-req', '-in', 'leaf.csr', '-CA', 'ca.pem', '-CAkey', 'ca.key', '-CAcreateserial', '-out', 'leaf.pem', '-days', '2', '-extfile', 'leaf.cnf', '-extensions', 'v3_leaf');
  } catch (error) {
    throw Error(`BLOCKED: openssl couldn't make the fixture library's test certificates: ${String(error).slice(0, 400)}`);
  }
  return { key: readFileSync(at('leaf.key'), 'utf8'), cert: readFileSync(at('leaf.pem'), 'utf8'), ca: at('ca.pem') };
}

async function fill(dir: string, host: string): Promise<string> {
  if (!existsSync(SHELF)) throw Error(`BLOCKED: the fixture library fill ${relative(REPO, SHELF)} is missing`);
  cpSync(SHELF, dir, { recursive: true });
  for (const name of readdirSync(dir)) if (name.endsWith('.fixture')) renameSync(join(dir, name), join(dir, name.slice(0, -'.fixture'.length)));
  writeFileSync(join(dir, 'probe.json'), JSON.stringify({ host }));
  const path = join(dir, 'deepbuild.json');
  const manifest = JSON.parse(readFileSync(path, 'utf8')) as Line;
  manifest.sources[0].host = host;
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
  const { packageDigest } = await import(new URL('../../../packages/extension-host/src/index.ts', import.meta.url).href) as { packageDigest: (dir: string) => string };
  manifest.digest = packageDigest(dir);
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
  return dir;
}

interface Hub { pid: number; socket: string; root: string; child: ChildProcess }
async function startHub(home: string, env: Record<string, string>): Promise<Hub> {
  if (!existsSync(CLI)) throw Error('BLOCKED: packages/cli/dist/main.js is missing; run npm run build --workspaces');
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(home, env), stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  if (child.pid) owned.add(child.pid);
  let out = '';
  let err = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (err = (err + d).slice(-4000)));
  const ready = await new Promise<Line | undefined>((resolve) => {
    const timer = setTimeout(() => resolve(undefined), 120_000); // deadline: a hub that never says ready is reported BLOCKED.
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      if (out.includes('\n')) { clearTimeout(timer); resolve(parse(out.split('\n')[0]!)); }
    });
    child.on('exit', () => { clearTimeout(timer); resolve(undefined); });
  });
  if (ready?.ready !== true) throw Error(`BLOCKED: the hub didn't start (deep hub run): ${out.slice(0, 500)} ${err.slice(-1500)}`);
  return { pid: child.pid!, socket: typeof ready.socket === 'string' ? ready.socket : join(home, '.deepbuild', 'hub.sock'), root: join(home, '.deepbuild'), child };
}

export interface Outcome { isError: boolean; value: Line; text: string }
export class Mcp {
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
      const timer = setTimeout(() => { this.wakers.delete(check); reject(Error(`BLOCKED: deep mcp gave no reply to ${method} in ${timeoutMs} ms`)); }, timeoutMs); // deadline: a reply that never comes is reported, not waited for.
      const check = () => {
        const found = this.lines.map((l) => parse(l)).find((l) => l?.id === id);
        if (found) { clearTimeout(timer); this.wakers.delete(check); resolve(found); }
        else if (this.child.exitCode !== null) { clearTimeout(timer); this.wakers.delete(check); reject(Error(`BLOCKED: deep mcp exited ${this.child.exitCode}`)); }
      };
      this.wakers.add(check);
      check();
    });
  }
  notify(method: string): void { this.child.stdin!.write(`${JSON.stringify({ jsonrpc: '2.0', method, params: {} })}\n`); }
  async kinds(args: Line): Promise<Outcome> {
    const reply = await this.request('tools/call', { name: 'deep_kinds', arguments: args });
    if (reply.error) return { isError: true, value: reply.error as Line, text: JSON.stringify(reply.error) };
    const result = (reply.result ?? {}) as Line;
    const text = Array.isArray(result.content) ? String(result.content.find((c: Line) => c?.type === 'text')?.text ?? '') : '';
    const value = (result.structuredContent ?? parse(text) ?? {}) as Line;
    return { isError: result.isError === true, value, text: text || JSON.stringify(value) };
  }
}

export interface World { tmp: string; home: string; work: string; library: Library; hub: Hub; mcp: Mcp; store: string; plantedMcp: boolean }
export type McpKind = 'deep mcp' | 'planted deep mcp whose deep_kinds still takes fetch';

export async function openWorld(kind: McpKind = 'deep mcp'): Promise<World> {
  const tmp = tempDir();
  const home = join(tmp, 'h');
  const work = join(tmp, 'work');
  mkdirSync(home);
  mkdirSync(work);
  mkdirSync(join(tmp, 'tls'));
  const tls = certs(join(tmp, 'tls'));
  const library = await openLibrary(tls);
  closers.push(() => library.close());
  writeFileSync(join(tmp, 'confirm'), 'confirmed\n');
  const hub = await startHub(home, { DEEP_HUB_TEST_CONFIRM: join(tmp, 'confirm'), NODE_EXTRA_CA_CERTS: tls.ca });
  const shelf = await fill(join(tmp, 'shelf'), library.host);
  const install = await runCli(['install', shelf], home, work);
  if (install.code !== 0) throw Error(`BLOCKED: deep install of the fixture library fill didn't load it: exit ${install.code}, ${install.out.slice(-1500)}`);
  const store = join(hub.root, 'evidence');
  const w: World = { tmp, home, work, library, hub, mcp: undefined as unknown as Mcp, store, plantedMcp: kind !== 'deep mcp' };
  await cli(w, 'library.on', { library: LIB });
  await cli(w, 'library.rule', { library: LIB, licenses: ['CC0-1.0'] });
  const argv = kind === 'deep mcp' ? [CLI, 'mcp'] : [PLANTED_MCP];
  const env = kind === 'deep mcp' ? childEnv(home) : childEnv(home, { PLANT_CLI: CLI, PLANT_LIBRARY: library.host, PLANT_CA: tls.ca, PLANT_STORE: store });
  const child = spawn(NODE, argv, { cwd: work, env, stdio: ['pipe', 'pipe', 'ignore'] });
  if (child.pid) owned.add(child.pid);
  w.mcp = new Mcp(child);
  const init = await w.mcp.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-3525-amended', version: '0' } });
  if (!init.result) throw Error(`BLOCKED: ${kind} refused initialize: ${JSON.stringify(init).slice(0, 600)}`);
  w.mcp.notify('notifications/initialized');
  return w;
}

const asShelf = (w: World): ShelfWorld => ({ hub: w.hub } as unknown as ShelfWorld);
export async function cli(w: World, method: string, params: Line): Promise<Line> {
  try { return await cliMust(asShelf(w), method, params); } catch (error) { throw Error(`BLOCKED: ${method} on the hub's socket failed: ${String(error).slice(0, 600)}`); }
}
export const recordOf = (w: World): Promise<Line[]> => recordEvents(asShelf(w));

const sha = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
function filesUnder(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => relative(dir, join(e.parentPath, e.name))).sort();
}
export function storeFiles(w: World): Set<string> { return new Set(filesUnder(w.store)); }

let shipped: Set<string> | undefined;
export function shippedPackHashes(): Set<string> {
  if (shipped) return shipped;
  shipped = new Set<string>();
  const packs = join(REPO, 'packs');
  for (const rel of filesUnder(packs)) {
    const file = join(packs, rel);
    shipped.add(sha(readFileSync(file)));
    if (rel.endsWith('pack.json')) {
      const manifest = parse(readFileSync(file, 'utf8'));
      for (const a of Array.isArray(manifest?.assets) ? manifest!.assets as Line[] : []) {
        if (typeof a?.sha256 === 'string') shipped.add(a.sha256);
        if (typeof a?.hex === 'string') shipped.add(sha(Buffer.from(a.hex, 'hex')));
      }
    }
  }
  return shipped;
}

interface Proc { pid: number; ppid: number; command: string }
const psRows = (): Promise<Proc[]> => new Promise((resolve) => {
  execFile('ps', ['-A', '-o', 'pid=,ppid=,command='], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }, (error, out) => {
    resolve(error ? [] : out.split('\n').map((l) => /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(l)).filter((m): m is RegExpExecArray => !!m).map((m) => ({ pid: Number(m[1]), ppid: Number(m[2]), command: m[3]! })));
  });
});
function descendants(rows: Proc[], roots: number[]): Proc[] {
  const inTree = new Set(roots);
  let grew = true;
  while (grew) { grew = false; for (const r of rows) if (!inTree.has(r.pid) && inTree.has(r.ppid)) { inTree.add(r.pid); grew = true; } }
  return rows.filter((r) => inTree.has(r.pid) && !roots.includes(r.pid));
}
const systemProbe = (command: string): boolean => /^(\/usr\/bin\/|\/bin\/|\/usr\/sbin\/|\/sbin\/)/.test(command) || /^(ps|lsof|sysctl|vm_stat|df)\b/.test(command);

export class ProcessWatch {
  private seen = new Map<number, string>();
  private before = new Set<number>();
  private on = false;
  private loop: Promise<void> = Promise.resolve();
  constructor(private readonly roots: () => number[]) {}
  async start(): Promise<void> {
    for (const p of descendants(await psRows(), this.roots())) this.before.add(p.pid);
    this.on = true;
    this.loop = (async () => {
      while (this.on) {
        for (const p of descendants(await psRows(), this.roots())) if (!this.before.has(p.pid) && !this.seen.has(p.pid)) this.seen.set(p.pid, p.command);
        await pause(100); // deadline: a look at the process tree every 100 ms while the calls run; it never paces a call.
      }
    })();
  }
  async stop(): Promise<string[]> {
    this.on = false;
    await this.loop;
    return [...this.seen].filter(([, command]) => !systemProbe(command)).map(([pid, command]) => `${pid} ${command.slice(0, 200)}`);
  }
}

const HEX64 = /^[0-9a-f]{64}$/;
function find(value: unknown, test: (v: unknown, key: string) => boolean, key = ''): unknown {
  if (test(value, key)) return value;
  if (Array.isArray(value)) { for (const v of value) { const f = find(v, test, key); if (f !== undefined) return f; } return undefined; }
  if (value && typeof value === 'object') { for (const [k, v] of Object.entries(value)) { const f = find(v, test, k); if (f !== undefined) return f; } }
  return undefined;
}

interface Seen { list?: Outcome; gallery?: Outcome; search?: Outcome }
const ARGS: Record<string, (s: Seen) => Line> = {
  list: () => ({ op: 'list' }),
  gallery: () => ({ op: 'gallery' }),
  search: () => ({ op: 'search', query: 'a' }),
  sheet: () => ({ op: 'sheet' }),
  step_ceilings: () => ({ op: 'step_ceilings' }),
  word: () => ({ op: 'word', word: 'box' }),
  field: () => ({ op: 'field', path: 'patch' }),
  closure: (s) => {
    const named = find(s.list?.value, (v, k) => k === 'field_lists' && Array.isArray(v)) as unknown[] | undefined;
    const first = named?.map((n) => (typeof n === 'string' ? n : (n as Line)?.name)).find((n) => typeof n === 'string');
    return { op: 'closure', list: typeof first === 'string' ? first : 'camera@1.projection' };
  },
  read: (s) => {
    const example = find(s.gallery?.value, (v) => typeof v === 'string' && HEX64.test(v));
    if (typeof example === 'string') return { op: 'read', example };
    const guide = ((s.search?.value?.hits as Line[] | undefined) ?? []).find((h) => h?.kind === 'guide' && typeof h.name === 'string')?.name;
    return { op: 'read', guide: typeof guide === 'string' ? guide : 'craft' };
  },
  bindings: () => ({ op: 'bindings', doc: DOC, item: 'logic', language: 'rust' }),
  assets: () => ({ op: 'assets', query: 'stool', size_m: null, limit: 50 }),
  fetch: () => ({ op: 'fetch', library: LIB, id: MODEL }),
};
const FIRST = ['list', 'gallery', 'search'];
const CHANGES = /^(ask|job|evidence|asset|doc|canvas|revision|run|process|library|pack)\./;

function valueOf(field: Line): unknown {
  const types = Array.isArray(field?.type) ? field.type as string[] : [field?.type];
  if (types.includes('null')) return null;
  if (Array.isArray(field?.enum) && field.enum.length) return field.enum[0];
  if (types.includes('string')) return '';
  if (types.includes('integer') || types.includes('number')) return 0;
  if (types.includes('boolean')) return false;
  if (types.includes('array')) return [];
  return undefined;
}
function schemaArgs(op: string, properties: Line): ((s: Seen) => Line) | undefined {
  const args: Line = { op };
  for (const [name, field] of Object.entries(properties)) {
    if (name === 'op') continue;
    const value = valueOf(field as Line);
    if (value === undefined) return undefined;
    if (value !== null) args[name] = value;
  }
  return () => args;
}

export interface FormsRun { ops: string[]; calls: { op: string; args: Line; isError: boolean; reply: string }[]; failures: string[] }

const nameAsset = (hash: string): string => {
  const path = MODEL_FILE_HASHES.get(hash);
  return path ? `, the bytes of model ${MODEL}'s ${path} from ${LIB}: an asset brought in` : '';
};

export async function callEveryForm(w: World): Promise<FormsRun> {
  const listed = await w.mcp.request('tools/list', {});
  const tool = ((listed.result?.tools as Line[] | undefined) ?? []).find((t) => t?.name === 'deep_kinds');
  const ops = tool?.inputSchema?.properties?.op?.enum;
  if (!Array.isArray(ops)) throw Error(`BLOCKED: tools/list holds no deep_kinds with an op enum: ${JSON.stringify(listed).slice(0, 800)}`);
  const forms = (ops as unknown[]).filter((o): o is string => typeof o === 'string');
  const properties = (tool!.inputSchema.properties ?? {}) as Line;
  const built = new Map(forms.map((o) => [o, ARGS[o] ?? schemaArgs(o, properties)]));
  const unknown = forms.filter((o) => !built.get(o));
  if (unknown.length) throw Error(`BLOCKED: deep_kinds lists forms this test can't build arguments for: ${unknown.join(', ')}`);

  const warm = await w.mcp.kinds({ op: 'list' });
  if (warm.isError) throw Error(`BLOCKED: the first lookup, deep_kinds list, was refused: ${warm.text.slice(0, 800)}`);

  const beforeEvents = await recordOf(w);
  const lastPos = Math.max(0, ...beforeEvents.map((e) => Number(e.log_pos) || 0));
  const beforeStore = storeFiles(w);
  const watch = new ProcessWatch(() => [w.hub.pid, w.mcp.child.pid ?? -1]);
  await watch.start();

  const seen: Seen = {};
  const calls: FormsRun['calls'] = [];
  const thumbnails = new Set<string>();
  for (const op of [...FIRST.filter((o) => forms.includes(o)), ...forms.filter((o) => !FIRST.includes(o))]) {
    const args = built.get(op)!(seen);
    const o = await w.mcp.kinds(args);
    if (op === 'list' || op === 'gallery' || op === 'search') seen[op as keyof Seen] = o;
    if (op === 'assets') for (const r of (o.value.rows as Line[] | undefined) ?? []) if (typeof r?.thumbnail === 'string') thumbnails.add(r.thumbnail);
    calls.push({ op, args, isError: o.isError, reply: o.text.slice(0, 400) });
  }

  const started = await watch.stop();
  const failures: string[] = [];
  const cached = new Set([...thumbnails, ...shippedPackHashes()]);
  for (const e of (await recordOf(w)).filter((e) => Number(e.log_pos) > lastPos)) {
    const kind = String(e.kind);
    if (!CHANGES.test(kind)) continue;
    const data = (typeof e.data === 'string' ? parse(e.data) : e.data) ?? {};
    const hash = typeof data.sha256 === 'string' ? data.sha256 : '';
    if (kind === 'evidence.stored' && cached.has(hash) && !MODEL_FILE_HASHES.has(hash)) continue;
    failures.push(`the record gained ${kind}${hash ? ` ${hash}` : ''}${e.subject ? ` (${String(e.subject)})` : ''}${nameAsset(hash)}`);
  }
  for (const rel of [...storeFiles(w)].filter((f) => !beforeStore.has(f))) {
    const bytes = readFileSync(join(w.store, rel));
    const own = sha(bytes);
    if (rel === 'records.jsonl') continue;
    const named = rel.split('/').join('');
    if (named === own && cached.has(own) && !MODEL_FILE_HASHES.has(own)) continue;
    failures.push(`the store gained ${rel} (${statSync(join(w.store, rel)).size} bytes, sha256 ${own})${named === own ? '' : ', a name that is not its bytes\' hash'}${nameAsset(own)}`);
  }
  for (const p of started) failures.push(`a process was started during the calls: ${p}`);
  return { ops: forms, calls, failures };
}

export const PROOF_DIR = join(tmpdir(), 'deep-3525-amended-proof');
export function proof(name: string, value: unknown): void {
  mkdirSync(PROOF_DIR, { recursive: true });
  writeFileSync(join(PROOF_DIR, name), `${JSON.stringify(value, null, 2)}\n`);
}
