import { existsSync, readFileSync } from 'node:fs';
import { homedir, loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { expect } from 'vitest';
import { takeGpuLease } from '../2516/helpers.ts';
import { REPO, RUNS, TIMED_SETTINGS, type JsonObject, type Run } from '../2706/helpers.ts';

export {
  AC, BASE_SHA, BLUR, CONTACT, EVIDENCE, GPU_LEASE, MARCH, PREPASS, REPO, RUNS, TIMED_SETTINGS,
  drive, inconclusive, median, p95, requireMetal, sha256, useDir, useGpu, withoutGitVars, writeJson,
} from '../2706/helpers.ts';
export type { JsonObject, JsonValue, Run, Setting } from '../2706/helpers.ts';

export interface Load { start: number; end: number }
export interface Readings { runs: Run[]; loads: Load[]; idle: (number | null)[] }
export type Timed = { status: 'INCONCLUSIVE'; reason: string } | ({ status: 'READ' } & Readings);
export interface Verdict { status: string; reason?: string }
export interface Reference { name: string; model: string; chip: string; memoryBytes: number }

interface PerfLane {
  fingerprint: () => JsonObject;
  idleMark: () => unknown;
  idleSince: (mark: unknown) => number | null;
  judgeLimit: (input: { limit: number; runs: number[]; fingerprint: unknown; loads: Load[]; idle?: (number | null)[] | undefined }) => Verdict;
  references: Reference[];
}

export const perfLane = (): Promise<PerfLane> => import(join(REPO, 'scripts', 'benchmark.mjs')) as Promise<PerfLane>;

export const DEEP_HOME = join(process.env['HOME'] ?? homedir(), '.deepbuild');

export function hubTokens(root: string): string[] {
  let config: { hub?: { use?: Record<string, unknown>; address?: unknown } } = {};
  try { config = JSON.parse(readFileSync(join(root, 'config.json'), 'utf8')) as typeof config; } catch { config = {}; }
  const sockets = [...Object.values(config.hub?.use ?? {}), config.hub?.address]
    .filter((a): a is string => typeof a === 'string' && a.startsWith('unix:'))
    .map((a) => a.slice('unix:'.length));
  return [...new Set([...sockets.map((s) => join(dirname(s), 'control.token')), join(root, 'control.token')])].filter((f) => existsSync(f));
}

export async function timeUnderLease(leaseFile: string, hubRoot: string, drawRun: (k: number) => Run): Promise<Timed> {
  const tokens = hubTokens(hubRoot);
  if (tokens.length) return { status: 'INCONCLUSIVE', reason: `a hub can lease the GPU here (${tokens.join(', ')}), and with one a GPU job holds the hub's lease, not the file ${leaseFile} this run takes, so a job holding it would go unseen` };
  const { idleMark, idleSince } = await perfLane();
  const lease = takeGpuLease(leaseFile);
  if (!lease.ok) return { status: 'INCONCLUSIVE', reason: lease.reason };
  try {
    const readings: Readings = { runs: [], loads: [], idle: [] };
    for (let k = 0; k <= RUNS; k++) {
      const start = loadavg()[0]!;
      const mark = idleMark();
      const run = drawRun(k);
      const idle = idleSince(mark);
      const end = loadavg()[0]!;
      if (!lease.ours()) return { status: 'INCONCLUSIVE', reason: `the machine's GPU lease (${leaseFile}) was taken by another job during ${k === 0 ? 'the warm-up' : `run ${k}`}` };
      if (k > 0) { readings.runs.push(run); readings.idle.push(idle); readings.loads.push({ start, end }); }
    }
    return { status: 'READ', ...readings };
  } finally { lease.release(); }
}

export async function judgeRuns(fingerprint: unknown, loads: Load[], idle: (number | null)[] | undefined): Promise<Verdict> {
  const { judgeLimit } = await perfLane();
  return judgeLimit({ limit: 1, runs: loads.map(() => 0), fingerprint, loads, idle });
}

export interface PassReading { p50: number; p95: number; frames: number; run_medians: number[] }
export interface Evidence {
  fingerprint: unknown;
  loads: Load[];
  idle?: (number | null)[];
  runs: number;
  settings: { name: string; passes: Record<string, PassReading> }[];
}

export function softShadowsCostLine(): string {
  const doc = readFileSync(join(REPO, 'docs', 'canvas-primitives.md'), 'utf8');
  const section = doc.split('#### Light policy: soft shadows')[1]?.split('\n#### ')[0];
  expect(section, 'docs/canvas-primitives.md has the section Light policy: soft shadows').toBeDefined();
  const cost = section!.split('\n').find((l) => l.startsWith('**Cost:**'));
  expect(cost, 'the soft shadows section has its Cost line').toBeDefined();
  return cost!;
}

export async function whyNotCarried(cost: string, e: Evidence): Promise<string> {
  const verdict = await judgeRuns(e.fingerprint, e.loads ?? [], e.idle);
  if (verdict.status !== 'PASS') return `the perf lane's judge doesn't count its runs (${verdict.status}): ${String(verdict.reason)}`;
  if (e.runs !== RUNS) return `it holds ${String(e.runs)} runs, not ${RUNS}`;
  const missing: string[] = [];
  for (const s of TIMED_SETTINGS) {
    const got = e.settings?.find((x) => x.name === s.name);
    if (!got) return `it times no setting "${s.name}"`;
    for (const p of s.passes) {
      const r = got.passes[p];
      if (!r || r.run_medians?.length !== RUNS) return `"${s.name}" holds no reading of ${p} over ${RUNS} runs`;
      for (const [label, v] of [['p50', r.p50], ['p95', r.p95]] as const) if (!cost.includes(v.toFixed(2))) missing.push(`${s.name} ${p} ${label} ${v.toFixed(2)}`);
    }
  }
  return missing.length ? `the Cost line lacks ${missing.join(', ')}` : '';
}
