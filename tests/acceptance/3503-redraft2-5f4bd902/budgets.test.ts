import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { environmentProblem } from '../1097/helpers.ts';

const ID = '#3503.5f4bd902';
const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const CHANGE_BINARY = join(REPO, 'target', 'debug', 'deep-hook');
const ROUNDS = 20;
const TOLERANCE = 0.1;
const REQUEST_BYTES = 8 * 1024 * 1024;
const BUILD_MS = 360_000;
const REPLY_MS = 60_000;
const EXIT_MS = 10_000;

interface ProcessReading { pid: number; footprintBytes: number | null; peakFootprintBytes: number | null }
interface Reader { readSinceStart(pid: number): { processes: ProcessReading[] } }
const reader = (await import(pathToFileURL(join(REPO, 'benchmarks', 'process-reader.mjs')).href)) as Reader;

const owned = new Set<ChildProcess>();
const made: string[] = [];
function scratch(prefix: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  made.push(dir);
  return dir;
}

function within(done: Promise<unknown>, ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), ms); // deadline: bounds the wait for a process to end, so a stuck one is killed by its PID
    void done.then(() => {
      clearTimeout(timer);
      resolve(true);
    });
  });
}

function cargoEnv(targetDir?: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env['CARGO_TARGET_DIR'];
  delete env['CARGO_BUILD_TARGET_DIR'];
  if (targetDir !== undefined) env['CARGO_TARGET_DIR'] = targetDir;
  return env;
}

function cargo(args: string[], cwd: string, env: NodeJS.ProcessEnv): Promise<{ code: number | null; out: string }> {
  return new Promise((resolve) => {
    const child = spawn('cargo', args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    owned.add(child);
    let out = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => (out += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (out += d));
    const timer = setTimeout(() => { out += `\nkilled after ${BUILD_MS} ms`; child.kill('SIGKILL'); }, BUILD_MS); // deadline: a build that hangs ends BLOCKED instead of holding the suite
    child.on('error', (error) => { clearTimeout(timer); owned.delete(child); resolve({ code: null, out: `${out}${error.message}` }); });
    child.on('close', (code) => { clearTimeout(timer); owned.delete(child); resolve({ code, out }); });
  });
}

const git = (...args: string[]): string => execFileSync('git', ['-C', REPO, ...args], { encoding: 'utf8', maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'pipe'] });

function mergeBase(): string {
  try {
    return git('rev-parse', '--verify', `${git('merge-base', 'HEAD', 'origin/main').trim()}^{commit}`).trim();
  } catch (error) {
    throw Error(`BLOCKED: the merge base (git merge-base HEAD origin/main) can't be read: ${String((error as Error).message).split('\n')[0]}`);
  }
}

function uncomment(line: string): string {
  let quote = '';
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quote) {
      if (c === '\\' && quote === '"') i++;
      else if (c === quote) quote = '';
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '#') return line.slice(0, i);
  }
  return line;
}

interface Section { header: string; body: string }
function sections(text: string): Section[] {
  const out: Section[] = [{ header: '', body: '' }];
  for (const raw of text.split('\n')) {
    const line = uncomment(raw);
    const head = /^\s*\[\[?\s*([^\s[].*?)\s*\]\]?\s*$/.exec(line);
    if (head) out.push({ header: head[1] ?? '', body: '' });
    else out[out.length - 1]!.body += `${line}\n`;
  }
  return out;
}

const quoted = (text: string): string[] => [...text.matchAll(/"((?:[^"\\]|\\.)*)"|'([^']*)'/g)].map((m) => m[1] ?? m[2] ?? '');
const DEPENDENCY_TABLE = /(?:^|\.)(?:dev-|build-)?dependencies(?:\.[^.]+)?$|^patch\./;

