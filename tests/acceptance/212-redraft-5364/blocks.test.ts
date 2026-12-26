import { availableParallelism } from 'node:os';
import { expect, it } from 'vitest';
import {
  APP_120_4MS, TEST_MS, WEB_120_4MS, bakeRows, brief, budgetCall, budgetOf, ceilingFailures, countFor, expectNoProblems, expectProblemNaming,
  fuelPerLoop, isObject, logicAnswers, loops, pieceOf, showAnswers, type JsonObject,
} from '../546-redraft-5364/deep.ts';

const ID = '#212.2d7c9aa4';
const BLOCKS = 8;
const THREADS = 4;
const STEP = 800_000;
const BLOCK = 850_000;
const JOIN = 100_000;

function crowd(): JsonObject {
  const cal = fuelPerLoop();
  const light = countFor(1_000, cal);
  const program = loops({ step: [light, countFor(STEP, cal), light], block: [light, countFor(BLOCK, cal), light], join: [light, countFor(JOIN, cal), light] });
  return pieceOf({ crowd: { program, params: { step_rate: 120, writes: { acc: { type: 'i32' } }, budget: { fuel: 1_000_000 }, parallel: { blocks: BLOCKS, fuel: 900_000 } } } }, { seed: 212, class: 'showpiece' });
}

it(`${ID} a showpiece step of 0.8M fuel, 8 blocks of 0.85M and a join of 0.1M at 120 Hz passes logic.budget in the app on 4 threads and fails it on the web, naming the host web, the step and the ceiling`, () => {
  const piece = crowd();
  const [baked, judged] = logicAnswers([{ call: 'bake', piece, track: [], steps: 3 }, budgetCall(piece, 3, ['app', 'web'])]);
  const row = bakeRows(baked!, 'crowd', 'the crowd bake').find((r) => r.step === 1)!;
  const blocks = row.blocks ?? [];
  expect(blocks.length, `step 1 records each of its 8 blocks' fuel: ${brief(row)}`).toBe(BLOCKS);
  expect(blocks.every((f) => Math.abs(f - BLOCK) <= 5_000), `each block uses about 850,000 fuel: ${blocks.join(', ')}`).toBe(true);
  const whole = row.fuel;
  expect(Math.abs(whole - (STEP + BLOCKS * BLOCK + JOIN)) <= 20_000, `the step's whole fuel is about 7,700,000: ${whole}`).toBe(true);
  const dealt = Array.from({ length: THREADS }, (_, t) => blocks.filter((_, b) => b % THREADS === t).reduce((s, f) => s + f, 0));
  const critical = whole - blocks.reduce((s, f) => s + f, 0) + Math.max(...dealt);

  const b = budgetOf(judged!, 'logic.budget of the crowd on [app, web]');
  const counted = b.items['crowd']?.['counted'];
  expect(counted, 'logic.budget counts the step\'s critical path on 4 threads in the app and its whole fuel on the web').toEqual({ app: critical, web: whole });
  expect(critical, 'the critical path is under the app\'s ceiling').toBeLessThanOrEqual(APP_120_4MS);
  expect(ceilingFailures(b), 'logic.budget fails the step on the web alone, naming the step, the host web and the ceiling').toEqual([{ item: 'crowd', step: 1, host: 'web', fuel: whole, ceiling: WEB_120_4MS }]);
  expect(b.failures.map((f) => f.rule), 'nothing else fails').toEqual(['ceiling']);
}, TEST_MS);

const WORKER_BUFFERS: Record<string, number> = { figure: 1, work_product: 2, showpiece: 4, export: 4 };

function threadsProblems(table: unknown, want: Record<string, number>): string[] {
  if (!isObject(table)) return [`deep_kinds answers no logic_threads table: ${brief(table)}`];
  return Object.entries(want).filter(([cls, n]) => table[cls] !== n).map(([cls, n]) => `class ${cls}: deep_kinds publishes ${brief(table[cls])} logic threads, not ${n}`);
}

function logicThreads(args: string[] = []): JsonObject {
  const [reply] = showAnswers([{ call: 'deep_kinds', op: 'logic_threads' }], args);
  return reply!;
}

it(`${ID} deep_kinds publishes 1, 2, 4 and 4 logic threads for figure, work product, showpiece and export under the worker_buffers verdict and 1 for every class under one_instance, so a table of the machine's cores fails naming the class`, () => {
  const recorded = logicThreads();
  expect(recorded['verdict'], 'the build\'s recorded verdict').toBe('worker_buffers');
  expectNoProblems(threadsProblems(recorded['logic_threads'], WORKER_BUFFERS), 'logic threads under worker_buffers');
  const other = logicThreads(['--verdict', 'one_instance']);
  expect(other['verdict'], 'a build made under the other verdict').toBe('one_instance');
  const table = other['logic_threads'];
  expectNoProblems(threadsProblems(table, Object.fromEntries(Object.keys(isObject(table) ? table : WORKER_BUFFERS).map((c) => [c, 1]))), 'logic threads under one_instance');
  const cores = availableParallelism();
  expectProblemNaming(threadsProblems(Object.fromEntries(Object.keys(WORKER_BUFFERS).map((c) => [c, cores])), WORKER_BUFFERS), ['class'], `a planted table that publishes this machine's ${cores} cores`);
}, TEST_MS);
