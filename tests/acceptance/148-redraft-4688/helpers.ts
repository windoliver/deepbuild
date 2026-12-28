import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, watch, writeFileSync, type FSWatcher } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { connect } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach } from 'vitest';

export const REPO = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const CLI = join(REPO, 'packages/cli/dist/main.js');
const WATCH = fileURLToPath(new URL('./net-watch.cjs', import.meta.url));
export const AGENTS = ['claude-code', 'codex', 'pi', 'opencode', 'cursor'] as const;
export const YOURS = 20;

const SETTINGS = {
  deadline: { taste: '3d', authority: '1d', unblock: '2d', exception: '2d', choice: '2d', definition: '4h' },
  default: { taste: 'recommended', authority: 'no', unblock: 'stay-blocked', exception: 'no-change', choice: 'recommended', definition: 'leave-out' },
  fallback: ['change-owner'],
  fold: 5,
};

export type Obj = Record<string, unknown>;
export const blocked = (why: string): never => { throw new Error(`BLOCKED: ${why}`); };

export interface Load { start: number; end: number }
export interface Machine { model: string | null; chip: string | null; memoryBytes: number | null; power: string | null; lowPowerMode: boolean | null; thermalState: string | null; macosBuild: string | null }
export interface Verdict { status: string; reason?: string }
export interface Bench {
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[]; idle: (number | null)[] }): Verdict;
  fingerprint(): Machine;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  references: { name: string; model: string; chip: string; memoryBytes: number }[];
}
export const bench = async (): Promise<Bench> => (await import(pathToFileURL(join(REPO, 'scripts/benchmark.mjs')).href)) as Bench;

export function unfit(b: Bench, m: Machine): string | null {
  const why: string[] = [];
  if (!b.references.some((r) => r.model === m.model && r.chip === m.chip && r.memoryBytes === m.memoryBytes)) why.push(`${m.model} ${m.chip} ${m.memoryBytes} bytes is none of ${b.references.map((r) => r.name).join(', ')}`);
  if (m.power !== 'ac') why.push(`power is ${m.power}, not mains`);
  if (m.lowPowerMode !== false) why.push(`Low Power Mode is ${m.lowPowerMode}`);
  if (m.thermalState !== 'nominal') why.push(`thermal state is ${m.thermalState}`);
  if (!m.macosBuild) why.push('the macOS build is missing');
  return why.length ? why.join('; ') : null;
}

const os = createRequire(import.meta.url)('node:os') as { loadavg(): number[]; cpus(): unknown[] };
export function pinLoad(): { value: number; cores: number; read(): number; restore(): void } {
  const real = os.loadavg;
  const cores = os.cpus().length;
  const value = Math.max(real()[0] ?? 0, cores + 1);
  os.loadavg = () => [value, value, value];
  syncBuiltinESMExports();
  return {
    value,
    cores,
    read: () => os.loadavg()[0]!,
    restore() { os.loadavg = real; syncBuiltinESMExports(); },
  };
}

export interface Hub { child: ChildProcess; socket: string; token: string; stderr(): string; exit: Promise<void> }
export interface World { tmp: string; home: string; root: string; work: string; confirm: string; netLog: string; hub?: Hub | undefined }
const worlds: World[] = [];

export function world(): World {
  if (!existsSync(CLI)) blocked('packages/cli/dist/main.js is missing: build this checkout with npm run build --workspaces first');
  const tmp = realpathSync(mkdtempSync('/tmp/ac148r-'));
  const w: World = { tmp, home: join(tmp, 'home'), root: join(tmp, 'home/.deepbuild'), work: join(tmp, 'work'), confirm: join(tmp, 'confirm'), netLog: join(tmp, 'net.jsonl') };
  for (const d of [w.home, w.root, w.work]) mkdirSync(d, { recursive: true });
  writeFileSync(w.confirm, 'confirmed\n');
  writeFileSync(w.netLog, '');
  writeFileSync(join(w.root, 'config.json'), JSON.stringify({ asks: SETTINGS, runner: { login_path: '/usr/bin:/bin' } }));
  worlds.push(w);
  return w;
}

