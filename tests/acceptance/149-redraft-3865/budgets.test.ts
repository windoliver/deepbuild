import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, DIMS, FAMILIES, FAMILY_SIZE, REPO, arr, fixtureRel, inconclusive, none, num, obj, requireMetal, shown, type Family, type JsonObject, type JsonValue,
} from '../149/helpers.ts';

const ID = AC[10];
const LANE_MARGIN = 0.5;
const FRAMES = { id: 'canvas-drawn-frames', mode: 'drawn-frames', targets: { frame_gpu_p95_ms: 10, frame_cpu_p95_ms: 4 } };
const PAPER = { id: 'canvas-paper-cost', mode: 'paper-cost', targets: { paper_added_gpu_ms: 0.2 } };
const REDRAFTED_STROKES = 'tests/acceptance/149-redraft-3865/fixtures/families/strokes.json';

const playedFixture = (f: Family): string => (f === 'strokes' ? REDRAFTED_STROKES : fixtureRel(`families/${f}.json`));

interface Judged { status: string; limit: number; runs: number[]; reason?: string }
type JudgeLimit = (args: { limit: number; runs: number[]; fingerprint: JsonValue; loads: JsonValue[] }) => Judged;
async function judgeByLane(name: string, limit: number, runs: number[], fingerprint: JsonValue, loads: JsonValue[]): Promise<void> {
  const { judgeLimit } = (await import(join(REPO, 'scripts/benchmark.mjs'))) as { judgeLimit: JudgeLimit };
  const verdict = judgeLimit({ limit, runs, fingerprint, loads });
  const line = `${name}: ${verdict.status} ${runs.map((r) => r.toFixed(3)).join(', ')} against ${limit}, the load at each run's start and end ${shown(loads)}${verdict.reason ? ` (${verdict.reason})` : ''}`;
  console.log(line);
  if (verdict.status === 'PASS') return;
  expect(verdict.status, `FAIL: ${line}`).not.toBe('FAIL');
  inconclusive(line);
}
const loadsOf = (report: JsonObject): JsonValue[] => arr(report['runs'], 'runs').map((run, i) => {
  const r = obj(run, `run ${i}`);
  return r['loadStart'] === undefined || r['loadEnd'] === undefined ? null : { start: r['loadStart'], end: r['loadEnd'] };
});

function runModeReport(task: { id: string; mode: string }): JsonObject {
  const args = ['benchmarks/canvas.mjs', task.mode];
  const r = spawnSync(process.execPath, args, { cwd: REPO, encoding: 'utf8', timeout: 3_600_000, killSignal: 'SIGKILL', maxBuffer: 512 * 1024 * 1024 });
  expect(r.error, `node ${args.join(' ')} ran: ${r.error?.message}`).toBeUndefined();
  expect(r.status, `node ${args.join(' ')} exits 0; stderr: ${(r.stderr ?? '').slice(-3000)}`).toBe(0);
  const lines = (r.stdout ?? '').split('\n').filter((l) => l.trim() !== '');
  let last: JsonValue = null;
  try { last = lines.length ? (JSON.parse(lines.at(-1)!) as JsonValue) : null; } catch { last = null; }
  const report = obj(last ?? undefined, `node ${args.join(' ')}: its report (the last stdout line)`);
  expect(report['task'], 'the report names its budgets.json task').toBe(task.id);
  expect(obj(obj(report['fingerprint'], 'fingerprint')['build'], 'fingerprint.build')['profile'], 'the timed binaries are a release build').toBe('release');
  expect(arr(report['runs'], 'report: runs').length, 'five runs after a warm-up').toBe(5);
  return report;
}
const p95 = (xs: number[]): number => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil(0.95 * s.length) - 1)]!; };
const median = (xs: number[]): number => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]!; };
interface Timed { gpu: number[]; cpu: number[] }
function timedFrames(v: JsonValue | undefined, what: string, problems: string[]): Timed {
  const frames = arr(obj(v, what)['frames'], `${what}: frames`).map((f, k) => obj(f, `${what} frame ${k}`));
  const gpu = frames.map((f, k) => num(f['gpu_ms'], `${what} frame ${k}: gpu_ms`));
  const cpu = frames.map((f, k) => num(f['cpu_ms'], `${what} frame ${k}: cpu_ms`));
  if (frames.length < 300) problems.push(`${what} times ${frames.length} frames, not at least 300`);
  if (gpu.some((g) => !(g > 0)) || cpu.some((c) => !(c > 0))) problems.push(`${what} has a frame that took no GPU or CPU time, so it wasn't drawn`);
  return { gpu, cpu };
}

