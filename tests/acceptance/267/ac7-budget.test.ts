import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ARENA, CRITERIA, REPO, SHOWPIECE, TIMEOUT, ac, arenaDoc, drawnFrames, framesOf, inconclusive, judge, lane, loadNow, operatorMs, p95, requireGpu, run,
  timingProblem, useBins, useDir, view3dCall, writeJson, type JsonObject, type Load,
} from './helpers.ts';

const bins = useBins(['deep-gpu']);
const dir = useDir();
const TASK = {
  id: 'canvas-particle-landing', command: ['node', 'benchmarks/canvas.mjs', 'particle-landing'],
  targets: { landing_operator_ms: SHOWPIECE.operatorMs, landing_storage_bytes: SHOWPIECE.storageBytes },
};

function timedRun(what: string): { ms: number; load: Load; live: number[]; hashes: Set<string> } {
  const d = dir();
  const call = view3dCall({ doc: writeJson(d, 'arena.json', arenaDoc()), fps: ARENA.fps, from: ARENA.from, frames: ARENA.frames, timings: true, particles: ['paint'], particle_cull: 'none' });
  const start = loadNow();
  const [reply] = run(bins.bin('deep-gpu'), d, [call]);
  const end = loadNow();
  const frames = drawnFrames(reply!, what);
  expect(frames.length, `${what} drew ${ARENA.frames} frames`).toBe(ARENA.frames);
  const reported = framesOf(reply!, what, ['paint']).map((f) => f.particles.get('paint')!);
  return { ms: p95(frames.map((f) => operatorMs(f, what))), load: { start, end }, live: reported.map((p) => p.live), hashes: new Set(reported.map((p) => p.hash)) };
}

describe(`${ac(7)} the landing's operator time inside the showpiece's 4 ms`, () => {
  it(`${ac(7)} (task) benchmarks/budgets.json holds the task ${TASK.id} with the issue's 4 ms and 128 MB, compared with the merge base at the lane's margin, and it passes the lane's validator`, () => {
    const current = JSON.parse(readFileSync(join(REPO, 'benchmarks', 'budgets.json'), 'utf8')) as { tasks: JsonObject[] };
    const entry = current.tasks.find((t) => t['id'] === TASK.id);
    expect(entry, `benchmarks/budgets.json has the task ${TASK.id}`).toBeDefined();
    expect(entry!['command'], `${TASK.id} runs its mode of the canvas bench`).toEqual(TASK.command);
    expect(entry!['targets'], `${TASK.id} holds the issue's numbers`).toEqual(TASK.targets);
    expect(entry!['margin'], `${TASK.id} compares with the merge base at the lane's margin`).toBe(0.5);
    expect(entry!['criteria'], `${TASK.id} names this criterion, so the budget window measures it`).toContain(CRITERIA[7]);
    expect(String(entry!['initialReason']), `${TASK.id} says why, naming #267`).toMatch(/#267\b/);
    const mergeBase = spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' });
    expect(mergeBase.status, `git merge-base HEAD origin/main: ${mergeBase.stderr}`).toBe(0);
    const base = spawnSync('git', ['show', `${mergeBase.stdout.trim()}:benchmarks/budgets.json`], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    expect(base.status, `the merge base's benchmarks/budgets.json: ${base.stderr}`).toBe(0);
    expect(lane('b.validateBudgets(input.current, input.base); return "valid";', { current: current as unknown as JsonObject, base: JSON.parse(base.stdout) as JsonObject }), 'the lane\'s validator accepts budgets.json against the merge base\'s').toBe('valid');
  }, TIMEOUT);

  it(`${ac(7)} (operator time) 65,536 particles landing on the 94 × 62 m arena with five maps of two layers stay within 4 ms of operator time a frame, the 95th percentile of 300 frames in five runs after a warm-up, with the landing time recorded as a reading`, () => {
    requireGpu();
    const name = `${CRITERIA[7]} reading: landing operator time (ms a frame, p95 of ${ARENA.frames} frames)`;
    const first = timedRun('the arena, the warm-up run');
    expect(first.live.filter((n) => n !== ARENA.count).length, `frames of the warm-up run without all ${ARENA.count} particles live`).toBe(0);
    expect(first.hashes.size, 'the warm-up run\'s frames hold different evaluated data: the particles land while they are timed').toBeGreaterThan(ARENA.frames / 10);
    const problem = timingProblem();
    if (problem) {
      console.log(`${name}: ${first.ms.toFixed(4)} in one run, the load at its start and end ${first.load.start.toFixed(2)}-${first.load.end.toFixed(2)}`);
      inconclusive(`${name} is ${first.ms.toFixed(4)} against ${SHOWPIECE.operatorMs} in one run at load ${first.load.start.toFixed(2)}-${first.load.end.toFixed(2)}, which counts only on a reference Mac at rest: ${problem}`);
    }
    const runs = [1, 2, 3, 4, 5].map((k) => timedRun(`the arena, timed run ${k}`));
    judge(name, SHOWPIECE.operatorMs, runs.map((r) => r.ms), runs.map((r) => r.load));
  }, TIMEOUT);
});
