import { describe, expect, it } from 'vitest';
import { IFACE } from './fixtures.ts';
import {
  AC, BASE, TIMEOUT, admitted, bakeCall, byName, carried, checkCall, firstParty, fixturePiece, interfaceRuns, launchPiece, listed, logicBin, none, num, onHost, packOf,
  prebuild, refusalWhere, refusedOf, series, show, sideInterface, sideLib, some, within, type Interface, type InterfaceFixture,
} from './helpers.ts';
import { LANDS, PEAK, STRUCK_AT, STRUCK_STEP, judgeOneWay, judgeStruck } from './judges.ts';
import { EXPORT_NAMES, PHYSICS2D_BASE, PHYSICS2D_EXPORTS } from './programs.ts';
import { ONE_WAY, oneWayRun } from './rules.ts';
import { bakeOf } from '../190/helpers.ts';

prebuild(() => { logicBin(); });

const WINDOW = [LANDS - 2, LANDS - 1, LANDS, LANDS + 1];

function ruled(): number[] {
  const rule = oneWayRun();
  none(judgeOneWay(rule), 'by the issue\'s step order the box passes up through the ledge, peaks about 2.53 m and lands at 2.000 m on step 125');
  expect([Math.round(Math.max(...rule) * 100) / 100, rule.indexOf(Math.max(...rule)), rule.findIndex((v, k) => k > 85 && v === 2)], 'the rule\'s peak, its step and the landing step').toEqual([PEAK, 85, LANDS]);
  const late = [...rule.slice(0, LANDS), ...Array.from({ length: 3 }, () => 2.01), ...rule.slice(LANDS + 3)];
  expect(some(judgeOneWay(late), 'a box that lands 3 steps late'), 'the judge names the landing step').toMatch(/step 128/);
  expect(some(judgeOneWay(rule.map((v) => Math.min(v, 2.4))), 'a box that peaks at 2.4 m'), 'the judge names the peak').toMatch(/2\.4 m/);
  const struck = oneWayRun('from_below');
  none(judgeStruck(struck), 'by the rule with a ledge that blocks from below, the box stops at 1.30 m on step 26 and drops back to the floor');
  expect(some(judgeOneWay(struck), 'the box a ledge blocks from below'), 'the judge says it never passed').toMatch(/never passes up through/);
  expect(some(judgeStruck(rule), 'the box that passes through'), 'the planted reading fails on the right box').toMatch(/not stopped at 1\.3 m/);
  return rule;
}

function oneWay(): { fp: ReturnType<typeof firstParty>; iface: Interface & { pack: string }; fixture: InterfaceFixture; rule: number[] } {
  const rule = ruled();
  const { fp, iface } = sideInterface();
  expect(byName(iface.exports), `${IFACE} declares exactly README: The surface's eight exports`).toEqual(byName(PHYSICS2D_EXPORTS));
  const fixture = fp.fixture(iface, 'one_way');
  expect([fixture.steps, fixture.params['step_rate'], fixture.params['writes']], 'the one_way fixture runs 180 steps at 120 Hz and writes bottom, an f64').toEqual([ONE_WAY.steps, ONE_WAY.rate, { bottom: { type: 'f64' } }]);
  expect(fixture.tolerance, 'the one_way fixture holds the box within 1 mm').toEqual({ abs: 0.001 });
  const expected = listed(fixture, 'bottom');
  const missing = rule.map((_, k) => k).filter((k) => !expected.has(k) && !WINDOW.includes(k));
  expect(missing, 'the one_way fixture expects bottom at every step but, at most, the 2 steps each side of the landing').toEqual([]);
  const wrong = [...expected].filter(([k, v]) => !(v.length === 1 && within(num(v[0], `bottom at step ${k}`), rule[k] ?? NaN, 1e-6))).map(([k, v]) => `step ${k}: ${show(v)}, where the rule gives ${rule[k]}`);
  none(wrong, 'each bottom the one_way fixture expects is the issue\'s step order\'s');
  none(judgeOneWay(rule.map((v, k) => (expected.has(k) ? num(expected.get(k)![0], 'bottom') : v))), 'the one_way fixture\'s own expected values pass up through the ledge, peak about 2.53 m and land at 2.000 m at step 125 within 2 steps');
  return { fp, iface, fixture, rule };
}

