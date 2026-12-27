import { describe, it } from 'vitest';
import { AC, TIMEOUT, ask, fixturesOf, isObject, kitReport, none, prebuild, show, type JsonObject } from './helpers.ts';

prebuild(['shipped']);

const ID = AC[7];
interface Want { name: string; printed?: string; tolerance?: JsonObject }
const FIXTURES: Want[] = [
  { name: 'tyre_lockup', printed: '25.48', tolerance: { relative: 0.03 } },
  { name: 'tyre_brake_under_limit', printed: '50.0', tolerance: { relative: 0.03 } },
  { name: 'tyre_sideways_slide', printed: '6.371', tolerance: { relative: 0.03 } },
  { name: 'tyre_circle_slip_angle', printed: '2.04', tolerance: { relative: 0.05 } },
  { name: 'tyre_handbrake_turn' },
  { name: 'tyre_four_wheel_lock' },
  { name: 'tyre_ice_lockup', printed: '63.71', tolerance: { relative: 0.03 } },
  { name: 'engine_run', printed: '1.506', tolerance: { relative: 0.03 } },
  { name: 'engine_redline_gear_1', printed: '15.71', tolerance: { relative: 0.01 } },
  { name: 'engine_redline_gear_2', printed: '23.56', tolerance: { relative: 0.01 } },
  { name: 'differential_open', printed: '1.174', tolerance: { relative: 0.005 } },
  { name: 'differential_locked' },
];
const printedAs = (x: number, printed: string): boolean => Math.abs(x - Number(printed)) <= 0.5 * 10 ** -((printed.split('.')[1] ?? '').length);
const setsTyre = (world: JsonObject): boolean => Object.values(isObject(world['bodies']) ? world['bodies'] : {}).some((b) =>
  isObject(b) && b['kind'] === 'vehicle' && isObject(b['vehicle']) && isObject(b['vehicle']['wheels']) && Object.values(b['vehicle']['wheels']).some((w) => isObject(w) && isObject(w['tyre'])));

describe(`${ID} the issue's fixtures join the behavior kit's data once and Rapier 0.36.1 passes them`, () => {
  it(`${ID} the lockup, the brake under the limit, the slide, the slip angle, the handbrake turn, the four-wheel lock, the ice floor, the engine's run and redlines and both differentials join the kit's data once each with the issue's answers, and Rapier passes each through the kit`, () => {
    const [fixtures, report] = ask([{ call: 'behavior_fixtures' }, { call: 'behavior_kit' }]);
    const data = fixturesOf(fixtures!, 'behavior_fixtures');
    const k = kitReport(report!, 'behavior_kit on Rapier');
    const f: string[] = [];
    for (const want of FIXTURES) {
      const found = data.filter((d) => d.name === want.name);
      if (found.length !== 1) { f.push(`${want.name}: the kit's data holds it ${found.length} times, not once`); continue; }
      const d = found[0]!;
      if (!setsTyre(d.world)) f.push(`${want.name}: its world holds no vehicle body whose wheels set tyre`);
      if (want.printed && !printedAs(d.answer, want.printed)) f.push(`${want.name}: its answer is ${d.answer}, not the issue's ${want.printed}`);
      if (want.tolerance && JSON.stringify(d.tolerance) !== JSON.stringify(want.tolerance)) f.push(`${want.name}: its tolerance is ${show(d.tolerance)}, not ${show(want.tolerance)}`);
      const r = k.results.filter((x) => x.fixture === want.name);
      if (r.length !== 1) f.push(`${want.name}: the kit's report holds it ${r.length} times on Rapier`);
      else if (r[0]!.result !== 'pass') f.push(`${want.name}: reads ${r[0]!.result} on Rapier: ${r[0]!.what}`);
    }
    none(f, 'the issue\'s fixtures in the kit\'s data and on Rapier');
  }, TIMEOUT);
});