function pathDependencies(manifest: string): string[] {
  return sections(manifest)
    .filter((s) => DEPENDENCY_TABLE.test(s.header))
    .flatMap((s) => [...s.body.matchAll(/(?:^|[\s{,.])path\s*=\s*(?:"([^"]+)"|'([^']+)')/g)].map((m) => m[1] ?? m[2] ?? ''));
}

function packageField(manifest: string, key: string): string | null {
  const body = sections(manifest).find((s) => s.header === 'package')?.body ?? '';
  return new RegExp(`(?:^|\\n)\\s*${key}\\s*=\\s*"([^"]+)"`).exec(body)?.[1] ?? null;
}

function workspaceMembers(manifest: string): string[] {
  const body = sections(manifest).find((s) => s.header === 'workspace')?.body ?? '';
  return quoted(/(?:^|\n)\s*members\s*=\s*\[([^\]]*)\]/.exec(body)?.[1] ?? '');
}

function globbed(pattern: string, dirs: string[]): string[] {
  const source = [...pattern.replace(/\/+$/, '')].map((c) => (c === '*' ? '[^/]*' : c === '?' ? '[^/]' : c.replace(/[.+^${}()|[\]\\]/g, '\\$&'))).join('');
  const match = new RegExp(`^${source}$`);
  return dirs.filter((dir) => match.test(dir));
}

function inside(from: string, rel: string, what: string): string {
  const path = posix.normalize(posix.join(from, rel)).replace(/\/+$/, '');
  if (posix.isAbsolute(rel) || path === '..' || path.startsWith('../')) throw Error(`BLOCKED: ${what} at the merge base names ${rel}, outside the commit's tree`);
  return path;
}

interface Plan { root: string; members: string[]; crates: string[]; paths: string[]; files: string[] }
function plan(sha: string): Plan {
  const files = git('ls-tree', '-r', '-z', '--name-only', sha).split('\0').filter(Boolean);
  const has = new Set(files);
  const crateDirs = new Set(files.filter((f) => f.endsWith('/Cargo.toml')).map((f) => posix.dirname(f)));
  const show = (path: string): string => git('show', `${sha}:${path}`);
  if (!has.has('Cargo.toml')) throw Error(`BLOCKED: the merge base ${sha} holds no Cargo.toml at its root`);
  const root = show('Cargo.toml');
  const members = workspaceMembers(root).flatMap((pattern) => globbed(pattern, [...crateDirs]));
  const hook = members.find((dir) => packageField(show(`${dir}/Cargo.toml`), 'name') === 'deep-hook');
  if (hook === undefined) throw Error(`BLOCKED: no workspace member of the merge base ${sha} is the package deep-hook (members: ${members.join(', ')})`);
  const configs = files.filter((f) => f === '.cargo/config.toml' || f === '.cargo/config');
  const queue = [hook, ...pathDependencies(root).map((p) => inside('.', p, 'Cargo.toml')), ...configs.flatMap((c) => pathDependencies(show(c)).map((p) => inside('.', p, c)))];
  const crates = new Set<string>();
  const extra = new Set<string>(['Cargo.toml', ...['Cargo.lock', 'rust-toolchain.toml', 'rust-toolchain'].filter((f) => has.has(f)), ...files.filter((f) => f.startsWith('.cargo/'))]);
  for (let dir = queue.shift(); dir !== undefined; dir = queue.shift()) {
    if (crates.has(dir)) continue;
    if (!crateDirs.has(dir)) throw Error(`BLOCKED: the merge base ${sha} names a path crate at ${dir}, where it holds no Cargo.toml`);
    crates.add(dir);
    const manifest = show(`${dir}/Cargo.toml`);
    for (const p of pathDependencies(manifest)) queue.push(inside(dir, p, `${dir}/Cargo.toml`));
    for (const key of ['build', 'readme', 'license-file', 'workspace']) {
      const value = packageField(manifest, key);
      if (value === null) continue;
      const path = inside(dir, value, `${dir}/Cargo.toml`);
      for (const f of files) if (f === path || f.startsWith(`${path}/`)) extra.add(f);
    }
  }
  return { root, members: members.filter((dir) => crates.has(dir)), crates: [...crates], paths: [...crates, ...extra], files };
}

function unpack(sha: string, paths: string[], into: string, tar: string): void {
  try {
    execFileSync('git', ['-C', REPO, 'archive', '--format=tar', '-o', tar, sha, '--', ...paths], { stdio: ['ignore', 'ignore', 'pipe'] });
    execFileSync('tar', ['-xf', tar, '-C', into], { stdio: ['ignore', 'ignore', 'pipe'] });
  } catch (error) {
    throw Error(`BLOCKED: the merge base ${sha}'s files could not be unpacked: ${String((error as Error).message).split('\n')[0]}`);
  } finally {
    rmSync(tar, { force: true });
  }
}

const INCLUDED = [/\binclude_(?:str|bytes)!\s*\(\s*"([^"]+)"\s*\)/g, /#\[path\s*=\s*"([^"]+)"\]/g];
const FROM_CRATE = /\binclude_(?:str|bytes)!\s*\(\s*concat!\s*\(\s*env!\s*\(\s*"CARGO_MANIFEST_DIR"\s*\)\s*,\s*"([^"]+)"\s*\)\s*\)/g;

function readsOutside(src: string, p: Plan): string[] {
  const walk = (dir: string): string[] => readdirSync(join(src, dir), { withFileTypes: true }).flatMap((e) => {
    const rel = `${dir}/${e.name}`;
    return e.isDirectory() ? walk(rel) : e.name.endsWith('.rs') ? [rel] : [];
  });
  const wanted = new Set<string>();
  for (const crate of p.crates) {
    for (const file of walk(crate)) {
      const text = readFileSync(join(src, file), 'utf8');
      const named = [
        ...INCLUDED.flatMap((re) => [...text.matchAll(re)].map((m) => posix.join(posix.dirname(file), m[1] ?? ''))),
        ...[...text.matchAll(FROM_CRATE)].map((m) => posix.join(crate, m[1] ?? '')),
      ];
      if (file === `${crate}/build.rs`) named.push(...quoted(text).filter((s) => s.startsWith('../')).map((s) => posix.join(crate, s)));
      for (const raw of named) {
        const path = posix.normalize(raw).replace(/\/+$/, '');
        for (const f of p.files) if (f === path || f.startsWith(`${path}/`)) wanted.add(f);
      }
    }
  }
  return [...wanted].filter((f) => !existsSync(join(src, f)));
}

function trimmedWorkspace(root: string, members: string[]): string {
  const at = /^\s*\[workspace\]\s*$/m.exec(root);
  const list = /(\n\s*members\s*=\s*)\[[^\]]*\]/;
  if (!at || !list.test(root.slice(at.index))) throw Error('BLOCKED: the merge base\'s Cargo.toml has no [workspace] members list to trim to deep-hook\'s crates');
  const after = root.slice(at.index).replace(list, `$1${JSON.stringify(members)}`).replace(/\n\s*default-members\s*=\s*\[[^\]]*\]/, '');
  return `${root.slice(0, at.index)}${after}`;
}

