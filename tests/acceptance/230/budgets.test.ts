import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, H264_AAC, IN, LONG, REPO, containerRuntime, delivered, exportCall, film, image, inconclusive, keep, loadProblem, needRecipe, num, obj, openh264, show, showIn,
  stageFilm, useWork, type Platform,
} from './helpers.ts';
import { budgetsText } from '../../../scripts/budget-tasks.mjs';

const work = useWork();
const ID = AC[7].split(' ')[1]!;
const ESTIMATE = 120;
const TARGET = 'export_1080p30_seconds';
const FRAMES = 360;
const RUNNER = { cpus: 4, memory: '8g', memoryBytes: 7 * 2 ** 30 };

interface Task { id: string; criteria?: string[]; targets?: Record<string, number>; changeReason?: string }
function budget(): { task: Task; seconds: number } {
  const manifest = JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json'))) as { tasks: Task[] };
  const named = manifest.tasks.filter((t) => (t.criteria ?? []).includes(ID));
  expect(named.length, `benchmarks/budgets.json has one task whose criteria name ${ID}`).toBe(1);
  const task = named[0]!;
  const seconds = task.targets?.[TARGET];
  expect(typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0, `the task ${task.id} holds the budget as targets.${TARGET}, in seconds: ${JSON.stringify(task.targets ?? null)}`).toBe(true);
  return { task, seconds: seconds! };
}

describe(`${AC[7]} budgets: the 12 s fixture film at 1080p30 exports in under 120 s on a 4-vCPU, 8 GB x86_64 runner`, () => {
  it(`${AC[7]} the perf lane's task for ${ID} holds the issue's 120 s, or the reason its first measurement moved it once`, () => {
    const { task, seconds } = budget();
    if (seconds !== ESTIMATE) expect((task.changeReason ?? '').trim(), `the budget reads ${seconds} s, not the issue's ${ESTIMATE} s, so the task says why its first measurement moved it`).not.toBe('');
  }, LONG);

  it(`${AC[7]} one export of the 12 s fixture film at 1920 × 1080 and 30 fps as H.264 with AAC, in a container held to 4 CPUs and 8 GB, is delivered whole and takes less than the budget from the command to the file`, async () => {
    needRecipe();
    const machine = containerRuntime();
    const platform: Platform = machine.arch === 'x86_64' ? 'linux/amd64' : 'linux/arm64';
    const img = image(platform, 'gpu', work);
    const { seconds: limit } = budget();
    const fetched = await openh264(img, work);
    const w = work();
    const before = loadProblem();
    const started = Date.now();
    const [shown, exported] = showIn(img, w, [
      film(stageFilm(w.evidence)), exportCall({ out: `${IN.out}/film.mp4`, size: [1920, 1080], frame_rate: [30, 1], ...H264_AAC }),
    ], 'the 12 s fixture film at 1080p30', { openh264: fetched, cpus: RUNNER.cpus, memory: RUNNER.memory });
    const outside = (Date.now() - started) / 1000;
    const after = loadProblem();
    expect(shown!['outcome'], `the 12 s fixture film is presented: ${show(shown)}`).toBe('presented');
    const receipt = delivered(exported!, 'the 12 s fixture film at 1080p30');
    expect([receipt['size'], receipt['frame_rate'], receipt['frames']], 'the delivery is 1920 × 1080 at 30 fps, 360 frames').toEqual([[1920, 1080], [30, 1], FRAMES]);
    const wall = num(obj(receipt['timing'], 'receipt.timing')['wall'], 'receipt.timing.wall');
    expect(wall > 0 && wall <= outside, `the receipt's wall, ${wall} s from the command to the file, lies within the ${outside.toFixed(1)} s the whole run took from outside`).toBe(true);
    const reading = { reading: 'export.1080p30.wall', value: wall, unit: 's', source: { platform, adapter: receipt['adapter'] ?? null, encoder: receipt['encoder'] ?? null, runtime: machine, held_to: RUNNER }, as_of: new Date().toISOString(), outside_s: outside, limit_s: limit };
    keep('budget-reading.json', `${JSON.stringify(reading, null, 2)}\n`);
    console.log(`${AC[7]} reading: ${JSON.stringify(reading)}`);
    const off = [
      machine.arch === 'x86_64' ? null : `the container runtime is ${machine.arch}, not x86_64`,
      machine.cpus >= RUNNER.cpus ? null : `the runtime has ${machine.cpus} CPUs, fewer than 4`,
      machine.memoryBytes >= RUNNER.memoryBytes ? null : `the runtime has ${(machine.memoryBytes / 2 ** 30).toFixed(1)} GiB, less than 8 GB`,
      before, after,
    ].filter((p): p is string => p !== null);
    if (off.length) inconclusive(`the export took ${wall.toFixed(1)} s against ${limit} s, a reading and not a budget result: ${off.join('; ')}; a quiet 4-vCPU, 8 GB x86_64 Linux runner decides it`);
    expect(wall, `the export takes under ${limit} s on the runner`).toBeLessThan(limit);
  }, LONG);
});
