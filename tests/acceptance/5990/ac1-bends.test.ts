import { describe, expect, it } from 'vitest';
import { AC, BEND_CAP, LAP, LAP_BAND, LONE, ON_COURSE, PLANTS, QUERY, R, bendThird, lineDistance } from './fixtures.ts';
import { TIMEOUT, column, logicBin, namedCarAndStep, none, planted, playtest, prebuild, raceInput, racedOf, runIndex, runsOf, shown, stage } from './helpers.ts';

prebuild(() => { logicBin(); });

describe(`${AC[1]} a lone car's bend speed and laps follow its skill, and a library that ignores curvature leaves the course`, () => {
  for (const skill of [0.8, 0.5] as const) {
    it(`${AC[1]} a lone car at skill ${skill} keeps to ${BEND_CAP[skill].toFixed(2)} m/s through each bend's middle third and laps inside [${LAP_BAND[skill].join(', ')}] s`, async () => {
      const s = await stage();
      const at = s.keep(LONE(skill), QUERY);
      const from = s.plays.length;
      const r = await playtest(s, raceInput(at, { runs: 1, span: 80 }));
      expect([r.outcome, r.failures.map((f) => f.message)], `the run passes race.on_course and race.ram: ${shown(r)}`).toEqual(['passed', []]);
      const [run] = runsOf(s, at, from, 1);
      expect(run, 'the replica played the run').toBeDefined();
      const c = racedOf(run!.reply, 1);
      const x = column(c.x, 0), z = column(c.z, 0), v = column(c.v, 0);
      const third = x.map((_, k) => k).filter((k) => bendThird(x[k]!, z[k]!));
      expect(third.length, 'the car passes through the bends\' middle thirds').toBeGreaterThan(0);
      none(third.filter((k) => v[k]! > BEND_CAP[skill]).slice(0, 5).map((k) => `step ${k}: ${v[k]!.toFixed(2)} m/s in the ${bendThird(x[k]!, z[k]!)} bend`), `at or under ${BEND_CAP[skill].toFixed(2)} m/s through each bend's middle third`);
      const p = column(c.progress, 0).map((q) => q - c.progress[0]![0]!);
      const ends = [1, 2, 3].map((n) => p.findIndex((q) => q >= n * LAP));
      expect(ends.every((e) => e > 0), `the car laps three times in 80 s: lap ends at steps ${ends.join(', ')}`).toBe(true);
      const laps = ends.map((e, n) => (e - (n ? ends[n - 1]! : 0)) / 60);
      const best = Math.min(...laps);
      expect(best >= LAP_BAND[skill][0] && best <= LAP_BAND[skill][1], `its best lap ${best.toFixed(2)} s (laps ${laps.map((l) => l.toFixed(2)).join(', ')}) lies in [${LAP_BAND[skill].join(', ')}] s`).toBe(true);
    }, TIMEOUT);
  }

  it(`${AC[1]} a planted library that ignores curvature leaves the course in the first bend and fails race.on_course, naming the car and the step`, async () => {
    const s = await planted(PLANTS.curvature);
    const at = s.keep(LONE(0.8), QUERY);
    const from = s.plays.length;
    const r = await playtest(s, raceInput(at, { runs: 1, span: 30 }));
    const [named] = namedCarAndStep(r, 'race.on_course', 'the car that ignores curvature');
    expect(named!.car, `race.on_course names the lone car c0: ${named!.message}`).toBe(0);
    const [run] = runsOf(s, at, from, 1);
    expect([run?.i], 'the replica played the failing run').toEqual([runIndex(named!.test)]);
    const c = racedOf(run!.reply, 1);
    const k = named!.step;
    const along = c.progress[k]![0]! - c.progress[0]![0]!;
    expect(along >= 50 && along <= 50 + Math.PI * R + 8, `step ${k} lies in the first bend: ${along.toFixed(1)} m along the line`).toBe(true);
    expect(lineDistance(c.x[k]![0]!, c.z[k]![0]!), `at step ${k} the chassis centre lies past ${ON_COURSE} m from the line`).toBeGreaterThan(ON_COURSE - 0.2);
  }, TIMEOUT);
});