async function buildBase(sha: string): Promise<string> {
  const work = scratch('deep-3503-base-');
  const src = join(work, 'src');
  mkdirSync(src);
  const p = plan(sha);
  unpack(sha, p.paths, src, join(work, 'crates.tar'));
  const more = readsOutside(src, p);
  if (more.length) unpack(sha, more, src, join(work, 'read.tar'));
  writeFileSync(join(src, 'Cargo.toml'), trimmedWorkspace(p.root, p.members));
  const args = ['build', '--offline', '-p', 'deep-hook'];
  const built = await cargo(args, src, cargoEnv(join(work, 'target')));
  const binary = join(work, 'target', 'debug', 'deep-hook');
  if (built.code !== 0 || !existsSync(binary)) {
    throw Error(`BLOCKED: deep-hook at the merge base ${sha} did not build from its own sources (crates ${p.crates.join(', ')}; cargo ${args.join(' ')} exited ${built.code}): ${built.out.slice(-2000)}`);
  }
  console.log(`${ID}: the merge base ${sha}'s deep-hook built from its own crates ${p.crates.join(', ')}${more.length ? ` and the files they read, ${more.join(', ')}` : ''}`);
  return binary;
}

async function buildChange(): Promise<string> {
  const args = ['build', '--locked', '-p', 'deep-hook'];
  const built = await cargo(args, REPO, cargoEnv());
  if (built.code !== 0) throw Error(`BLOCKED: this checkout's deep-hook did not build (cargo ${args.join(' ')} exited ${built.code}): ${built.out.slice(-2000)}`);
  if (!existsSync(CHANGE_BINARY)) throw Error(`BLOCKED: no debug build of this checkout's deep-hook at ${CHANGE_BINARY}`);
  return CHANGE_BINARY;
}

