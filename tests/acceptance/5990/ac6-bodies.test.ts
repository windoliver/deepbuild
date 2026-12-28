import { describe, expect, it } from 'vitest';
import { driver } from '../923/fixtures.ts';
import { AC, LINE, LONE, ON_COURSE, PLANTS, PLAYER_ALONE, QUERY, lineDistance, playerIface } from './fixtures.ts';
import { TIMEOUT, lockPlay, logicBin, namedCarAndStep, planted, playtest, prebuild, raceInput, racedOf, runIndex, runsOf, shown, stage, type Stage } from './helpers.ts';

prebuild(() => { logicBin(); });

describe(`${AC[6]} the kind rules read the bodies, and the driver links no race.lib@1`, () => {
  it(`${AC[6]} a planted library that writes lane and along as on the line while steering its car off still fails race.on_course`, async () => {
    const s = await planted(PLANTS.onLine);
    const at = s.keep(LONE(0.8), QUERY);
    const from = s.plays.length;
    const r = await playtest(s, raceInput(at, { runs: 1, span: 30 }));
    const [named] = namedCarAndStep(r, 'race.on_course', 'the car whose arrays say it is on the line');
    expect(named!.car, `race.on_course names the lone car c0: ${named!.message}`).toBe(0);
    const [run] = runsOf(s, at, from, 1);
    expect([run?.i], 'the replica played the failing run').toEqual([runIndex(named!.test)]);
    const c = racedOf(run!.reply, 1);
    const k = named!.step;
    expect(c.lane[k]![0], `at step ${k} the library writes the car's lane as on the line`).toBe(0);
    expect(lineDistance(c.x[k]![0]!, c.z[k]![0]!), `at step ${k} its body lies past ${ON_COURSE} m from the line`).toBeGreaterThan(ON_COURSE - 0.2);
  }, TIMEOUT);

  it(`${AC[6]} the playtest's driver links no race.lib@1: it drives the same entries whichever race.lib@1 library the piece links`, async () => {
    const query = { ...QUERY, player: 0 };
    const play = await lockPlay(playerIface());
    const driven = async (s: Stage): Promise<{ track: unknown; entries: number }> => {
      const at = s.keep(PLAYER_ALONE, query);
      const from = s.plays.length;
      const r = await playtest(s, raceInput(at, { runs: 1, span: 30, bots: [driver({ line: LINE, grip_use: 0.8 })], play }));
      const [run] = runsOf(s, at, from, 1);
      expect(run, `the replica played the driver's run: ${shown(r)}`).toBeDefined();
      return { track: run!.reply['track'], entries: ((run!.reply['entries'] as { writer?: string }[] | undefined) ?? []).filter((e) => e.writer === 'bot').length };
    };
    const own = await driven(await stage());
    const other = await driven(await planted(PLANTS.curvature));
    expect(own.entries, 'the driver writes entries').toBeGreaterThan(0);
    expect(other.track, 'the driver\'s recorded track is the same beside the reference library and beside a planted one').toEqual(own.track);
  }, TIMEOUT);
});
