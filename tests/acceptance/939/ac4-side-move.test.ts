import { describe, expect, it } from 'vitest';
import { bakeOf } from '../190/helpers.ts';
import { FORM, IFACE, LEVEL, RUN } from './fixtures.ts';
import {
  AC, TIMEOUT, admitted, bakeCall, checkCall, fixturePiece, interfaceRuns, listed, logicBin, none, num, onHost, packOf, prebuild, series, show, sideInterface, sideLib,
  some, within, word,
} from './helpers.ts';
import { RUN_SPEED, judgeSideMove, probeOf } from './judges.ts';
import { SIDE_MOVE, playSide, sideMoveRun, speedsOf } from './rules.ts';
import { failureOf, keepSide, measuresOf, played, runFeel, shown, stage } from './stage.ts';

prebuild(() => { logicBin(); });

const judged = (speed: readonly (readonly [number, number])[]): string[] => judgeSideMove(speed, SIDE_MOVE.release, SIDE_MOVE.flip);

function ruled(): [number, number][] {
  const rule = sideMoveRun();
  expect([FORM.run / FORM.feel.to_run, FORM.run / FORM.feel.to_stop].map((v) => Math.round(v * 1e9) / 1e9), 'run 6 m/s over 0.15 s and over 0.10 s: 40 m/s² to run, 60 m/s² to stop').toEqual([40, 60]);
  none(judged(rule), 'by the issue\'s rule the speed reads 2.667 m/s after 4 steps, 6.000 after 9, 0 six steps after the release, 0 three steps after the flip, and 3.000 in the air after 9');
  expect(Math.round(rule[3]![0] * 1000) / 1000, 'the rule\'s speed after 4 steps, to the issue\'s three places').toBe(2.667);
  expect(some(judged(sideMoveRun('instant')), 'a controller that sets the speed to the stick × run'), 'the judge names the speed after 4 steps').toMatch(/after 4 steps the speed reads 6 m\/s at step 3/);
  expect(some(judged(rule.map(([ground]) => [ground, ground] as [number, number])), 'a controller that runs as fast in the air'), 'the judge names the air').toMatch(/in the air from rest/);
  return rule;
}

describe(`${AC[4]} side.move steps a body's x speed by the feel's rates, and side.feel fails a controller that doesn't`, () => {
  it(`${AC[4]} the side_move fixture of ${IFACE} expects, at 60 Hz with run 6 m/s and the default feel, 2.667 m/s after 4 steps and 6.000 after 9 within 1e-9, 0 six steps after the release, 0 three steps after the flip and 3.000 m/s in the air after 9, and a library that follows the rule links and reads them`, () => {
    const rule = ruled();
    const { fp, iface } = sideInterface();
    const fixture = fp.fixture(iface, 'side_move');
    expect([fixture.steps, fixture.params['step_rate'], fixture.params['writes']], 'the side_move fixture runs 40 steps at 60 Hz and writes speed, an f64 a body').toEqual([SIDE_MOVE.steps, SIDE_MOVE.rate, { speed: { type: 'f64', count: 2 } }]);
    expect(fixture.tolerance, 'the side_move fixture holds the speeds within 1e-9').toEqual({ abs: 1e-9 });
    const expected = listed(fixture, 'speed');
    expect(rule.map((_, k) => k).filter((k) => !expected.has(k)), 'the side_move fixture expects speed at every step').toEqual([]);
    const speeds = rule.map((_, k) => expected.get(k)!.map((v, i) => num(v, `speed[${i}] at step ${k}`)) as [number, number]);
    none(speeds.flatMap((v, k) => (v.length === 2 && within(v[0], rule[k]![0], 1e-9) && within(v[1], rule[k]![1], 1e-9) ? [] : [`step ${k}: ${show(v)}, where the rule gives ${show(rule[k])}`])), 'each speed the side_move fixture expects is the issue\'s rule\'s');
    none(judged(speeds), 'the side_move fixture\'s own expected values are the criterion\'s readings');
    const lib = sideLib();
    const p = fixturePiece(fixture, lib, [packOf(lib)], fp.assets);
    const [check, bake] = onHost([checkCall(p), bakeCall(p, fixture.steps, fixture.track as never)]);
    const receipt = admitted(check!, 'check of the side_move fixture\'s item linking this suite\'s library')['fixture']!;
    expect(receipt.libraries.map((l) => [l.name, l.hash]), 'the library links').toEqual([[lib.name, lib.program.sha]]);
    expect(interfaceRuns(check!, 'fixture', lib.name)[IFACE]?.map((r) => [r.fixture, r.verdict]).sort(), `every fixture of ${IFACE} ran on it and passed`).toEqual(iface.fixtures.map((f) => [f, 'PASS']).sort());
    const baked = bakeOf(bake!, 'the side_move fixture\'s bake');
    const [ground, air] = [series(baked, 'fixture.speed'), series(baked, 'fixture.speed', 1)];
    none(judged(ground.map((v, k) => [v, air[k]!] as [number, number])), 'in the fixture\'s bake the speeds read the criterion\'s values');
  }, TIMEOUT);

  it(`${AC[4]} side.feel passes the controller that takes 9 steps to run speed and 6 to stop at 60 Hz, and a planted controller that sets the speed to the stick × run reads 6 m/s after 1 step and fails side.feel, naming the measure and the step`, async () => {
    ruled();
    const { pool, hub, play } = await stage();
    const rate = 60, steps = 4 * rate;
    const clean = await runFeel(hub, keepSide(rate), play);
    expect([clean.outcome, clean.failures.map((f) => f.message)], `side.feel passes the controller at 60 Hz: ${shown(clean)}`).toEqual(['passed', []]);
    const f = measuresOf(clean, 'side.feel at 60 Hz');
    expect([f.measures.to_run.steps, f.measures.to_stop.steps], 'it reads 9 steps to run speed (0.15 s) and 6 steps to stop (0.10 s)').toEqual([9, 6]);
    const rule = playSide(LEVEL, FORM, rate, steps, [RUN], 'instant');
    const k = probeOf(rule.x, rule.y, rate, LEVEL.start[0], FORM.run).run;
    expect([k, Math.round(speedsOf(rule.x, rate, LEVEL.start[0])[1]! * 1e9) / 1e9], 'by the rule, a speed set to the stick × run reads 6 m/s on step 1, the first step that reads the stick').toEqual([1, RUN_SPEED]);
    const at = keepSide(rate, 'instant');
    const own = await played(pool, at, rate, steps, [RUN]);
    expect(within(speedsOf(own.x, rate, LEVEL.start[0])[1]!, RUN_SPEED, 1e-9), 'in this suite\'s own play the planted controller reads 6 m/s after 1 step').toBe(true);
    const r = await runFeel(hub, at, play);
    expect(r.outcome, `side.feel fails the planted controller: ${shown(r)}`).toBe('failed');
    const message = failureOf(r, 'to_run', 'the controller that sets the speed to the stick × run');
    expect(word('step 1').test(message), `the failure names step 1, where the speed read 6 m/s: ${message}`).toBe(true);
  }, TIMEOUT);
});
