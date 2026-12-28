import { expect, test } from 'vitest';
import { FIGURE_COST, canvasRun, costProblems, figureCost } from './helpers.ts';

test(`${FIGURE_COST} a presented figure steps the 8,000-agent fixture in one instance, or its step in worker_buffers on one thread takes no longer at p50 and p95 than in one_instance`, async () => {
  const oneInstance = await canvasRun('one_instance', 'figure');
  if ((await canvasRun('worker_buffers', 'figure')).memories === oneInstance.memories) return;
  const reading = await figureCost();
  console.log(JSON.stringify(reading));
  expect(costProblems(reading)).toEqual([]);
}, 120 * 60_000);
