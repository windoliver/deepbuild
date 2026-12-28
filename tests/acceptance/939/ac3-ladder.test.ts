import { describe, expect, it } from 'vitest';
import { bakeOf } from '../190/helpers.ts';
import { IFACE } from './fixtures.ts';
import {
  AC, TIMEOUT, admitted, bakeCall, carried, checkCall, climbPiece, firstParty, fixturePiece, interfaceRuns, listed, logicBin, none, num, onHost, packOf, prebuild,
  refusalWhere, refusedOf, series, show, sideInterface, sideLib, some, within, type Interface, type InterfaceFixture,
} from './helpers.ts';
import { CLIMBS, FALLS, judgeFloats, judgeHold, judgeLadder, stepsClimbed } from './judges.ts';
import { EXPORT_NAMES } from './programs.ts';
import { LADDER, ladderRun } from './rules.ts';

prebuild(() => { logicBin(); });

type Rule = ReturnType<typeof ladderRun>;
function ruled(): Rule {
  const rule = ladderRun();
  none(judgeLadder(rule.speed), 'by the issue\'s rule the body rises at 2.00 m/s, leaves the 4 m ladder after 240 steps and reads −0.08175 m/s on the next step');
  expect([stepsClimbed(rule.speed), Math.round(rule.speed[CLIMBS]! * 1e5) / 1e5, Math.round(FALLS * 1e5) / 1e5], 'the rule\'s steps on the ladder, its speed on the next step, and g × the step\'s length').toEqual([CLIMBS, -0.08175, -0.08175]);
  none(judgeHold(rule.held, rule.drift, LADDER.let), 'by the rule the second body climbs 60 steps and then holds its height for 1 s with climb at 0');
  expect(some(judgeFloats(rule.speed), 'the body gravity pulls after the ladder'), 'the planted reading fails on the right body').toMatch(/step 240/);
  const floats = ladderRun('floats');
  none(judgeFloats(floats.speed), 'by the rule with gravity left off after the ladder, the body reads 0 m/s for 30 steps after leaving');
  expect(some(judgeLadder(floats.speed), 'the body that floats after the ladder'), 'the judge names the step after it left').toMatch(/step 240/);
  expect(some(judgeLadder(rule.speed.map((v, k) => (k < CLIMBS ? 1.9 : v))), 'a body that climbs at 1.9 m/s'), 'the judge reads the climb speed within 1%').toMatch(/never rises at 2 m\/s within 1%/);
  expect(some(judgeLadder([...rule.speed.slice(0, CLIMBS), 2, 2, 2, ...rule.speed.slice(CLIMBS)]), 'a body that leaves 3 steps late'), 'the judge reads the steps on the ladder within 2').toMatch(/after 243 steps/);
  expect(some(judgeHold(rule.held, rule.drift.map((v, k) => (k === 100 ? -0.002 : v)), LADDER.let), 'a body that sinks 2 mm'), 'the judge names the step').toMatch(/step 100/);
  expect(some(judgeHold(rule.held.map(() => 0), rule.drift, LADDER.let), 'a body that never got on the ladder'), 'the judge reads the climb before the hold').toMatch(/never climbed/);
  return rule;
}

function ladder(): { fp: ReturnType<typeof firstParty>; iface: Interface & { pack: string }; fixture: InterfaceFixture; rule: Rule } {
  const rule = ruled();
  const { fp, iface } = sideInterface();
  const fixture = fp.fixture(iface, 'ladder');
  expect([fixture.steps, fixture.params['step_rate'], fixture.params['writes']], 'the ladder fixture runs 270 steps at 120 Hz and writes speed, an f64 a body, and drift, an f64')
    .toEqual([LADDER.steps, LADDER.rate, { speed: { type: 'f64', count: 2 }, drift: { type: 'f64' } }]);
  expect(fixture.tolerance, 'the ladder fixture holds the climb within 1% and the rest within 0.001').toEqual({ abs: 0.001, rel: 0.01 });
  const want = { speed: rule.speed.map((v, k) => [v, rule.held[k]!]), drift: rule.drift.map((v) => [v]) };
  for (const array of ['speed', 'drift'] as const) {
    const expected = listed(fixture, array);
    expect(want[array].map((_, k) => k).filter((k) => !expected.has(k)), `the ladder fixture expects ${array} at every step`).toEqual([]);
    none([...expected].filter(([k, v]) => !(v.length === want[array][0]!.length && v.every((x, i) => within(num(x, `${array}[${i}] at step ${k}`), want[array][k]?.[i] ?? NaN, 1e-6)))).map(([k, v]) => `step ${k}: ${show(v)}, where the rule gives ${show(want[array][k])}`),
      `each ${array} the ladder fixture expects is the issue's rule's`);
  }
  return { fp, iface, fixture, rule };
}

