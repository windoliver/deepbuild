import { describe, expect, it } from 'vitest';
import { AC, CLIMB_GATES, COURSE_START, CRATE, GATE_NAMES, POS, SEED, craftIface, driver, gateGoal, pilot, vehicleIface } from './fixtures.ts';
import { TIMEOUT, keep, logicBin, playtest, prebuild, refusedBeforeAnyRun, stage, word, type Obj } from './helpers.ts';

prebuild(() => { logicBin(); });

const PIECE = { kind: 'yawing', course: 'climb', start: COURSE_START, crate: true, kart: true } as const;
const inputOf = (at: string, play: Obj, bot: Obj): Obj => ({ piece: at, bots: [bot], runs: 2, seed: SEED, span: 10, goals: [gateGoal('three_laps', GATE_NAMES, 3)], play });

describe(`${AC[1]} the craft form and the pilot are refused before any run where they don't fit`, () => {
  it(`${AC[1]} a craft form whose rot names a vec3, or that is declared beside a vehicle form, fails play.missing before any run, naming the name or both forms`, async () => {
    const s = await stage();
    const at = keep(PIECE);
    const cases: [string, Obj, string[]][] = [
      ['a craft form whose rot names the vec3 craft.pos', craftIface('yawing', CLIMB_GATES, { rot: POS }), ['rot']],
      ['a craft form beside a vehicle form', craftIface('yawing', CLIMB_GATES, { beside: 'vehicle' }), ['craft', 'vehicle']],
    ];
    for (const [what, play, names] of cases) {
      const from = s.plays.length;
      const said = refusedBeforeAnyRun(await playtest(s, inputOf(at, play, pilot())), s, from, what);
      expect(said.split(' | ').some((m) => m.startsWith('play.missing') && names.every((n) => word(n).test(m))), `${what} fails play.missing, naming ${names.join(' and ')}: ${said}`).toBe(true);
    }
  }, TIMEOUT);

  it(`${AC[1]} a pilot on a vehicle form, a driver on a craft form and a pilot whose line is a box are refused before any run, naming the form, the bot or the field`, async () => {
    const s = await stage();
    const at = keep(PIECE);
    const cases: [string, Obj, Obj, RegExp[]][] = [
      ['a pilot on a vehicle form', vehicleIface(CLIMB_GATES), pilot(), [/vehicle (form|interface)/, word('pilot')]],
      ['a driver on a craft form', craftIface('yawing', CLIMB_GATES), driver(), [/craft (form|interface)/, word('driver')]],
      ['a pilot whose line is a box', craftIface('yawing', CLIMB_GATES), pilot({ line: CRATE }), [word('line')]],
    ];
    for (const [what, play, bot, names] of cases) {
      const from = s.plays.length;
      const said = refusedBeforeAnyRun(await playtest(s, inputOf(at, play, bot)), s, from, what);
      expect(names.some((n) => n.test(said)), `${what}'s refusal names ${names.map(String).join(' or ')}: ${said}`).toBe(true);
    }
  }, TIMEOUT);
});
