import { describe, expect, it } from 'vitest';
import { AC, GAP, LAP, PLANTS, QUERY, RUNS, STATES, STOPPED_AT, STOPPED_GRID, progressOnOval } from './fixtures.ts';
import { TIMEOUT, eachRunItsOwn, fromStart, logicBin, namedCarAndStep, none, planted, playtest, prebuild, raceInput, racedOf, ruleFailures, runIndex, runsOf, shown, stage } from './helpers.ts';

prebuild(() => { logicBin(); });

const STOPPED = 7;
const AT_STOP = progressOnOval(STOPPED_AT[0], STOPPED_AT[1]);
const behindStop = (p: number): number => (((AT_STOP - p) % LAP) + LAP) % LAP;

describe(`${AC[3]} cars pass or wait behind a stopped car and never ram it`, () => {
  it(`${AC[3]} seven cars at skills 0.5 to 0.8 race two laps past a car held stopped on the back straight in 20 seeded runs, each passing it or waiting behind it, and race.ram holds`, async () => {
    const s = await stage();
    const at = s.keep(STOPPED_GRID, QUERY);
    const from = s.plays.length;
    const r = await playtest(s, raceInput(at, { runs: RUNS, span: 60 }));
    expect(ruleFailures(r, 'race.ram').map((f) => f.message), `race.ram holds at every step of every run: ${shown(r)}`).toEqual([]);
    expect([r.outcome, r.failures.map((f) => f.message)], `every run passes: ${shown(r)}`).toEqual(['passed', []]);
    const runs = runsOf(s, at, from, RUNS);
    expect(runs.length, `the replica played all ${RUNS} runs`).toBe(RUNS);
    eachRunItsOwn(runs, STOPPED, `${RUNS} seeded runs`);
    const missed: string[] = [];
    for (const run of runs) {
      const c = racedOf(run.reply, 8);
      for (let car = 0; car < STOPPED; car++) {
        if (fromStart(c, car, c.progress.length - 1) < 2 * LAP) missed.push(`run ${run.i}: c${car} doesn't finish two laps`);
        const dealt = c.state.some((row, k) => behindStop(c.progress[k]![car]!) <= 2 * GAP && (row[car] === STATES.passing || row[car] === STATES.waiting));
        if (!dealt) missed.push(`run ${run.i}: c${car} never passes or waits behind the stopped car`);
      }
    }
    none(missed, 'every car races two laps, passing the stopped car or waiting behind it');
  }, TIMEOUT);

  it(`${AC[3]} a planted library that ignores cars ahead hits the stopped car and fails race.ram, naming the car and the step`, async () => {
    const s = await planted(PLANTS.carsAhead);
    const at = s.keep(STOPPED_GRID, QUERY);
    const from = s.plays.length;
    const r = await playtest(s, raceInput(at, { runs: 2, span: 60 }));
    const named = namedCarAndStep(r, 'race.ram', 'the cars that ignore cars ahead');
    const runs = runsOf(s, at, from, 2);
    for (const n of named) {
      const run = runs.find((x) => x.i === runIndex(n.test));
      expect(run, `the replica played ${n.test}`).toBeDefined();
      const c = racedOf(run!.reply, 8);
      expect(n.car, `race.ram names a racing car, not the stopped one: ${n.message}`).not.toBe(STOPPED);
      const d = Math.hypot(c.x[n.step]![n.car]! - c.x[n.step]![STOPPED]!, c.z[n.step]![n.car]! - c.z[n.step]![STOPPED]!);
      expect(d, `at step ${n.step}, c${n.car} is against the stopped car`).toBeLessThan(4);
    }
  }, TIMEOUT);
});
