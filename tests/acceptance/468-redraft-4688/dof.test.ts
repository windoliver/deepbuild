import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { budgetsText } from '../../../scripts/budget-tasks.mjs';
import { type Fingerprint, HERE, ID, PLANTED, REPO, type JsonObject, type JsonValue, arr, judge, num, obj, onMetal, settle, show, useReleaseGpu } from './helpers.ts';

const TASK = 'canvas-lens-focus';
const COMMAND = ['node', 'benchmarks/canvas.mjs', 'lens-focus'];
const LIMIT = 0.8;
const gpu = useReleaseGpu();

describe(`${ID} depth of field with 64 taps at 1080p`, () => {
  it(`${ID} dof with 64 taps costs under 0.8 ms of GPU a frame at 1080p, in five runs of the perf lane's canvas-lens-focus task judged by the cores each run left idle`, async (ctx) => {
    const tasks = (JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json'))) as { tasks: JsonObject[] }).tasks;
    const task = tasks.find((t) => t['id'] === TASK);
    expect(task, `benchmarks/budgets.json holds the task ${TASK}, which the perf lane compares with the merge base`).toBeDefined();
    expect(task!['command'], `${TASK} runs the lens-focus mode of the canvas bench`).toEqual(COMMAND);
    expect(obj(task!['targets'], `${TASK}.targets`)['dof_gpu_ms'], `${TASK} holds the issue's 0.8 ms`).toBe(LIMIT);
    expect(arr(task!['criteria'], `${TASK}.criteria`), `${TASK} names the criterion it proves`).toContain(ID);

    onMetal(ctx);
    gpu();
    const env: NodeJS.ProcessEnv = { ...process.env, LOAD_468_PLANTED: String(PLANTED) };
    env['NODE_OPTIONS'] = [process.env['NODE_OPTIONS'] ?? '', `--import=${pathToFileURL(join(HERE, 'plant-load.mjs')).href}`].join(' ').trim();
    // deadline: a warm-up and five runs, each a fresh deep-gpu drawing 600 frames at 1080p
    const run = spawnSync(COMMAND[0]!, COMMAND.slice(1), { cwd: REPO, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 900_000, killSignal: 'SIGKILL' });
    if (run.error) throw Error(`BLOCKED: ${COMMAND.join(' ')}: ${run.error.message}`);
    if (/unsupported_platform/.test(`${run.stdout}${run.stderr}`)) ctx.skip(`INCONCLUSIVE: deep-gpu reports unsupported_platform: ${(run.stderr ?? '').slice(-500)}`);
    expect(run.status, `${COMMAND.join(' ')} exited 0; stderr: ${(run.stderr ?? '').slice(-3000)}`).toBe(0);
    const line = (run.stdout ?? '').split('\n').filter((l) => l.startsWith('{')).at(-1) ?? 'null';
    const report = obj(JSON.parse(line) as JsonValue, `${TASK}'s report`);
    expect(report['task'], `the report is ${TASK}'s: ${show(report)}`).toBe(TASK);
    const runs = arr(report['runs'], `${TASK}'s runs`).map((r, i) => obj(r, `run ${i + 1}`));
    expect(runs.length, `${TASK} reports five runs after its warm-up`).toBe(5);
    const dof = runs.map((r, i) => num(r['dof_gpu_ms'], `run ${i + 1}'s dof_gpu_ms`));
    for (const [i, r] of runs.entries()) expect(num(r['plain_gpu_ms'], `run ${i + 1}'s plain_gpu_ms`), `run ${i + 1} drew the plain stage on the GPU`).toBeGreaterThan(0);
    const loads = runs.map((r, i) => ({ start: num(r['loadStart'], `run ${i + 1}'s loadStart`), end: num(r['loadEnd'], `run ${i + 1}'s loadEnd`) }));
    const idle = runs.map((r) => (typeof r['idle'] === 'number' ? r['idle'] : null));
    const machine = obj(report['fingerprint'], `${TASK}'s fingerprint`) as unknown as Fingerprint;
    const judged = await judge('dof with 64 taps, added GPU ms a frame at 1080p', LIMIT, dof, machine, loads, idle);
    await settle(ctx, machine, [judged]);
  });
});
