import { loadavg } from 'node:os';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup } from '../29/h-d.ts';
import { ID, auditsRun, bench, blocked, claimFix, inconclusive, makeSample, p95, readingsOf, requireBuilt, runsSaved, total, withHub } from './sample.ts';

afterEach(cleanup, 120_000);

const LIMIT_US = 50;
const KEYS = 200;
const READERS = 6;
const RUNS = 5;
const DECIDING = { rate: 0.000001, seed: 7 };
const OFF = { rate: 0 };

async function perReadMicros(audit: { rate: number; seed?: number }, what: string): Promise<number[]> {
  const s = makeSample({ keys: KEYS, sessions: 1 + READERS, holdMs: 0, audit });
  return withHub(s, async (hub) => {
    const first = await claimFix(hub, s, s.trees[0]!, 600_000);
    const readers = [];
    for (const tree of s.trees.slice(1)) readers.push(await claimFix(hub, s, tree, 300_000));
    const readings = await readingsOf(hub);
    const saved = total(readings, runsSaved);
    if (saved < READERS * KEYS) blocked(`${what}: ${READERS} readers of ${first.claim}'s ${KEYS} keys carried ${saved} runs, not ${READERS * KEYS}: the reads timed are not carried reads`);
    const audits = total(readings, auditsRun);
    if (audits > 0) inconclusive(`${what}: ${audits} audit runs ran at audit.rate ${audit.rate}, so the readers' verdict times hold audit runs, not only the decision`);
    return readers.map((r) => ((r.verdictAt - r.claimedAt) * 1000) / KEYS);
  });
}

async function addedMicros(k: number): Promise<number> {
  const off = await perReadMicros(OFF, `run ${k}, audits off`);
  const on = await perReadMicros(DECIDING, `run ${k}, audits deciding`);
  const added = p95(on) - p95(off);
  console.log(`${ID} run ${k}: per carried read, p95 ${p95(off).toFixed(1)} µs with audits off and ${p95(on).toFixed(1)} µs deciding at rate ${DECIDING.rate}: ${added.toFixed(1)} µs added`);
  return Math.max(0, added);
}

describe(`${ID} deciding whether a read is audited adds under 50 µs at p95`, () => {
  it(`${ID} across ${KEYS} carried keys read by ${READERS} sessions, deciding whether each read is audited adds under 50 µs a read at p95 on a quiet reference Mac, judged on five runs`, async () => {
    requireBuilt();
    const b = await bench();
    const startLoad = loadavg()[0]!;
    const firstMark = b.idleMark();
    const first = await addedMicros(0);
    const firstIdle = b.idleSince(firstMark);
    const reading = `one reading: ${first.toFixed(1)} µs added a read at p95 against ${LIMIT_US} µs, at a load of ${startLoad.toFixed(1)} to ${loadavg()[0]!.toFixed(1)}`;
    console.log(`${ID}: ${reading}`);
    const able = b.judgeLimit({ limit: LIMIT_US, runs: Array.from({ length: RUNS }, () => 0), fingerprint: b.fingerprint(), idle: Array.from({ length: RUNS }, () => firstIdle) });
    if (able.status !== 'PASS') inconclusive(`${reading}, is a reading and no budget result: ${able.reason ?? able.status}`);
    const runs: number[] = [];
    const idle: (number | null)[] = [];
    const loads: { start: number; end: number }[] = [];
    for (let k = 1; k <= RUNS; k++) {
      const at = b.idleMark();
      const began = loadavg()[0]!;
      runs.push(await addedMicros(k));
      idle.push(b.idleSince(at));
      loads.push({ start: began, end: loadavg()[0]! });
    }
    const verdict = b.judgeLimit({ limit: LIMIT_US, runs, fingerprint: b.fingerprint(), idle, loads });
    console.log(`${ID}: five runs ${runs.map((r) => r.toFixed(1)).join(', ')} µs added a read against ${LIMIT_US} µs: ${verdict.status}`);
    expect(verdict.status, `FAIL: deciding whether a read is audited adds over ${LIMIT_US} µs a read at p95: ${JSON.stringify(verdict)}`).not.toBe('FAIL');
    if (verdict.status !== 'PASS') inconclusive(`the decision's cost against ${LIMIT_US} µs: ${JSON.stringify(verdict)}`);
  }, 720_000);
});
