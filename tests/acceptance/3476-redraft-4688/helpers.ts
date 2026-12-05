import { spawn, spawnSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, realpathSync, rmSync, writeSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { cpus, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const PROBE = fileURLToPath(new URL('./probe.mjs', import.meta.url));
export const MB = 1_000_000;
export const HOUR = 3_600_000;
export const T0 = Date.UTC(2026, 9, 5, 9, 0, 0);
export const SESSION = '3476a001-0000-4000-a000-000000000100';
export const BOUND = MB;

const CORES = cpus().length;
export const PLANTED_LOAD = 2 * CORES + 1;
const kernel = createRequire(import.meta.url)('node:os') as { loadavg: () => number[] };
Object.defineProperty(kernel, 'loadavg', { value: () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD], writable: true, configurable: true, enumerable: true });
syncBuiltinESMExports();
const loadNow = (): number => kernel.loadavg()[0] ?? 0;

export interface Load { start: number; end: number }
interface Mark { at: number; ticks: unknown }
export interface Judged { status: string; reason?: string }
interface Bench {
  fingerprint(): unknown;
  idleMark(): Mark;
  idleSince(mark: Mark): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: unknown; loads: Load[]; idle: (number | null)[] }): Judged;
}
let benchmark: Promise<Bench> | undefined;
export const bench = (): Promise<Bench> => (benchmark ??= import(join(REPO, 'scripts', 'benchmark.mjs')) as Promise<Bench>);

const temps: string[] = [];
export function tempDir(tag: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `dh3476r-${tag}-`)));
  temps.push(dir);
  return dir;
}
export function removeTemps(): void {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
}

function tail(text: string | null | undefined): string {
  return (text ?? '').slice(-2000);
}

function buildOrder(): string[] {
  const named = new Map<string, string[]>();
  for (const dir of readdirSync(join(REPO, 'packages'))) {
    const file = join(REPO, 'packages', dir, 'package.json');
    if (!existsSync(file)) continue;
    const pkg = JSON.parse(readFileSync(file, 'utf8')) as { name?: string; dependencies?: Record<string, string>; scripts?: Record<string, string> };
    if (pkg.name === undefined) continue;
    named.set(pkg.name, Object.keys(pkg.dependencies ?? {}).filter((dep) => dep.startsWith('@deepbuild/')));
  }
  const order: string[] = [];
  const seen = new Set<string>();
  const visit = (name: string): void => {
    if (seen.has(name)) return;
    seen.add(name);
    const deps = named.get(name);
    if (deps === undefined) throw Error(`BLOCKED: no workspace package is named ${name}`);
    for (const dep of deps) visit(dep);
    order.push(name);
  };
  for (const name of ['@deepbuild/adapters', '@deepbuild/asks', '@deepbuild/evidence', '@deepbuild/record', '@deepbuild/archive']) visit(name);
  return order;
}

export function build(): void {
  for (const name of buildOrder()) {
    // deadline: one workspace package's tsc build; a hung build stops this suite as BLOCKED
    const built = spawnSync('npm', ['run', 'build', '--if-present', '-w', name], { cwd: REPO, encoding: 'utf8', timeout: 600_000 });
    if (built.status !== 0) throw Error(`BLOCKED: ${name} doesn't build (npm run build -w ${name} exited ${built.status}): ${tail(built.stderr)}${tail(built.stdout)}`);
  }
  // deadline: the release build of deep-evidence, which the archive pass scrubs through
  const cargo = spawnSync('cargo', ['build', '--locked', '--release', '-p', 'deep-evidence'], { cwd: REPO, encoding: 'utf8', timeout: 900_000 });
  if (cargo.status !== 0) throw Error(`BLOCKED: cargo build --locked --release -p deep-evidence exited ${cargo.status}: ${tail(cargo.stderr)}`);
}

