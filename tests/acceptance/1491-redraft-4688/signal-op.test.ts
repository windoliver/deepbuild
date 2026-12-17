import { afterAll, describe, expect, it } from 'vitest';
import {
  bench, CHECKED_WRITES, cleanUp, judged, nodesOf, oneLineProblems, p99, rebuiltProblems, recordProblems, ROWS_443, ROWS_4096,
  TEST_MS, timed, TIMED_WRITES, writePanel, written,
} from './helpers.ts';

const BOUNDARY = '#1491.019ece70';
const FRAME = '#1491.c612e22c';
const BOUNDARY_LIMIT_MS = 0.2;
const FULL_TREE_MS = 2.1;
const UPDATE_BUDGET_MS = 4;

afterAll(cleanUp);

describe('a write to a bound signal crosses the boundary as one op and the app redraws only its node', () => {
  it(`${BOUNDARY} each of 100 writes to the bound text of the 443-node panel sends one {key, prop, value} line, and a planted host that sends the whole tree fails naming the bytes`, () => {
    const nodes = nodesOf(ROWS_443);
    const panel = writePanel(ROWS_443);
    const right = bench(panel, CHECKED_WRITES);
    expect(recordProblems(right, CHECKED_WRITES, nodes), 'the record of 100 writes').toEqual([]);
    expect(oneLineProblems(written(right, CHECKED_WRITES, nodes)), 'each write sends one line').toEqual([]);
    const planted = written(bench(panel, CHECKED_WRITES, 'sends_whole_tree'), CHECKED_WRITES, nodes);
    const found = oneLineProblems(planted);
    expect(found.length, 'the planted host that sends the whole tree fails on every write').toBe(CHECKED_WRITES);
    expect(found[0], 'the failure names the bytes it sent').toContain(`sent ${planted.opBytes[0]} bytes`);
    expect(found[0], 'the failure names the whole tree\'s bytes').toContain(`${planted.treeBytes} bytes`);
  // deadline: the release build and two bench runs end or the test fails
  }, TEST_MS);

  it(`${BOUNDARY} on a reference Mac the update across the process boundary has p99 at most 0.2 ms over five runs of 1,000 writes to the 443-node panel, beside the full tree's update`, async (ctx) => {
    const t = await timed(ROWS_443);
    const runs = t.written.map((w) => p99(w.boundaryNs) / 1e6);
    const full = t.written.map((w) => p99(w.fullTreeNs) / 1e6);
    console.log(`${BOUNDARY} the 443-node panel's full tree update p99 per run ${full.map((ms) => ms.toFixed(3)).join(', ')} ms, against the issue's ${FULL_TREE_MS} ms`);
    const { verdict, fit, shown } = await judged(`the 443-node panel's p99 update across the boundary per run of ${TIMED_WRITES} writes`, BOUNDARY_LIMIT_MS, runs, t);
    expect(verdict.status, `FAIL ${shown}`).not.toBe('FAIL');
    expect(verdict.status, `BLOCKED ${shown}`).not.toBe('BLOCKED');
    if (fit.status === 'PASS') expect(verdict.status, `the judge read ${verdict.status} on a fit reference Mac where every run left a core idle: ${shown}`).toBe('PASS');
    if (verdict.status !== 'PASS') ctx.skip(`INCONCLUSIVE ${shown}`);
  // deadline: the release build and six bench runs end or the test fails
  }, TEST_MS);

  it(`${FRAME} the frame after each op on the 443-node and 4,096-node panels records views rendered and elements built beside the boundary time and builds fewer elements than the panel has nodes, and a planted app that rebuilds the panel's native tree fails naming the node count`, () => {
    for (const rows of [ROWS_443, ROWS_4096]) {
      const nodes = nodesOf(rows);
      const panel = writePanel(rows);
      const right = bench(panel, CHECKED_WRITES);
      expect(recordProblems(right, CHECKED_WRITES, nodes), `the record of 100 writes to the ${nodes}-node panel`).toEqual([]);
      expect(rebuiltProblems(written(right, CHECKED_WRITES, nodes)), `the ${nodes}-node panel's frames after each op`).toEqual([]);
      const found = rebuiltProblems(written(bench(panel, CHECKED_WRITES, 'rebuilds_native_tree'), CHECKED_WRITES, nodes));
      expect(found.length, `the planted app that rebuilds the ${nodes}-node panel's native tree fails`).toBeGreaterThan(0);
      expect(found[0], 'the failure names the node count').toContain(`${nodes}-node panel`);
    }
  // deadline: the release build and four bench runs end or the test fails
  }, TEST_MS);

  it(`${FRAME} on a reference Mac the app's frame after one op fits the 4 ms update budget at 443 nodes, p99 over five runs of 1,000 writes`, async (ctx) => {
    const t = await timed(ROWS_443);
    const runs = t.written.map((w) => p99(w.frames.map((frame) => frame.frameNs)) / 1e6);
    const { verdict, fit, shown } = await judged(`the 443-node panel's p99 frame after one op per run of ${TIMED_WRITES} writes`, UPDATE_BUDGET_MS, runs, t);
    expect(verdict.status, `FAIL ${shown}`).not.toBe('FAIL');
    expect(verdict.status, `BLOCKED ${shown}`).not.toBe('BLOCKED');
    if (fit.status === 'PASS') expect(verdict.status, `the judge read ${verdict.status} on a fit reference Mac where every run left a core idle: ${shown}`).toBe('PASS');
    if (verdict.status !== 'PASS') ctx.skip(`INCONCLUSIVE ${shown}`);
  // deadline: the release build and six bench runs end or the test fails
  }, TEST_MS);

  it(`${FRAME} on a reference Mac the app's frame after one op fits the 4 ms update budget at 4,096 nodes, p99 over five runs of 1,000 writes`, async (ctx) => {
    const t = await timed(ROWS_4096);
    const runs = t.written.map((w) => p99(w.frames.map((frame) => frame.frameNs)) / 1e6);
    const { verdict, fit, shown } = await judged(`the 4,096-node panel's p99 frame after one op per run of ${TIMED_WRITES} writes`, UPDATE_BUDGET_MS, runs, t);
    expect(verdict.status, `FAIL ${shown}`).not.toBe('FAIL');
    expect(verdict.status, `BLOCKED ${shown}`).not.toBe('BLOCKED');
    if (fit.status === 'PASS') expect(verdict.status, `the judge read ${verdict.status} on a fit reference Mac where every run left a core idle: ${shown}`).toBe('PASS');
    if (verdict.status !== 'PASS') ctx.skip(`INCONCLUSIVE ${shown}`);
  // deadline: the release build and six bench runs end or the test fails
  }, TEST_MS);
});