function env(w: World): NodeJS.ProcessEnv {
  return { HOME: w.home, PATH: '/usr/bin:/bin', TMPDIR: w.tmp, LC_ALL: 'C', DEEP_HUB_TEST_CONFIRM: w.confirm, DEEP_HUB_TEST_FORGE: 'http://127.0.0.1:9', NET_WATCH_LOG: w.netLog };
}

function launch(w: World, args: string[]) {
  const child = spawn(process.execPath, ['--require', WATCH, CLI, ...args], { cwd: w.work, env: env(w), stdio: ['ignore', 'pipe', 'pipe'] });
  let stdout = '';
  let stderr = '';
  child.stdout!.setEncoding('utf8').on('data', (d: string) => { stdout += d; });
  child.stderr!.setEncoding('utf8').on('data', (d: string) => { stderr += d; });
  const done = new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve, reject) => {
    child.once('error', reject);
    child.once('close', (code) => resolve({ code, stdout, stderr }));
  });
  return { child, done, stdout: () => stdout, stderr: () => stderr };
}

export async function start(w: World): Promise<void> {
  const r = launch(w, ['hub', 'run']);
  const first = await new Promise<string | null>((resolve) => {
    const check = (): void => { if (r.stdout().includes('\n')) resolve(r.stdout().split('\n')[0]!); };
    r.child.stdout!.on('data', check);
    r.child.once('close', () => resolve(null));
    // deadline: a hub opens its record and socket in seconds; 60 s covers a cold disk
    const bound = setTimeout(() => resolve(null), 60_000);
    void r.done.finally(() => clearTimeout(bound));
    check();
  });
  if (first === null) blocked(`deep hub run did not say it was ready: ${r.stderr().slice(-1500)}`);
  const ready = JSON.parse(first!) as Obj;
  if (ready.ready !== true || typeof ready.socket !== 'string') blocked(`deep hub run's first line isn't ready: ${r.stdout().slice(0, 400)}`);
  const socket = ready.socket as string;
  const token = readFileSync(join(dirname(socket), 'control.token'), 'utf8').trim();
  w.hub = { child: r.child, socket, token, stderr: r.stderr, exit: r.done.then(() => undefined) };
}

export async function stop(w: World): Promise<void> {
  const h = w.hub;
  w.hub = undefined;
  if (!h) return;
  if (h.child.exitCode === null && h.child.signalCode === null) h.child.kill('SIGTERM');
  // deadline: a hub stops in a few seconds on SIGTERM; after 30 s the one it started here is killed by its handle
  const killer = setTimeout(() => h.child.kill('SIGKILL'), 30_000);
  await h.exit;
  clearTimeout(killer);
}

