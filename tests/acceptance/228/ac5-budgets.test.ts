import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, FLICKS, ID, MAX_TARGETS, REPO, around, arr, document, expectClean, fmt, inconclusive, isObject, judgeLimit, load, median, play, ramp, rect, timingProblem,
  useRender, validateBudgets, type Box, type JsonObject,
} from './helpers.ts';

const bins = useRender();
const TASK = { id: 'canvas-annotations', targets: { sixteen_over_one: 20, still_rebuilds: 0 } };
const LIMIT = TASK.targets.sixteen_over_one;
const TIMES = Array.from({ length: 70 }, (_, k) => Math.round((k * FLICKS) / 60));
const WARM = 10;
const cell = (k: number): Box => [60 + 90 * (k % 4), 60 + 70 * Math.floor(k / 4), 50, 40];

function growing(n: number): JsonObject {
  const last = n - 1;
  return document(`rebuild-over-${n}`, `A box around ${n} targets, one of which grows`, [960, 540], [
    ...Array.from({ length: n }, (_, k) => rect(`r${k}`, `a${String(k).padStart(2, '0')}`, cell(k), k === last ? { pivot: 'sw' } : undefined)),
    around('mark', 'b1', { target: Array.from({ length: n }, (_, k) => `r${k}`), shape: 'box' }),
  ], { channels: { grow: ramp(`items/r${last}/at/scale/0`, [[0, 1], [2, 2]]) } });
}
function rebuildMs(bin: string, n: number): number {
  const frames = play(bin, bins.dir(), growing(n), 'mark', TIMES);
  const timed = frames.slice(WARM);
  timed.forEach((f, k) => {
    expect(f.rebuilt, `over ${n} targets, frame ${k + WARM}, where a target grew, rebuilds`).toBe(true);
    expect(f.buildMs, `over ${n} targets, frame ${k + WARM} reports the time its rebuild took`).toBeGreaterThan(0);
  });
  return median(timed.map((f) => f.buildMs));
}
const ratio = (bin: string): number => rebuildMs(bin, MAX_TARGETS) / rebuildMs(bin, 1);

describe(`${AC[5]} the task's budgets`, () => {
  it(`${AC[5]} a rebuild over 16 targets takes at most 20 times one over a single target, recorded against the merge base and judged on the reference Mac`, async () => {
    expectClean(bins.debug(), [growing(1), growing(MAX_TARGETS)], bins.dir());
    const reading = ratio(bins.debug());

    const current = JSON.parse(readFileSync(join(REPO, 'benchmarks', 'budgets.json'), 'utf8')) as JsonObject;
    const task = arr(current['tasks'], 'budgets.json: tasks').filter(isObject).find((t) => t['id'] === TASK.id);
    expect(task, `benchmarks/budgets.json has the task ${TASK.id}`).toBeDefined();
    expect(task!['targets'], `${TASK.id} holds this criterion's targets`).toEqual(TASK.targets);
    expect(task!['margin'], `${TASK.id} compares with the merge base at the lane's margin`).toBe(0.5);
    expect(task!['criteria'], `${TASK.id} names this criterion, so the budget window measures it`).toContain(ID[5]);
    expect(String(task!['initialReason']), `${TASK.id} says why, naming #228`).toMatch(/#228\b/);
    const mergeBase = spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' });
    expect(mergeBase.status, `git merge-base HEAD origin/main: ${mergeBase.stderr}`).toBe(0);
    const base = spawnSync('git', ['show', `${mergeBase.stdout.trim()}:benchmarks/budgets.json`], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    expect(base.status, `the merge base's benchmarks/budgets.json: ${base.stderr}`).toBe(0);
    await expect(validateBudgets(current, JSON.parse(base.stdout) as JsonObject), 'the lane\'s validator accepts budgets.json against the merge base\'s').resolves.toBeUndefined();

    const problem = await timingProblem();
    if (problem) inconclusive(`one reading, debug build, load ${fmt(load())}: a rebuild over ${MAX_TARGETS} targets took ${fmt(reading)} times one over a single target (limit ${LIMIT}); a timing is judged only on a reference Mac at rest: ${problem}`);
    const release = bins.release();
    ratio(release);
    const runs: number[] = [];
    const loads: { start: number; end: number }[] = [];
    for (let k = 0; k < 5; k++) {
      const start = load();
      runs.push(ratio(release));
      loads.push({ start, end: load() });
    }
    console.log(`${ID[5]} a rebuild over ${MAX_TARGETS} targets against one over a single target, five release runs: ${runs.map(fmt).join(', ')}`);
    const verdict = await judgeLimit(LIMIT, runs, loads);
    expect(verdict['status'], `a rebuild over ${MAX_TARGETS} targets against ${LIMIT} times one over a single target: ${JSON.stringify(verdict)}`).not.toBe('FAIL');
    if (verdict['status'] !== 'PASS') inconclusive(`the five runs ${runs.map(fmt).join(', ')} at loads ${JSON.stringify(loads)}: ${JSON.stringify(verdict)}`);
  });
});
