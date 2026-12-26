import { describe, expect, it } from 'vitest';
import { AC, FIELD, FIELD_GRID, PLANTS, QUERY, RUNS } from './fixtures.ts';
import { TIMEOUT, eachRunItsOwn, homeStep, logicBin, none, planted, playtest, prebuild, raceInput, racedOf, ruleFailures, runsOf, shown, stage, word, type Run } from './helpers.ts';

prebuild(() => { logicBin(); });

const BAND = { laps: 2, ...FIELD };
function homes(runs: Run[]): { run: number; steps: number[] }[] {
  return runs.map((run) => {
    const c = racedOf(run.reply, 7);
    return { run: run.i, steps: Array.from({ length: 7 }, (_, car) => homeStep(c, car, 2)) };
  });
}
const spread = (steps: number[]): number => (Math.max(...steps) - Math.min(...steps)) / 60;

describe(`${AC[4]} a field of seven from a standing start finishes in the race.field band`, () => {
  it(`${AC[4]} seven cars two abreast with line_error 0.5 m all finish two laps in 20 seeded runs on course, first home to last inside spread [5, 15] s with share [0.8, 1.0]`, async () => {
    const s = await stage();
    const at = s.keep(FIELD_GRID, QUERY);
    const from = s.plays.length;
    const r = await playtest(s, raceInput(at, { runs: RUNS, span: 60, field: BAND }));
    expect(ruleFailures(r, 'race.on_course').map((f) => f.message), `race.on_course holds at every step: ${shown(r)}`).toEqual([]);
    expect([r.outcome, r.failures.map((f) => f.message)], `the playtest passes with its race.field band: ${shown(r)}`).toEqual(['passed', []]);
    const runs = runsOf(s, at, from, RUNS);
    expect(runs.length, `the replica played all ${RUNS} runs`).toBe(RUNS);
    eachRunItsOwn(runs, 7, `${RUNS} seeded runs`);
    const h = homes(runs);
    none(h.flatMap((x) => x.steps.map((k, car) => (k < 0 ? `run ${x.run}: c${car} doesn't finish two laps` : ''))).filter(Boolean), 'every car finishes two laps in every run');
    const inside = h.filter((x) => spread(x.steps) >= FIELD.spread[0] && spread(x.steps) <= FIELD.spread[1]).length / RUNS;
    expect(inside, `the share of runs whose first-home-to-last gap lies in [${FIELD.spread.join(', ')}] s: ${h.map((x) => spread(x.steps).toFixed(1)).join(' ')}`).toBeGreaterThanOrEqual(FIELD.share[0]);
  }, TIMEOUT);

  it(`${AC[4]} a planted library that ignores skill brings the seven home within 1 s of each other and fails race.field, naming the band`, async () => {
    const s = await planted(PLANTS.skill);
    const at = s.keep(FIELD_GRID, QUERY);
    const from = s.plays.length;
    const r = await playtest(s, raceInput(at, { runs: RUNS, span: 60, field: BAND }));
    const runs = runsOf(s, at, from, RUNS);
    expect(runs.length, `the replica played all ${RUNS} runs`).toBe(RUNS);
    none(homes(runs).filter((x) => x.steps.some((k) => k < 0) || spread(x.steps) > 1).map((x) => `run ${x.run}: home at steps ${x.steps.join(' ')}`), 'the seven come home within 1 s of each other in every run');
    expect(r.outcome, `the playtest fails: ${shown(r)}`).toBe('failed');
    const band = r.failures.filter((f) => f.message.startsWith('race.field') && word('spread').test(f.message));
    expect(band.length, `a race.field failure names its band, spread: ${shown(r)}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
