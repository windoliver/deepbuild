import { createHash } from 'node:crypto';
import { loadavg } from 'node:os';
import { describe, expect, it } from 'vitest';
import { chosen } from '../../../packages/hub/src/audits.ts';
import { ID, bench, inconclusive } from './sample.ts';

const LIMIT_US = 50;
const RUNS = 5;
const KEYS = 200;
const READS = 1_000;
const AUDIT = { rate: 0.05, seed: 7 };

const keys = Array.from({ length: KEYS }, (_, k) => ({
  check: `.deepbuild/checks/k${String(k + 1).padStart(3, '0')}.sh`,
  paths: [`src/keys/k${String(k + 1).padStart(3, '0')}.json`, 'src/cart.ts', 'package.json'],
  digest: createHash('sha256').update(`key ${k + 1}`).digest('hex'),
}));

function p95(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(0.95 * sorted.length) - 1)]!;
}

function decideReads(): { p95: number; audited: number } {
  const times: number[] = [];
  let audited = 0;
  for (let n = 0; n < READS; n++) {
    const key = keys[n % KEYS]!;
    const from = process.hrtime.bigint();
    const audit = chosen(AUDIT, undefined, key.check, key.paths, key.digest);
    times.push(Number(process.hrtime.bigint() - from) / 1000);
    if (audit) audited++;
  }
  return { p95: p95(times), audited };
}

describe(`${ID} deciding whether a read is audited adds under 50 µs at p95`, () => {
  it(`${ID} deciding whether each of ${READS} carried reads over ${KEYS} keys is audited, at audit.rate 0.05 and audit.seed 7, takes under 50 µs a read at p95 on a quiet reference Mac, judged on five runs`, async () => {
    const b = await bench();
    decideReads();
    const startLoad = loadavg()[0]!;
    const firstMark = b.idleMark();
    const first = decideReads();
    while (b.idleSince(firstMark) === null) decideReads();
    const firstIdle = b.idleSince(firstMark);
    if (first.audited === 0 || first.audited === READS) inconclusive(`at audit.rate ${AUDIT.rate} the decision chose ${first.audited} of ${READS} reads: it decided nothing, so no decision was timed`);
    const reading = `one reading: deciding took ${first.p95.toFixed(2)} µs a read at p95 against ${LIMIT_US} µs, ${first.audited} of ${READS} reads chosen, at a load of ${startLoad.toFixed(1)} to ${loadavg()[0]!.toFixed(1)}`;
    console.log(`${ID}: ${reading}`);
    const able = b.judgeLimit({ limit: LIMIT_US, runs: Array.from({ length: RUNS }, () => 0), fingerprint: b.fingerprint(), idle: Array.from({ length: RUNS }, () => firstIdle) });
    if (able.status !== 'PASS') inconclusive(`${reading}, is a reading and no budget result: ${able.reason ?? able.status}`);
    const runs: number[] = [];
    const idle: (number | null)[] = [];
    const loads: { start: number; end: number }[] = [];
    for (let k = 1; k <= RUNS; k++) {
      const at = b.idleMark();
      const began = loadavg()[0]!;
      const run = decideReads();
      while (b.idleSince(at) === null) decideReads();
      runs.push(run.p95);
      idle.push(b.idleSince(at));
      loads.push({ start: began, end: loadavg()[0]! });
    }
    const verdict = b.judgeLimit({ limit: LIMIT_US, runs, fingerprint: b.fingerprint(), idle, loads });
    console.log(`${ID}: five runs ${runs.map((r) => r.toFixed(2)).join(', ')} µs a read at p95 against ${LIMIT_US} µs: ${verdict.status}`);
    expect(verdict.status, `FAIL: deciding whether a read is audited takes over ${LIMIT_US} µs a read at p95: ${JSON.stringify(verdict)}`).not.toBe('FAIL');
    if (verdict.status !== 'PASS') inconclusive(`the decision's cost against ${LIMIT_US} µs: ${JSON.stringify(verdict)}`);
  }, 300_000);
});
