import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));

interface CommonOs { loadavg: () => number[]; cpus: () => unknown[] }
const os = createRequire(import.meta.url)('node:os') as CommonOs;
export const PINNED_LOAD = os.cpus().length * 4 + 1;
os.loadavg = () => [PINNED_LOAD, PINNED_LOAD, PINNED_LOAD];
syncBuiltinESMExports();
export const loadNow = (): number => os.loadavg()[0] ?? Number.NaN;

export const RUNS = 5;
export const TIMED_WRITES = 1000;
export const CHECKED_WRITES = 100;
export const UPDATES = 100;
export const BUILD_MS = 30 * 60_000;
export const BENCH_MS = 10 * 60_000;
export const TEST_MS = 45 * 60_000;
export const COUNTER_START = '0';

export const ROWS_443: number[] = Array.from({ length: 40 }, () => 5);
export const ROWS_4096: number[] = [...Array.from({ length: 64 }, () => 31), 30];
export const nodesOf = (rows: number[]): number => 3 + rows.reduce((sum, cells) => sum + 1 + 2 * cells, 0);

export interface Load { start: number; end: number }
export interface Verdict { status: string; reason?: string }
interface Benchmark {
  fingerprint(): Record<string, unknown>;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[]; idle: (number | null)[] }): Verdict;
}
export const benchmark = (): Promise<Benchmark> => import(join(REPO, 'scripts/benchmark.mjs')) as Promise<Benchmark>;

const tail = (text: string | null | undefined): string => (text ?? '').trim().split('\n').slice(-5).join(' | ');

interface Artifact { reason?: string; executable?: string | null; target?: { name?: string; kind?: string[] } }
let built: string | undefined;
export function app(): string {
  if (built !== undefined) return built;
  const argv = ['build', '--release', '--locked', '-p', 'deep-app', '--features', 'deep-app/panel-check', '--message-format=json'];
  // deadline: a release build that hangs fails the test instead of holding the lane
  const r = spawnSync('cargo', argv, { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 30, timeout: BUILD_MS });
  if (r.status !== 0) throw Error(`BLOCKED: cargo ${argv.join(' ')} exited ${String(r.status)}: ${tail(r.stderr)}`);
  const exe = r.stdout.split('\n').filter((line) => line.startsWith('{')).map((line) => JSON.parse(line) as Artifact)
    .find((m) => m.reason === 'compiler-artifact' && m.target?.name === 'deep-app' && m.target.kind?.includes('bin') && m.executable)?.executable;
  if (!exe) throw Error('BLOCKED: cargo built no deep-app binary');
  built = exe;
  return exe;
}

export function panelSource(rows: number[]): string {
  return `import { View, div, h_flex, v_flex, signal } from "@deepbuild/panel";

const count = signal(${COUNTER_START});
const ROWS = ${JSON.stringify(rows)};

export default class Counter extends View {
  render() {
    let root = v_flex().size_full().bg("#ffffff").text_color("#111111").child(div().w(120).h(24).child(count));
    for (let r = 0; r < ROWS.length; r += 1) {
      let row = h_flex();
      for (let c = 0; c < ROWS[r]; c += 1) row = row.child(div().w(40).h(12).text_xs().child(\`\${r}:\${c}\`));
      root = root.child(row);
    }
    return root;
  }
}
`;
}

const scratch: string[] = [];
export function writePanel(rows: number[]): string {
  const dir = mkdtempSync(join(tmpdir(), 'deep-1491r-panel-'));
  scratch.push(dir);
  writeFileSync(join(dir, 'main.js'), panelSource(rows));
  return dir;
}
export function cleanUp(): void {
  for (const dir of scratch.splice(0)) rmSync(dir, { recursive: true, force: true });
}

