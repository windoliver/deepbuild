import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { expect, test } from 'vitest';

const ID = '#2760.6dfadd78';
const LIMIT_MS = 0.3;
const RUNS = 5;
const ONE_CORE = 1000;
const TASK = 'canvas-water-rings';
const here = fileURLToPath(new URL('.', import.meta.url));
const root = join(here, '..', '..', '..');
const pin = pathToFileURL(join(here, 'pin.mjs')).href;

interface Load { start: number; end: number }
interface Run { rings_pond_gpu_ms?: unknown; bare_gpu_ms?: unknown; loadStart?: unknown; loadEnd?: unknown; idle?: unknown }
interface Report { task?: unknown; fingerprint?: { build?: { profile?: unknown } }; runs?: Run[] }
interface Verdict { status: string; reason?: string }
interface Judged { verdict: Verdict | null; fit: Verdict; load: number; cores: number }
interface JudgeInput { runs: number[] | null; fingerprint: unknown; loads: Load[]; idle: (number | null)[] }

function env(): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('VITEST')));
}

function lastJson(text: string): unknown {
  const last = text.trim().split('\n').filter((line) => line.startsWith('{')).at(-1);
  return last === undefined ? null : JSON.parse(last);
}

function bench() {
  return spawnSync(process.execPath, ['--import', pin, join(root, 'benchmarks', 'canvas.mjs'), 'water-rings'], {
    cwd: root,
    env: env(),
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    killSignal: 'SIGKILL',
    // deadline: the release builds of deep-gpu and the assembler, a warm-up and five runs of 600 frames, inside the lane's 20-minute cap
    timeout: 14 * 60_000,
  });
}

function judge(input: JudgeInput): Judged {
  const ran = spawnSync(process.execPath, ['--import', pin, join(here, 'judge.mjs')], {
    cwd: root,
    env: env(),
    encoding: 'utf8',
    input: JSON.stringify({ limit: LIMIT_MS, ...input }),
    // deadline: the judge reads the fingerprint tools and judges two calls; a minute bounds a hung sysctl or pmset
    timeout: 60_000,
  });
  expect(ran.status, `the judge child exits 0: ${ran.stderr ?? ''}`).toBe(0);
  const judged = lastJson(ran.stdout ?? '') as Judged | null;
  expect(judged, `the judge child prints its verdict: ${ran.stdout ?? ''}`).not.toBeNull();
  return judged as Judged;
}

const cores = (idle: number | null): string => (idle === null ? 'unread' : (idle / ONE_CORE).toFixed(2));

test(`${ID} 64 live rings on a pond that fills half a 1080p frame add under 0.3 ms of GPU over the same pond without rings, release deep-gpu, five runs judged on each run's idle cores`, (ctx) => {
  const ran = bench();
  const report = ran.status === 0 ? (lastJson(ran.stdout ?? '') as Report | null) : null;
  if (report === null) {
    const probe = judge({ runs: null, fingerprint: null, loads: [], idle: [] });
    const why = `node benchmarks/canvas.mjs water-rings exited ${ran.status} (${ran.signal ?? 'no signal'}): ${(ran.stderr ?? '').slice(-2000)}`;
    if (probe.fit.status !== 'PASS') return ctx.skip(`INCONCLUSIVE: the budget wasn't read on a machine the judge can't judge (${probe.fit.reason ?? probe.fit.status}); ${why}`);
    expect(report, `on a fit reference Mac the benchmark prints its report: ${why}`).not.toBeNull();
    return;
  }
  expect(report.task, 'the report is the rings task').toBe(TASK);
  expect(report.fingerprint?.build?.profile, 'only a release build is timed').toBe('release');
  const measured = report.runs ?? [];
  expect(measured.length, `five runs after a warm-up: ${JSON.stringify(measured)}`).toBe(RUNS);
  const runs = measured.map((r) => r.rings_pond_gpu_ms).filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0);
  expect(runs.length, `each run reads what the rings add in ms of GPU: ${JSON.stringify(measured)}`).toBe(RUNS);
  const loads: Load[] = measured.map((r) => ({ start: Number(r.loadStart), end: Number(r.loadEnd) }));
  const idle = measured.map((r) => (typeof r.idle === 'number' && Number.isFinite(r.idle) ? r.idle : null));
  const judged = judge({ runs, fingerprint: report.fingerprint, loads, idle });
  expect(judged.load > judged.cores, `the judge's one-minute load is pinned above the ${judged.cores} cores: ${judged.load}`).toBe(true);
  expect(loads.every((l) => l.start > judged.cores && l.end > judged.cores), `each run's recorded load is pinned above the ${judged.cores} cores: ${JSON.stringify(loads)}`).toBe(true);
  const verdict = judged.verdict;
  expect(verdict, 'the judge judged the five runs').not.toBeNull();
  if (verdict === null) return;
  const told = `64 live rings on the half-frame pond add ${runs.map((v) => v.toFixed(4)).join(', ')} ms of GPU against ${LIMIT_MS} ms, bare pond ${measured.map((r) => String(r.bare_gpu_ms)).join(', ')} ms, cores idle over each run ${idle.map(cores).join(', ')}, pinned one-minute loads ${loads.map((l) => `${l.start}-${l.end}`).join(', ')} on ${judged.cores} cores: ${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}`;
  console.log(told);
  expect(verdict.status, told).not.toBe('FAIL');
  expect(verdict.status, told).not.toBe('BLOCKED');
  if (verdict.status === 'PASS') return;
  const idleEveryRun = idle.every((c) => c !== null && c >= ONE_CORE);
  if (judged.fit.status === 'PASS' && idleEveryRun) {
    expect(verdict.status, `a fit reference Mac where every run left a core idle reads INCONCLUSIVE only if the judge read the load: ${told}`).toBe('PASS');
    return;
  }
  return ctx.skip(`INCONCLUSIVE ${told}`);
},
// deadline: the benchmark child's 14 minutes plus the judge's minute, well under the lane's 20-minute cap
16 * 60_000);