export interface Fixture { turns: number; lines: number; bytes: number; toolBytes: number; longest: number }
export const emptyFixture = (): Fixture => ({ turns: 0, lines: 0, bytes: 0, toolBytes: 0, longest: 0 });

const LONG_TURN = 50;
const LONG_RESULT = 2_000_000;
const CWD = '/tmp/dh3476-work/long-session';
export const transcriptPath = (home: string): string => join(home, '.claude', 'projects', '-tmp-dh3476-work-long-session', `${SESSION}.jsonl`);

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const SYLLABLES = ['ka', 'ro', 'ti', 'mu', 'ne', 'la', 'vo', 'su', 'pe', 'di', 'ko', 're', 'ba', 'te', 'lu', 'mi', 'zo', 'fa', 'gu', 'he'];
const VOCAB: string[] = (() => {
  const r = mulberry32(3476);
  const words = new Set<string>(['the', 'a', 'to', 'of', 'and', 'in', 'is', 'it', 'that', 'for', 'value', 'return', 'error', 'check', 'build', 'list']);
  while (words.size < 2000) {
    let word = '';
    for (let i = 2 + Math.floor(r() * 3); i > 0; i--) word += SYLLABLES[Math.floor(r() * SYLLABLES.length)] ?? 'ka';
    words.add(word);
  }
  return [...words];
})();
const pick = (r: () => number): string => VOCAB[Math.min(VOCAB.length - 1, Math.floor(VOCAB.length * r() ** 3))] ?? 'the';
const sentence = (r: () => number, n: number): string => Array.from({ length: n }, () => pick(r)).join(' ');
function sourceText(r: () => number, size: number): string {
  const out: string[] = [];
  let length = 0;
  for (let n = 1; length < size; n++) {
    const shapes = [
      `export function ${pick(r)}(${pick(r)}, ${pick(r)}) {`,
      `  const ${pick(r)} = ${pick(r)}.${pick(r)}(${Math.floor(r() * 100)});`,
      `  if (${pick(r)} > ${pick(r)}) return ${pick(r)};`,
      '}',
    ];
    const line = `${String(n).padStart(6)}\t${shapes[Math.floor(r() * shapes.length)] ?? '}'}`;
    out.push(line);
    length += line.length + 1;
  }
  return out.join('\n');
}

function turn(t: number): { lines: string[]; toolBytes: number } {
  const r = mulberry32((3476 * 1_000_003 + t * 7919) >>> 0);
  const n = 4 * t;
  const at = (k: number): string => new Date(T0 + (n + k) * 1000).toISOString();
  const line = (k: number, type: string, message: object, extra: object = {}): string => JSON.stringify({
    parentUuid: n + k ? `m${n + k}` : null, isSidechain: false, userType: 'external', cwd: CWD, sessionId: SESSION,
    version: '2.1.304', gitBranch: 'main', type, message, uuid: `m${n + k + 1}`, timestamp: at(k), ...extra,
  });
  const tool = `toolu_01${t.toString(16).padStart(22, '0')}`;
  const file = `${CWD}/src/${pick(r)}-${t % 40}.ts`;
  const prompt = line(0, 'user', { role: 'user', content: sentence(r, 10 + Math.floor(r() * 30)) }, { promptSource: 'typed' });
  const call = line(1, 'assistant', { model: 'claude-opus-5-5', id: `msg_01${t.toString(16).padStart(22, '0')}`, type: 'message', role: 'assistant', content: [{ type: 'tool_use', id: tool, name: 'Read', input: { file_path: file } }], stop_reason: 'tool_use', usage: { input_tokens: 12, output_tokens: 40 } });
  const size = t === LONG_TURN ? LONG_RESULT : 20_000 + Math.floor(r() * 40_000);
  const result = line(2, 'user', { role: 'user', content: [{ tool_use_id: tool, type: 'tool_result', content: sourceText(r, size) }] }, { toolUseResult: { type: 'text', file: { filePath: file } } });
  const answer = (text: string): string => line(3, 'assistant', { model: 'claude-opus-5-5', id: `msg_02${t.toString(16).padStart(22, '0')}`, type: 'message', role: 'assistant', content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: 12, output_tokens: 400 } });
  const want = Math.round(((result.length + 1) * 6) / 94) - (prompt.length + 1) - (call.length + 1) - (answer('').length + 1);
  let text = sentence(r, 20);
  while (text.length < want) text += ` ${sentence(r, 40)}`;
  text = text.slice(0, Math.max(20, want)).trimEnd();
  return { lines: [prompt, call, result, answer(text)], toolBytes: result.length + 1 };
}