export function bench(panel: string, writes: number, planted?: string): unknown {
  const binary = app();
  const dir = mkdtempSync(join(tmpdir(), 'deep-1491r-bench-'));
  try {
    const out = join(dir, 'bench.json');
    const argv = ['panel-bench', '--origin', 'agent_built', '--panel', panel, '--runs', '1', '--updates', String(UPDATES), '--writes', String(writes), '--out', out, ...(planted === undefined ? [] : ['--planted', planted])];
    // deadline: a bench that hangs fails the test instead of holding the lane
    const r = spawnSync(binary, argv, { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 28, timeout: BENCH_MS });
    if (r.status !== 0) throw Error(`BLOCKED: deep-app ${argv.join(' ')} exited ${String(r.status)}: ${tail(r.stderr)}`);
    let text: string;
    try {
      text = readFileSync(out, 'utf8');
    } catch {
      throw Error(`BLOCKED: deep-app panel-bench wrote no report: ${tail(r.stderr)}`);
    }
    return JSON.parse(text) as unknown;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export interface Frame { viewsRendered: number; elementsBuilt: number; frameNs: number }
export interface Written { nodes: number; treeBytes: number; tree: unknown; opBytes: number[]; boundaryNs: number[]; frames: Frame[]; fullTreeNs: number[] }

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const numbers = (value: unknown, length: number): number[] | null => (Array.isArray(value) && value.length === length && value.every(isNumber) ? (value as number[]) : null);
const field = (value: unknown, name: string): unknown => (typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[name] : undefined);

function frameOf(value: unknown): Frame | null {
  const [views, elements, ns] = [field(value, 'viewsRendered'), field(value, 'elementsBuilt'), field(value, 'frameNs')];
  return isNumber(views) && isNumber(elements) && isNumber(ns) ? { viewsRendered: views, elementsBuilt: elements, frameNs: ns } : null;
}

export function countNodes(tree: unknown): number {
  const children = field(tree, 'children');
  return typeof tree === 'object' && tree !== null ? 1 + (Array.isArray(children) ? children.reduce((sum: number, child: unknown) => sum + countNodes(child), 0) : 0) : 0;
}

export function recordProblems(report: unknown, writes: number, nodes: number): string[] {
  const problems: string[] = [];
  const said = field(report, 'writes');
  if (field(report, 'nodes') !== nodes) problems.push(`the record's nodes is ${JSON.stringify(field(report, 'nodes'))}, not the panel's ${nodes}`);
  if (countNodes(field(report, 'tree')) !== nodes) problems.push(`the record's tree holds ${countNodes(field(report, 'tree'))} nodes, not ${nodes}`);
  if (!isNumber(field(report, 'treeBytes'))) problems.push(`the record has no treeBytes, the whole tree's size: ${JSON.stringify(field(report, 'treeBytes'))}`);
  if (!numbers(field(said, 'opBytes'), writes)) problems.push(`the record has no opBytes for each of the ${writes} writes`);
  if (!numbers(field(said, 'boundaryNs'), writes)) problems.push(`the record has no boundary time for each of the ${writes} writes`);
  const frames = field(said, 'frames');
  if (!Array.isArray(frames) || frames.length !== writes) problems.push(`the record has ${Array.isArray(frames) ? frames.length : 'no'} frames for ${writes} writes`);
  else frames.forEach((frame: unknown, k: number) => {
    if (!frameOf(frame)) problems.push(`the frame after op ${k} doesn't record views rendered, elements built and its time beside the boundary time: ${JSON.stringify(frame)}`);
  });
  const runs = field(report, 'runs');
  const first: unknown = Array.isArray(runs) ? runs[0] : undefined;
  if (!numbers(field(first, 'totalNs'), UPDATES)) problems.push(`the record has no full-tree update time for each of its ${UPDATES} updates`);
  return problems;
}

export function written(report: unknown, writes: number, nodes: number): Written {
  const problems = recordProblems(report, writes, nodes);
  if (problems.length) throw Error(`BLOCKED: deep-app panel-bench's record can't be read: ${problems.join('; ')}`);
  const said = field(report, 'writes');
  const runs = field(report, 'runs') as unknown[];
  return {
    nodes,
    treeBytes: field(report, 'treeBytes') as number,
    tree: field(report, 'tree'),
    opBytes: field(said, 'opBytes') as number[],
    boundaryNs: field(said, 'boundaryNs') as number[],
    frames: (field(said, 'frames') as unknown[]).map((frame) => frameOf(frame) as Frame),
    fullTreeNs: field(runs[0], 'totalNs') as number[],
  };
}

export function keysShowing(node: unknown, text: string): string[] {
  const key = field(node, 'key');
  const children = field(node, 'children');
  const own = field(node, 'text') === text && typeof key === 'string' ? [key] : [];
  return [...own, ...(Array.isArray(children) ? children.flatMap((child: unknown) => keysShowing(child, text)) : [])];
}

export function oneLineProblems(w: Written): string[] {
  const keys = keysShowing(w.tree, COUNTER_START);
  if (keys.length !== 1) return [`the ${w.nodes}-node tree shows the counter's first value ${COUNTER_START} at ${keys.length} nodes, not one: ${keys.join(', ')}`];
  const key = keys[0]!;
  return w.opBytes.flatMap((bytes, k) => {
    const line = Buffer.byteLength(JSON.stringify({ key, prop: 'text', value: `w${k}` }));
    return bytes === line ? [] : [`write ${k} sent ${bytes} bytes across the boundary where one {key, prop, value} line for node ${key} is ${line} bytes (the whole ${w.nodes}-node tree is ${w.treeBytes} bytes)`];
  });
}

export function rebuiltProblems(w: Written): string[] {
  return w.frames.flatMap((frame, k) => (frame.elementsBuilt < w.nodes ? []
    : [`the frame after op ${k} built ${frame.elementsBuilt} elements and rendered ${frame.viewsRendered} views for the ${w.nodes}-node panel: one op rebuilt the panel's native tree`]));
}

export const p99 = (samples: number[]): number => {
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(sorted.length * 0.99) - 1)] ?? Number.NaN;
};