export function call(w: World, method: string, params: Obj): Promise<{ result?: Obj; error?: Obj }> {
  const h = w.hub ?? blocked('no hub is running');
  return new Promise((resolve, reject) => {
    const sock = connect(h.socket);
    let buffer = '';
    let hello = false;
    // deadline: one call on the local socket; 60 s is far past any plan of five files
    sock.setTimeout(60_000, () => { sock.destroy(); reject(new Error(`BLOCKED: ${method} got no answer in 60 s`)); });
    sock.setEncoding('utf8');
    sock.on('error', (error) => reject(new Error(`BLOCKED: the hub's socket: ${error.message}`)));
    sock.on('data', (chunk: string) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        let reply: Obj;
        try {
          reply = JSON.parse(buffer.slice(0, i)) as Obj;
        } catch {
          sock.destroy();
          reject(new Error(`BLOCKED: the hub answered a line that isn't JSON: ${buffer.slice(0, 200)}`));
          return;
        }
        buffer = buffer.slice(i + 1);
        if (!hello) {
          hello = true;
          sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token: h.token })}\n`);
        } else if (reply.role !== undefined) {
          sock.write(`${JSON.stringify({ v: 1, id: 1, method, params })}\n`);
        } else if (reply.id === 1) {
          sock.destroy();
          resolve(reply.error ? { error: reply.error as Obj } : { result: reply.result as Obj });
        }
      }
    });
  });
}

export async function answer(w: World, ask: string, option: string): Promise<void> {
  const r = launch(w, ['inbox', 'answer', `ask:${ask.replace(/^[a-z]+:/, '')}`, option]);
  // deadline: the CLI starts, calls the hub once and exits; 60 s covers a cold start
  const killer = setTimeout(() => r.child.kill('SIGKILL'), 60_000);
  const done = await r.done;
  clearTimeout(killer);
  if (done.code !== 0) blocked(`deep inbox answer ${ask} ${option} exited ${done.code}: ${done.stderr.slice(-800)}`);
}

export async function syncStatus(w: World, sync: string): Promise<Obj | undefined> {
  const page = await call(w, 'agents.read', {});
  if (page.error) blocked(`agents.read was refused: ${JSON.stringify(page.error).slice(0, 400)}`);
  return (page.result?.syncs as Obj[] | undefined)?.find((s) => s.id === sync);
}

const done = (s: Obj | undefined): boolean => Boolean(s && s.status !== 'proposed' && s.status !== 'applying');

export async function settled(w: World, sync: string): Promise<Obj | undefined> {
  const records = join(w.root, 'agents', 'syncs');
  let last: Obj | undefined;
  let reading = false;
  let again = false;
  let watcher: FSWatcher | undefined;
  let bound: NodeJS.Timeout | undefined;
  try {
    return await new Promise<Obj | undefined>((resolve, reject) => {
      const look = (): void => {
        if (reading) { again = true; return; }
        reading = true;
        syncStatus(w, sync).then((s) => {
          last = s;
          reading = false;
          if (done(s)) resolve(s);
          else if (again) { again = false; look(); }
        }, reject);
      };
      watcher = watch(records, look);
      // deadline: a sync of five small files settles in well under a second; 60 s means it never will
      bound = setTimeout(() => resolve(last), 60_000);
      look();
    });
  } finally {
    watcher?.close();
    clearTimeout(bound);
  }
}

export interface Facts { id: string; file: string; format: string; key: string }
export function factsOf(w: World): Facts[] {
  return AGENTS.map((id) => {
    const f = JSON.parse(readFileSync(join(REPO, 'adapters', `${id}.facts.json`), 'utf8')) as { entries?: { mcp?: { file?: string; format?: string; key?: string } } };
    const mcp = f.entries?.mcp;
    if (!mcp?.file || !mcp.format || !mcp.key) blocked(`adapters/${id}.facts.json names no MCP file`);
    return { id, file: mcp!.file!.replace(/^~\//, `${w.home}/`), format: mcp!.format!, key: mcp!.key! };
  });
}

export function seedYours(facts: Facts[]): void {
  for (const f of facts) {
    mkdirSync(dirname(f.file), { recursive: true });
    if (f.format === 'toml') {
      const tables = Array.from({ length: YOURS }, (_, i) => `[${f.key}.mine-${i}]\ncommand = "/usr/bin/true"\nargs = ["--mine", "${i}"]\n`);
      writeFileSync(f.file, `# my own servers\nmodel = "mine"\n\n${tables.join('\n')}`);
    } else {
      const servers = Object.fromEntries(Array.from({ length: YOURS }, (_, i) => [`mine-${i}`, f.id === 'opencode' ? { type: 'local', command: ['/usr/bin/true', '--mine', String(i)], enabled: true } : { command: '/usr/bin/true', args: ['--mine', String(i)] }]));
      writeFileSync(f.file, `${JSON.stringify({ theme: 'mine', [f.key]: servers }, null, 2)}\n`);
    }
  }
}

export const server = (name: string): Obj => ({ name, transport: 'stdio', command: process.execPath, args: ['-e', 'process.exit(0)'], env: { BUDGET_SERVER: name } });

export interface NetEntry { pid: number; thread: number; at: number; kind: string; path?: string | null; host?: string | null; port?: unknown; call?: string; url?: string }
export const netEntries = (w: World): NetEntry[] => readFileSync(w.netLog, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as NetEntry);
export const isNetworkCall = (e: NetEntry): boolean => (e.kind === 'connect' && !e.path) || e.kind === 'dns' || e.kind === 'udp' || e.kind === 'fetch';

afterEach(async () => {
  for (const w of worlds) await stop(w);
  for (const w of worlds.splice(0)) rmSync(w.tmp, { recursive: true, force: true });
});
