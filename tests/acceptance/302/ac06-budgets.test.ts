import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ID, REPO, TIMEOUT, arr, caught, criterion, fmt, isObject, isStick, listed, load, padOp, prebuild, runInput, validateBudgets, type JsonObject,
} from './helpers.ts';
import { fineStick, still, sweep } from './fixtures.ts';
import { budgetsShownAt, budgetsText } from '../../../scripts/budget-tasks.mjs';

const CRITERION = "Budgets, on the reference Mac in the local preflight, compared with the merge base: a fine stick held still writes no entries, and one swept for 10 s writes at most 600 at 60 Hz, where a planted stick that writes each frame at 120 frames a second writes 1,200 and fails, naming the stick; the track's bytes are recorded as a reading";
const AC = criterion(6, CRITERION);

prebuild('deep-input');

const TASK = { id: 'canvas-fine-sticks', targets: { still_entries: 0, sweep_entries: 600 } };
const SECONDS = 10;
const MOST = 600;
const PLANTED = 'stick_fine_writes_each_frame';
const SPAN = `${SECONDS + 5}s`;
const COARSE_END = 64;

function sticksOf(readings: { t: number; value: [number, number] }[], fps: number, what: string, planted?: string): { count: number; bytes: number; first: string; widest: number } {
  const ops = readings.map((r) => padOp(r.value, r.t));
  const run = runInput(fineStick(SPAN).document, [fps], ops, what, planted)[0]!;
  const sticks = run.track.filter(isStick);
  const widest = Math.max(0, ...sticks.map((e) => (isObject(e.value) ? Math.abs(Number(e.value['x'])) : 0)));
  return { count: sticks.length, bytes: Buffer.byteLength(JSON.stringify(run.raw)), first: listed(sticks.slice(0, 2)), widest };
}
const sweepFailures = (count: number, fps: number, first: string): string[] => (count > MOST || count === 0
  ? [`the stick left writes ${count} entries in the ${SECONDS} s sweep at ${fps} frames a second (first ${first}), want at most ${MOST} and at least one`]
  : []);

describe(`${AC} the fine stick's budgets`, () => {
  it(`${AC} a fine stick held still writes no entries, and one swept for 10 s writes at most 600 at 60 Hz`, () => {
    const held = sticksOf(still(SECONDS), 60, 'the fine stick held still for 10 s');
    expect(held.count, `the fine stick held still for 10 s writes ${held.count} entries (first ${held.first}), want none`).toBe(0);
    const swept = sticksOf(sweep(SECONDS), 60, 'the fine stick swept for 10 s');
    expect(sweepFailures(swept.count, 60, swept.first), 'the 10 s sweep at 60 frames a second').toEqual([]);
    expect(swept.widest, `the swept stick's entries reach x ${swept.widest} at most, inside the coarse range of 64; a fine stick's sweep to 0.95 reaches past it`).toBeGreaterThan(COARSE_END);
  }, TIMEOUT);

  it(`${AC} planted ${PLANTED}: a stick that writes each frame at 120 frames a second writes 1,200 and fails, naming the stick`, () => {
    const swept = sticksOf(sweep(SECONDS), 120, `the fine stick swept for 10 s, planted ${PLANTED}`, PLANTED);
    caught(sweepFailures(swept.count, 120, swept.first), /the stick left writes 1200 entries in the 10 s sweep at 120 frames a second/, `planted ${PLANTED}`);
  }, TIMEOUT);

  it(`${AC} the task is in budgets.json against the merge base, and the track's bytes are recorded as a reading`, async () => {
    const current = JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json'))) as JsonObject;
    const task = arr(current['tasks'], 'budgets.json: tasks').filter(isObject).find((t) => t['id'] === TASK.id);
    expect(task, `benchmarks/budgets.json has the task ${TASK.id} (README: What the implementer adds)`).toBeDefined();
    expect(task!['targets'], `${TASK.id} holds this criterion's counts`).toEqual(TASK.targets);
    expect(task!['margin'], `${TASK.id} compares with the merge base at the lane's margin`).toBe(0.5);
    expect(task!['criteria'], `${TASK.id} names this criterion`).toContain(ID[6]);
    expect(String(task!['initialReason']), `${TASK.id} says why, naming #302`).toMatch(/#302\b/);
    const mergeBase = spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8' });
    expect(mergeBase.status, `git merge-base HEAD origin/main: ${mergeBase.stderr}`).toBe(0);
    const base = budgetsShownAt(REPO, mergeBase.stdout.trim());
    expect(base.status, `the merge base's benchmarks/budgets.json: ${base.stderr}`).toBe(0);
    await expect(validateBudgets(current, JSON.parse(base.stdout) as JsonObject), 'the lane\'s validator accepts budgets.json against the merge base\'s').resolves.toBeUndefined();
    const swept = sticksOf(sweep(SECONDS), 60, 'the fine stick swept for 10 s');
    expect(swept.bytes, 'the reading is taken').toBeGreaterThan(0);
    console.log(`${ID[6]} a reading that decides nothing (load ${fmt(load())}): the track of the 10 s sweep of the fine stick at 60 frames a second holds ${swept.count} stick entries, ${swept.bytes} B as deep-input gives the track (JSON)`);
  }, TIMEOUT);
});
