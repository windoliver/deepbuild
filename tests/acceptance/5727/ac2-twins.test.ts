import { beforeAll, expect, test } from 'vitest';
import { FIGURE_COST, canvasRun, costProblems, debugShow, type Cost } from './helpers.ts';

beforeAll(() => { debugShow(); }, 90 * 60_000);

test(`${FIGURE_COST} a document that steps in worker_buffers isn't taken for one that steps in one instance`, async () => {
  expect((await canvasRun('worker_buffers', 'showpiece')).memories).toBeGreaterThan((await canvasRun('one_instance', 'showpiece')).memories);
});

test(`${FIGURE_COST} a figure's slower worker_buffers step is refused on a reference Mac at rest, and any reading off rest is INCONCLUSIVE`, () => {
  const atRest = { host: { model: 'Mac17,10', power: 'ac', lowPowerMode: false, thermalState: 'nominal', cores: 18 }, load_1m: { start: 3, end: 4 } };
  const reading = (workers: Cost['worker_buffers'], over: Partial<Cost> = {}): Cost => ({ ...atRest, one_instance: { p50: 0.63, p95: 0.66 }, worker_buffers: workers, ...over });
  expect(costProblems(reading({ p50: 0.63, p95: 0.66 }))).toEqual([]);
  expect(costProblems(reading({ p50: 0.64, p95: 0.66 })).join('\n')).toContain('0.64 ms at p50');
  expect(costProblems(reading({ p50: 0.62, p95: 0.67 })).join('\n')).toContain('0.67 ms at p95');
  const loaded = { load_1m: { start: 3, end: 19 } };
  for (const workers of [{ p50: 0.5, p95: 0.5 }, { p50: 0.9, p95: 0.9 }]) expect(() => costProblems(reading(workers, loaded))).toThrow(/^INCONCLUSIVE: /);
});