function serverEnv(home: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(?:DEEP_|CLAUDE|CODEX|XDG_|GIT_|ANTHROPIC_|OPENAI_|AI_AGENT)/.test(key) || key === 'NODE_OPTIONS') continue;
    env[key] = value;
  }
  return { ...env, HOME: home, XDG_CONFIG_HOME: join(home, '.config'), XDG_CACHE_HOME: join(home, '.cache'), LC_ALL: 'C' };
}

const head = '{"jsonrpc":"2.0","id":3,"method":"tools/list","params":{"cursor":"';
const tail = '"}}';
const REQUEST = Buffer.concat([Buffer.from(head), Buffer.alloc(REQUEST_BYTES - head.length - tail.length, 'a'), Buffer.from(`${tail}\n`)]);

interface Message { id?: unknown; result?: { tools?: unknown }; error?: unknown }
interface Reading { idle: number | null; peak: number | null }

function footprint(pid: number | undefined, key: 'footprintBytes' | 'peakFootprintBytes'): number | null {
  if (pid === undefined) return null;
  const value = reader.readSinceStart(pid).processes.find((p) => p.pid === pid)?.[key] ?? null;
  return value !== null && value > 0 ? value : null;
}
const toolsIn = (message: Message): number => {
  const tools = message.result?.tools;
  return Array.isArray(tools) ? tools.length : 0;
};

async function session(binary: string): Promise<Reading> {
  const home = scratch('deep-3503-home-');
  const child = spawn(binary, ['mcp', 'actions'], { cwd: home, env: serverEnv(home), stdio: ['pipe', 'pipe', 'pipe'] });
  owned.add(child);
  const replies = new Map<number, (message: Message | null) => void>();
  let pending = '';
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', (d: string) => { stderr = `${stderr}${d}`.slice(-2000); });
  child.stdout.setEncoding('utf8').on('data', (d: string) => {
    pending += d;
    for (let at = pending.indexOf('\n'); at >= 0; at = pending.indexOf('\n')) {
      const line = pending.slice(0, at);
      pending = pending.slice(at + 1);
      let message: Message | null;
      try { message = JSON.parse(line) as Message; } catch { message = null; }
      const id = typeof message?.id === 'number' ? message.id : Number.NaN;
      replies.get(id)?.(message);
      replies.delete(id);
    }
  });
  const exited = new Promise<void>((done) => {
    const end = (): void => {
      for (const answer of replies.values()) answer(null);
      replies.clear();
      done();
    };
    child.on('close', end);
    child.on('error', end);
  });
  child.stdin.on('error', () => undefined);
  const ask = (id: number, line: string | Buffer, what: string): Promise<Message> => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error(`${what} got no reply within ${REPLY_MS} ms; stderr ${JSON.stringify(stderr)}`)), REPLY_MS); // deadline: a server that never answers fails the reading instead of hanging the suite
    replies.set(id, (message) => {
      clearTimeout(timer);
      if (message) resolve(message);
      else reject(Error(`${what}: the server ended before it answered; stderr ${JSON.stringify(stderr)}`));
    });
    child.stdin.write(line);
  });
  try {
    const opened = await ask(1, `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-3503', version: '0.0.0' } } })}\n`, 'initialize');
    if (opened.result === undefined) throw Error(`initialize was not answered with a result: ${JSON.stringify(opened).slice(0, 400)}`);
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
    const listed = await ask(2, `${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' })}\n`, 'tools/list');
    const tools = toolsIn(listed);
    if (tools === 0) throw Error(`tools/list listed no tools: ${JSON.stringify(listed).slice(0, 400)}`);
    const idle = footprint(child.pid, 'footprintBytes');
    const big = await ask(3, REQUEST, `the ${REQUEST_BYTES}-byte tools/list request`);
    if (toolsIn(big) !== tools) throw Error(`the ${REQUEST_BYTES}-byte request, under the cap, was not answered as tools/list is (${tools} tools): ${JSON.stringify(big).slice(0, 400)}`);
    const peak = footprint(child.pid, 'peakFootprintBytes');
    return { idle, peak };
  } finally {
    child.stdin.end();
    if (!(await within(exited, EXIT_MS))) child.kill('SIGKILL');
    await exited;
    owned.delete(child);
  }
}

function median(values: number[]): number {
  if (!values.length) return Number.NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}
