import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { BUILD_MS, REPO, benchmark, buildListsBench, isObject, oneMinuteLoad, shown, type Json, type JsonObject, type Load } from './bench.ts';

const RUNS = 5;
const ARM_MS = 120_000;
const P99_LIMIT_MS = 4;
const ALLOCATIONS_LIMIT = 200;

function runArm(bench: string, name: string): JsonObject {
  const run = spawnSync(bench, ['arm', name], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: ARM_MS });
  const line = run.stdout.split('\n').find((l) => l.trim().startsWith('{'));
  expect(line, `the ${name} arm prints its JSON line: exit ${run.status}, signal ${run.signal}, stderr ${run.stderr.slice(-1500)}`).toBeDefined();
  const reading = JSON.parse(line as string) as Json;
  expect(isObject(reading) ? reading['status'] : reading, `the ${name} arm is measured: ${shown(reading)}`).toBe('measured');
  return reading as JsonObject;
}

function rawOf(arm: JsonObject, key: string): number {
  const raw = arm['raw'];
  const value = isObject(raw) ? raw[key] : undefined;
  expect(typeof value, `the ${String(arm['arm'])} arm reads raw.${key}: ${shown(raw)}`).toBe('number');
  return value as number;
}

describe('#1477: the table element at 100,000 rows of 8 columns', () => {
  it(
    '#1477.97f5d7c9 over 8 s of scrolling 100,000 × 8 rows our table allocates at most 200 times a frame net of the blank arm and updates in at most 4 ms at p99',
    async () => {
      const bench = buildListsBench();
      const bn = await benchmark();
      const fingerprint = bn.fingerprint();
      const p99s: number[] = [];
      const allocations: number[] = [];
      const loads: Load[] = [];
      const idle: (number | null)[] = [];
      for (let k = 0; k < RUNS; k += 1) {
        const blank = runArm(bench, 'blank');
        const start = oneMinuteLoad();
        const mark = bn.idleMark();
        const ours = runArm(bench, 'ours');
        idle.push(bn.idleSince(mark));
        loads.push({ start, end: oneMinuteLoad() });
        expect([ours['rows'], ours['columns'], ours['seconds']], `our arm shows 100,000 rows of 8 columns for 8 s: ${shown(ours)}`).toEqual([100_000, 8, 8]);
        p99s.push(rawOf(ours, 'p99_ms') - rawOf(blank, 'p99_ms'));
        allocations.push(rawOf(ours, 'allocations_per_frame') - rawOf(blank, 'allocations_per_frame'));
      }
      const over = allocations.map((count, k) => ({ run: k + 1, count })).filter(({ count }) => !(count <= ALLOCATIONS_LIMIT));
      expect(over, `allocations per frame net of the blank arm, at most ${ALLOCATIONS_LIMIT}, read ${allocations.map((c) => c.toFixed(1)).join(', ')}`).toEqual([]);
      const judged = bn.judgeLimit({ limit: P99_LIMIT_MS, runs: p99s, fingerprint, loads, idle });
      expect(judged.status, `update p99 net of the blank arm against ${P99_LIMIT_MS} ms: ${shown(judged)}`).toBe('PASS');
    },
    BUILD_MS + RUNS * 2 * 120_000,
  );
});