export function grow(path: string, from: Fixture, bytes: number): Fixture {
  mkdirSync(dirname(path), { recursive: true });
  const next = { ...from };
  const fd = openSync(path, from.turns === 0 ? 'w' : 'a');
  try {
    let added = 0;
    while (added < bytes) {
      const { lines, toolBytes } = turn(next.turns);
      const chunk = lines.map((l) => `${l}\n`).join('');
      writeSync(fd, chunk);
      const size = Buffer.byteLength(chunk);
      added += size;
      next.bytes += size;
      next.toolBytes += toolBytes;
      next.lines += lines.length;
      next.turns++;
      next.longest = Math.max(next.longest, ...lines.map((l) => Buffer.byteLength(l) + 1));
    }
  } finally {
    closeSync(fd);
  }
  return next;
}

export function cloneHome(from: string, to: string): void {
  const copied = spawnSync('cp', process.platform === 'darwin' ? ['-cRp', from, to] : ['-Rp', from, to], { encoding: 'utf8' });
  if (copied.status !== 0) throw Error(`BLOCKED: couldn't copy ${from} to ${to}: ${tail(copied.stderr)}`);
}

export type Commit = [text: number, rows: number, events: number];
export interface Measured { ms: number; maxGapMs: number; rssStart: number; rise: number; error: string | null; closeError?: string }
export interface ArchiveOut { error: string | null; parts: number; copyBytes: number; closeError?: string }
export interface IndexOut extends Measured { commits: Commit[]; eventCommit: number; eventError: string | null }
export interface RefreshOut extends Measured {
  passError: string | null; copyBytes: number; parts: number; added: number; addedBytes: number;
  bytesRead: number; readOutside: number; puts: number; putText: number; expected: number;
}

export function probe<T>(home: string, mode: 'archive' | 'first-index' | 'refresh', now: number, plant = 'none'): Promise<T> {
  return new Promise((resolve, reject) => {
    // deadline: one child's archive pass, index or refresh of the 100 MB transcript; a hung child is stopped and reads BLOCKED
    const child = spawn(process.execPath, ['--expose-gc', PROBE, home, mode, String(now), plant], { cwd: REPO, env: { PATH: process.env['PATH'] ?? '/usr/bin:/bin', HOME: home, LC_ALL: 'C' }, stdio: ['ignore', 'pipe', 'pipe'], timeout: 600_000 });
    let out = '';
    let err = '';
    child.stdout.on('data', (d: Buffer) => { out += d.toString('utf8'); });
    child.stderr.on('data', (d: Buffer) => { err += d.toString('utf8'); });
    child.on('error', reject);
    child.on('close', (code, signal) => {
      const line = out.trim().split('\n').reverse().find((l) => l.startsWith('{"at":"result"'));
      if (code !== 0 || line === undefined) reject(Error(`BLOCKED: the ${mode} child exited ${code ?? signal}: ${tail(err)}`));
      else resolve(JSON.parse(line) as T);
    });
  });
}

export interface Run<T> { out: T; load: Load; idle: number | null }
export async function timed<T>(work: () => Promise<T>): Promise<Run<T>> {
  const b = await bench();
  const start = loadNow();
  const mark = b.idleMark();
  const out = await work();
  const idle = b.idleSince(mark);
  return { out, load: { start, end: loadNow() }, idle };
}

