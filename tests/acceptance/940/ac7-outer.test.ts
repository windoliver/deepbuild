import { describe, expect, it } from 'vitest';
import { AC, PAD, SPEED } from './fixtures.ts';
import { TIMEOUT, agree, agreeSpec, botEntries, byDirection, courseInput, keepSpace, logicBin, prebuild, shown, stage, unitFrame, word, type Obj } from './helpers.ts';

prebuild(() => { logicBin(); });

const OUTER = 0.9;
const SHAPER_PLANT = 'shaper-ignores-outer';
const stickXs = (entries: Obj[]): number[] => entries.filter((e) => e['control'] === PAD && (e['value'] as Obj)['stick'] === 'left').map((e) => Number((e['value'] as Obj)['x']));

describe(`${AC[7]} controls.agree's full-tilt speed for a stick that declares outer`, () => {
  it(`${AC[7]} with the move stick's dead_zone 0.2 and outer 0.9, a raw x of 0.9 held for the run writes 64 and reaches the brief's full-tilt speed within 10%`, async () => {
    const s = await stage();
    const { at, play } = await keepSpace('outer', { outer: OUTER });
    const { r, plays } = await agree(s, agreeSpec(courseInput(at, play)));
    const right = byDirection(plays).get('move +x');
    expect(right, `controls.agree runs move +x: ${shown(r)}`).toBeDefined();
    expect(stickXs(botEntries(right!)), 'the held stick writes 64').toEqual([64]);
    expect(Math.abs(unitFrame(right!).right - SPEED), `the unit reaches ${SPEED} m/s within 10%`).toBeLessThanOrEqual(SPEED * 0.1);
    expect(r.outcome, `controls.agree passes: ${shown(r)}`).toBe('passed');
  }, TIMEOUT);

  it(`${AC[7]} a planted shaper that ignores outer writes 56, moves at 56 ÷ 64 of the full-tilt speed and fails controls.agree's full-tilt speed, naming the stick`, async () => {
    const s = await stage(SHAPER_PLANT);
    const { at, play } = await keepSpace('outer', { outer: OUTER });
    const { r, plays } = await agree(s, agreeSpec(courseInput(at, play)));
    const right = byDirection(plays).get('move +x');
    expect(right, `controls.agree runs move +x on the replica with the planted shaper: ${shown(r)}`).toBeDefined();
    expect(stickXs(botEntries(right!)), 'the planted shaper writes 56').toEqual([56]);
    expect(unitFrame(right!).right.toFixed(2), 'the unit moves 56 ÷ 64 of 4.00 m').toBe(((SPEED * 56) / 64).toFixed(2));
    expect(r.outcome, `controls.agree fails: ${shown(r)}`).toBe('failed');
    const named = r.failures.filter((f) => f.message.startsWith('controls.') && word('left').test(f.message));
    expect(named.length, `a controls.agree failure names the stick left: ${shown(r)}`).toBeGreaterThan(0);
  }, TIMEOUT);
});
