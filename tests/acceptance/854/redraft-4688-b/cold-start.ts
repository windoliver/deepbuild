import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const CRITERION = '#854.0393e70f';
export const FIRST_SETTLED_MS = 300;
export const RUNS = 5;
export const ONE_CORE = 1000;
export const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../../', import.meta.url)));

export type Pipeline = { name: string; on_first_frame: boolean };
export type Run = { ms: number; pipelines: Pipeline[]; loadStart: number; loadEnd: number; idle: number | null };
export type Report = { task: string; fingerprint: { build?: { profile?: string } } & Record<string, unknown>; fixture?: string; runs: Run[] };
export type Target = { status: string; limit: number; runs: number[]; reason?: string };
export type Verdict = { task: string; status: string; profile: string | null; targets: Record<string, Target>; reason?: string };

export const REFERENCE_MAC = {
  model: 'Mac15,7', chip: 'Apple M3 Pro', memoryBytes: 36 * 2 ** 30, power: 'ac', lowPowerMode: false, thermalState: 'nominal', macosBuild: '23H723',
  build: { profile: 'release', toolchain: 'rustc 1.0.0' },
};

const UNSET = /^(?:DEEP_|PLANT_|NODE_TEST_CONTEXT$|NODE_OPTIONS$|VITEST)/;
const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([name]) => !UNSET.test(name)));

const lastJson = (stdout: string) => {
  const line = stdout.trim().split('\n').reverse().find((l) => l.trim().startsWith('{'));
  return line === undefined ? null : JSON.parse(line);
};

export function buildReleaseDeepGpu(): string | null {
  const built = spawnSync(process.execPath, ['scripts/throttle.mjs', 'build', '--', 'cargo', 'build', '--locked', '--release', '-p', 'deep-gpu-layer', '--bin', 'deep-gpu'],
    { cwd: CHECKOUT, env: cleanEnv(), encoding: 'utf8', maxBuffer: 1 << 28, timeout: 3_600_000 });
  return built.status === 0 ? null : `BLOCKED: the release deep-gpu build exited ${built.status ?? built.signal}: ${`${built.stdout}${built.stderr}`.slice(-3000)}`;
}

export function coldStart(planted?: string): Report {
  const args = ['benchmarks/canvas.mjs', 'replica-cold-start', ...(planted ? ['--planted', planted] : [])];
  const ran = spawnSync(process.execPath, args, { cwd: CHECKOUT, env: cleanEnv(), encoding: 'utf8', maxBuffer: 1 << 28, timeout: 1_800_000 });
  if (ran.status !== 0) throw Error(`BLOCKED: node ${args.join(' ')} exited ${ran.status ?? ran.signal}: ${ran.stderr.slice(-3000)}`);
  const report = lastJson(ran.stdout);
  if (report === null) throw Error(`BLOCKED: node ${args.join(' ')} printed no report: ${ran.stdout.slice(-2000)}`);
  return report as Report;
}

export function judge(current: Report): Verdict {
  const ran = spawnSync(process.execPath, ['benchmarks/canvas.mjs', 'judge'], { cwd: CHECKOUT, env: cleanEnv(), input: JSON.stringify({ current }), encoding: 'utf8', timeout: 120_000 });
  if (ran.status !== 0) throw Error(`node benchmarks/canvas.mjs judge exited ${ran.status ?? ran.signal}: ${ran.stderr.slice(-3000)}`);
  const verdict = lastJson(ran.stdout);
  if (verdict === null) throw Error(`node benchmarks/canvas.mjs judge printed no verdict: ${ran.stdout.slice(-2000)}`);
  return verdict as Verdict;
}

export const firstFramePipelines = (report: Report) => [...new Set(report.runs.flatMap((r) => (r.pipelines ?? []).filter((p) => p.on_first_frame).map((p) => p.name)))];

export const shownRuns = (report: Report) => report.runs.map((r, k) =>
  `run ${k + 1}: ${Number.isFinite(r.ms) ? r.ms.toFixed(1) : String(r.ms)} ms, idle ${r.idle === null ? 'unread' : `${r.idle / 1000} cores`}, load ${r.loadStart} to ${r.loadEnd}`).join('; ');

export function syntheticRuns({ ms, idle, load }: { ms: number[]; idle: (number | null)[]; load: number }): Report {
  return {
    task: 'replica-cold-start',
    fingerprint: REFERENCE_MAC,
    fixture: 'benchmarks/canvas/figure.json',
    runs: ms.map((value, k) => ({ ms: value, pipelines: [{ name: 'view3d-color', on_first_frame: false }], loadStart: load, loadEnd: load, idle: idle[k] ?? null })),
  };
}
