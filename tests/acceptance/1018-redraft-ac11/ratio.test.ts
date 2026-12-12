import { loadavg } from 'node:os';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup } from '../29/h-d.ts';
import { ID, auditSlotTime, auditsRun, bench, blocked, claimFix, inconclusive, makeSample, readingsOf, requireBuilt, savedSlotTime, total, withHub } from './sample.ts';

afterEach(cleanup, 120_000);

const RATE = 0.05;
const TARGET = 0.06;
const SESSIONS = 5;
const KEYS = 100;
const HOLD_MS = 150;
const SEEDS = [1, 2, 3, 4, 5];

interface Seeded { seed: number; saved: number; audited: number; audits: number; idle: number | null; load: { start: number; end: number } }

async function sampleAt(seed: number, b: Awaited<ReturnType<typeof bench>>): Promise<Seeded> {
  const s = makeSample({ keys: KEYS, sessions: SESSIONS, holdMs: HOLD_MS, audit: { rate: RATE, seed } });
  const mark = b.idleMark();
  const start = loadavg()[0]!;
  return withHub(s, async (hub) => {
    const first = await claimFix(hub, s, s.trees[0]!, 600_000);
    const rest = [];
    for (const tree of s.trees.slice(1)) rest.push(await claimFix(hub, s, tree, 600_000));
    const readings = await readingsOf(hub);
    const seeded = { seed, saved: total(readings, savedSlotTime), audited: total(readings, auditSlotTime), audits: total(readings, auditsRun), idle: b.idleSince(mark), load: { start, end: loadavg()[0]! } };
    console.log(`${ID} seed ${seed}: ${first.claim} then ${rest.map((r) => r.claim).join(', ')}: carrying saved ${seeded.saved} ms of slot time, ${seeded.audits} audit runs took ${seeded.audited} ms`);
    return seeded;
  });
}

describe(`${ID} at rate 0.05 the slot time audits take in the five-session sample stays under 6% of the slot time carrying saved`, () => {
  it(`${ID} five sessions in five worktrees from one commit claim the same fix over ${KEYS} keys at audit.rate 0.05, seeds ${SEEDS.join(' to ')}: the audits' slot time stays under 6% of the slot time carrying saved`, async () => {
    requireBuilt();
    const b = await bench();
    const samples: Seeded[] = [];
    for (const seed of SEEDS) samples.push(await sampleAt(seed, b));
    const saved = samples.reduce((sum, x) => sum + x.saved, 0);
    const audited = samples.reduce((sum, x) => sum + x.audited, 0);
    const audits = samples.reduce((sum, x) => sum + x.audits, 0);
    if (saved <= 0 && audits === 0) blocked(`carrying saved no slot time and no audit ran in ${SEEDS.length} five-session samples: no read carried, so there is nothing to compare`);
    if (audits === 0) inconclusive(`no audit ran in ${SEEDS.length} five-session samples over ${KEYS} keys at audit.rate ${RATE}: the audits' share is measured on nothing`);
    if (audited <= 0) blocked(`${audits} audit runs ran but no reading gives their slot time`);
    const share = saved > 0 ? audited / saved : Number.POSITIVE_INFINITY;
    const reading = `audits took ${audited} ms of slot time in ${audits} runs against ${saved} ms carrying saved: ${(share * 100).toFixed(2)}%, against ${TARGET * 100}%, at loads ${samples.map((x) => `${x.load.start.toFixed(1)} to ${x.load.end.toFixed(1)}`).join(', ')}`;
    console.log(`${ID}: ${reading}`);
    expect(share, `FAIL: ${reading}`).toBeLessThan(TARGET);
    const machine = b.judgeLimit({ limit: TARGET, runs: samples.map(() => 0), fingerprint: b.fingerprint(), idle: samples.map((x) => x.idle), loads: samples.map((x) => x.load) });
    if (machine.status !== 'PASS') inconclusive(`${reading}: a reading and no budget result: ${machine.reason ?? machine.status}`);
  }, 420_000);
});