export interface Timed { written: Written[]; loads: Load[]; idle: (number | null)[] }
const timedRuns = new Map<number, Timed>();
export async function timed(rows: number[]): Promise<Timed> {
  const nodes = nodesOf(rows);
  const had = timedRuns.get(nodes);
  if (had) return had;
  const { idleMark, idleSince } = await benchmark();
  const panel = writePanel(rows);
  written(bench(panel, TIMED_WRITES), TIMED_WRITES, nodes);
  const result: Timed = { written: [], loads: [], idle: [] };
  for (let run = 0; run < RUNS; run += 1) {
    const start = loadNow();
    const mark = idleMark();
    const report = bench(panel, TIMED_WRITES);
    result.idle.push(idleSince(mark));
    result.loads.push({ start, end: loadNow() });
    result.written.push(written(report, TIMED_WRITES, nodes));
  }
  timedRuns.set(nodes, result);
  return result;
}

const UNLOADED: Load[] = Array.from({ length: RUNS }, () => ({ start: 0, end: 0 }));
export interface Judged { verdict: Verdict; fit: Verdict; shown: string }
export async function judged(what: string, limit: number, runs: number[], t: Timed): Promise<Judged> {
  const b = await benchmark();
  const machine = b.fingerprint();
  const verdict = b.judgeLimit({ limit, runs, fingerprint: machine, loads: t.loads, idle: t.idle });
  const fit = b.judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: machine, loads: UNLOADED, idle: t.idle });
  const shown = `${what}: ${runs.map((ms) => ms.toFixed(4)).join(', ')} ms against ${limit} ms; cores left idle per run (thousandths) ${JSON.stringify(t.idle)}; one-minute load pinned at ${PINNED_LOAD} on ${os.cpus().length} cores; on ${String(machine['model'])} macOS ${String(machine['macosBuild'])}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}; this machine fit to judge with every run a core idle: ${fit.status === 'PASS' ? 'yes' : `no (${fit.reason ?? fit.status})`}`;
  console.log(shown);
  return { verdict, fit, shown };
}
