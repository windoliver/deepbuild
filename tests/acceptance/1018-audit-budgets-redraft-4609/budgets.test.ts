import { loadavg } from 'node:os';
import { afterEach, describe, expect, it, type TestContext } from 'vitest';
import { cleanup, fixed, mergeBase, mergeBaseSide, resolution, stopHub as stopSideHub, thisSide, type PairSample } from '../1018/redraft-ac6/helpers.ts';
import { removeTemp } from '../1018/helpers.ts';
import {
  AUDITS_TOOK, DECIDED_NEVER_CHOSEN, EVERY_READ_AUDITED, READS, RUNS, SAMPLE_AUDIT, SAVED, TAG, fiveSessionSample, machineShown, perRead,
  readersBench, readersPairs, sampleShown, slotTimes, slotTimesShown,
  type Judged, type Load, type PerRead, type ReadersBench,
} from '../1018-audit-budgets/helpers.ts';
import { benchmark, coresIdleBetween, fit, idleShown, readCounters, type Idle } from './helpers.ts';

const DECIDE_LIMIT_US = 50;
const RESOLVES_US = DECIDE_LIMIT_US / 3;
const PAIRS = 100;
const WARM = 10;
const SHARE_TARGET = 0.06;
// deadline: two five-session samples with 60 s base runs and their audits
const SAMPLE_MS = 1_800_000;
// deadline: two built sides and 1,020 pairs of claims, a hundred checks run in each A claim
const DECIDE_MS = 4 * 3_600_000;

afterEach(async () => {
  await cleanup();
  removeTemp();
}, 300_000); // deadline: removing the worlds' cloned installs on a loaded machine

const perReadShown = (rs: readonly PerRead[]): string => [
  `deciding adds ${fixed(rs.map((r) => r.adds))} µs a read at p95`,
  `p95 a read this side ${fixed(rs.map((r) => r.head))}, merge base ${fixed(rs.map((r) => r.base))}`,
  `noise floors ${fixed(rs.map((r) => r.floor))}, resolution ${resolution(rs.map((r) => r.floor)).toFixed(2)} µs`,
].join('; ');
const loadsShown = (loads: readonly Load[]): string => `one-minute load at each run's start and end ${loads.map((l) => `${l.start.toFixed(2)}-${l.end.toFixed(2)}`).join(', ')}`;

