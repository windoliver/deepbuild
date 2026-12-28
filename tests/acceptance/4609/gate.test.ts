import { describe, expect, it } from 'vitest';
import { runTiming, setAsideUnderLoad } from '../../../packages/gate/src/index.ts';

const CRITERIA = { gate: '#4609.f14909bb', unread: '#4609.cbe83654' };
const CORES = 18;

function scripted(ends: boolean[], idles: (number | null)[], loads: number[]) {
  let started = 0;
  let read = 0;
  const check = {
    run: (): { passed: boolean; output: string } => {
      started += 1;
      if (started > ends.length) throw Error(`the gate started run ${started}, more than the ${ends.length} this case allows`);
      return { passed: ends[started - 1]!, output: `out-${started}` };
    },
  };
  const machine = {
    cores: CORES,
    load: (): number => loads[Math.min(started, loads.length) - 1]!,
    idle: (): number | null => {
      read += 1;
      return idles[Math.min(started, idles.length) - 1]!;
    },
  };
  return { check, machine, started: () => started, idleReads: () => read };
}

function setAsideOnIdle(plant?: 'counts-run-under-load'): void {
  expect(setAsideUnderLoad(400, false, plant), 'a failed run with 0.4 cores idle is set aside').toBe(true);
  expect(setAsideUnderLoad(400, true, plant), 'only once').toBe(false);
  expect(setAsideUnderLoad(1000, false, plant), 'one core idle is not loaded').toBe(false);
}

describe('the gate sets a timing check\'s failed run aside on its idle', () => {
  it(`${CRITERIA.gate} a failed run with under one core idle beside a load of 0.5 is set aside once and run again alone, and that run decides`, () => {
    const s = scripted([false, true], [400, 1500], [0.5, 0.5]);
    const r = runTiming(s.check, s.machine);
    expect(r.outcome).toBe('PASS');
    expect(s.started()).toBe(2);
    expect(r.runs.map((x) => x.outcome)).toEqual(['uncounted', 'passed']);
    expect(r.runs.map((x) => x.under_load)).toEqual([true, false]);
    expect(r.runs.map((x) => x.idle), 'each run keeps its idle').toEqual([400, 1500]);
    expect(r.runs.map((x) => x.load), 'each run keeps its load').toEqual([0.5, 0.5]);
    expect(r.runs.map((x) => x.output)).toEqual(['out-1', 'out-2']);
  });

  it(`${CRITERIA.gate} a failed run with one core or more idle beside a load of 200 counts as failed, with its idle and its load kept`, () => {
    const s = scripted([false, false, false, false], [1000, 2500, 1200, 1100], [200, 200, 200, 200]);
    const r = runTiming(s.check, s.machine);
    expect(r.outcome).toBe('FAIL');
    expect(r.runs.map((x) => x.outcome)).toEqual(['failed', 'failed', 'failed']);
    expect(r.runs.every((x) => !x.under_load)).toBe(true);
    expect(r.runs.map((x) => x.idle)).toEqual([1000, 2500, 1200]);
    expect(r.runs.map((x) => x.load)).toEqual([200, 200, 200]);
  });

  it(`${CRITERIA.gate} setAsideUnderLoad sets a failed run aside on an idle under one core, once`, () => {
    setAsideOnIdle();
  });

  it(`${CRITERIA.gate} the plant counts-run-under-load still fails the set-aside test`, () => {
    expect(() => setAsideOnIdle('counts-run-under-load')).toThrow();
  });

  it(`${CRITERIA.unread} with the counters unreadable the gate counts each failed run as failed, as it counts one with no load reading`, () => {
    const s = scripted([false, false, false, false], [null, null, null, null], [200, 200, 200, 200]);
    const r = runTiming(s.check, s.machine);
    expect(s.idleReads(), 'the gate asked for each failed run\'s idle').toBeGreaterThan(0);
    expect(r.outcome).toBe('FAIL');
    expect(r.runs.map((x) => x.outcome)).toEqual(['failed', 'failed', 'failed']);
    expect(r.runs.every((x) => !x.under_load)).toBe(true);
    expect(r.runs.map((x) => x.idle)).toEqual([null, null, null]);
    expect(setAsideUnderLoad(null, false)).toBe(false);
  });
});
