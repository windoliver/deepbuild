import { describe, expect, it } from 'vitest';
import {
  DOC, SESSION, TIMEOUT, arr, binOf, inconclusive, int, isObject, mentions, num, obj, presented, runShow, scenario, show, showCall, useBuilds, useTemp,
  type JsonObject,
} from '../213/helpers.ts';
import { CLASS, ROWS, SORTER, STEP_RATE, TALLY, sortGame, sortedKeyRange } from './sort-game.ts';

const ID = '#5876.3c548282';
const MARGIN = 1.5;
const BAKED_STEPS = [0, 1, 2, 59, 119];
useBuilds(['show-release']);
const temp = useTemp();

const ceilingsCall: JsonObject = { call: 'deep_kinds', op: 'step_ceilings' };
const logicCall = (doc: string): JsonObject => ({ call: 'deep_query', session: SESSION, doc, what: 'logic', items: [SORTER, TALLY], steps: BAKED_STEPS });
const frameCostCall = (doc: string): JsonObject => ({ call: 'deep_query', session: SESSION, doc, what: 'frame_cost', of: '0s' });

function publishedCeiling(reply: JsonObject | undefined): number {
  const table = obj(obj(reply, 'deep_kinds op step_ceilings')['step_ceilings'], 'step_ceilings');
  const atRate = obj(table[String(STEP_RATE)], `step_ceilings at ${STEP_RATE} Hz`);
  return int(obj(atRate[CLASS], `step_ceilings at ${STEP_RATE} Hz for ${CLASS}`)['app'], `the ${CLASS} class's ${STEP_RATE} Hz step ceiling on the app`);
}

function sorterStepFuel(reply: JsonObject | undefined): number {
  expect(reply?.['code'], `deep_query's logic read answers: ${show(reply)}`).toBeUndefined();
  const logic = obj(reply!['logic'], 'logic');
  const sorter = obj(logic[SORTER], `logic.${SORTER}`);
  expect(sorter['trap'] ?? null, `the sorter never traps: ${show(sorter['trap'])}`).toBeNull();
  const { lo, hi } = sortedKeyRange();
  const steps = arr(sorter['steps'], `logic.${SORTER}.steps`).map((s, i) => obj(s, `steps[${i}]`));
  expect(steps.map((s) => s['step']), 'one baked step per step asked').toEqual(BAKED_STEPS);
  for (const s of steps) {
    const arrays = obj(s['arrays'], `step ${String(s['step'])}.arrays`);
    expect([arrays[`${SORTER}.lo`], arrays[`${SORTER}.hi`], arrays[`${SORTER}.bad`]], `step ${String(s['step'])} sorted all ${ROWS} rows: lowest key, highest key, rows out of order`)
      .toEqual([[lo], [hi], [0]]);
  }
  const fuel = steps.map((s) => int(s['fuel'], `the sorter's fuel at step ${String(s['step'])}`));
  expect(new Set(fuel).size, `every step sorts the same ${ROWS} rows and spends the same fuel: ${fuel.join(', ')}`).toBe(1);
  return fuel[0]!;
}

function frameCost(reply: JsonObject | undefined): { rows: JsonObject[]; frameCpuMean: number } {
  expect(reply?.['code'], `the frame_cost read answers: ${show(reply)}`).toBeUndefined();
  if (!Array.isArray(reply!['rows']) && mentions(reply, 'INCONCLUSIVE')) inconclusive(`the frame_cost read: ${show(reply)}`);
  expect(reply!['next'] ?? null, `the read's first page holds every row: ${show(reply!['next'])}`).toBeNull();
  const rows = arr(reply!['rows'], 'frame_cost.rows').map((r, i) => obj(r, `rows[${i}]`));
  const cpu = obj(obj(reply!['frame'], 'frame_cost.frame')['cpu_ms'], 'frame_cost.frame.cpu_ms');
  return { rows, frameCpuMean: num(cpu['mean'], 'frame_cost.frame.cpu_ms.mean') };
}

const measuredCpu = (rows: JsonObject[]): JsonObject[] => rows.filter((r) => r['kind'] !== 'item' && typeof r['cpu_ms'] === 'number');

describe(`${ID} frame_cost on a game whose one logic item sorts ${ROWS} rows every step`, () => {
  it(`${ID} with the sorter's step over its published step ceiling, the first CPU row is the sorter with its fuel and the rows' CPU times sum to the frame's mean CPU time within 5%`, () => {
    const ev = temp();
    const D = DOC(5876);
    const [shown, kinds, baked, read] = runShow(binOf('show-release'), scenario(ev, [D], [showCall(D, sortGame(ev)), ceilingsCall, logicCall(D), frameCostCall(D)]), 'the sort game');
    presented(shown, 'the sort game');
    const ceiling = publishedCeiling(kinds);
    const fuel = sorterStepFuel(baked);
    expect(fuel, `the sorter's step spends ${fuel} fuel, at least ${MARGIN} × the ${CLASS} class's ${STEP_RATE} Hz app step ceiling of ${ceiling}`).toBeGreaterThanOrEqual(MARGIN * ceiling);

    const { rows, frameCpuMean } = frameCost(read);
    const cpuRows = measuredCpu(rows);
    const first = [...cpuRows].sort((a, b) => (b['cpu_ms'] as number) - (a['cpu_ms'] as number))[0];
    const sum = cpuRows.reduce((s, r) => s + (r['cpu_ms'] as number), 0);
    console.log(`${ID} ceiling ${ceiling} fuel, sorter ${fuel} fuel a step; frame CPU mean ${frameCpuMean} ms, rows' CPU sum ${sum} ms; rows ${show(rows)}`);
    expect(isObject(first) ? { kind: first['kind'], id: first['id'], fuel: first['fuel'] } : first, `the first CPU row, of ${show(cpuRows)}`)
      .toEqual({ kind: 'logic', id: SORTER, fuel });
    expect(Math.abs(sum - frameCpuMean), `the rows' CPU times sum to ${sum} ms against the frame's mean CPU time of ${frameCpuMean} ms`).toBeLessThanOrEqual(0.05 * frameCpuMean);
  }, TIMEOUT);
});
