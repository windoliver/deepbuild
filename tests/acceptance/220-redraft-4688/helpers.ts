import { createRequire, syncBuiltinESMExports } from 'node:module';
import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type TestContext } from 'vitest';

export const ID = '#220.e4f3b85e';
export const REPO = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
export const TOOL_DIR = join(REPO, 'packages/jobs/typeset/tool');
export const ENTRY = join(TOOL_DIR, 'typeset.mjs');
export const GLYPHS = 40;
export const SVG_BYTES = 64_000;
export const WARM_MS = 50;
export const COLD_MS = 1000;
export const RUN_TARGET_MS = 400;

const os = createRequire(import.meta.url)('node:os') as { loadavg: () => number[]; cpus: () => unknown[] };
const realLoadavg = os.loadavg;
export const CORES = os.cpus().length;
export const PLANTED_LOAD = CORES * 4;

export function pinLoad(): void {
  os.loadavg = () => [PLANTED_LOAD, PLANTED_LOAD, PLANTED_LOAD];
  syncBuiltinESMExports();
}

export function unpinLoad(): void {
  os.loadavg = realLoadavg;
  syncBuiltinESMExports();
}

export const loadNow = (): number => os.loadavg()[0] ?? Number.NaN;

export interface Load { start: number; end: number }
export interface Verdict { status: string; reason?: string }
export interface Mark { at: number; ticks: unknown }
export interface Benchmark {
  fingerprint(): Record<string, unknown>;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Record<string, unknown>; loads: Load[]; idle: (number | null)[] }): Verdict;
  idleMark(): Mark;
  idleSince(mark: Mark): number | null;
}
export const benchmark = async (): Promise<Benchmark> => (await import(join(REPO, 'scripts/benchmark.mjs'))) as Benchmark;

export interface Answer { svg?: string; probe?: string; failed?: string }
export interface Tool { typeset(params: Record<string, unknown>): Answer }
export const tool = async (): Promise<Tool> => (await import(ENTRY)) as Tool;

export interface Probe { glyphs?: number; issues?: unknown[] }

export function formula(a: string, b: string, c: string): string {
  const root = `\\sqrt{${b}^{2} - 4 ${a} ${c}}`;
  return `x_{1} = \\frac{-${b} + ${root}}{2 ${a}}, \\quad x_{2} = \\frac{-${b} - ${root}}{2 ${a}}, \\quad x_{1} + x_{2} = -\\frac{${b}}{${a}}`;
}

export const BASE = formula('a', 'b', 'c');

export function* variants(): Generator<string> {
  const letters = 'abcdefghjkmnpqrstuvwyz'.split('');
  for (const a of letters) for (const b of letters) for (const c of letters) {
    if (a === b || b === c || a === c || (a === 'a' && b === 'b' && c === 'c')) continue;
    yield formula(a, b, c);
  }
}

export function checkAnswer(answer: Answer, source: string): { svg: string; probe: Probe } {
  expect(answer.failed, `the typeset tool could not set ${source}`).toBeUndefined();
  const svg = answer.svg ?? '';
  let probe: Probe = {};
  try {
    probe = JSON.parse(answer.probe ?? '') as Probe;
  } catch {
    expect.fail(`the probe of ${source} is no JSON: ${String(answer.probe).slice(0, 400)}`);
  }
  expect(probe.issues ?? [], `the probe of ${source} names no issue`).toEqual([]);
  expect(probe.glyphs, `the formula ${source} is ${GLYPHS} glyphs, as its probe counts them`).toBe(GLYPHS);
  expect(svg.startsWith('<svg'), `the output of ${source} is an SVG: ${svg.slice(0, 80)}`).toBe(true);
  return { svg, probe };
}

const UNLOADED: Load[] = Array.from({ length: 5 }, () => ({ start: 0, end: 0 }));
const ALL_IDLE: number[] = Array.from({ length: 5 }, () => CORES * 1000);

export function fitness(bench: Benchmark, machine: Record<string, unknown>): Verdict {
  return bench.judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint: machine, loads: UNLOADED, idle: ALL_IDLE });
}

export function requireFit(ctx: TestContext, bench: Benchmark, what: string): void {
  const ready = fitness(bench, bench.fingerprint());
  if (ready.status !== 'PASS') {
    console.log(`${ID} INCONCLUSIVE: ${what} not timed: ${ready.reason ?? ready.status}`);
    ctx.skip(`INCONCLUSIVE: ${what} not timed: ${ready.reason ?? ready.status}`);
  }
}

export interface Timed { runs: number[]; loads: Load[]; idle: (number | null)[] }

export function fiveRuns(bench: Benchmark, run: () => number): Timed {
  const timed: Timed = { runs: [], loads: [], idle: [] };
  for (let k = 0; k < 5; k++) {
    const start = loadNow();
    const mark = bench.idleMark();
    timed.runs.push(run());
    timed.idle.push(bench.idleSince(mark));
    timed.loads.push({ start, end: loadNow() });
  }
  return timed;
}

export function decide(ctx: TestContext, bench: Benchmark, what: string, limit: number, { runs, loads, idle }: Timed): void {
  const machine = bench.fingerprint();
  const verdict = bench.judgeLimit({ limit, runs, fingerprint: machine, loads, idle });
  const ready = fitness(bench, machine);
  const counted = ready.status === 'PASS' && idle.every((cores) => cores !== null && cores >= 1000);
  const shown = `${what}: ${runs.map((ms) => ms.toFixed(2)).join(', ')} ms against ${limit} ms; idle cores (thousandths) ${idle.map((cores) => String(cores)).join(', ')}; one-minute load at each run's start and end ${loads.map((l) => `${l.start}/${l.end}`).join(', ')} (planted above the ${CORES} cores); on ${String(machine['model'])} macOS ${String(machine['macosBuild'])}: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
  console.log(`${ID} ${shown}`);
  if (verdict.status === 'PASS') return;
  if (verdict.status === 'INCONCLUSIVE' && !counted) ctx.skip(`INCONCLUSIVE ${shown}`);
  expect(verdict.status, `${counted && verdict.status === 'INCONCLUSIVE' ? 'the judge read INCONCLUSIVE on a fit reference Mac with every run leaving one core or more idle, so it read the load: ' : ''}${shown}`).toBe('PASS');
}