const coresShown = (idle: (number | null)[]): string => idle.map((c) => (c === null ? 'unread' : (c / 1000).toFixed(2))).join(', ');
const loadsShown = (loads: Load[]): string => loads.map((l) => `${l.start.toFixed(1)}-${l.end.toFixed(1)}`).join(', ');

export interface Limit { name: string; limit: number; runs: number[]; shown: string[] }
export interface Verdict { name: string; status: string; told: string }
export interface Verdicts { verdicts: Verdict[]; fit: boolean; idle: (number | null)[]; loads: Load[] }

export async function judge(limits: Limit[], runs: Run<unknown>[]): Promise<Verdicts> {
  const b = await bench();
  const fingerprint = b.fingerprint();
  const loads = runs.map((r) => r.load);
  const idle = runs.map((r) => r.idle);
  const probeRun = b.judgeLimit({ limit: 1, runs: runs.map(() => 0), fingerprint, loads: runs.map(() => ({ start: 0, end: 0 })), idle });
  const fit = probeRun.status === 'PASS' && idle.every((c) => c !== null && c >= 1000);
  const verdicts = limits.map((l) => {
    const v = b.judgeLimit({ limit: l.limit, runs: l.runs, fingerprint, loads, idle });
    const told = `${l.name}: ${l.shown.join('; ')}, against ${l.limit}; cores idle over each run ${coresShown(idle)}; one-minute loads ${loadsShown(loads)} on ${CORES} cores: ${v.status}${v.reason ? ` (${v.reason})` : ''}`;
    console.log(told);
    return { name: l.name, status: v.status, told };
  });
  return { verdicts, fit, idle, loads };
}

export function readProblems(r: RefreshOut): string[] {
  const problems: string[] = [];
  if (r.error) problems.push(`the refresh failed: ${r.error}`);
  if (r.passError) problems.push(`the pass before it failed: ${r.passError}`);
  const outside = r.readOutside > 0 || r.bytesRead > r.addedBytes;
  const extra = r.puts !== r.expected;
  if (outside || extra) {
    problems.push(`the refresh read ${r.bytesRead} bytes of the copy (${r.readOutside} of them outside the ${r.added} part(s) the pass added, which hold ${r.addedBytes} bytes of a ${r.copyBytes}-byte copy) and put ${r.puts} messages, where the parts the pass added hold ${r.expected}`);
  }
  return problems;
}

export function commitProblems(r: IndexOut): string[] {
  const problems: string[] = [];
  if (r.error) problems.push(`the first index failed: ${r.error}`);
  const index = r.commits.filter(([, rows]) => rows > 0);
  if (!index.length) problems.push('no commit put a message: the transcript was not indexed');
  const over = index.filter(([text, rows]) => rows > 1 && text > BOUND).sort((x, y) => y[0] - x[0]);
  const largest = over[0];
  if (largest) problems.push(`${over.length} commit(s) hold more than the bound of ${BOUND} bytes of text: a commit holds ${largest[0]} bytes of text in ${largest[1]} messages`);
  if (r.eventError) problems.push(`the event appended while the index was made: ${r.eventError}`);
  else if (r.eventCommit < 0) problems.push('the event appended while the index was made was never committed while the record was watched');
  else {
    const before = r.commits.slice(0, r.eventCommit).filter(([, rows]) => rows > 0).length;
    const after = r.commits.slice(r.eventCommit + 1).filter(([, rows]) => rows > 0).length;
    const own = r.commits[r.eventCommit]?.[1] ?? 0;
    if (own > 0 || before === 0 || after === 0) problems.push(`the event appended while the index was made was committed after ${before} and before ${after} of its ${index.length} commits, in a commit that also put ${own} messages: not between two of them`);
  }
  return problems;
}
