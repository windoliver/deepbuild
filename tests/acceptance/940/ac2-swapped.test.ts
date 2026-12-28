import { describe, expect, it } from 'vitest';
import { AC, SPEED } from './fixtures.ts';
import { TIMEOUT, agree, agreeSpec, byDirection, courseInput, degrees, failure, keepSpace, logicBin, names, none, prebuild, shown, stage, unitFrame } from './helpers.ts';

prebuild(() => { logicBin(); });

describe(`${AC[2]} a move stick read with x and y swapped fails controls.axis`, () => {
  it(`${AC[2]} a planted piece that reads the stick's x and y swapped moves 4.00 m to the unit's right on +y and fails controls.axis, naming move, +y and 90°, while the same course with the correct binding passes`, async () => {
    const s = await stage();
    const swapped = await keepSpace('swapped', { swapsAxes: true });
    const { r, plays } = await agree(s, agreeSpec(courseInput(swapped.at, swapped.play)));
    const up = byDirection(plays).get('move +y');
    expect(up, `controls.agree runs move +y on the swapped piece: ${shown(r)}`).toBeDefined();
    const moved = unitFrame(up!);
    expect([Math.abs(moved.right - SPEED) <= SPEED / 60 + 1e-9, Math.abs(moved.along) < 1e-6], `on +y the swapped piece moves ${SPEED.toFixed(2)} m to the unit's right: ${moved.right.toFixed(3)} m right, ${moved.along.toFixed(3)} m ahead`).toEqual([true, true]);
    expect(r.outcome, `controls.agree fails the swapped piece: ${shown(r)}`).toBe('failed');
    const said = r.failures.filter((f) => f.message.startsWith('controls.axis') && f.message.includes('+y')).map((f) => f.message).join(' | ');
    expect(said, `a controls.axis failure names +y: ${shown(r)}`).not.toBe('');
    none(names(said, 'move', '+y', degrees('90')), 'controls.axis on +y');
    failure(r, 'controls.axis', 'the swapped piece');

    const clean = await keepSpace('clean');
    const passed = await agree(s, agreeSpec(courseInput(clean.at, clean.play)));
    expect(passed.r.outcome, `the same course with the correct binding passes: ${shown(passed.r)}`).toBe('passed');
  }, TIMEOUT);
});
