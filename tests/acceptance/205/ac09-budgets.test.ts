import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, REPO, TIMEOUT, answered, assetsOf, checkCall, criterion, gitEnv, lane, objOr, requireGpu, runGpu, runShow, shown, sourcePass, useBin, useDir, writeAsset,
  type JsonObject,
} from './helpers.ts';
import { LONG_LINES, lineCount, longWgsl } from './fixtures.ts';
import { bulkManifest, writePack } from './packs.ts';

const gpu = useBin('deep-gpu');
const show = useBin('deep-show');
const dir = useDir();
const BUDGET_TARGETS = { lower_ms: 2, pack_check_ms: 1000, gpu_time_ratio: 0.02 };

describe(`${AC[9]} the subset's budgets, untimed`, () => {
  it(`${AC[9]} budgets.json holds a task for this criterion with the issue's three numbers, compared with the merge base, and the lane's validator accepts it`, () => {
    const current = JSON.parse(readFileSync(join(REPO, 'benchmarks', 'budgets.json'), 'utf8')) as { tasks: JsonObject[] };
    const tasks = current.tasks.filter((t) => Array.isArray(t['criteria']) && t['criteria'].includes(criterion(9)));
    expect(tasks.length, `benchmarks/budgets.json has one task proving ${criterion(9)}`).toBe(1);
    const task = tasks[0]!;
    expect(task['targets'], 'the task holds the issue\'s numbers: 2 ms to lower 300 lines, 1 s for the pack check, 2% of GPU time').toEqual(BUDGET_TARGETS);
    expect(String(task['initialReason'] ?? ''), 'the task says why, naming #205').toMatch(/#205\b/);
    const mergeBase = spawnSync('git', ['merge-base', 'HEAD', 'origin/main'], { cwd: REPO, encoding: 'utf8', env: gitEnv() });
    expect(mergeBase.status, `git merge-base HEAD origin/main: ${mergeBase.stderr}`).toBe(0);
    const base = spawnSync('git', ['show', `${mergeBase.stdout.trim()}:benchmarks/budgets.json`], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: gitEnv() });
    expect(base.status, `the merge base's benchmarks/budgets.json: ${base.stderr}`).toBe(0);
    expect(lane('b.validateBudgets(input.current, input.base); return "valid";', { current: current as unknown as JsonObject, base: JSON.parse(base.stdout) as JsonObject }), 'the lane\'s validator accepts budgets.json against the merge base\'s').toBe('valid');
  }, TIMEOUT);

  it(`${AC[9]} a ${LONG_LINES}-line source is parsed and lowered off the UI thread, and a pack of 50 graphs and 50 step functions answers its check's time`, () => {
    requireGpu();
    const out = dir();
    const text = longWgsl(0);
    expect(lineCount(text), `the source is ${LONG_LINES} lines`).toBe(LONG_LINES);
    const source = writeAsset(out, text, 'wgsl');
    const reply = answered(runGpu(gpu(), out, [checkCall(sourcePass('long-source', {}, source), { assets: assetsOf(source) })])[0], `the ${LONG_LINES}-line source`);
    expect(reply['outcome'], `the ${LONG_LINES}-line source checks: ${shown(reply['issues'] ?? null)}`).toBe('accepted');
    const timing = objOr(reply['timing']);
    expect(typeof timing['lower_ms'] === 'number' && timing['lower_ms'] > 0, `timing.lower_ms is the parse and lowering's time: ${shown(timing)}`).toBe(true);
    expect(typeof timing['lower_thread'] === 'string' && timing['lower_thread'] !== timing['ui_thread'], `the source is lowered off the UI thread: ${shown(timing)}`).toBe(true);
    const installed = runShow(show(), { evidence: dir(), packs: [], calls: [{ call: 'install_pack', id: 'deepbuild/bulk', dir: writePack(out, 'bulk-1.0.0', bulkManifest()) }] })[0]!;
    expect([installed['outcome'], installed['issues']], `bulk@1's pack check admits it: ${shown(installed)}`).toEqual(['installed', []]);
    expect(typeof installed['check_ms'] === 'number' && installed['check_ms'] > 0, `install_pack answers the pack check's time: ${shown(installed['check_ms'])}`).toBe(true);
  }, TIMEOUT);
});