const bytes = (n: number | null | undefined): string => (n === null || n === undefined || !Number.isFinite(n) ? 'no reading' : `${Math.round(n).toLocaleString('en-US')} bytes`);

let blocked = '';
let baseSha = '';
let baseBinary = '';
let changeBinary = '';

beforeAll(async () => {
  try {
    changeBinary = await buildChange();
    baseSha = mergeBase();
    baseBinary = await buildBase(baseSha);
  } catch (error) {
    blocked = (error as Error).message.startsWith('BLOCKED') ? (error as Error).message : `BLOCKED: ${(error as Error).message}`;
  }
}, 2 * BUILD_MS + 30_000); // deadline: two debug builds of deep-hook, each bounded by BUILD_MS

afterAll(async () => {
  for (const child of owned) child.kill('SIGKILL');
  owned.clear();
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

it(`${ID}: budgets on the reference Mac against the merge base: deep-hook mcp actions' idle footprint and its peak for an 8 MiB request under the cap are no higher`, async (ctx) => {
  if (blocked) throw Error(blocked);
  const sides: Record<'base' | 'change', Reading[]> = { base: [], change: [] };
  for (let round = 0; round < ROUNDS; round++) {
    const order: ('base' | 'change')[] = round % 2 ? ['change', 'base'] : ['base', 'change'];
    for (const side of order) {
      try {
        sides[side].push(await session(side === 'base' ? baseBinary : changeBinary));
      } catch (error) {
        const who = side === 'base' ? `BLOCKED: the merge base ${baseSha.slice(0, 12)}'s server` : 'this checkout\'s server';
        throw Error(`${who}, round ${round + 1}: ${(error as Error).message}`);
      }
    }
  }
  const of = (side: 'base' | 'change', key: 'idle' | 'peak'): number[] => sides[side].map((r) => r[key]).filter((v): v is number => v !== null);
  const budget = (key: 'idle' | 'peak') => {
    const base = median(of('base', key));
    return { base, change: median(of('change', key)), limit: Math.floor(base * (1 + TOLERANCE)) };
  };
  const idle = budget('idle');
  const peak = budget('peak');
  for (let i = 0; i < ROUNDS; i++) {
    console.log(`${ID} reading: round ${i + 1} of ${ROUNDS}: idle footprint base ${bytes(sides.base[i]?.idle)}, change ${bytes(sides.change[i]?.idle)}, limit ${bytes(idle.limit)}; peak footprint for the ${REQUEST_BYTES}-byte request base ${bytes(sides.base[i]?.peak)}, change ${bytes(sides.change[i]?.peak)}, limit ${bytes(peak.limit)}`);
  }
  const summary = `medians of ${ROUNDS} readings a side, merge base ${baseSha.slice(0, 12)}: idle footprint base ${bytes(idle.base)}, change ${bytes(idle.change)}, limit ${bytes(idle.limit)}; peak for the ${REQUEST_BYTES}-byte request base ${bytes(peak.base)}, change ${bytes(peak.change)}, limit ${bytes(peak.limit)} (limit = base median + ${TOLERANCE * 100}%)`;
  console.log(`${ID} reading: ${summary}`);
  const problem = environmentProblem();
  if (problem !== null) return ctx.skip(`INCONCLUSIVE (reading only: ${problem}): ${summary}`);
  const unread = (['base', 'change'] as const).flatMap((side) => (['idle', 'peak'] as const).filter((key) => of(side, key).length !== ROUNDS).map((key) => `${side} ${key}`));
  if (unread.length) return ctx.skip(`INCONCLUSIVE: no physical footprint reading for ${unread.join(', ')} (a reading that can't be taken is missing, never 0): ${summary}`);
  const over = [
    ...(idle.change > idle.limit ? [`the idle footprint ${bytes(idle.change)} is over the merge base's ${bytes(idle.base)} + ${TOLERANCE * 100}% = ${bytes(idle.limit)}`] : []),
    ...(peak.change > peak.limit ? [`the peak for the ${REQUEST_BYTES}-byte request ${bytes(peak.change)} is over the merge base's ${bytes(peak.base)} + ${TOLERANCE * 100}% = ${bytes(peak.limit)}`] : []),
  ];
  expect(over, `${ID}: ${summary}`).toEqual([]);
}, 420_000); // deadline: forty server sessions, each reply bounded by REPLY_MS