describe(`${AC[2]} the one-way fixture holds a 2D physics library to a ledge a box passes up through and lands on`, () => {
  it(`${AC[2]} physics2d.lib@1 stays as #416 left it: its five exports, its slide and fall fixtures, its planted library and its digest`, () => {
    const iface = firstParty().iface('physics2d.lib@1');
    expect(byName(iface.exports), 'physics2d.lib@1 declares world, body, step, x and y with #416\'s signatures, and no other export').toEqual(byName(PHYSICS2D_BASE));
    expect([iface.fixtures, iface.planted, iface.digest], 'its fixtures, its planted library and its digest are the base\'s').toEqual([[BASE.slide, BASE.fall], [BASE.planted], BASE.digest]);
  }, TIMEOUT);

  it(`${AC[2]} the one_way fixture of ${IFACE} expects a box launched at 7.0 m/s to pass up through the ledge, peak about 2.53 m up and land on it at 2.000 m on step 125, and a library that steps in the issue's order links and does so`, () => {
    const { fp, iface, fixture, rule } = oneWay();
    const older = fp.iface('physics2d.lib@1');
    for (const name of ['slide', 'fall']) {
      const [mine, theirs] = [fp.fixture(iface, name), fp.fixture(older, name)];
      expect([mine.steps, mine.params['step_rate'], mine.params['writes'], mine.arrays, mine.tolerance], `${IFACE}'s ${name} fixture is physics2d.lib@1's case`).toEqual([theirs.steps, theirs.params['step_rate'], theirs.params['writes'], theirs.arrays, theirs.tolerance]);
    }
    const lib = sideLib();
    const p = fixturePiece(fixture, lib, [packOf(lib)], fp.assets);
    const [check, bake] = onHost([checkCall(p), bakeCall(p, fixture.steps, fixture.track as never)]);
    const receipt = admitted(check!, 'check of the one_way fixture\'s item linking this suite\'s library')['fixture']!;
    expect(receipt.libraries.map((l) => [l.name, l.hash]), 'the library links').toEqual([[lib.name, lib.program.sha]]);
    const runs = interfaceRuns(check!, 'fixture', lib.name);
    expect(runs[IFACE]?.map((r) => [r.fixture, r.verdict]).sort(), `every fixture of ${IFACE} ran on it and passed`).toEqual(iface.fixtures.map((f) => [f, 'PASS']).sort());
    const bottom = series(bakeOf(bake!, 'the one_way fixture\'s bake'), 'fixture.bottom');
    none(judgeOneWay(bottom), 'in the fixture\'s bake the box passes up through the ledge, peaks about 2.53 m up and lands on it at 2.000 m within 1 mm at step 125 within 2 steps');
    none(bottom.flatMap((v, k) => (within(v, rule[k]!, 1e-9) ? [] : [`step ${k}: ${v}, where the rule gives ${rule[k]}`])), 'the box\'s lowest point at every step is the issue\'s step order\'s');
  }, TIMEOUT);

  it(`${AC[2]} the planted library whose one-way shape blocks from below stops the box's bottom at 1.30 m, drops it back to the floor and fails the one_way fixture, naming the fixture and the step it struck`, () => {
    const { fp, iface, fixture, rule } = oneWay();
    const refused = iface.planted.map((id, i) => {
      const lib = carried(fp.program(id), `planted_${i}@1`, EXPORT_NAMES, true);
      const [reply] = onHost([checkCall(fixturePiece(fixture, lib, [packOf(lib, `1.0.${i}`)], fp.assets))]);
      const r = refusedOf(reply!, `check of the one_way fixture's item linking planted library ${id} as ${IFACE}`);
      expect([r.code, r.item], 'a planted library is refused at link, naming the item').toEqual(['link_refused', 'fixture']);
      return { id, lib, named: r.refusals.find((x) => x['interface'] === IFACE && x['fixture'] === fixture.id), refusals: r.refusals };
    });
    const struck = refused.find((r) => r.named !== undefined);
    expect(struck, `a planted library of ${IFACE} fails the one_way fixture: ${show(refused.map((r) => r.refusals) as never)}`).toBeDefined();
    const named = refusalWhere(struck!.refusals, (x) => x['fixture'] === fixture.id, 'the refusal names the one_way fixture');
    expect([named['interface'], named['library'], named['array'], named['step']], 'it names the interface, the library, the bottom array and step 26, the step the box struck the ledge').toEqual([IFACE, struck!.lib.name, 'bottom', STRUCK_STEP]);
    expect(within(num(named['expected'], 'the refusal\'s expected value'), rule[STRUCK_STEP]!, 1e-6), `it names the rule's ${rule[STRUCK_STEP]} m`).toBe(true);
    expect(within(num(named['actual'], 'the refusal\'s actual value'), STRUCK_AT, 0.001), `the planted box's lowest point is at ${show(named['actual'])} m there: 1.30 m, its top on the ledge's underside`).toBe(true);
    expect(named['tolerance'], 'it names the tolerance').toEqual({ abs: 0.001 });
    const own = carried(fp.program(struck!.id), 'planted_from_below@1', EXPORT_NAMES, false);
    const [bake] = onHost([bakeCall(launchPiece(own, ONE_WAY, fp.assets), ONE_WAY.steps)]);
    const bottom = series(bakeOf(bake!, 'the launch on the planted library, linked by its own name'), 'box.bottom');
    none(judgeStruck(bottom), 'the planted library stops the box\'s bottom at 1.30 m on step 26 and drops it back to the floor');
    expect(some(judgeOneWay(bottom), 'the planted library\'s box'), 'the criterion\'s judge fails it').toMatch(/never passes up through/);
  }, TIMEOUT);
});