describe(`${AC[3]} the ladder fixture holds a 2D physics library to a climb with gravity off and gravity from the step after it leaves`, () => {
  it(`${AC[3]} the ladder fixture of ${IFACE} expects a body holding climb at full to rise at 2.00 m/s, leave the 4 m ladder after 240 steps and read −0.08175 m/s on the next step, and one with climb at 0 to hold its height for 1 s; a library that follows the rule links and does so`, () => {
    const { fp, iface, fixture, rule } = ladder();
    const lib = sideLib();
    const p = fixturePiece(fixture, lib, [packOf(lib)], fp.assets);
    const [check, bake] = onHost([checkCall(p), bakeCall(p, fixture.steps, fixture.track as never)]);
    const receipt = admitted(check!, 'check of the ladder fixture\'s item linking this suite\'s library')['fixture']!;
    expect(receipt.libraries.map((l) => [l.name, l.hash]), 'the library links').toEqual([[lib.name, lib.program.sha]]);
    expect(interfaceRuns(check!, 'fixture', lib.name)[IFACE]?.map((r) => [r.fixture, r.verdict]).sort(), `every fixture of ${IFACE} ran on it and passed`).toEqual(iface.fixtures.map((f) => [f, 'PASS']).sort());
    const baked = bakeOf(bake!, 'the ladder fixture\'s bake');
    const [speed, held, drift] = [series(baked, 'fixture.speed'), series(baked, 'fixture.speed', 1), series(baked, 'fixture.drift')];
    none(judgeLadder(speed), 'in the fixture\'s bake the body rises at 2.00 m/s within 1%, leaves after 240 steps within 2 and reads −0.08175 m/s on the next step');
    none(judgeHold(held, drift, LADDER.let), 'in the fixture\'s bake the body that climbed 60 steps holds its height within 1 mm for 1 s with climb at 0');
    none(speed.flatMap((v, k) => (within(v, rule.speed[k]!, 1e-9) ? [] : [`step ${k}: ${v}, where the rule gives ${rule.speed[k]}`])), 'the climber\'s speed at every step is the rule\'s');
  }, TIMEOUT);

  it(`${AC[3]} the planted library that keeps gravity off after the ladder reads 0 m/s for 30 steps after leaving and fails the ladder fixture, naming the step`, () => {
    const { fp, iface, fixture } = ladder();
    const refused = iface.planted.map((id, i) => {
      const lib = carried(fp.program(id), `planted_${i}@1`, EXPORT_NAMES, true);
      const [reply] = onHost([checkCall(fixturePiece(fixture, lib, [packOf(lib, `1.0.${i}`)], fp.assets))]);
      const r = refusedOf(reply!, `check of the ladder fixture's item linking planted library ${id} as ${IFACE}`);
      expect([r.code, r.item], 'a planted library is refused at link, naming the item').toEqual(['link_refused', 'fixture']);
      return { id, lib, named: r.refusals.find((x) => x['interface'] === IFACE && x['fixture'] === fixture.id), refusals: r.refusals };
    });
    const floats = refused.find((r) => r.named !== undefined);
    expect(floats, `a planted library of ${IFACE} fails the ladder fixture: ${show(refused.map((r) => r.refusals) as never)}`).toBeDefined();
    const named = refusalWhere(floats!.refusals, (x) => x['fixture'] === fixture.id, 'the refusal names the ladder fixture');
    expect([named['interface'], named['library'], named['array'], named['step']], 'it names the interface, the library, the speed array and step 240, the step after the body left the ladder').toEqual([IFACE, floats!.lib.name, 'speed', CLIMBS]);
    expect([within(num(named['expected'], 'the refusal\'s expected value'), FALLS, 1e-6), within(num(named['actual'], 'the refusal\'s actual value'), 0, 1e-9)], `it expects −0.08175 m/s and reads ${show(named['actual'])} m/s`).toEqual([true, true]);
    const own = carried(fp.program(floats!.id), 'planted_floats@1', EXPORT_NAMES, false);
    const [bake] = onHost([bakeCall(climbPiece(own, fp.assets), LADDER.steps)]);
    const speed = series(bakeOf(bake!, 'the climb on the planted library, linked by its own name'), 'climber.speed');
    none(judgeFloats(speed), 'the planted library reads 0 m/s for 30 steps after the body left the ladder');
    expect(some(judgeLadder(speed), 'the planted library\'s body'), 'the criterion\'s judge fails it, naming the step').toMatch(/step 240/);
  }, TIMEOUT);
});