describe(`${ID} the drawn looks' budgets`, () => {
  it(`${ID} budgets.json has both tasks, with the issue's numbers, the lane's margin against the merge base, and passes the lane's validator`, async () => {
    const current = JSON.parse(readFileSync(join(REPO, 'benchmarks/budgets.json'), 'utf8')) as { tasks: JsonObject[] };
    const { validateBudgets } = (await import(join(REPO, 'scripts/benchmark.mjs'))) as { validateBudgets(current: unknown, base: unknown): void };
    const base = execFileSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' }).trim();
    validateBudgets(current, JSON.parse(execFileSync('git', ['show', `${base}:benchmarks/budgets.json`], { cwd: REPO, encoding: 'utf8' })));
    for (const task of [FRAMES, PAPER]) {
      const entry = current.tasks.find((t) => t['id'] === task.id);
      expect(entry, `budgets.json has the task ${task.id}`).toBeDefined();
      expect(entry!['command'], `${task.id} runs its mode of the canvas bench`).toEqual(['node', 'benchmarks/canvas.mjs', task.mode]);
      expect(entry!['targets'], `${task.id} holds the issue's numbers`).toEqual(task.targets);
      expect(entry!['margin'], `${task.id} compares with the merge base at the lane's margin`).toBe(LANE_MARGIN);
      expect(String(entry!['initialReason']), `${task.id} says why, naming #149`).toMatch(/#149/);
    }
  });

  it(`${ID} each family's fixture, in 2D and 3D at 1080p, plays within the showpiece budget: worst p95 per run, in five runs`, async () => {
    requireMetal();
    const report = runModeReport(FRAMES);
    const problems: string[] = [];
    const gpu: number[] = []; const cpu: number[] = [];
    arr(report['runs'], 'runs').forEach((run, i) => {
      const families = obj(obj(run, `run ${i}`)['families'], `run ${i}: families`);
      let g = 0; let c = 0;
      for (const f of FAMILIES) for (const d of DIMS) {
        const entry = obj(families[f], `run ${i}: ${f}`)[d];
        if (obj(entry, `run ${i}: ${f} ${d}`)['fixture'] !== playedFixture(f)) problems.push(`run ${i + 1}: ${f} ${d} plays ${shown(obj(entry, 'entry')['fixture'])}, not ${playedFixture(f)}`);
        if (shown(obj(entry, `run ${i}: ${f} ${d}`)['size']) !== shown([...FAMILY_SIZE])) problems.push(`run ${i + 1}: ${f} ${d} isn't drawn at 1080p`);
        const t = timedFrames(entry, `run ${i + 1}: ${f} ${d}`, problems);
        g = Math.max(g, p95(t.gpu)); c = Math.max(c, p95(t.cpu));
      }
      gpu.push(g); cpu.push(c);
    });
    none(problems, 'the report');
    const fingerprint = report['fingerprint']!;
    const loads = loadsOf(report);
    await judgeByLane(`${ID} worst family's p95 frame CPU (ms)`, FRAMES.targets.frame_cpu_p95_ms, cpu, fingerprint, loads);
    await judgeByLane(`${ID} worst family's p95 frame GPU (ms)`, FRAMES.targets.frame_gpu_p95_ms, gpu, fingerprint, loads);
  });

  it(`${ID} paper adds under 0.2 ms of GPU a frame at 1080p, in five runs`, async () => {
    requireMetal();
    const report = runModeReport(PAPER);
    const problems: string[] = [];
    const added = arr(report['runs'], 'runs').map((run, i) => {
      const r = obj(run, `run ${i}`);
      if (r['fixture'] !== fixtureRel('families/paper.json')) problems.push(`run ${i + 1} plays ${shown(r['fixture'])}`);
      if (typeof r['paper_hash'] !== 'string' || r['paper_hash'] === r['flat_hash']) problems.push(`run ${i + 1}: the two sides drew the same pixels, so nothing was timed`);
      return median(timedFrames(r['paper'], `run ${i + 1} with paper`, problems).gpu) - median(timedFrames(r['flat'], `run ${i + 1} on a flat ground`, problems).gpu);
    });
    none(problems, 'the report');
    await judgeByLane(`${ID} paper's added GPU (ms a frame)`, PAPER.targets.paper_added_gpu_ms, added, report['fingerprint']!, loadsOf(report));
  });
});