describe(`${TAG} budgets on the reference Mac in the local preflight: deciding whether a read is audited, and the slot time audits take`, () => {
  it(`${TAG} at rate 0.05 the slot time audits take in the five-session sample stays under 6% of the slot time carrying saved, measured beside the same sample at rate 1`, async (ctx: TestContext) => {
    const judge = await benchmark();
    const { machine, unfit } = fit(judge);
    if (unfit) { ctx.skip(`INCONCLUSIVE ${unfit}: a budget counts only on a fit reference Mac`); return; }

    const control = await fiveSessionSample(EVERY_READ_AUDITED);
    const every = slotTimes(control);
    console.log(`${TAG} ${machineShown(machine)} five-session sample at audit.rate ${EVERY_READ_AUDITED.rate}: ${slotTimesShown(every)}`);
    if (every.saved <= 0) throw Error(`BLOCKED: the five-session sample at audit.rate ${EVERY_READ_AUDITED.rate} recorded no "${SAVED}": nothing carried, so there is no share to measure; ${sampleShown(control)}`);
    expect(every.audits, `at audit.rate ${EVERY_READ_AUDITED.rate} every carried read in the five-session sample is audited, so the record must hold "${AUDITS_TOOK}" readings above 0 ms: without them the share at rate ${SAMPLE_AUDIT.rate} is missing, not 0%; ${slotTimesShown(every)}; ${sampleShown(control)}`).toBeGreaterThan(0);

    const sample = await fiveSessionSample(SAMPLE_AUDIT);
    const t = slotTimes(sample);
    if (t.saved <= 0) throw Error(`BLOCKED: the five-session sample at audit.rate ${SAMPLE_AUDIT.rate} recorded no "${SAVED}": nothing carried; ${sampleShown(sample)}`);
    const share = t.audits / t.saved;
    console.log(`${TAG} ${machineShown(machine)} five-session sample at audit.rate ${SAMPLE_AUDIT.rate}, audit.seed ${SAMPLE_AUDIT.seed}: ${slotTimesShown(t)}; audits took ${(share * 100).toFixed(2)}% of the slot time carrying saved, target under ${SHARE_TARGET * 100}%`);
    expect(share, `at audit.rate ${SAMPLE_AUDIT.rate}, audit.seed ${SAMPLE_AUDIT.seed} the slot time audits took in the five-session sample must stay under ${SHARE_TARGET * 100}% of the slot time carrying saved: it is ${(share * 100).toFixed(2)}% (${slotTimesShown(t)}) on ${machineShown(machine)}; ${sampleShown(sample)}`).toBeLessThan(SHARE_TARGET);
  }, SAMPLE_MS); // deadline: two five-session samples with 60 s base runs and their audits

  it(`${TAG} deciding whether a read is audited adds under 50 µs at p95, compared with the merge base`, async (ctx: TestContext) => {
    const judge = await benchmark();
    const { machine, unfit } = fit(judge);
    if (unfit) { ctx.skip(`INCONCLUSIVE ${unfit}: a budget counts only on a fit reference Mac`); return; }
    const head = thisSide();
    const base = mergeBaseSide(mergeBase());
    const sides: ReadersBench[] = [];
    try {
      const [h, b] = await Promise.all([readersBench(head, DECIDED_NEVER_CHOSEN), readersBench(base, DECIDED_NEVER_CHOSEN)]);
      sides.push(h, b);
      await readersPairs(h, b, WARM, 'warm-up');
      const runs: PairSample[][] = [];
      const loads: Load[] = [];
      const idle: Idle[] = [];
      for (let r = 0; r < RUNS; r++) {
        const start = loadavg()[0]!;
        const countersAtStart = readCounters();
        runs.push(await readersPairs(h, b, PAIRS, `run ${r + 1}`));
        idle.push(coresIdleBetween(countersAtStart, readCounters()));
        loads.push({ start, end: loadavg()[0]! });
      }
      const reads = runs.map(perRead);
      const res = resolution(reads.map((r) => r.floor));
      const where = `${machineShown(machine)}, this side ${head.commit.slice(0, 12)} against the merge base ${base.commit.slice(0, 12)}, ${PAIRS} pairs a run, ${READS} carried reads a claim, ${idleShown(idle)}, ${loadsShown(loads)}`;
      console.log(`${TAG} ${where}\n  ${perReadShown(reads)}`);
      const verdict: Judged = judge.judgeLimit({ limit: DECIDE_LIMIT_US, runs: reads.map((r) => Math.max(0, r.adds)), fingerprint: machine, loads, idle });
      const said = `${verdict.status}${verdict.reason ? ` (${verdict.reason})` : ''}, resolution ${res.toFixed(2)} µs`;
      console.log(`${TAG} ${said}`);
      expect(verdict.status, `FAIL: ${perReadShown(reads)} against ${DECIDE_LIMIT_US} µs (${where})`).not.toBe('FAIL');
      if (verdict.status !== 'PASS') { ctx.skip(`INCONCLUSIVE ${said}`); return; }
      if (res > RESOLVES_US) { ctx.skip(`INCONCLUSIVE the measurement can't tell ${DECIDE_LIMIT_US} µs a read: resolution ${res.toFixed(2)} µs is over ${RESOLVES_US.toFixed(2)} µs; ${said}`); return; }
    } finally {
      await Promise.all(sides.map((s) => stopSideHub(s.hub)));
    }
  }, DECIDE_MS); // deadline: two built sides and 1,020 pairs of claims, a hundred checks run in each A claim
});
