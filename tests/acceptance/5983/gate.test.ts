import { describe, expect, it } from 'vitest';
import { goalsOf, jumper } from '../1069/fixtures.ts';
import { feelInput, feelSpec } from '../939/stage.ts';
import { AC, COURSE, HERO, PLANTS, RUNS, SPAN, TWO, sideIface } from './fixtures.ts';
import { gateFaults } from './judges.ts';
import {
  TIMEOUT, allPlayed, baseDrive, baseStage, canon, check, driveBin, keepParty, lockPlay, logicBin, playtestSpec, prebuild, runCheck, shown, stage, stepped,
  type Checked, type Obj, type Stage,
} from './stage.ts';

prebuild(() => { logicBin(); driveBin('debug'); baseDrive(); });

const WRONG = [{ name: `${HERO}.lean`, what: 'an f64 array' }, { name: `${HERO}.pair`, what: 'an i32 array of count 2' }];

describe(`${AC[1]} self names an i32 array of count 1 or is a number`, () => {
  it(`${AC[1]} a self that names an f64 array or two i32s fails the playtest and side.feel with play.missing before any run, naming the name, and a self of 1 plays the jumper's course as at the merge base`, async () => {
    const s = await stage();
    const at = keepParty(TWO);
    for (const { name, what } of WRONG) {
      const input = feelInput(at, await lockPlay(sideIface(TWO, name) as Obj));
      for (const spec of [playtestSpec(input), feelSpec(input)]) {
        const from = s.pool.log.length;
        const r = await runCheck(s.hub, spec);
        expect(gateFaults(r, stepped(s, from).length, name), `${String(spec['kind'])} on a self that names ${what}: ${shown(r)}`).toEqual([]);
      }
    }
    const regions = Object.keys(COURSE.regions);
    const played = (on: Stage): Promise<Checked> => check(on, keepParty(COURSE), sideIface(COURSE, 1), jumper(0, regions), { goals: goalsOf(regions), runs: RUNS, span: SPAN });
    const now = await played(s);
    const then = await played(await baseStage());
    allPlayed(now, RUNS, 'the course');
    allPlayed(then, RUNS, 'the course at the merge base');
    expect([now.r.outcome, then.r.outcome], `unit 1 reaches every region of the course in each run: ${shown(now.r)} || ${shown(then.r)}`).toEqual(['passed', 'passed']);
    const track = (c: Checked): unknown[] => c.runs.map((x) => [x.seed, x.run['track'], canon(x.run['entries'])]);
    expect(track(now), 'each run\'s track equals the merge base\'s').toEqual(track(then));
  }, TIMEOUT);

  it(`${AC[1]} planted ${PLANTS.anyNumber}: a gate that takes any number array and reads its first element lets the runs start and fails, naming the name`, async () => {
    const s = await stage(PLANTS.anyNumber);
    for (const { name } of WRONG) {
      const from = s.pool.log.length;
      const r = await runCheck(s.hub, playtestSpec(feelInput(keepParty(TWO), await lockPlay(sideIface(TWO, name) as Obj))));
      const played = stepped(s, from).length;
      expect(played, `the planted gate lets the runs start on ${name}: ${shown(r)}`).toBeGreaterThan(0);
      expect(gateFaults(r, played, name).join(' | '), 'the judge fails it, naming the name').toContain(name);
    }
  }, TIMEOUT);
});
