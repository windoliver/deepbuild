import assert from 'node:assert/strict';
import test from 'node:test';
import fc from 'fast-check';
import { judgeLimit } from '../scripts/benchmark.mjs';

const m6 = { model: 'Mac18,1', chip: 'Apple M6', memoryBytes: 32 * 2 ** 30, power: 'ac', lowPowerMode: false, thermalState: 'nominal', macosBuild: '23H723' };
const loads = Array.from({ length: 5 }, () => ({ start: 1, end: 1 }));
const idle = Array.from({ length: 5 }, () => 8000);
const mainRuns = fc.tuple(fc.integer({ min: 1000, max: 100000 }), fc.constantFrom(200, 30, 3)).chain(([base, spread]) =>
  fc.array(fc.integer({ min: 0, max: Math.floor(base / spread) }), { minLength: 5, maxLength: 5 }).map((deltas) => deltas.map((d) => base + d)));

test('a limit of no more than main passes when every run is within main plus its own spread, fails when every run is over, and is otherwise inconclusive', () => {
  fc.assert(fc.property(mainRuns.chain((main) => {
    const high = Math.max(...main), low = Math.min(...main);
    const line = high * (1 + (high - low) / high);
    const within = [low, high, Math.floor(line)];
    const over = [Math.ceil(line) + 1, Math.ceil(line * 1.01) + 1];
    return fc.tuple(fc.constant(main), fc.constantFrom(within, over, [...within, ...over]).chain((near) => fc.array(fc.constantFrom(...near), { minLength: 5, maxLength: 5 })), fc.constant(line));
  }), ([main, runs, line]) => {
    const judged = judgeLimit({ limit: Math.max(...main), runs, fingerprint: m6, loads, idle, main });
    const expected = runs.every((run) => run <= line) ? 'PASS' : runs.every((run) => run > line) ? 'FAIL' : 'INCONCLUSIVE';
    assert.equal(judged.status, expected, judged.reason);
  }), { includeErrorInReport: true });
});
