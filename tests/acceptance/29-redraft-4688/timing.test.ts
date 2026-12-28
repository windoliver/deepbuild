import { describe, expect, it } from 'vitest';
import { runTiming } from '../../../packages/gate/src/index.ts';

const ID = '#29.d5d1744c';
const CORES = 18;

interface Step { passed: boolean; idle: number | null; load: number }

function scripted(steps: Step[]) {
  let started = 0;
  const check = {
    run: (): { passed: boolean; output: string } => {
      started += 1;
      const step = steps[started - 1];
      if (!step) throw Error(`the runner started run ${started}, past the ${steps.length} this case allows`);
      return { passed: step.passed, output: `run ${started} ${step.passed ? 'passed' : 'failed'}` };
    },
  };
  const machine = {
    cores: CORES,
    idle: (): number | null => steps[started - 1]!.idle,
    load: (): number => steps[started - 1]!.load,
  };
  return { check, machine, started: () => started };
}

describe('a timing check that fails under load is decided by its runs alone', () => {
  it(`${ID} a run that fails with 0.4 cores idle beside a load of 0.5, then passes alone, is PASS with both runs kept and the first marked under load`, () => {
    const s = scripted([
      { passed: false, idle: 400, load: 0.5 },
      { passed: true, idle: 2000, load: 0.5 },
    ]);
    const r = runTiming(s.check, s.machine);
    expect(r.outcome).toBe('PASS');
    expect(s.started()).toBe(2);
    expect(r.runs.map((x) => x.outcome)).toEqual(['uncounted', 'passed']);
    expect(r.runs.map((x) => x.under_load)).toEqual([true, false]);
    expect(r.runs[0]!.load, 'the loaded run keeps the machine\'s load').toBe(0.5);
    expect(r.runs[0]!.idle, 'the loaded run keeps its idle').toBe(400);
    expect(r.runs.map((x) => x.output)).toEqual(['run 1 failed', 'run 2 passed']);
  });

  it(`${ID} a run that fails under load and then fails alone starts two more; all failing is FAIL with every run's output kept`, () => {
    const s = scripted([
      { passed: false, idle: 300, load: 0.5 },
      { passed: false, idle: 1500, load: 200 },
      { passed: false, idle: 1500, load: 200 },
      { passed: false, idle: 1500, load: 200 },
    ]);
    const r = runTiming(s.check, s.machine);
    expect(r.outcome).toBe('FAIL');
    expect(s.started()).toBe(4);
    expect(r.runs.map((x) => x.outcome)).toEqual(['uncounted', 'failed', 'failed', 'failed']);
    expect(r.runs.map((x) => x.under_load)).toEqual([true, false, false, false]);
    expect(r.runs.map((x) => x.load)).toEqual([0.5, 200, 200, 200]);
    expect(r.runs.map((x) => x.idle)).toEqual([300, 1500, 1500, 1500]);
    expect(r.runs.map((x) => x.output)).toEqual(['run 1 failed', 'run 2 failed', 'run 3 failed', 'run 4 failed']);
  });

  it(`${ID} a run that fails under load, then fails alone twice and passes, ends INCONCLUSIVE with every run's output kept`, () => {
    const s = scripted([
      { passed: false, idle: 300, load: 0.5 },
      { passed: false, idle: 1500, load: 200 },
      { passed: false, idle: 1500, load: 200 },
      { passed: true, idle: 1500, load: 200 },
    ]);
    const r = runTiming(s.check, s.machine);
    expect(r.outcome).toBe('INCONCLUSIVE');
    expect(s.started()).toBe(4);
    expect(r.runs.map((x) => x.outcome)).toEqual(['uncounted', 'failed', 'failed', 'passed']);
    expect(r.runs.map((x) => x.under_load)).toEqual([true, false, false, false]);
    expect(r.runs.map((x) => x.output)).toEqual(['run 1 failed', 'run 2 failed', 'run 3 failed', 'run 4 passed']);
  });

  it(`${ID} a failed run whose idle can't be read counts as failed, as one with no load reading, beside a load of 200`, () => {
    const s = scripted([
      { passed: false, idle: null, load: 200 },
      { passed: true, idle: 1500, load: 200 },
    ]);
    const r = runTiming(s.check, s.machine);
    expect(r.outcome).toBe('INCONCLUSIVE');
    expect(s.started()).toBe(2);
    expect(r.runs.map((x) => x.outcome)).toEqual(['failed', 'passed']);
    expect(r.runs.map((x) => x.under_load)).toEqual([false, false]);
    expect(r.runs.map((x) => x.idle)).toEqual([null, 1500]);
    expect(r.runs.map((x) => x.load)).toEqual([200, 200]);
    expect(r.runs.map((x) => x.output)).toEqual(['run 1 failed', 'run 2 passed']);
  });
});
